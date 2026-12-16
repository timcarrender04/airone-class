import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireOwner } from "../auth/auth.js";
import { fragranceLabel } from "../catalog/routes.js";
import type { Db } from "../db/client.js";
import { oilMovements, oilPools, subscriptions, user, variants } from "../db/schema.js";
import { adjustDevice, deviceRows } from "../inventory/devices.js";
import { availableMl, mlPerUnit, reorderPlan, SALES_WINDOW_DAYS, sellableUnits } from "../inventory/maths.js";
import { adjustPool, getFillLossPct } from "../inventory/service.js";
import { badRequest, isUuid } from "./shared.js";

const adjustBody = z.object({
  deltaMl: z.number().refine((n) => n !== 0 && Number.isFinite(n) && Math.round(n * 10) === n * 10, {
    message: "deltaMl must be a non-zero amount with at most one decimal place",
  }),
  reason: z.enum(["receive", "adjustment"]),
  note: z.string().trim().min(3, "A note explaining the change is required"),
});

const deviceBody = z.object({
  delta: z.number().int().refine((n) => n !== 0, { message: "delta must be a non-zero whole number of units" }),
  reason: z.enum(["receive", "adjustment"]),
  note: z.string().trim().min(3, "A note explaining the change is required"),
});

const settingsBody = z
  .object({
    leadTimeDays: z.number().int().min(1).max(365),
    safetyDays: z.number().int().min(0).max(180),
  })
  .partial()
  .refine((b) => b.leadTimeDays !== undefined || b.safetyDays !== undefined, { message: "Nothing to change" });

