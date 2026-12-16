import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import Stripe from "stripe";
import type { Db, Tx } from "../db/client.js";
import { orders, stripeEvents, user } from "../db/schema.js";
import { deliverPendingEmails, enqueueOrderEmail } from "../email/orders.js";
import type { Mailer } from "../email/mailer.js";
import { restockDevices } from "../inventory/devices.js";
import { commitSale, releaseReservation } from "../inventory/service.js";
import { recordRefund } from "../orders/service.js";
import {
  abandonSubscriptionCheckout,
  endSubscription,
  markPastDue,
  recordShipment,
  saveShippingDetails,
} from "../subscriptions/service.js";

type Session = Stripe.Checkout.Session;

const orderIdOf = (s: Session) => s.metadata?.order_id ?? s.client_reference_id ?? null;

/** The address the customer typed under "Shipping"; billing address only as a fallback. */
function shippingOf(s: Session) {
  const shipping = s.collected_information?.shipping_details;
  return {
    name: shipping?.name ?? s.customer_details?.name ?? null,
    address: shipping?.address ?? s.customer_details?.address ?? null,
  };
}

const SHIPPING_INVOICE_REASONS = new Set(["subscription_create", "subscription_cycle"]);

/** Our subscription id, carried in metadata from checkout onto the Stripe subscription and its invoices. */
function subscriptionRef(invoice: Stripe.Invoice) {
  const details = invoice.parent?.subscription_details;
  const stripeId = typeof details?.subscription === "string" ? details.subscription : (details?.subscription?.id ?? null);
  return { ours: details?.metadata?.subscription_id ?? null, stripeId };
}

/** Subscription events. Returns undefined when the event is not about a subscription. */
async function handleSubscriptionEvent(tx: Tx, event: Stripe.Event) {
  switch (event.type) {
    case "invoice.paid": {
      const invoice = event.data.object;
      const ref = subscriptionRef(invoice);
      if (!ref.ours) return undefined;
      // Only a real charge for a new period ships a bottle; $0 and adjustment invoices do not.
      if (!invoice.id || invoice.amount_paid <= 0 || !SHIPPING_INVOICE_REASONS.has(invoice.billing_reason ?? "")) {
        return "ignored" as const;
      }
      const periodEnd = invoice.lines?.data?.[0]?.period?.end;
      return recordShipment(tx, {
        subscriptionId: ref.ours,
        stripeSubscriptionId: ref.stripeId,
        stripeInvoiceId: invoice.id,
        amountPaidCents: invoice.amount_paid,
        nextShipmentAt: periodEnd ? new Date(periodEnd * 1000) : null,
        email: invoice.customer_email ?? null,
        customerName: invoice.customer_name ?? null,
        shippingAddress: invoice.customer_shipping?.address ?? invoice.customer_address ?? null,
      });
    }
    case "invoice.payment_failed": {
      const ref = subscriptionRef(event.data.object);
      return ref.ours ? markPastDue(tx, ref.ours) : undefined;
    }
    case "customer.subscription.deleted": {
      const ours = event.data.object.metadata?.subscription_id;
      return ours ? endSubscription(tx, ours, "Subscription ended in Stripe") : undefined;
    }
    case "checkout.session.completed":
    case "checkout.session.expired": {
      const session = event.data.object;
      if (session.mode !== "subscription") return undefined;
      const ours = session.metadata?.subscription_id;
      if (!ours) return "ignored" as const;
      // Completion does not ship anything (the paid invoice does); it only tells us where to ship.
      return event.type === "checkout.session.expired"
        ? abandonSubscriptionCheckout(tx, ours)
        : saveShippingDetails(tx, ours, shippingOf(session));
    }
    default:
      return undefined;
  }
}

/**
 * A refund, made from our admin (metadata.order_id) or in the Stripe dashboard (matched by
 * payment intent). Recording is idempotent on the refund id, so the echo of an admin refund
 * is a no-op. Oil is never returned here: only staff know whether bottles came back.
 */
