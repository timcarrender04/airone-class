import { eq } from "drizzle-orm";
import type { PaymentGateway } from "../checkout/gateway.js";
import type { Db, Tx } from "../db/client.js";
import { orderEvents, orderItems, orderRefunds, orders } from "../db/schema.js";
import { enqueueOrderEmail } from "../email/orders.js";
import { restockDevices } from "../inventory/devices.js";
import { returnOilForOrder } from "../inventory/service.js";

type Order = typeof orders.$inferSelect;
export type FulfillmentStatus = Order["fulfillmentStatus"];
export type DeliveryMethod = Order["deliveryMethod"];

export class OrderError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
  }
}

/** Link a customer or staff member can open to follow a parcel. */
export function trackingUrl(order: Pick<Order, "deliveryMethod" | "carrier" | "trackingNumber">): string | null {
  if (order.deliveryMethod !== "ups" || !order.trackingNumber) return null;
  return `https://www.ups.com/track?tracknum=${encodeURIComponent(order.trackingNumber)}`;
}

/** UPS tracking numbers: "1Z" + 16 letters/digits is the common form; others are digits only. */
const UPS_TRACKING = /^(1Z[0-9A-Z]{16}|\d{9,26}|[A-Z]\d{10})$/;

async function lockOrder(tx: Tx, id: string) {
  const [order] = await tx.select().from(orders).where(eq(orders.id, id)).for("update");
  if (!order) throw new OrderError(404, "not_found", "Order not found");
  return order;
}

async function addEvent(
  tx: Tx,
  e: { orderId: string; type: (typeof orderEvents.$inferInsert)["type"]; message: string; data?: unknown; actorId?: string | null },
) {
  await tx.insert(orderEvents).values({ ...e, actorId: e.actorId ?? null });
}

const STEP: Record<FulfillmentStatus, number> = { unfulfilled: 0, packed: 1, shipped: 2, delivered: 3 };

export interface FulfillmentInput {
  status: FulfillmentStatus;
  method?: DeliveryMethod;
  trackingNumber?: string;
  note?: string;
}

/**
 * Move an order through unfulfilled → packed → shipped → delivered.
 * Forward moves may skip steps (pack and ship at once). Going back is one step at a
 * time and needs a note, so mistakes can be undone but leave a reason behind.
 * A UPS shipment needs a tracking number; local delivery does not.
 */
export async function setFulfillment(db: Db, orderId: string, input: FulfillmentInput, actorId: string) {
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (order.status !== "paid") {
      throw new OrderError(409, "not_paid", order.status === "refunded" ? "This order was refunded" : "Only a paid order can be fulfilled");
    }
    const from = STEP[order.fulfillmentStatus];
    const to = STEP[input.status];
    if (from === to) throw new OrderError(409, "no_change", `The order is already ${order.fulfillmentStatus}`);
    const note = input.note?.trim();
    if (to < from) {
      if (from - to > 1) throw new OrderError(409, "bad_step", "Step back one stage at a time");
      if (!note) throw new OrderError(400, "note_required", "Say why the order is moving back a step");
    }

    const method = input.method ?? order.deliveryMethod;
    let tracking = order.trackingNumber;
    if (input.trackingNumber !== undefined) tracking = input.trackingNumber.replace(/\s+/g, "").toUpperCase() || null;
    if (to >= STEP.shipped && method === "ups") {
      if (!tracking) throw new OrderError(400, "tracking_required", "Enter the UPS tracking number to mark this shipped");
      if (!UPS_TRACKING.test(tracking)) throw new OrderError(400, "bad_tracking", "That does not look like a UPS tracking number");
    }
    if (method === "local_delivery") tracking = null;

    const now = new Date();
    const patch: Partial<Order> = {
      fulfillmentStatus: input.status,
      deliveryMethod: method,
      carrier: method === "ups" ? "UPS" : null,
      trackingNumber: tracking,
      packedAt: to >= STEP.packed ? (order.packedAt ?? now) : null,
      shippedAt: to >= STEP.shipped ? (order.shippedAt ?? now) : null,
      deliveredAt: to >= STEP.delivered ? (order.deliveredAt ?? now) : null,
    };
    const [updated] = await tx.update(orders).set(patch).where(eq(orders.id, orderId)).returning();

    const how = method === "local_delivery" ? " (Bell County hand delivery)" : tracking && to >= STEP.shipped ? ` · UPS ${tracking}` : "";
    const verb = to < from ? `Moved back to ${input.status}` : `Marked ${input.status}`;
    await addEvent(tx, {
      orderId,
      type: "fulfillment",
      message: `${verb}${how}${note ? ` — ${note}` : ""}`,
      data: { from: order.fulfillmentStatus, to: input.status, method, trackingNumber: tracking },
      actorId,
    });
    if (to > from && input.status === "shipped" && patch.shippedAt) {
      await enqueueOrderEmail(tx, { orderId, kind: "shipped", dedupeKey: patch.shippedAt.toISOString() });
    }
    if (to > from && input.status === "delivered" && patch.deliveredAt) {
      await enqueueOrderEmail(tx, { orderId, kind: "delivered", dedupeKey: patch.deliveredAt.toISOString() });
    }
    return updated!;
  });
}