/** Every pool with stock figures, sellable bottles per size and its reorder plan. */
export async function inventoryRows(db: Db) {
  const since = new Date(Date.now() - SALES_WINDOW_DAYS * 86_400_000);
  const [heldRows, soldRows, pools, fillLossPct] = await Promise.all([
    db
      .select({ poolId: subscriptions.poolId, held: sql<number>`coalesce(sum(${subscriptions.heldMl}), 0)::float8` })
      .from(subscriptions)
      .groupBy(subscriptions.poolId),
    db
      .select({ poolId: oilMovements.poolId, sold: sql<number>`coalesce(sum(-${oilMovements.deltaMl}), 0)::float8` })
      .from(oilMovements)
      .where(and(eq(oilMovements.reason, "sale"), gte(oilMovements.createdAt, since)))
      .groupBy(oilMovements.poolId),
    db.query.oilPools.findMany({
      with: { fragrance: { with: { collection: true, variants: { orderBy: [asc(variants.volumeMl)] } } } },
    }),
    getFillLossPct(db),
  ]);
  const heldByPool = new Map(heldRows.map((r) => [r.poolId, r.held]));
  const soldByPool = new Map(soldRows.map((r) => [r.poolId, r.sold]));
  return pools
    .map((p) => {
      const available = availableMl(p.onHandMl, p.reservedMl);
      const held = heldByPool.get(p.id) ?? 0;
      const soldMl = soldByPool.get(p.id) ?? 0;
      return {
        poolId: p.id,
        fragranceId: p.fragranceId,
        label: fragranceLabel(p.fragrance.collection.name, p.fragrance.number),
        name: p.fragrance.marketedName,
        internalRef: p.fragrance.internalRef,
        inspiredBy: p.fragrance.inspiredBy,
        status: p.fragrance.status,
        onHandMl: p.onHandMl,
        reservedMl: p.reservedMl,
        availableMl: available,
        reservedForSubscriptionsMl: held,
        /** More oil is promised than is on hand: reorder now. */
        overCommitted: available < 0,
        sizes: p.fragrance.variants.map((v) => ({
          variantId: v.id,
          size: v.sizeLabel,
          mlPerUnit: mlPerUnit(v.volumeMl, fillLossPct),
          sellable: sellableUnits(p.onHandMl, p.reservedMl, v.volumeMl, fillLossPct),
        })),
        leadTimeDays: p.leadTimeDays,
        safetyDays: p.safetyDays,
        soldLast30DaysMl: soldMl,
        reorder: reorderPlan({
          soldMl,
          availableMl: available,
          heldForSubscriptionsMl: held,
          leadTimeDays: p.leadTimeDays,
          safetyDays: p.safetyDays,
        }),
        updatedAt: p.updatedAt,
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function adminInventoryRoutes(db: Db) {
  return async (app: FastifyInstance) => {
    app.get("/admin/inventory", async () => ({
      fillLossPct: await getFillLossPct(db),
      salesWindowDays: SALES_WINDOW_DAYS,
      pools: await inventoryRows(db),
      devices: await deviceRows(db),
    }));

    app.post<{ Params: { deviceId: string } }>("/admin/inventory/devices/:deviceId/adjust", async (req, reply) => {
      if (!isUuid(req.params.deviceId)) return reply.code(404).send({ error: "Diffuser not found" });
      const parsed = deviceBody.safeParse(req.body);
      if (!parsed.success) return badRequest(reply, parsed.error);
      if (parsed.data.reason === "receive" && parsed.data.delta < 0) {
        return reply.code(400).send({ error: "Received diffusers must be a positive number" });
      }
      const device = await adjustDevice(db, { deviceId: req.params.deviceId, ...parsed.data, actorId: req.staff!.id });
      if (device === "short") return reply.code(409).send({ error: "That would drop the count below what is already held for checkout" });
      if (!device) return reply.code(404).send({ error: "Diffuser not found" });
      return { device };
    });

    app.get<{ Params: { poolId: string } }>("/admin/inventory/:poolId/movements", async (req, reply) => {
      if (!isUuid(req.params.poolId)) return reply.code(404).send({ error: "Pool not found" });
      const [pool] = await db.select().from(oilPools).where(eq(oilPools.id, req.params.poolId));
      if (!pool) return reply.code(404).send({ error: "Pool not found" });
      const movements = await db
        .select({
          id: oilMovements.id,
          reason: oilMovements.reason,
          deltaMl: oilMovements.deltaMl,
          reservedDeltaMl: oilMovements.reservedDeltaMl,
          orderId: oilMovements.orderId,
          subscriptionId: oilMovements.subscriptionId,
          note: oilMovements.note,
          actorEmail: user.email,
          createdAt: oilMovements.createdAt,
        })
        .from(oilMovements)
        .leftJoin(user, eq(user.id, oilMovements.actorId))
        .where(eq(oilMovements.poolId, pool.id))
        .orderBy(desc(oilMovements.createdAt))
        .limit(500);
      return { pool, movements };
    });

    app.post<{ Params: { poolId: string } }>("/admin/inventory/:poolId/adjust", async (req, reply) => {
      if (!isUuid(req.params.poolId)) return reply.code(404).send({ error: "Pool not found" });
      const parsed = adjustBody.safeParse(req.body);
      if (!parsed.success) return badRequest(reply, parsed.error);
      if (parsed.data.reason === "receive" && parsed.data.deltaMl < 0) {
        return reply.code(400).send({ error: "Received oil must be a positive amount" });
      }
      const pool = await adjustPool(db, { poolId: req.params.poolId, ...parsed.data, actorId: req.staff!.id });
      if (!pool) return reply.code(404).send({ error: "Pool not found" });
      return { pool };
    });

    app.patch<{ Params: { poolId: string } }>("/admin/inventory/:poolId/settings", { preHandler: requireOwner }, async (req, reply) => {
      if (!isUuid(req.params.poolId)) return reply.code(404).send({ error: "Pool not found" });
      const parsed = settingsBody.safeParse(req.body);
      if (!parsed.success) return badRequest(reply, parsed.error);
      // Settings only: on-hand and reserved totals are never written here.
      const [pool] = await db.update(oilPools).set(parsed.data).where(eq(oilPools.id, req.params.poolId)).returning();
      if (!pool) return reply.code(404).send({ error: "Pool not found" });
      return { pool };
    });
  };
}
