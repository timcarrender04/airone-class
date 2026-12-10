import { and, eq, isNull } from "drizzle-orm";
import { savedShipping } from "../account/shipping.js";
import { fragranceLabel } from "../catalog/routes.js";
import type { PaymentGateway } from "../checkout/gateway.js";
import { CHECKOUT_HOLD_MINUTES } from "../checkout/routes.js";
import type { Db, Tx } from "../db/client.js";
import { orderItems, orders, subscriptions, user, variants } from "../db/schema.js";
import { enqueueOrderEmail } from "../email/orders.js";
import type { Env } from "../env.js";
import { fromTenths, mlForLine, toTenths } from "../inventory/maths.js";
import {
  commitSubscriptionShipment,
  getFillLossPct,
  InsufficientOilError,
  lockPools,
  releaseSubscriptionHold,
  reserveForSubscription,
} from "../inventory/service.js";
import { lookupKeyFor, subscriptionPriceCents, type CadenceDays } from "./pricing.js";

const DAY_MS = 86_400_000;

export class SubscriptionError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
  }
}

/**
 * Begin a subscription. The oversubscription guard lives here: the pool must cover
 * the first shipment and the next one, or the sign-up is refused before any payment.
 */
export async function startSubscription(
  db: Db,
  gateway: PaymentGateway,
  env: Env,
  account: { id: string; email: string; name: string; stripeCustomerId: string | null },
  input: { variantId: string; cadenceDays: CadenceDays; quantity: number },
) {
  const variant = await db.query.variants.findFirst({
    where: eq(variants.id, input.variantId),
    with: { fragrance: { with: { collection: true, pool: true } } },
  });
  const pool = variant?.fragrance.pool;
  if (!variant || !variant.active || variant.fragrance.status !== "active" || !pool) {
    throw new SubscriptionError(404, "not_available", "That item is not available");
  }

  const mlPerShipment = mlForLine(variant.volumeMl, input.quantity, await getFillLossPct(db));
  const description = `${fragranceLabel(variant.fragrance.collection.name, variant.fragrance.number)} · ${variant.sizeLabel}`;

  let customerId = account.stripeCustomerId;
  if (!customerId) {
    customerId = await gateway.ensureCustomer({ userId: account.id, email: account.email, name: account.name });
    await db.update(user).set({ stripeCustomerId: customerId }).where(eq(user.id, account.id));
  }

  let sub: typeof subscriptions.$inferSelect;
  try {
    sub = await db.transaction(async (tx) => {
      await lockPools(tx, [pool.id]);
      const [created] = await tx
        .insert(subscriptions)
        .values({
          userId: account.id,
          variantId: variant.id,
          poolId: pool.id,
          description,
          quantity: input.quantity,
          cadenceDays: input.cadenceDays,
          unitPriceCents: subscriptionPriceCents(variant.priceCents),
          mlPerShipment,
        })
        .returning();
      await reserveForSubscription(tx, created!, fromTenths(toTenths(mlPerShipment) * 2), false);
      return created!;
    });
  } catch (err) {
    if (err instanceof InsufficientOilError) {
      throw new SubscriptionError(409, "subscription_full", "This fragrance is fully subscribed in that size right now");
    }
    throw err;
  }

  try {
    const session = await gateway.createSubscriptionCheckout({
      subscriptionId: sub.id,
      customerId,
      priceLookupKey: lookupKeyFor(variant.fragrance.slug, variant.sizeLabel, input.cadenceDays),
      quantity: input.quantity,
      shipping: (await savedShipping(db, account.id)) ?? undefined,
      successUrl: `${env.STOREFRONT_URL}/account?started=${sub.id}`,
      cancelUrl: `${env.STOREFRONT_URL}/fragrances/${variant.fragrance.slug}`,
      expiresAt: new Date(Date.now() + CHECKOUT_HOLD_MINUTES * 60_000),
    });
    await db.update(subscriptions).set({ stripeSessionId: session.id }).where(eq(subscriptions.id, sub.id));
    return { subscriptionId: sub.id, url: session.url };
  } catch (err) {
    await db.transaction((tx) => endSubscription(tx, sub.id, "Checkout could not be started"));
    throw new SubscriptionError(502, "checkout_failed", "Could not start checkout. Nothing was charged.");
  }
}

