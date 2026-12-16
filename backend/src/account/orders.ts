import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { requireUser, type Auth } from "../auth/auth.js";
import type { Db } from "../db/client.js";
import { orders } from "../db/schema.js";
import { trackingUrl } from "../orders/service.js";

type OrderRow = typeof orders.$inferSelect;
type ItemRow = { description: string; quantity: number; unitPriceCents: number };

/** What the customer may see. Oil volumes, pool ids and payment ids stay off. */
function present(order: OrderRow & { items: ItemRow[]; devices: ItemRow[] }) {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    fulfillmentStatus: order.fulfillmentStatus,
    deliveryMethod: order.deliveryMethod,
    createdAt: order.createdAt,
    paidAt: order.paidAt,
    subtotalCents: order.subtotalCents,
    totalCents: order.totalCents,
    refundedCents: order.refundedCents,
    name: order.customerName,
    shippingAddress: order.shippingAddress,
    trackingUrl: trackingUrl(order),
    items: [...order.items, ...order.devices].map((item) => ({
      description: item.description,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
    })),
  };
}

export function accountOrderRoutes(db: Db, auth: Auth) {
  return async (app: FastifyInstance) => {
    app.addHook("preHandler", requireUser(auth));

    app.get("/account/orders", async (req) => {
      const email = req.account!.email.toLowerCase();
      const rows = await db.query.orders.findMany({
        where: and(
          inArray(orders.status, ["paid", "refunded"]),
          or(eq(orders.userId, req.account!.id), sql`lower(${orders.email}) = ${email}`),
        ),
        with: { items: true, devices: true },
        orderBy: [desc(orders.paidAt), desc(orders.createdAt)],
      });
      return { orders: rows.map(present) };
    });
  };
}
