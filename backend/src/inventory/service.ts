import { asc, eq, inArray, sql } from "drizzle-orm";
import type { Db, Tx } from "../db/client.js";
import { oilMovements, oilPools, orderItems, settings, subscriptions } from "../db/schema.js";
import { commitDeviceSale, releaseDevices } from "./devices.js";
import { fromTenths, toTenths } from "./maths.js";

export const DEFAULT_FILL_LOSS_PCT = 2;

export class InsufficientOilError extends Error {
  constructor(public readonly poolId: string, public readonly neededMl: number, public readonly availableMl: number) {
    super(`Not enough oil in pool ${poolId}: need ${neededMl} mL, ${availableMl} mL available`);
  }
}

export async function getFillLossPct(db: Db | Tx): Promise<number> {
  const [row] = await db.select().from(settings).where(eq(settings.key, "fill_loss_pct"));
  const value = Number(row?.value);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_FILL_LOSS_PCT;
}

/** Sum the oil each pool owes for a set of order lines. */
function totalsByPool(lines: { poolId: string; mlConsumed: number }[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const line of lines) totals.set(line.poolId, (totals.get(line.poolId) ?? 0) + toTenths(line.mlConsumed));
  return totals;
}

/**
 * Lock pools in a stable order so two concurrent checkouts cannot deadlock.
 * Call this before inserting any row that references a pool: such an insert takes
 * a shared lock on the pool, and two transactions upgrading that lock would deadlock.
 */
export async function lockPools(tx: Tx, poolIds: string[]) {
  return tx.select().from(oilPools).where(inArray(oilPools.id, poolIds)).orderBy(asc(oilPools.id)).for("update");
}

async function applyMovement(
  tx: Tx,
  m: {
    poolId: string;
    reason: (typeof oilMovements.$inferInsert)["reason"];
    deltaTenths?: number;
    reservedDeltaTenths?: number;
    orderId?: string;
    subscriptionId?: string;
    note?: string;
    actorId?: string;
  },
) {
  const deltaMl = fromTenths(m.deltaTenths ?? 0);
  const reservedDeltaMl = fromTenths(m.reservedDeltaTenths ?? 0);
  await tx.insert(oilMovements).values({
    poolId: m.poolId,
    reason: m.reason,
    deltaMl,
    reservedDeltaMl,
    orderId: m.orderId,
    subscriptionId: m.subscriptionId,
    note: m.note,
    actorId: m.actorId,
  });
  await tx
    .update(oilPools)
    .set({
      onHandMl: sql`${oilPools.onHandMl} + ${deltaMl}`,
      reservedMl: sql`greatest(${oilPools.reservedMl} + ${reservedDeltaMl}, 0)`,
      updatedAt: new Date(),
    })
    .where(eq(oilPools.id, m.poolId));
}

/** Hold oil for an unpaid checkout. Throws InsufficientOilError if any pool is short. */
export async function reserveForOrder(tx: Tx, orderId: string, lines: { poolId: string; mlConsumed: number }[]) {
  const totals = totalsByPool(lines);
  const pools = await lockPools(tx, [...totals.keys()]);
  for (const pool of pools) {
    const needed = totals.get(pool.id)!;
    const available = toTenths(pool.onHandMl) - toTenths(pool.reservedMl);
    if (needed > available) throw new InsufficientOilError(pool.id, fromTenths(needed), fromTenths(Math.max(available, 0)));
  }
  for (const [poolId, tenths] of totals) {
    await applyMovement(tx, { poolId, reason: "reservation", reservedDeltaTenths: tenths, orderId });
  }
}

async function orderLines(tx: Tx, orderId: string) {
  return tx
    .select({ poolId: orderItems.poolId, mlConsumed: orderItems.mlConsumed })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));
}

/** Give back oil held for a checkout that was abandoned or failed. */
export async function releaseReservation(tx: Tx, orderId: string) {
  const totals = totalsByPool(await orderLines(tx, orderId));
  if (totals.size > 0) {
    await lockPools(tx, [...totals.keys()]);
    for (const [poolId, tenths] of totals) {
      await applyMovement(tx, { poolId, reason: "release", reservedDeltaTenths: -tenths, orderId });
    }
  }
  await releaseDevices(tx, orderId);
}

/**
 * Record a paid sale. `hadReservation` is false when payment arrives for an order
 * whose hold was already released; the oil is still deducted, because it was sold.
 */
export async function commitSale(tx: Tx, orderId: string, hadReservation: boolean) {
  const totals = totalsByPool(await orderLines(tx, orderId));
  if (totals.size > 0) {
    await lockPools(tx, [...totals.keys()]);
    for (const [poolId, tenths] of totals) {
      await applyMovement(tx, {
        poolId,
        reason: "sale",
        deltaTenths: -tenths,
        reservedDeltaTenths: hadReservation ? -tenths : 0,
        orderId,
      });
    }
  }
  await commitDeviceSale(tx, orderId, hadReservation);
}

