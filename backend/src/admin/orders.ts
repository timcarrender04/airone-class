import { and, asc, count, desc, eq, gte, ilike, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireOwner } from "../auth/auth.js";
import type { PaymentGateway } from "../checkout/gateway.js";
import type { Db } from "../db/client.js";
import { fragrances, oilMovements, orderEvents, orderRefunds, orders, subscriptions, user, variants } from "../db/schema.js";
import { deliverPendingEmails } from "../email/orders.js";
import type { Mailer } from "../email/mailer.js";
import { addOrderNote, refundOrder, setFulfillment, trackingUrl } from "../orders/service.js";
import { badRequest, fail, isUuid, uuid } from "./shared.js";

const listQuery = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum(["pending", "paid", "cancelled", "refunded"]).optional(),
  /** "open" = paid and not yet shipped: the packing queue. */
  fulfillment: z.enum(["open", "unfulfilled", "packed", "shipped", "delivered"]).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const fulfillmentBody = z.object({
  status: z.enum(["unfulfilled", "packed", "shipped", "delivered"]),
  method: z.enum(["ups", "local_delivery"]).optional(),
  trackingNumber: z.string().trim().max(40).optional(),
  note: z.string().trim().max(1000).optional(),
});

const refundBody = z.object({
  amountCents: z.number().int().positive(),
  note: z.string().trim().min(3, "Say why the order is being refunded").max(1000),
  restock: z.array(z.object({ orderItemId: uuid, quantity: z.number().int().positive() })).max(50).default([]),
});

const noteBody = z.object({ message: z.string().trim().min(1).max(2000) });