async function lockSubscription(tx: Tx, id: string) {
  const [sub] = await tx.select().from(subscriptions).where(eq(subscriptions.id, id)).for("update");
  return sub;
}

/** Stop a subscription and return its held oil to the pool. Safe to call twice. */
export async function endSubscription(tx: Tx, id: string, note?: string) {
  const sub = await lockSubscription(tx, id);
  if (!sub) return "unknown_subscription" as const;
  await lockPools(tx, [sub.poolId]);
  await releaseSubscriptionHold(tx, sub, note);
  if (sub.status !== "cancelled") {
    await tx.update(subscriptions).set({ status: "cancelled", cancelledAt: new Date() }).where(eq(subscriptions.id, id));
  }
  return "ended" as const;
}

/** A checkout that was never paid: only an unpaid subscription is ended. */
export async function abandonSubscriptionCheckout(tx: Tx, id: string) {
  const sub = await lockSubscription(tx, id);
  if (!sub) return "unknown_subscription" as const;
  if (sub.status !== "incomplete") return "ignored" as const;
  return endSubscription(tx, id, "Checkout expired");
}

/**
 * A paid subscription invoice: create the order, take the oil out of the pool, and
 * hold the next shipment. This is the only place a subscription ships anything.
 */
export async function recordShipment(
  tx: Tx,
  input: {
    subscriptionId: string;
    stripeSubscriptionId: string | null;
    stripeInvoiceId: string;
    amountPaidCents: number;
    nextShipmentAt: Date | null;
    email: string | null;
    customerName: string | null;
    shippingAddress: unknown;
  },
) {
  const sub = await lockSubscription(tx, input.subscriptionId);
  if (!sub) return "unknown_subscription" as const;
  const [already] = await tx.select({ id: orders.id }).from(orders).where(eq(orders.stripeInvoiceId, input.stripeInvoiceId));
  if (already) return "already_recorded" as const;

  await lockPools(tx, [sub.poolId]);
  const [order] = await tx
    .insert(orders)
    .values({
      status: "paid",
      paidAt: new Date(),
      email: input.email,
      customerName: sub.shippingName ?? input.customerName,
      shippingAddress: sub.shippingAddress ?? input.shippingAddress,
      subtotalCents: sub.unitPriceCents * sub.quantity,
      totalCents: input.amountPaidCents,
      subscriptionId: sub.id,
      userId: sub.userId,
      stripeInvoiceId: input.stripeInvoiceId,
    })
    .returning({ id: orders.id });
  await tx.insert(orderItems).values({
    orderId: order!.id,
    variantId: sub.variantId,
    poolId: sub.poolId,
    description: sub.description,
    quantity: sub.quantity,
    unitPriceCents: sub.unitPriceCents,
    mlConsumed: sub.mlPerShipment,
  });
  await commitSubscriptionShipment(tx, sub, order!.id);
  if (input.email) await enqueueOrderEmail(tx, { orderId: order!.id, kind: "confirmation", dedupeKey: "paid" });

  // Keep exactly one future shipment held, unless the customer is leaving at period end.
  const heldAfter = Math.max(toTenths(sub.heldMl) - toTenths(sub.mlPerShipment), 0);
  const remaining = { ...sub, heldMl: fromTenths(heldAfter) };
  if (sub.cancelAtPeriodEnd) {
    await releaseSubscriptionHold(tx, remaining, "Cancelling at period end");
  } else {
    const shortfall = toTenths(sub.mlPerShipment) - heldAfter;
    if (shortfall > 0) await reserveForSubscription(tx, sub, fromTenths(shortfall), true);
    else if (shortfall < 0) {
      await releaseSubscriptionHold(tx, { ...remaining, heldMl: fromTenths(-shortfall) }, "Excess hold returned");
    }
  }

  await tx
    .update(subscriptions)
    .set({
      status: "active",
      cancelledAt: null,
      stripeSubscriptionId: input.stripeSubscriptionId ?? sub.stripeSubscriptionId,
      nextShipmentAt: input.nextShipmentAt ?? new Date(Date.now() + sub.cadenceDays * DAY_MS),
      skippedShipmentAt: null,
    })
    .where(eq(subscriptions.id, sub.id));
  return "shipped" as const;
}