/** Manual stock change from the admin: receiving oil, or correcting a count. */
export async function adjustPool(
  db: Db,
  input: { poolId: string; deltaMl: number; reason: "receive" | "adjustment"; note: string; actorId: string },
) {
  return db.transaction(async (tx) => {
    const [pool] = await lockPools(tx, [input.poolId]);
    if (!pool) return null;
    await applyMovement(tx, {
      poolId: pool.id,
      reason: input.reason,
      deltaTenths: toTenths(input.deltaMl),
      note: input.note,
      actorId: input.actorId,
    });
    const [updated] = await tx.select().from(oilPools).where(eq(oilPools.id, pool.id));
    return updated!;
  });
}

/* ---------- Subscription holds ---------- */

async function changeHold(
  tx: Tx,
  sub: { id: string; poolId: string },
  m: { reason: "reservation" | "release" | "sale"; deltaTenths?: number; reservedDeltaTenths: number; orderId?: string; note?: string },
) {
  await applyMovement(tx, { poolId: sub.poolId, subscriptionId: sub.id, ...m });
  await tx
    .update(subscriptions)
    .set({ heldMl: sql`greatest(${subscriptions.heldMl} + ${fromTenths(m.reservedDeltaTenths)}, 0)` })
    .where(eq(subscriptions.id, sub.id));
}

/**
 * Hold oil for a subscription. With `force` false this is the oversubscription guard:
 * it throws InsufficientOilError unless the pool can cover `ml`. With `force` true the
 * hold is taken regardless, because an existing subscriber's next shipment is a real
 * commitment; the pool then shows negative available, which is the reorder signal.
 * The caller must already hold the pool lock (see lockPools).
 */
export async function reserveForSubscription(tx: Tx, sub: { id: string; poolId: string }, ml: number, force: boolean) {
  const needed = toTenths(ml);
  if (needed <= 0) return;
  if (!force) {
    const [pool] = await tx.select().from(oilPools).where(eq(oilPools.id, sub.poolId));
    const available = pool ? toTenths(pool.onHandMl) - toTenths(pool.reservedMl) : 0;
    if (needed > available) throw new InsufficientOilError(sub.poolId, ml, fromTenths(Math.max(available, 0)));
  }
  await changeHold(tx, sub, { reason: "reservation", reservedDeltaTenths: needed });
}

/** Return whatever a subscription still holds to the pool. */
export async function releaseSubscriptionHold(tx: Tx, sub: { id: string; poolId: string; heldMl: number }, note?: string) {
  const held = toTenths(sub.heldMl);
  if (held <= 0) return;
  await changeHold(tx, sub, { reason: "release", reservedDeltaTenths: -held, note });
}

/** A paid shipment: the oil leaves the pool, drawn from the subscription's hold as far as it reaches. */
export async function commitSubscriptionShipment(
  tx: Tx,
  sub: { id: string; poolId: string; heldMl: number; mlPerShipment: number },
  orderId: string,
) {
  const shipped = toTenths(sub.mlPerShipment);
  const fromHold = Math.min(shipped, toTenths(sub.heldMl));
  await changeHold(tx, sub, { reason: "sale", deltaTenths: -shipped, reservedDeltaTenths: -fromHold, orderId });
}

/* ---------- Returns ---------- */

/**
 * Put the oil from returned, unopened bottles back on hand. Each line's oil per bottle is
 * its mlConsumed divided by its quantity, which is exact in tenths because mlConsumed was
 * built as perUnit × quantity. The caller must hold the order row lock.
 * Throws RestockError when a line would be restocked past what it sold.
 */
export class RestockError extends Error {}

export async function returnOilForOrder(
  tx: Tx,
  orderId: string,
  lines: { orderItemId: string; quantity: number }[],
  actorId: string | undefined,
  note: string,
) {
  const wanted = lines.filter((l) => l.quantity > 0);
  if (wanted.length === 0) return [];
  const items = await tx
    .select()
    .from(orderItems)
    .where(inArray(orderItems.id, wanted.map((l) => l.orderItemId)));
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const l of wanted) {
    const item = byId.get(l.orderItemId);
    if (!item || item.orderId !== orderId) throw new RestockError("That item is not on this order");
    if (item.restockedQuantity + l.quantity > item.quantity) {
      throw new RestockError(`Only ${item.quantity - item.restockedQuantity} of "${item.description}" can still be restocked`);
    }
  }
  await lockPools(tx, [...new Set(items.map((i) => i.poolId))]);
  const returned: { poolId: string; ml: number }[] = [];
  for (const l of wanted) {
    const item = byId.get(l.orderItemId)!;
    const tenths = (toTenths(item.mlConsumed) / item.quantity) * l.quantity;
    await applyMovement(tx, { poolId: item.poolId, reason: "return", deltaTenths: tenths, orderId, note, actorId });
    await tx
      .update(orderItems)
      .set({ restockedQuantity: sql`${orderItems.restockedQuantity} + ${l.quantity}` })
      .where(eq(orderItems.id, item.id));
    returned.push({ poolId: item.poolId, ml: fromTenths(tenths) });
  }
  return returned;
}
