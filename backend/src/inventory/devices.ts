import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Db, Tx } from "../db/client.js";
import { deviceMovements, devices, orderDevices, orders } from "../db/schema.js";

export class InsufficientDevicesError extends Error {
  constructor(public readonly deviceId: string, public readonly needed: number, public readonly available: number) {
    super(`Not enough units of device ${deviceId}: need ${needed}, ${available} available`);
  }
}

/** Lock devices in id order. Call before inserting rows that reference a device. */
export async function lockDevices(tx: Tx, deviceIds: string[]) {
  if (deviceIds.length === 0) return [];
  return tx.select().from(devices).where(inArray(devices.id, deviceIds)).orderBy(asc(devices.id)).for("update");
}

function totalsByDevice(lines: { deviceId: string; quantity: number }[]) {
  const totals = new Map<string, number>();
  for (const line of lines) totals.set(line.deviceId, (totals.get(line.deviceId) ?? 0) + line.quantity);
  return totals;
}

async function apply(
  tx: Tx,
  m: {
    deviceId: string;
    reason: (typeof deviceMovements.$inferInsert)["reason"];
    delta?: number;
    reservedDelta?: number;
    orderId?: string;
    note?: string;
    actorId?: string;
  },
) {
  const delta = m.delta ?? 0;
  const reservedDelta = m.reservedDelta ?? 0;
  await tx.insert(deviceMovements).values({
    deviceId: m.deviceId,
    reason: m.reason,
    delta,
    reservedDelta,
    orderId: m.orderId,
    note: m.note,
    actorId: m.actorId,
  });
  await tx
    .update(devices)
    .set({
      onHand: sql`${devices.onHand} + ${delta}`,
      reserved: sql`greatest(${devices.reserved} + ${reservedDelta}, 0)`,
      updatedAt: new Date(),
    })
    .where(eq(devices.id, m.deviceId));
}

async function linesFor(tx: Tx, orderId: string) {
  return tx
    .select({ deviceId: orderDevices.deviceId, quantity: orderDevices.quantity, id: orderDevices.id, restockedQuantity: orderDevices.restockedQuantity })
    .from(orderDevices)
    .where(eq(orderDevices.orderId, orderId));
}

/** Hold units for an unpaid checkout. */
export async function reserveDevices(tx: Tx, orderId: string, lines: { deviceId: string; quantity: number }[]) {
  const totals = totalsByDevice(lines);
  if (totals.size === 0) return;
  const rows = await lockDevices(tx, [...totals.keys()]);
  for (const row of rows) {
    const needed = totals.get(row.id)!;
    const available = row.onHand - row.reserved;
    if (needed > available) throw new InsufficientDevicesError(row.id, needed, Math.max(available, 0));
  }
  for (const [deviceId, quantity] of totals) {
    await apply(tx, { deviceId, reason: "reservation", reservedDelta: quantity, orderId });
  }
}

/** Give back units held for a checkout that was abandoned. */
export async function releaseDevices(tx: Tx, orderId: string) {
  const totals = totalsByDevice(await linesFor(tx, orderId));
  if (totals.size === 0) return;
  await lockDevices(tx, [...totals.keys()]);
  for (const [deviceId, quantity] of totals) {
    await apply(tx, { deviceId, reason: "release", reservedDelta: -quantity, orderId });
  }
}

/** A paid order takes the units off the shelf. */
export async function commitDeviceSale(tx: Tx, orderId: string, hadReservation: boolean) {
  const totals = totalsByDevice(await linesFor(tx, orderId));
  if (totals.size === 0) return;
  await lockDevices(tx, [...totals.keys()]);
  for (const [deviceId, quantity] of totals) {
    await apply(tx, {
      deviceId,
      reason: "sale",
      delta: -quantity,
      reservedDelta: hadReservation ? -quantity : 0,
      orderId,
    });
  }
}

/** A full refund puts every diffuser from the order back. Partial refunds leave them sold. */
export async function restockDevices(tx: Tx, orderId: string) {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId));
  if (!order || order.totalCents === null || order.refundedCents < order.totalCents) return;
  const lines = await linesFor(tx, orderId);
  const pending = lines.filter((line) => line.restockedQuantity < line.quantity);
  if (pending.length === 0) return;
  const [sold] = await tx
    .select({ id: deviceMovements.id })
    .from(deviceMovements)
    .where(and(eq(deviceMovements.orderId, orderId), eq(deviceMovements.reason, "sale")))
    .limit(1);
  if (!sold) return;
  await lockDevices(tx, [...new Set(pending.map((line) => line.deviceId))]);
  for (const line of pending) {
    const quantity = line.quantity - line.restockedQuantity;
    await apply(tx, { deviceId: line.deviceId, reason: "return", delta: quantity, orderId, note: "Refunded order" });
    await tx.update(orderDevices).set({ restockedQuantity: line.quantity }).where(eq(orderDevices.id, line.id));
  }
}

/** Receiving a delivery, or correcting a count. */
export async function adjustDevice(
  db: Db,
  input: { deviceId: string; delta: number; reason: "receive" | "adjustment"; note: string; actorId: string },
) {
  return db.transaction(async (tx) => {
    const [device] = await lockDevices(tx, [input.deviceId]);
    if (!device) return null;
    if (device.onHand + input.delta < device.reserved) return "short" as const;
    await apply(tx, {
      deviceId: device.id,
      reason: input.reason,
      delta: input.delta,
      note: input.note,
      actorId: input.actorId,
    });
    const [updated] = await tx.select().from(devices).where(eq(devices.id, device.id));
    return updated!;
  });
}

export async function deviceRows(db: Db) {
  const rows = await db.select().from(devices).orderBy(asc(devices.name));
  return rows.map((device) => ({
    deviceId: device.id,
    slug: device.slug,
    name: device.name,
    priceCents: device.priceCents,
    onHand: device.onHand,
    reserved: device.reserved,
    available: device.onHand - device.reserved,
  }));
}