/** Search text: an order number ("1042" or "#1042"), or part of an email or name. */
function searchFilter(q: string): SQL | undefined {
  const number = q.replace(/^#/, "");
  const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const text = or(ilike(orders.email, like), ilike(orders.customerName, like));
  return /^\d{1,9}$/.test(number) ? or(eq(orders.orderNumber, Number(number)), text) : text;
}

const withTracking = <T extends typeof orders.$inferSelect>(o: T) => ({ ...o, trackingUrl: trackingUrl(o) });

export function adminOrderRoutes(db: Db, gateway: PaymentGateway | null, mailer: Mailer, storefrontUrl: string) {
  return async (app: FastifyInstance) => {
    app.get("/admin/orders", async (req, reply) => {
      const q = listQuery.safeParse(req.query);
      if (!q.success) return badRequest(reply, q.error);
      const { q: text, status, fulfillment, from, to, limit, offset } = q.data;
      const open = fulfillment === "open";
      const where = and(
        text ? searchFilter(text) : undefined,
        open ? eq(orders.status, "paid") : status ? eq(orders.status, status) : undefined,
        open
          ? inArray(orders.fulfillmentStatus, ["unfulfilled", "packed"])
          : fulfillment
            ? eq(orders.fulfillmentStatus, fulfillment)
            : undefined,
        from ? gte(orders.createdAt, from) : undefined,
        to ? lt(orders.createdAt, to) : undefined,
      );
      const [rows, [total]] = await Promise.all([
        db.query.orders.findMany({
          where,
          // The packing queue is worked oldest first; everything else newest first.
          orderBy: open ? [asc(orders.paidAt)] : [desc(orders.createdAt)],
          limit,
          offset,
          with: { items: true },
        }),
        db.select({ n: count() }).from(orders).where(where),
      ]);
      return { orders: rows.map(withTracking), total: total!.n, limit, offset };
    });

    app.get<{ Params: { id: string } }>("/admin/orders/:id", async (req, reply) => {
      if (!isUuid(req.params.id)) return reply.code(404).send({ error: "Order not found" });
      const order = await db.query.orders.findFirst({ where: eq(orders.id, req.params.id), with: { items: true, devices: true } });
      if (!order) return reply.code(404).send({ error: "Order not found" });
      const [refRows, events, refunds, movements, account, subscription] = await Promise.all([
        // The supplier's name for each oil, so whoever packs knows which one to pour. Admin only.
        order.items.length > 0
          ? db
              .select({ variantId: variants.id, internalRef: fragrances.internalRef })
              .from(variants)
              .innerJoin(fragrances, eq(fragrances.id, variants.fragranceId))
              .where(inArray(variants.id, order.items.map((i) => i.variantId)))
          : [],
        db
          .select({
            id: orderEvents.id,
            type: orderEvents.type,
            message: orderEvents.message,
            data: orderEvents.data,
            actorEmail: user.email,
            createdAt: orderEvents.createdAt,
          })
          .from(orderEvents)
          .leftJoin(user, eq(user.id, orderEvents.actorId))
          .where(eq(orderEvents.orderId, order.id))
          .orderBy(asc(orderEvents.createdAt)),
        db.select().from(orderRefunds).where(eq(orderRefunds.orderId, order.id)).orderBy(asc(orderRefunds.createdAt)),
        db.select().from(oilMovements).where(eq(oilMovements.orderId, order.id)).orderBy(asc(oilMovements.createdAt)),
        order.userId
          ? db.select({ id: user.id, email: user.email, name: user.name }).from(user).where(eq(user.id, order.userId)).then((r) => r[0] ?? null)
          : null,
        order.subscriptionId
          ? db
              .select({ id: subscriptions.id, description: subscriptions.description, status: subscriptions.status, cadenceDays: subscriptions.cadenceDays })
              .from(subscriptions)
              .where(eq(subscriptions.id, order.subscriptionId))
              .then((r) => r[0] ?? null)
          : null,
      ]);
      const refByVariant = new Map(refRows.map((r) => [r.variantId, r.internalRef]));
      return {
        ...withTracking(order),
        items: [
          ...order.items.map((i) => ({ ...i, internalRef: refByVariant.get(i.variantId) ?? null })),
          ...order.devices.map((i) => ({ ...i, internalRef: null, mlConsumed: 0 })),
        ],
        refundableCents: order.status === "paid" ? Math.max((order.totalCents ?? 0) - order.refundedCents, 0) : 0,
        customerKey: order.email?.toLowerCase() ?? null,
        account,
        subscription,
        events,
        refunds,
        movements,
      };
    });

    app.post<{ Params: { id: string } }>("/admin/orders/:id/fulfillment", async (req, reply) => {
      if (!isUuid(req.params.id)) return reply.code(404).send({ error: "Order not found" });
      const body = fulfillmentBody.safeParse(req.body);
      if (!body.success) return badRequest(reply, body.error);
      try {
        const updated = withTracking(await setFulfillment(db, req.params.id, body.data, req.staff!.id));
        await deliverPendingEmails(db, mailer, { storefrontUrl, log: req.log }).catch((err) => {
          req.log.error({ err }, "order mail flush failed");
        });
        return updated;
      } catch (err) {
        return fail(reply, err);
      }
    });

    app.post<{ Params: { id: string } }>("/admin/orders/:id/refund", { preHandler: requireOwner }, async (req, reply) => {
      if (!gateway) return reply.code(503).send({ error: "Payments are not configured" });
      if (!isUuid(req.params.id)) return reply.code(404).send({ error: "Order not found" });
      const body = refundBody.safeParse(req.body);
      if (!body.success) return badRequest(reply, body.error);
      // The same line listed twice counts once, with the quantities added.
      const merged = new Map<string, number>();
      for (const l of body.data.restock) merged.set(l.orderItemId, (merged.get(l.orderItemId) ?? 0) + l.quantity);
      const restock = [...merged].map(([orderItemId, quantity]) => ({ orderItemId, quantity }));
      try {
        const result = await refundOrder(db, gateway, req.params.id, { ...body.data, restock }, req.staff!.id);
        await deliverPendingEmails(db, mailer, { storefrontUrl, log: req.log }).catch((err) => {
          req.log.error({ err }, "order mail flush failed");
        });
        return { ...result, order: withTracking(result.order) };
      } catch (err) {
        return fail(reply, err);
      }
    });

    app.post<{ Params: { id: string } }>("/admin/orders/:id/notes", async (req, reply) => {
      if (!isUuid(req.params.id)) return reply.code(404).send({ error: "Order not found" });
      const body = noteBody.safeParse(req.body);
      if (!body.success) return badRequest(reply, body.error);
      try {
        await addOrderNote(db, req.params.id, body.data.message, req.staff!.id);
        return reply.code(201).send({ ok: true });
      } catch (err) {
        return fail(reply, err);
      }
    });
  };
}

/** Paid orders waiting to be packed or shipped, for the dashboard. */
export async function shippingQueueSummary(db: Db) {
  const [row] = await db
    .select({ n: count(), oldestPaidAt: sql<Date | null>`min(${orders.paidAt})` })
    .from(orders)
    .where(and(eq(orders.status, "paid"), inArray(orders.fulfillmentStatus, ["unfulfilled", "packed"])));
  return { toShip: row!.n, oldestPaidAt: row!.oldestPaidAt ? new Date(row!.oldestPaidAt) : null };
}