export async function addOrderNote(db: Db, orderId: string, message: string, actorId: string) {
  return db.transaction(async (tx) => {
    await lockOrder(tx, orderId);
    await addEvent(tx, { orderId, type: "note", message, actorId });
  });
}

/**
 * Record a refund that the payment provider has accepted. Idempotent on the provider's
 * refund id: the admin call and the webhook that echoes it both land here, once.
 * Returns false when this refund was already recorded.
 */
export async function recordRefund(
  tx: Tx,
  r: { orderId: string; stripeRefundId: string; amountCents: number; note?: string | null; actorId?: string | null; source: "admin" | "stripe" },
) {
  const order = await lockOrder(tx, r.orderId);
  const inserted = await tx
    .insert(orderRefunds)
    .values({ orderId: order.id, stripeRefundId: r.stripeRefundId, amountCents: r.amountCents, note: r.note, actorId: r.actorId ?? null })
    .onConflictDoNothing()
    .returning({ id: orderRefunds.id });
  if (inserted.length === 0) return false;

  const refunded = order.refundedCents + r.amountCents;
  const full = order.totalCents !== null && refunded >= order.totalCents;
  await tx
    .update(orders)
    .set({ refundedCents: refunded, refundedAt: new Date(), status: full ? "refunded" : order.status })
    .where(eq(orders.id, order.id));
  const dollars = (r.amountCents / 100).toFixed(2);
  await addEvent(tx, {
    orderId: order.id,
    type: "refund",
    message: `${full ? "Refunded in full" : "Partial refund"}: $${dollars}${r.source === "stripe" ? " (made in Stripe)" : ""}${r.note ? ` — ${r.note}` : ""}`,
    data: { stripeRefundId: r.stripeRefundId, amountCents: r.amountCents, totalRefundedCents: refunded },
    actorId: r.actorId,
  });
  if (order.email) await enqueueOrderEmail(tx, { orderId: order.id, kind: "refund", dedupeKey: r.stripeRefundId });
  return true;
}

export interface RefundInput {
  amountCents: number;
  note: string;
  /** Unopened bottles coming back to stock. Empty when nothing is returned. */
  restock: { orderItemId: string; quantity: number }[];
}

/**
 * Refund from the admin: check the amount, ask the provider, then record the refund and
 * any returned oil in one transaction. The provider call uses an idempotency key built
 * from the order and the amount already refunded, so a double-click cannot refund twice.
 */
export async function refundOrder(db: Db, gateway: PaymentGateway, orderId: string, input: RefundInput, actorId: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!order) throw new OrderError(404, "not_found", "Order not found");
  if (order.status !== "paid") {
    throw new OrderError(409, "not_refundable", order.status === "refunded" ? "This order is already fully refunded" : "Only a paid order can be refunded");
  }
  const remaining = (order.totalCents ?? 0) - order.refundedCents;
  if (input.amountCents > remaining) {
    throw new OrderError(400, "too_much", `At most $${(remaining / 100).toFixed(2)} can still be refunded`);
  }
  if (!order.stripePaymentIntentId && !order.stripeInvoiceId) {
    throw new OrderError(409, "no_payment", "This order has no payment on record to refund");
  }
  // Check the bottles before any money moves, so a bad restock never follows a real refund.
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  for (const line of input.restock) {
    const item = items.find((i) => i.id === line.orderItemId);
    if (!item) throw new OrderError(400, "bad_item", "That item is not on this order");
    if (line.quantity > item.quantity - item.restockedQuantity) {
      throw new OrderError(400, "too_many", `Only ${item.quantity - item.restockedQuantity} of "${item.description}" can still be restocked`);
    }
  }

  let refund: { id: string };
  try {
    refund = await gateway.refund({
      paymentIntentId: order.stripePaymentIntentId,
      invoiceId: order.stripeInvoiceId,
      amountCents: input.amountCents,
      orderId: order.id,
      idempotencyKey: `refund-${order.id}-${order.refundedCents}-${input.amountCents}`,
    });
  } catch (err) {
    throw new OrderError(502, "refund_failed", `Stripe did not accept the refund: ${(err as Error).message}`);
  }

  return db.transaction(async (tx) => {
    await recordRefund(tx, { orderId, stripeRefundId: refund.id, amountCents: input.amountCents, note: input.note, actorId, source: "admin" });
    // Checked above; a concurrent restock could still make this throw, which rolls the
    // transaction back. The refund itself is then recorded by its webhook echo.
    const returned = await returnOilForOrder(tx, orderId, input.restock, actorId, `Returned with refund ${refund.id}`);
    await restockDevices(tx, orderId);
    if (returned.length > 0) {
      const ml = returned.reduce((sum, r) => sum + r.ml, 0);
      await addEvent(tx, {
        orderId,
        type: "refund",
        message: `Returned ${input.restock.reduce((n, l) => n + l.quantity, 0)} bottle(s) to stock (${Math.round(ml * 10) / 10} mL)`,
        data: { restock: input.restock },
        actorId,
      });
    }
    const [updated] = await tx.select().from(orders).where(eq(orders.id, orderId));
    return { order: updated!, refundId: refund.id };
  });
}