async function handleRefundEvent(tx: Tx, refund: Stripe.Refund) {
  if (refund.status === "failed" || refund.status === "canceled") return "ignored" as const;
  let orderId = refund.metadata?.order_id ?? null;
  if (!orderId) {
    const pi = typeof refund.payment_intent === "string" ? refund.payment_intent : refund.payment_intent?.id;
    if (!pi) return "ignored" as const;
    const [order] = await tx.select({ id: orders.id }).from(orders).where(eq(orders.stripePaymentIntentId, pi));
    orderId = order?.id ?? null;
  }
  if (!orderId || !/^[0-9a-f-]{36}$/i.test(orderId)) return "unknown_order" as const;
  const [exists] = await tx.select({ id: orders.id }).from(orders).where(eq(orders.id, orderId));
  if (!exists) return "unknown_order" as const;
  const recorded = await recordRefund(tx, {
    orderId,
    stripeRefundId: refund.id,
    amountCents: refund.amount,
    note: refund.reason ? `Stripe reason: ${refund.reason}` : null,
    source: "stripe",
  });
  if (recorded) await restockDevices(tx, orderId);
  return recorded ? ("refund_recorded" as const) : ("refund_already_recorded" as const);
}

/**
 * Apply one verified Stripe event. Returns what happened, for logs and tests.
 * The event id is recorded in the same transaction as the stock change, so a
 * redelivered event can never deduct oil twice.
 */
export async function handleStripeEvent(db: Db, event: Stripe.Event) {
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(stripeEvents)
      .values({ id: event.id, type: event.type })
      .onConflictDoNothing()
      .returning({ id: stripeEvents.id });
    if (inserted.length === 0) return "duplicate" as const;

    if (event.type === "refund.created" || event.type === "refund.updated") {
      return handleRefundEvent(tx, event.data.object);
    }

    const subscriptionResult = await handleSubscriptionEvent(tx, event);
    if (subscriptionResult !== undefined) return subscriptionResult;

    const paid =
      (event.type === "checkout.session.completed" && event.data.object.payment_status === "paid") ||
      event.type === "checkout.session.async_payment_succeeded";
    const dropped = event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed";
    if (!paid && !dropped) return "ignored" as const;

    const session = event.data.object as Session;
    const orderId = orderIdOf(session);
    if (!orderId) return "ignored" as const;
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    if (!order) return "unknown_order" as const;

    if (paid) {
      if (order.status === "paid" || order.status === "refunded") return "already_paid" as const;
      await commitSale(tx, order.id, order.status === "pending");
      await tx
        .update(orders)
        .set({
          status: "paid",
          paidAt: new Date(),
          cancelledAt: null,
          totalCents: session.amount_total ?? order.subtotalCents,
          email: session.customer_details?.email ?? order.email,
          customerName: shippingOf(session).name ?? order.customerName,
          shippingAddress: shippingOf(session).address ?? order.shippingAddress,
          stripePaymentIntentId: typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id,
        })
        .where(eq(orders.id, order.id));
      const email = session.customer_details?.email ?? order.email;
      if (email) await enqueueOrderEmail(tx, { orderId: order.id, kind: "confirmation", dedupeKey: "paid" });
      const ship = shippingOf(session);
      if (order.userId && ship.address) {
        await tx.update(user).set({ shippingName: ship.name, shippingAddress: ship.address }).where(eq(user.id, order.userId));
      }
      return "paid" as const;
    }

    if (order.status !== "pending") return "ignored" as const;
    await releaseReservation(tx, order.id);
    await tx.update(orders).set({ status: "cancelled", cancelledAt: new Date() }).where(eq(orders.id, order.id));
    return "released" as const;
  });
}

export function webhookRoutes(db: Db, stripe: Stripe, webhookSecret: string | undefined, mailer: Mailer, storefrontUrl: string) {
  return async (app: FastifyInstance) => {
    // Signature checks need the exact bytes Stripe sent, so this scope keeps the body raw.
    app.removeAllContentTypeParsers();
    app.addContentTypeParser("*", { parseAs: "buffer" }, (_req, payload, done) => done(null, payload));

    app.post("/webhooks/stripe", async (req, reply) => {
      if (!webhookSecret) return reply.code(503).send({ error: "Webhook secret is not configured" });
      const signature = req.headers["stripe-signature"];
      if (typeof signature !== "string") return reply.code(400).send({ error: "Missing signature" });

      let event: Stripe.Event;
      try {
        event = stripe.webhooks.constructEvent(req.body as Buffer, signature, webhookSecret);
      } catch (err) {
        req.log.warn({ reason: (err as Error).message }, "stripe webhook rejected");
        return reply.code(400).send({ error: "Invalid signature" });
      }
      const result = await handleStripeEvent(db, event);
      await deliverPendingEmails(db, mailer, { storefrontUrl, log: req.log }).catch((err) => {
        req.log.error({ err }, "order mail flush failed");
      });
      req.log.info({ eventId: event.id, type: event.type, result }, "stripe event");
      return { received: true, result };
    });
  };
}
