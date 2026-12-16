import { and, asc, eq, isNull, lt, or } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import type { Db, Tx } from "../db/client.js";
import { orderDevices, orderItems, orderRefunds, orders, outboundEmails } from "../db/schema.js";
import type { Mailer } from "./mailer.js";
import { renderOrderEmail, type OrderEmailKind } from "./templates.js";

const CLAIM_MS = 5 * 60_000;

/** Same link the account and admin show. UPS only; local delivery has none. */
function parcelUrl(order: { deliveryMethod: string; trackingNumber: string | null }) {
  if (order.deliveryMethod !== "ups" || !order.trackingNumber) return null;
  return `https://www.ups.com/track?tracknum=${encodeURIComponent(order.trackingNumber)}`;
}

/** Record the intent to mail. A repeat of the same order, kind, and key does nothing. */
export async function enqueueOrderEmail(tx: Tx, row: { orderId: string; kind: OrderEmailKind; dedupeKey: string }) {
  await tx.insert(outboundEmails).values(row).onConflictDoNothing();
}

async function renderQueued(db: Db, row: typeof outboundEmails.$inferSelect, storefrontUrl: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, row.orderId));
  if (!order?.email) return null;
  const [oilItems, machineItems] = await Promise.all([
    db
      .select({ description: orderItems.description, quantity: orderItems.quantity, unitPriceCents: orderItems.unitPriceCents })
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id)),
    db
      .select({ description: orderDevices.description, quantity: orderDevices.quantity, unitPriceCents: orderDevices.unitPriceCents })
      .from(orderDevices)
      .where(eq(orderDevices.orderId, order.id)),
  ]);
  const items = [...oilItems, ...machineItems];

  let refund: { amountCents: number; full: boolean } | undefined;
  if (row.kind === "refund") {
    const refunds = await db.select().from(orderRefunds).where(eq(orderRefunds.orderId, order.id)).orderBy(asc(orderRefunds.createdAt));
    let sum = 0;
    for (const entry of refunds) {
      sum += entry.amountCents;
      if (entry.stripeRefundId === row.dedupeKey) {
        refund = { amountCents: entry.amountCents, full: order.totalCents !== null && sum >= order.totalCents };
        break;
      }
    }
    if (!refund) throw new Error(`Refund ${row.dedupeKey} is not on order ${order.id}`);
  }

  const content = renderOrderEmail({
    kind: row.kind,
    orderNumber: order.orderNumber,
    customerName: order.customerName,
    items,
    totalCents: order.totalCents,
    shippingAddress: order.shippingAddress,
    accountUrl: new URL("/account", storefrontUrl).href,
    subscription: order.subscriptionId !== null,
    trackingUrl: row.kind === "shipped" || row.kind === "delivered" ? parcelUrl(order) : null,
    localDelivery: order.deliveryMethod === "local_delivery",
    refund,
  });
  return { to: order.email, ...content };
}

/**
 * Send queued order mail. A send failure leaves the row claimed so a second flush
 * cannot send it twice; the claim expires after five minutes and the sweep retries.
 * Does not throw for a single failed message.
 */
export async function deliverPendingEmails(
  db: Db,
  mailer: Mailer,
  opts: { storefrontUrl: string; log?: FastifyBaseLogger },
) {
  const cutoff = new Date(Date.now() - CLAIM_MS);
  const waiting = () => and(isNull(outboundEmails.sentAt), or(isNull(outboundEmails.claimedAt), lt(outboundEmails.claimedAt, cutoff)));
  for (;;) {
    const [next] = await db.select({ id: outboundEmails.id }).from(outboundEmails).where(waiting()).limit(1);
    if (!next) return;

    const [claimed] = await db
      .update(outboundEmails)
      .set({ claimedAt: new Date() })
      .where(and(eq(outboundEmails.id, next.id), waiting()))
      .returning();
    if (!claimed) continue;

    try {
      const message = await renderQueued(db, claimed, opts.storefrontUrl);
      if (!message) {
        await db.update(outboundEmails).set({ sentAt: new Date() }).where(eq(outboundEmails.id, claimed.id));
        opts.log?.warn({ id: claimed.id, orderId: claimed.orderId, kind: claimed.kind }, "order mail dropped: no recipient");
        continue;
      }
      const sent = await mailer.send(message);
      if (sent) {
        await db.update(outboundEmails).set({ sentAt: new Date() }).where(eq(outboundEmails.id, claimed.id));
      } else {
        opts.log?.warn({ id: claimed.id, to: message.to, subject: message.subject }, "order mail skipped: sender is not configured");
      }
    } catch (err) {
      opts.log?.error({ id: claimed.id, err }, "order mail failed");
    }
  }
}