/**
 * Checkout finished: remember where to ship. The first paid invoice can arrive
 * before this event, so any order already created without an address is filled in.
 */
export async function saveShippingDetails(tx: Tx, id: string, shipping: { name: string | null; address: unknown }) {
  const sub = await lockSubscription(tx, id);
  if (!sub) return "unknown_subscription" as const;
  if (!shipping.address) return "ignored" as const;
  await tx.update(subscriptions).set({ shippingName: shipping.name, shippingAddress: shipping.address }).where(eq(subscriptions.id, id));
  await tx
    .update(orders)
    .set({ shippingAddress: shipping.address, customerName: shipping.name ?? undefined })
    .where(and(eq(orders.subscriptionId, id), isNull(orders.shippingAddress)));
  return "shipping_saved" as const;
}

export async function markPastDue(tx: Tx, id: string) {
  const sub = await lockSubscription(tx, id);
  if (!sub) return "unknown_subscription" as const;
  if (sub.status !== "active") return "ignored" as const;
  await tx.update(subscriptions).set({ status: "past_due" }).where(eq(subscriptions.id, id));
  return "past_due" as const;
}

/**
 * Who is acting: the customer (only their own subscriptions) or staff (any subscription).
 * Pass `{ staff: true }` from admin routes only.
 */
export type Actor = { userId: string } | { staff: true };

async function ownSubscription(db: Db, actor: Actor, id: string) {
  const where = "userId" in actor ? and(eq(subscriptions.id, id), eq(subscriptions.userId, actor.userId)) : eq(subscriptions.id, id);
  const [sub] = await db.select().from(subscriptions).where(where);
  if (!sub) throw new SubscriptionError(404, "not_found", "Subscription not found");
  return sub;
}

const byWhom = (actor: Actor) => ("userId" in actor ? "customer" : "staff");

/** Skip the next shipment: no charge, nothing ships, and it resumes one cadence later. */
export async function skipNextShipment(db: Db, gateway: PaymentGateway, actor: Actor, id: string) {
  const sub = await ownSubscription(db, actor, id);
  if (sub.status !== "active" || !sub.stripeSubscriptionId || !sub.nextShipmentAt) {
    throw new SubscriptionError(409, "not_active", "Only an active subscription can skip a shipment");
  }
  if (sub.cancelAtPeriodEnd) throw new SubscriptionError(409, "cancelling", "This subscription is already ending");
  if (sub.pausedAt) throw new SubscriptionError(409, "paused", "This subscription is paused");
  if (sub.skippedShipmentAt) {
    throw new SubscriptionError(409, "already_skipped", "The next shipment is already skipped");
  }
  const skipped = sub.nextShipmentAt;
  const resumesAt = new Date(skipped.getTime() + sub.cadenceDays * DAY_MS);
  await gateway.deferNextCharge(sub.stripeSubscriptionId, resumesAt);
  const [updated] = await db
    .update(subscriptions)
    .set({ nextShipmentAt: resumesAt, skippedShipmentAt: skipped })
    .where(eq(subscriptions.id, sub.id))
    .returning();
  return updated!;
}

/** Cancel: no further shipments. The held oil goes back to the pool straight away. */
export async function cancelSubscription(db: Db, gateway: PaymentGateway, actor: Actor, id: string) {
  const sub = await ownSubscription(db, actor, id);
  if (sub.status === "cancelled") return sub;
  if (sub.status === "incomplete" || !sub.stripeSubscriptionId) {
    await db.transaction((tx) => endSubscription(tx, sub.id, "Cancelled before first payment"));
  } else {
    await gateway.cancelAtPeriodEnd(sub.stripeSubscriptionId);
    await db.transaction(async (tx) => {
      const locked = await lockSubscription(tx, sub.id);
      if (!locked) return;
      await lockPools(tx, [locked.poolId]);
      await releaseSubscriptionHold(tx, locked, `Cancelled by ${byWhom(actor)}`);
      await tx.update(subscriptions).set({ cancelAtPeriodEnd: true }).where(eq(subscriptions.id, sub.id));
    });
  }
  return ownSubscription(db, actor, id);
}

