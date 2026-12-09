import { and, eq, gte, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { requireStaff, type Auth } from "../auth/auth.js";
import type { PaymentGateway } from "../checkout/gateway.js";
import type { Db } from "../db/client.js";
import type { Mailer } from "../email/mailer.js";
import { orders, subscriptions } from "../db/schema.js";
import { adminCustomerRoutes } from "./customers.js";
import { adminInventoryRoutes, inventoryRows } from "./inventory.js";
import { adminOrderRoutes, shippingQueueSummary } from "./orders.js";
import { adminSubscriptionRoutes } from "./subscriptions.js";

/**
 * Everything under /admin. The staff check is registered first, so it also guards
 * every child plugin. Owner-only routes add requireOwner on top.
 */
export function adminRoutes(db: Db, auth: Auth, gateway: PaymentGateway | null, mailer: Mailer, storefrontUrl: string) {
  return async (app: FastifyInstance) => {
    app.addHook("preHandler", requireStaff(auth));

    app.get("/admin/me", async (req) => req.staff);

    await app.register(adminOrderRoutes(db, gateway, mailer, storefrontUrl));
    await app.register(adminSubscriptionRoutes(db, gateway));
    await app.register(adminInventoryRoutes(db));
    await app.register(adminCustomerRoutes(db));

    app.get("/admin/dashboard", async () => {
      const now = new Date();
      const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      const [[month], pools, shipping] = await Promise.all([
        db
          .select({
            revenueCents: sql<number>`coalesce(sum(${orders.totalCents} - ${orders.refundedCents}), 0)::int`,
            orderCount: sql<number>`count(*)::int`,
          })
          .from(orders)
          .where(and(sql`${orders.status} in ('paid', 'refunded')`, gte(orders.paidAt, monthStart))),
        inventoryRows(db),
        shippingQueueSummary(db),
      ]);
      const active = await db.select().from(subscriptions).where(eq(subscriptions.status, "active"));
      const billing = active.filter((s) => !s.cancelAtPeriodEnd && !s.pausedAt);
      const in30Days = new Date(now.getTime() + 30 * 86_400_000);
      const upcoming = billing
        .filter((s) => s.nextShipmentAt && s.nextShipmentAt <= in30Days)
        .sort((a, b) => a.nextShipmentAt!.getTime() - b.nextShipmentAt!.getTime());
      const subscriptionSummary = {
        activeSubscribers: active.length,
        pausedSubscribers: active.filter((s) => s.pausedAt).length,
        /** Monthly recurring revenue, with every cadence normalised to 30 days. Paused ones excluded. */
        mrrCents: Math.round(billing.reduce((sum, s) => sum + (s.unitPriceCents * s.quantity * 30) / s.cadenceDays, 0)),
        renewalsNext30Days: upcoming.map((s) => ({
          subscriptionId: s.id,
          description: s.description,
          quantity: s.quantity,
          nextShipmentAt: s.nextShipmentAt,
          mlPerShipment: s.mlPerShipment,
        })),
        overCommittedPools: pools.filter((p) => p.overCommitted).map((p) => ({ poolId: p.poolId, label: p.label, availableMl: p.availableMl })),
      };
      const lowest = pools
        .filter((p) => p.status === "active")
        .sort((a, b) => a.availableMl - b.availableMl)
        .slice(0, 5)
        .map(({ poolId, label, availableMl, sizes }) => ({ poolId, label, availableMl, sizes }));
      return {
        monthStart,
        /** Net of refunds. */
        revenueCents: month!.revenueCents,
        orderCount: month!.orderCount,
        shipping,
        belowReorderPoint: pools
          .filter((p) => p.status === "active" && p.reorder.belowReorderPoint)
          .map((p) => ({ poolId: p.poolId, label: p.label, availableMl: p.availableMl, ...p.reorder })),
        lowestPools: lowest,
        subscriptions: subscriptionSummary,
      };
    });
  };
}
