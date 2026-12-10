import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { orders, user } from "../src/db/schema.js";
import { setup, type Ctx } from "./helpers.js";

let ctx: Ctx;
let admin: string;
let alice: string;
let bob: string;

beforeAll(async () => {
  ctx = await setup();
  admin = await ctx.signIn("owner@test.local", "owner-password-1");
  alice = await ctx.signUp("alice@test.local");
  bob = await ctx.signUp("bob@test.local");
});
afterAll(() => ctx.close());

const variantOf = async (slug: string, size: string) =>
  (await ctx.app.inject({ url: `/fragrances/${slug}` })).json().variants.find((v: { size: string }) => v.size === size);

const poolFor = async (label: string) =>
  (await ctx.app.inject({ url: "/admin/inventory", headers: { cookie: admin } })).json().pools.find((p: { label: string }) => p.label === label);

const address = {
  name: "Ada Lovelace",
  address: { line1: "1 Main", line2: null, city: "Belton", state: "tx", postal_code: "76513", country: "US" as const },
};

describe("sign-up origin", () => {
  it("accepts the dev tunnel and still rejects an unknown origin", async () => {
    const tunnel = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers: { origin: "https://airone.demodev.dev" },
      payload: { name: "Tunnel", email: "tunnel@test.local", password: "customer-password-1" },
    });
    expect(tunnel.statusCode).toBe(200);

    const stranger = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers: { origin: "https://example.com" },
      payload: { name: "Stranger", email: "stranger@test.local", password: "customer-password-1" },
    });
    expect(stranger.statusCode).toBe(403);
    expect(stranger.json().message).toMatch(/origin/i);
  });
});

describe("order history", () => {
  it("shows the signed-in customer's paid orders, including a guest order with the same email", async () => {
    const v = await variantOf("boutique-no-01", "8 oz");
    const signedIn = await ctx.app.inject({
      method: "POST",
      url: "/checkout",
      headers: { cookie: alice },
      payload: { items: [{ variantId: v.id, quantity: 1 }], email: "other@example.com" },
    });
    expect(signedIn.statusCode).toBe(200);
    const signedInId = signedIn.json().orderId as string;
    expect(await ctx.completed("evt_acct_signed", signedInId, {
      customer_details: {
        email: "other@example.com",
        name: "Ada",
        address: { line1: "1 Main", city: "Belton", state: "TX", postal_code: "76513", country: "US" },
      },
    })).toBeTruthy();

    const guest = await ctx.app.inject({
      method: "POST",
      url: "/checkout",
      payload: { items: [{ variantId: v.id, quantity: 1 }], email: "alice@test.local" },
    });
    const guestId = guest.json().orderId as string;
    await ctx.completed("evt_acct_guest", guestId, {
      customer_details: { email: "alice@test.local", name: "Alice", address: { country: "US" } },
    });

    const pending = await ctx.app.inject({
      method: "POST",
      url: "/checkout",
      headers: { cookie: alice },
      payload: { items: [{ variantId: v.id, quantity: 1 }] },
    });
    const pendingId = pending.json().orderId as string;

    const [row] = await ctx.db.select({ userId: orders.userId }).from(orders).where(eq(orders.id, signedInId));
    expect(row?.userId).toBeTruthy();

    const mine = await ctx.app.inject({ url: "/account/orders", headers: { cookie: alice } });
    expect(mine.statusCode).toBe(200);
    const list = mine.json().orders as { id: string; orderNumber: number; shippingAddress: { line1?: string }; trackingUrl: string | null; items: unknown[] }[];
    expect(list.map((o) => o.id).sort()).toEqual([guestId, signedInId].sort());
    expect(list.find((o) => o.id === signedInId)?.shippingAddress.line1).toBe("1 Main");
    expect(list.every((o) => o.trackingUrl === null)).toBe(true);
    expect(list.every((o) => o.orderNumber > 0)).toBe(true);
    expect(JSON.stringify(mine.json())).not.toMatch(/mlConsumed|poolId|internalRef|stripeSessionId|stripePaymentIntentId|onHandMl|heldMl/);
    expect(list.some((o) => o.id === pendingId)).toBe(false);

    const bobs = await ctx.app.inject({ url: "/account/orders", headers: { cookie: bob } });
    expect(bobs.json().orders).toEqual([]);
    expect((await ctx.app.inject({ url: "/account/orders" })).statusCode).toBe(401);
  });
});