/**
 * Pause billing with no end date. Nothing is charged or shipped while paused, and the
 * next shipment's oil stays held so the subscriber can resume without being refused.
 */
export async function pauseSubscription(db: Db, gateway: PaymentGateway, actor: Actor, id: string) {
  const sub = await ownSubscription(db, actor, id);
  if (sub.status !== "active" || !sub.stripeSubscriptionId) {
    throw new SubscriptionError(409, "not_active", "Only an active subscription can be paused");
  }
  if (sub.cancelAtPeriodEnd) throw new SubscriptionError(409, "cancelling", "This subscription is already ending");
  if (sub.pausedAt) throw new SubscriptionError(409, "already_paused", "This subscription is already paused");
  await gateway.pauseBilling(sub.stripeSubscriptionId);
  const [updated] = await db.update(subscriptions).set({ pausedAt: new Date() }).where(eq(subscriptions.id, sub.id)).returning();
  return updated!;
}

export async function resumeSubscription(db: Db, gateway: PaymentGateway, actor: Actor, id: string) {
  const sub = await ownSubscription(db, actor, id);
  if (!sub.pausedAt || !sub.stripeSubscriptionId) throw new SubscriptionError(409, "not_paused", "This subscription is not paused");
  const { nextChargeAt } = await gateway.resumeBilling(sub.stripeSubscriptionId);
  const [updated] = await db
    .update(subscriptions)
    .set({ pausedAt: null, nextShipmentAt: nextChargeAt ?? sub.nextShipmentAt })
    .where(eq(subscriptions.id, sub.id))
    .returning();
  return updated!;
}

export interface ShippingAddress {
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: "US";
}

/**
 * Change where future shipments go. Orders already created keep the address they had;
 * an unshipped order can be corrected on the order itself.
 */
export async function updateShippingAddress(db: Db, actor: Actor, id: string, input: { name: string; address: ShippingAddress }) {
  const sub = await ownSubscription(db, actor, id);
  if (sub.status === "cancelled") throw new SubscriptionError(409, "cancelled", "This subscription has ended");
  const [updated] = await db
    .update(subscriptions)
    .set({ shippingName: input.name, shippingAddress: { ...input.address, line2: input.address.line2 ?? null } })
    .where(eq(subscriptions.id, sub.id))
    .returning();
  return updated!;
}

type SubscriptionSnapshot = {
  variantId: string;
  poolId: string;
  description: string;
  cadenceDays: number;
  unitPriceCents: number;
  mlPerShipment: number;
  heldMl: number;
};

/** How many shipments the current hold covers: two before the first bottle, one after. */
function shipmentsHeld(sub: { heldMl: number; mlPerShipment: number }) {
  const unit = toTenths(sub.mlPerShipment);
  const held = toTenths(sub.heldMl);
  if (unit <= 0 || held <= 0) return 1;
  return Math.min(2, Math.max(1, Math.round(held / unit)));
}

/** Put the previous fragrance and hold back after the payment provider refuses the price change. */
async function restoreSubscription(db: Db, id: string, previous: SubscriptionSnapshot) {
  await db.transaction(async (tx) => {
    const locked = await lockSubscription(tx, id);
    if (!locked) return;
    await lockPools(tx, [...new Set([locked.poolId, previous.poolId])]);
    await releaseSubscriptionHold(tx, locked, "Price change failed");
    await tx
      .update(subscriptions)
      .set({
        variantId: previous.variantId,
        poolId: previous.poolId,
        description: previous.description,
        cadenceDays: previous.cadenceDays,
        unitPriceCents: previous.unitPriceCents,
        mlPerShipment: previous.mlPerShipment,
      })
      .where(eq(subscriptions.id, id));
    if (toTenths(previous.heldMl) > 0) {
      await reserveForSubscription(tx, { id, poolId: previous.poolId }, previous.heldMl, true);
    }
  });
}

/**
 * Change the fragrance, the size, or how often it ships. The new fragrance must
 * have two shipments free. The hold moves with the subscription. If the payment
 * provider rejects the new price, the hold goes back where it was.
 */
