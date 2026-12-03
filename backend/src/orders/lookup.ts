import { and, eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { Db } from "../db/client.js";
import { orderItems, orders } from "../db/schema.js";

const NOT_FOUND = { error: "Order not found" };

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

/** Public guest lookup. The response is a fixed shape: no oil volumes, pool ids, or payment ids. */
export function orderLookupRoutes(db: Db) {
  return async (app: FastifyInstance) => {
    app.get<{ Querystring: { number?: string; email?: string } }>("/orders/lookup", async (req, reply) => {
      const number = text(req.query.number);
      const email = text(req.query.email);
      if (!number || !email) return reply.code(400).send({ error: "Order number and email are required" });

      const digits = number.replace(/^#/, "");
      if (!/^\d{1,9}$/.test(digits)) return reply.code(404).send(NOT_FOUND);

      const [order] = await db
        .select({
          id: orders.id,
          orderNumber: orders.orderNumber,
          status: orders.status,
          fulfillmentStatus: orders.fulfillmentStatus,
          deliveryMethod: orders.deliveryMethod,
          carrier: orders.carrier,
          trackingNumber: orders.trackingNumber,
          subtotalCents: orders.subtotalCents,
          totalCents: orders.totalCents,
          refundedCents: orders.refundedCents,
        })
        .from(orders)
        .where(and(eq(orders.orderNumber, Number(digits)), sql`lower(trim(${orders.email})) = lower(trim(${email}))`))
        .limit(1);
      if (!order) return reply.code(404).send(NOT_FOUND);

      const items = await db
        .select({
          description: orderItems.description,
          quantity: orderItems.quantity,
          unitPriceCents: orderItems.unitPriceCents,
        })
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id));

      return {
        orderNumber: order.orderNumber,
        status: order.status,
        fulfillmentStatus: order.fulfillmentStatus,
        deliveryMethod: order.deliveryMethod,
        carrier: order.carrier,
        trackingNumber: order.trackingNumber,
        items,
        subtotalCents: order.subtotalCents,
        totalCents: order.totalCents,
        refundedCents: order.refundedCents,
      };
    });
  };
}