describe("subscription changes", () => {
  let subId: string;
  let eightId: string;

  it("moves the hold to the new fragrance and refuses one that cannot cover two shipments", async () => {
    const eight = await variantOf("boutique-no-01", "8 oz");
    const other = await variantOf("boutique-no-02", "8 oz");
    const scarce = await variantOf("boutique-no-03", "8 oz");
    eightId = eight.id;
    const started = await ctx.app.inject({
      method: "POST",
      url: "/account/subscriptions/checkout",
      headers: { cookie: alice },
      payload: { variantId: eight.id, cadenceDays: 30 },
    });
    expect(started.statusCode).toBe(200);
    subId = started.json().subscriptionId;
    const periodEnd = Math.floor(Date.now() / 1000) + 30 * 86400;
    expect((await ctx.invoiceEvent("invoice.paid", "evt_acct_sub", subId, { stripeSubscriptionId: "sub_acct_1", periodEnd })).json().result).toBe("shipped");

    const before = await poolFor("Boutique No. 01");
    const scarcePool = await poolFor("Boutique No. 03");
    const drained = await ctx.app.inject({
      method: "POST",
      url: `/admin/inventory/${scarcePool.poolId}/adjust`,
      headers: { cookie: admin },
      payload: { deltaMl: -4900, reason: "adjustment", note: "leave less than two shipments" },
    });
    expect(drained.statusCode).toBe(200);

    const refused = await ctx.app.inject({
      method: "POST",
      url: `/account/subscriptions/${subId}/change`,
      headers: { cookie: alice },
      payload: { variantId: scarce.id, cadenceDays: 30 },
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().code).toBe("subscription_full");
    expect((await poolFor("Boutique No. 01")).reservedMl).toBe(before.reservedMl);

    const moved = await ctx.app.inject({
      method: "POST",
      url: `/account/subscriptions/${subId}/change`,
      headers: { cookie: alice },
      payload: { variantId: other.id, cadenceDays: 30 },
    });
    expect(moved.statusCode).toBe(200);
    expect(moved.json()).toMatchObject({ variantId: other.id, description: "Boutique No. 02 · 8 oz", cadenceDays: 30 });
    expect(JSON.stringify(moved.json())).not.toMatch(/stripe|heldMl|mlPerShipment/i);
    expect(ctx.priceChanges.at(-1)).toMatchObject({ id: "sub_acct_1", priceLookupKey: "boutique-no-02_8oz_sub30" });
    expect((await poolFor("Boutique No. 01")).reservedForSubscriptionsMl).toBe(0);
    expect((await poolFor("Boutique No. 02")).reservedForSubscriptionsMl).toBe(before.reservedForSubscriptionsMl);

    const stranger = await ctx.app.inject({
      method: "POST",
      url: `/account/subscriptions/${subId}/change`,
      headers: { cookie: bob },
      payload: { variantId: eight.id, cadenceDays: 30 },
    });
    expect(stranger.statusCode).toBe(404);

    const held = (await poolFor("Boutique No. 02")).reservedForSubscriptionsMl;
    const paused = await ctx.app.inject({
      method: "POST",
      url: `/account/subscriptions/${subId}/pause`,
      headers: { cookie: alice },
    });
    expect(paused.statusCode).toBe(200);
    expect(paused.json()).toMatchObject({ paused: true, variantId: other.id });
    expect(JSON.stringify(paused.json())).not.toMatch(/stripe|heldMl|mlPerShipment/i);
    expect(ctx.paused.at(-1)).toBe("sub_acct_1");
    expect((await poolFor("Boutique No. 02")).reservedForSubscriptionsMl).toBe(held);

    const strangerPause = await ctx.app.inject({
      method: "POST",
      url: `/account/subscriptions/${subId}/pause`,
      headers: { cookie: bob },
    });
    expect(strangerPause.statusCode).toBe(404);

    const resumed = await ctx.app.inject({
      method: "POST",
      url: `/account/subscriptions/${subId}/resume`,
      headers: { cookie: alice },
    });
    expect(resumed.statusCode).toBe(200);
    expect(resumed.json().paused).toBe(false);
    expect(ctx.resumed.at(-1)).toBe("sub_acct_1");
    expect((await poolFor("Boutique No. 02")).reservedForSubscriptionsMl).toBe(held);
  });

  it("changes the cadence without moving oil, and puts the hold back if the price change fails", async () => {
    const held = (await poolFor("Boutique No. 02")).reservedForSubscriptionsMl as number;
    const cadence = await ctx.app.inject({
      method: "POST",
      url: `/account/subscriptions/${subId}/change`,
      headers: { cookie: alice },
      payload: { variantId: (await variantOf("boutique-no-02", "8 oz")).id, cadenceDays: 45 },
    });
    expect(cadence.statusCode).toBe(200);
    expect(cadence.json().cadenceDays).toBe(45);
    expect(ctx.priceChanges.at(-1)?.priceLookupKey).toBe("boutique-no-02_8oz_sub45");
    expect((await poolFor("Boutique No. 02")).reservedForSubscriptionsMl).toBe(held);

    ctx.gateway.fail = true;
    const failed = await ctx.app.inject({
      method: "POST",
      url: `/account/subscriptions/${subId}/change`,
      headers: { cookie: alice },
      payload: { variantId: eightId, cadenceDays: 45 },
    });
    ctx.gateway.fail = false;
    expect(failed.statusCode).toBe(502);
    const [current] = (await ctx.app.inject({ url: "/account/subscriptions", headers: { cookie: alice } })).json().subscriptions;
    expect(current).toMatchObject({ description: "Boutique No. 02 · 8 oz", cadenceDays: 45 });
    expect((await poolFor("Boutique No. 02")).reservedForSubscriptionsMl).toBe(held);
    expect((await poolFor("Boutique No. 01")).reservedForSubscriptionsMl).toBe(0);
  });

  it("lets the subscriber change where future shipments go, and nobody else", async () => {
    const denied = await ctx.app.inject({
      method: "PATCH",
      url: `/account/subscriptions/${subId}/address`,
      headers: { cookie: bob },
      payload: address,
    });
    expect(denied.statusCode).toBe(404);

    const saved = await ctx.app.inject({
      method: "PATCH",
      url: `/account/subscriptions/${subId}/address`,
      headers: { cookie: alice },
      payload: address,
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({
      shippingName: "Ada Lovelace",
      shippingAddress: { line1: "1 Main", state: "TX", city: "Belton", postal_code: "76513" },
    });
    const bobs = (await ctx.app.inject({ url: "/account/subscriptions", headers: { cookie: bob } })).json().subscriptions as { id: string }[];
    expect(bobs.some((s) => s.id === subId)).toBe(false);
  });
});

describe("profile shipping", () => {
  it("saves an address and sends it to checkout so Stripe can prefill the form", async () => {
    const cookie = await ctx.signUp("ship@test.local");
    const empty = await ctx.app.inject({ url: "/account/shipping", headers: { cookie } });
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toEqual({ name: "ship", address: null });

    const bad = await ctx.app.inject({
      method: "PUT",
      url: "/account/shipping",
      headers: { cookie },
      payload: { name: "Ship To", address: { line1: "9 Oak", city: "Belton", state: "Texas", postal_code: "76513", country: "US" } },
    });
    expect(bad.statusCode).toBe(400);

    const saved = await ctx.app.inject({
      method: "PUT",
      url: "/account/shipping",
      headers: { cookie },
      payload: { name: "Ship To", address: { line1: "9 Oak", city: "Belton", state: "tx", postal_code: "76513", country: "US" } },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ name: "Ship To", address: { line1: "9 Oak", state: "TX", line2: null } });

    const v = await variantOf("boutique-no-01", "8 oz");
    const checkout = await ctx.app.inject({
      method: "POST",
      url: "/checkout",
      headers: { cookie },
      payload: { items: [{ variantId: v.id, quantity: 1 }] },
    });
    expect(checkout.statusCode).toBe(200);
    expect(ctx.sessions.at(-1)).toMatchObject({
      customerId: expect.stringMatching(/^cus_test_/),
      shipping: { name: "Ship To", address: { line1: "9 Oak", city: "Belton", state: "TX", postal_code: "76513", country: "US" } },
    });

    const guest = await ctx.app.inject({
      method: "POST",
      url: "/checkout",
      payload: { items: [{ variantId: v.id, quantity: 1 }] },
    });
    expect(guest.statusCode).toBe(200);
    expect(ctx.sessions.at(-1)?.customerId).toBeUndefined();
    expect(ctx.sessions.at(-1)?.shipping).toBeUndefined();
  });
});

describe("billing", () => {
  it("has no card until Stripe knows the customer, and the response has no provider ids", async () => {
    const empty = await ctx.app.inject({ url: "/account/billing", headers: { cookie: bob } });
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toEqual({ card: null });

    const refused = await ctx.app.inject({ method: "POST", url: "/account/billing/portal", headers: { cookie: bob } });
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toEqual({ error: "A card is saved when you subscribe." });
    expect(JSON.stringify(refused.json())).not.toMatch(/cus_|pm_/);
    expect((await ctx.app.inject({ url: "/account/billing" })).statusCode).toBe(401);

    await ctx.db.update(user).set({ stripeCustomerId: "cus_test_bob" }).where(eq(user.email, "bob@test.local"));
    ctx.gateway.card = { brand: "visa", last4: "4242", expMonth: 12, expYear: 2028 };

    const mine = await ctx.app.inject({ url: "/account/billing", headers: { cookie: bob } });
    expect(mine.statusCode).toBe(200);
    expect(mine.json()).toEqual({ card: { brand: "visa", last4: "4242", expMonth: 12, expYear: 2028 } });
    expect(JSON.stringify(mine.json())).not.toMatch(/cus_|pm_/);

    const portal = await ctx.app.inject({ method: "POST", url: "/account/billing/portal", headers: { cookie: bob } });
    expect(portal.statusCode).toBe(200);
    expect(portal.json()).toEqual({ url: "https://billing.test/portal" });
    expect(JSON.stringify(portal.json())).not.toMatch(/cus_|pm_/);
    expect(ctx.gateway.portals.at(-1)).toEqual({
      customerId: "cus_test_bob",
      returnUrl: "http://localhost:3100/account",
    });
  });
});