export async function changeSubscription(
  db: Db,
  gateway: PaymentGateway,
  actor: Actor,
  id: string,
  input: { variantId: string; cadenceDays: CadenceDays },
) {
  const sub = await ownSubscription(db, actor, id);
  if (sub.status !== "active" || !sub.stripeSubscriptionId) {
    throw new SubscriptionError(409, "not_active", "Only an active subscription can be changed");
  }
  if (sub.cancelAtPeriodEnd) throw new SubscriptionError(409, "cancelling", "This subscription is already ending");
  if (sub.pausedAt) throw new SubscriptionError(409, "paused", "This subscription is paused");

  const variant = await db.query.variants.findFirst({
    where: eq(variants.id, input.variantId),
    with: { fragrance: { with: { collection: true, pool: true } } },
  });
  const pool = variant?.fragrance.pool;
  if (!variant || !variant.active || variant.fragrance.status !== "active" || !pool) {
    throw new SubscriptionError(404, "not_available", "That item is not available");
  }

  const sameVariant = variant.id === sub.variantId;
  if (sameVariant && input.cadenceDays === sub.cadenceDays) {
    throw new SubscriptionError(409, "no_change", "That is already this subscription");
  }

  const mlPerShipment = mlForLine(variant.volumeMl, sub.quantity, await getFillLossPct(db));
  const description = `${fragranceLabel(variant.fragrance.collection.name, variant.fragrance.number)} · ${variant.sizeLabel}`;
  const unitPriceCents = subscriptionPriceCents(variant.priceCents);
  const previous: SubscriptionSnapshot = {
    variantId: sub.variantId,
    poolId: sub.poolId,
    description: sub.description,
    cadenceDays: sub.cadenceDays,
    unitPriceCents: sub.unitPriceCents,
    mlPerShipment: sub.mlPerShipment,
    heldMl: sub.heldMl,
  };

  if (!sameVariant) {
    try {
      await db.transaction(async (tx) => {
        const locked = await lockSubscription(tx, sub.id);
        if (!locked || locked.status !== "active" || locked.pausedAt || locked.cancelAtPeriodEnd) {
          throw new SubscriptionError(409, "not_active", "Only an active subscription can be changed");
        }
        previous.heldMl = locked.heldMl;
        previous.mlPerShipment = locked.mlPerShipment;
        const pools = await lockPools(tx, [...new Set([locked.poolId, pool.id])]);
        const target = pools.find((p) => p.id === pool.id);
        const samePool = locked.poolId === pool.id;
        const available =
          toTenths(target?.onHandMl ?? 0) - toTenths(target?.reservedMl ?? 0) + (samePool ? toTenths(locked.heldMl) : 0);
        if (toTenths(mlPerShipment) * 2 > available) {
          throw new SubscriptionError(409, "subscription_full", "This fragrance is fully subscribed in that size right now");
        }
        const holdMl = fromTenths(toTenths(mlPerShipment) * shipmentsHeld(locked));
        await releaseSubscriptionHold(tx, locked, "Subscription changed");
        await tx
          .update(subscriptions)
          .set({
            variantId: variant.id,
            poolId: pool.id,
            description,
            cadenceDays: input.cadenceDays,
            unitPriceCents,
            mlPerShipment,
          })
          .where(eq(subscriptions.id, locked.id));
        await reserveForSubscription(tx, { id: locked.id, poolId: pool.id }, holdMl, false);
      });
    } catch (err) {
      if (err instanceof InsufficientOilError) {
        throw new SubscriptionError(409, "subscription_full", "This fragrance is fully subscribed in that size right now");
      }
      throw err;
    }
  } else {
    await db.update(subscriptions).set({ cadenceDays: input.cadenceDays }).where(eq(subscriptions.id, sub.id));
  }

  try {
    await gateway.changeSubscriptionPrice(
      sub.stripeSubscriptionId,
      lookupKeyFor(variant.fragrance.slug, variant.sizeLabel, input.cadenceDays),
    );
  } catch {
    await restoreSubscription(db, sub.id, previous);
    throw new SubscriptionError(502, "price_change_failed", "The subscription could not be changed.");
  }

  return ownSubscription(db, actor, id);
}
