import { sql } from "drizzle-orm";
import Stripe from "stripe";
import { buildApp } from "../src/app.js";
import { createAuth } from "../src/auth/auth.js";
import type { CardOnFile, CheckoutSessionInput, PaymentGateway, SubscriptionCheckoutInput } from "../src/checkout/gateway.js";
import { createDb, runMigrations } from "../src/db/client.js";
import { ensureStaffUser, seedCatalog, seedOpeningBalances } from "../src/db/seed-data.js";
import { capturingMailer, type OutboundMessage } from "../src/email/mailer.js";
import { loadEnv } from "../src/env.js";

export const WEBHOOK_SECRET = "whsec_test_secret";
const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgres://airone:airone@127.0.0.1:5440/airone_test";

export const OWNER = { email: "owner@test.local", password: "owner-password-1", name: "Owner", role: "owner" as const };

export async function setup() {
  if (!new URL(TEST_DB).pathname.endsWith("_test")) throw new Error("Refusing to run tests against a non-test database");
  const env = loadEnv({
    NODE_ENV: "test",
    DATABASE_URL: TEST_DB,
    BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-1234",
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
  });
  const { db, pool } = createDb(env.DATABASE_URL);
  await runMigrations(db);
  await db.execute(sql`
    truncate table outbound_emails, stripe_events, device_movements, oil_movements, order_devices, order_items, orders, subscriptions, oil_pools, variants, fragrances,
      collections, devices, settings, verification, account, session, "user" restart identity cascade
  `);

  const auth = createAuth(db, env);
  const sessions: CheckoutSessionInput[] = [];
  const subscriptionSessions: SubscriptionCheckoutInput[] = [];
  const deferred: { id: string; until: Date }[] = [];
  const cancelledAtPeriodEnd: string[] = [];
  const refunds: { id: string; paymentIntentId: string | null; invoiceId: string | null; amountCents: number; orderId: string; idempotencyKey: string }[] = [];
  const paused: string[] = [];
  const resumed: string[] = [];
  const priceChanges: { id: string; priceLookupKey: string }[] = [];
  const portals: { customerId: string; returnUrl: string }[] = [];
  const gateway: PaymentGateway & { fail: boolean; card: CardOnFile | null; portals: typeof portals } = {
    fail: false,
    card: null,
    portals,
    async ensureCustomer({ userId }) {
      return `cus_test_${userId}`;
    },
    async cardOnFile() {
      if (this.fail) throw new Error("gateway down");
      return this.card;
    },
    async billingPortal(customerId, returnUrl) {
      if (this.fail) throw new Error("gateway down");
      this.portals.push({ customerId, returnUrl });
      return { url: "https://billing.test/portal" };
    },
    async createSubscriptionCheckout(input) {
      if (this.fail) throw new Error("gateway down");
      subscriptionSessions.push(input);
      return { id: `cs_sub_${subscriptionSessions.length}`, url: `https://checkout.test/sub/${subscriptionSessions.length}` };
    },
    async deferNextCharge(id, until) {
      if (this.fail) throw new Error("gateway down");
      deferred.push({ id, until });
    },
    async cancelAtPeriodEnd(id) {
      cancelledAtPeriodEnd.push(id);
    },
    async refund(input) {
      if (this.fail) throw new Error("gateway down");
      const existing = refunds.find((r) => r.idempotencyKey === input.idempotencyKey);
      if (existing) return { id: existing.id };
      const id = `re_test_${refunds.length + 1}`;
      refunds.push({ id, ...input });
      return { id };
    },
    async pauseBilling(id) {
      if (this.fail) throw new Error("gateway down");
      paused.push(id);
    },
    async resumeBilling(id) {
      if (this.fail) throw new Error("gateway down");
      resumed.push(id);
      return { nextChargeAt: new Date(Date.now() + 10 * 86_400_000) };
    },
    async changeSubscriptionPrice(id, priceLookupKey) {
      if (this.fail) throw new Error("gateway down");
      priceChanges.push({ id, priceLookupKey });
    },
    async createCheckoutSession(input) {
      if (this.fail) throw new Error("gateway down");
      sessions.push(input);
      return { id: `cs_test_${sessions.length}`, url: `https://checkout.test/${sessions.length}` };
    },
  };
  const stripe = new Stripe("sk_test_not_configured");
  const sent: OutboundMessage[] = [];
  const app = await buildApp({ db, env, auth, gateway, stripe, mailer: capturingMailer(sent) });

  await seedCatalog(db);
  const owner = await ensureStaffUser(db, auth, OWNER);
  await seedOpeningBalances(db, owner.id);

  /** Sign in through the real HTTP route and return the session cookie header. */
  async function signIn(email: string, password: string) {
    const res = await app.inject({ method: "POST", url: "/api/auth/sign-in/email", payload: { email, password } });
    if (res.statusCode !== 200) throw new Error(`sign-in failed: ${res.statusCode} ${res.body}`);
    return res.cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  }

  /** Deliver a Stripe event through the real webhook route with a valid signature. */
  async function sendEvent(event: { id: string; type: string; data: { object: Record<string, unknown> } }) {
    const payload = JSON.stringify({ object: "event", api_version: "2025-01-01", created: 1, livemode: false, ...event });
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
    return app.inject({
      method: "POST",
      url: "/webhooks/stripe",
      headers: { "content-type": "application/json", "stripe-signature": signature },
      payload,
    });
  }

  const completed = (eventId: string, orderId: string, extra: Record<string, unknown> = {}) =>
    sendEvent({
      id: eventId,
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test_1",
          object: "checkout.session",
          payment_status: "paid",
          amount_total: 7900,
          client_reference_id: orderId,
          metadata: { order_id: orderId },
          payment_intent: "pi_test_1",
          customer_details: { email: "buyer@example.com", name: "Test Buyer", address: { country: "US" } },
          ...extra,
        },
      },
    });

  /** Create a customer account through the real sign-up route and return its cookie. */
  async function signUp(email: string) {
    const password = "customer-password-1";
    const res = await app.inject({ method: "POST", url: "/api/auth/sign-up/email", payload: { email, password, name: email.split("@")[0] } });
    if (res.statusCode !== 200) throw new Error(`sign-up failed: ${res.statusCode} ${res.body}`);
    return signIn(email, password);
  }

  /** A Stripe invoice event for one of our subscriptions. */
  const invoiceEvent = (
    type: "invoice.paid" | "invoice.payment_failed",
    eventId: string,
    subscriptionId: string,
    o: { invoiceId?: string; amount?: number; reason?: string; periodEnd?: number; stripeSubscriptionId?: string } = {},
  ) =>
    sendEvent({
      id: eventId,
      type,
      data: {
        object: {
          id: o.invoiceId ?? `in_${eventId}`,
          object: "invoice",
          amount_paid: o.amount ?? 6320,
          billing_reason: o.reason ?? "subscription_create",
          customer_email: "subscriber@example.com",
          customer_name: "Sub Scriber",
          customer_shipping: { address: { country: "US", city: "Galena" } },
          parent: {
            type: "subscription_details",
            subscription_details: { subscription: o.stripeSubscriptionId ?? `sub_${subscriptionId.slice(0, 8)}`, metadata: { subscription_id: subscriptionId } },
          },
          lines: { data: [{ period: { start: 1, end: o.periodEnd ?? Math.floor(Date.now() / 1000) + 30 * 86400 } }] },
        },
      },
    });

  async function close() {
    await app.close();
    await pool.end();
  }

  return { app, db, auth, gateway, sessions, subscriptionSessions, deferred, cancelledAtPeriodEnd, refunds, paused, resumed, priceChanges, sent, signIn, signUp, sendEvent, invoiceEvent, completed, close };
}

export type Ctx = Awaited<ReturnType<typeof setup>>;
