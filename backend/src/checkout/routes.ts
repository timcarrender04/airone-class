import { and, eq, inArray, lt } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { savedShipping } from "../account/shipping.js";
import { optionalAccount, type Auth } from "../auth/auth.js";
import type { Db } from "../db/client.js";
import { devices, orderDevices, orderItems, orders, user, variants } from "../db/schema.js";
import type { Env } from "../env.js";
import { fragranceLabel, SHOP_DEVICE_SLUGS } from "../catalog/routes.js";
import { InsufficientDevicesError, lockDevices, reserveDevices } from "../inventory/devices.js";
import { mlForLine } from "../inventory/maths.js";
import { getFillLossPct, InsufficientOilError, lockPools, releaseReservation, reserveForOrder } from "../inventory/service.js";
import type { PaymentGateway } from "./gateway.js";

/** Stripe's minimum session lifetime is 30 minutes; oil is held for that long. */
export const CHECKOUT_HOLD_MINUTES = 31;

const body = z
  .object({
    items: z.array(z.object({ variantId: z.string().uuid(), quantity: z.number().int().min(1).max(24) })).max(20).default([]),
    devices: z.array(z.object({ slug: z.string().trim().min(1).max(40), quantity: z.number().int().min(1).max(24) })).max(8).default([]),
    email: z.string().email().optional(),
  })
  .refine((value) => value.items.length + value.devices.length > 0, { message: "Nothing to buy" });

export async function cancelPendingOrder(db: Db, orderId: string) {
  await db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    if (!order || order.status !== "pending") return;
    await releaseReservation(tx, order.id);
    await tx.update(orders).set({ status: "cancelled", cancelledAt: new Date() }).where(eq(orders.id, order.id));
  });
}

/** Safety net for holds whose "session expired" webhook never arrived. */
export async function releaseStaleOrders(db: Db, olderThanMinutes = 60) {
  const cutoff = new Date(Date.now() - olderThanMinutes * 60_000);
  const stale = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.status, "pending"), lt(orders.createdAt, cutoff)));
  for (const { id } of stale) await cancelPendingOrder(db, id);
  return stale.length;
}

export function checkoutRoutes(db: Db, env: Env, gateway: PaymentGateway | null, auth: Auth) {
  return async (app: FastifyInstance) => {
    app.post("/checkout", async (req, reply) => {
      if (!gateway) return reply.code(503).send({ error: "Payments are not configured" });
      const parsed = body.safeParse(req.body);
      if (!parsed.success) return reply.code(400).send({ error: "Invalid request", issues: parsed.error.issues });
      const buyer = await optionalAccount(auth, req);

      // Merge duplicate variants so quantities add up.
      const wanted = new Map<string, number>();
      for (const item of parsed.data.items) wanted.set(item.variantId, (wanted.get(item.variantId) ?? 0) + item.quantity);
      const wantedDevices = new Map<string, number>();
      for (const item of parsed.data.devices) wantedDevices.set(item.slug, (wantedDevices.get(item.slug) ?? 0) + item.quantity);

      const rows = wanted.size
        ? await db.query.variants.findMany({
            where: inArray(variants.id, [...wanted.keys()]),
            with: { fragrance: { with: { collection: true, pool: true } } },
          })
        : [];
      const sellableRows = rows.filter((v) => v.active && v.fragrance.status === "active" && v.fragrance.pool);
      if (sellableRows.length !== wanted.size) return reply.code(404).send({ error: "One or more items are not available" });

      if ([...wantedDevices.keys()].some((slug) => !SHOP_DEVICE_SLUGS.has(slug))) {
        return reply.code(404).send({ error: "One or more diffusers are not available" });
      }
      const deviceRows = wantedDevices.size
        ? await db.select().from(devices).where(inArray(devices.slug, [...wantedDevices.keys()]))
        : [];
      if (deviceRows.length !== wantedDevices.size) return reply.code(404).send({ error: "One or more diffusers are not available" });

      const fillLossPct = await getFillLossPct(db);
      const lines = sellableRows.map((v) => {
        const quantity = wanted.get(v.id)!;
        return {
          variantId: v.id,
          poolId: v.fragrance.pool!.id,
          description: `${fragranceLabel(v.fragrance.collection.name, v.fragrance.number)} · ${v.sizeLabel}`,
          quantity,
          unitPriceCents: v.priceCents,
          mlConsumed: mlForLine(v.volumeMl, quantity, fillLossPct),
        };
      });
      const machineLines = deviceRows.map((device) => ({
        deviceId: device.id,
        description: device.name,
        quantity: wantedDevices.get(device.slug)!,
        unitPriceCents: device.priceCents,
      }));
      const subtotalCents =
        lines.reduce((sum, l) => sum + l.unitPriceCents * l.quantity, 0) +
        machineLines.reduce((sum, l) => sum + l.unitPriceCents * l.quantity, 0);

      let orderId: string;
      try {
        orderId = await db.transaction(async (tx) => {
          if (lines.length > 0) await lockPools(tx, [...new Set(lines.map((l) => l.poolId))]);
          if (machineLines.length > 0) await lockDevices(tx, machineLines.map((l) => l.deviceId));
          const [order] = await tx
            .insert(orders)
            .values({
              status: "pending",
              email: parsed.data.email ?? buyer?.email,
              userId: buyer?.id,
              subtotalCents,
            })
            .returning({ id: orders.id });
          if (lines.length > 0) {
            await tx.insert(orderItems).values(lines.map((l) => ({ ...l, orderId: order!.id })));
            await reserveForOrder(tx, order!.id, lines);
          }
          if (machineLines.length > 0) {
            await tx.insert(orderDevices).values(machineLines.map((l) => ({ ...l, orderId: order!.id })));
            await reserveDevices(tx, order!.id, machineLines);
          }
          return order!.id;
        });
      } catch (err) {
        if (err instanceof InsufficientOilError || err instanceof InsufficientDevicesError) {
          return reply.code(409).send({ error: "Not enough stock for one or more items", code: "insufficient_stock" });
        }
        throw err;
      }

      try {
        const shipping = buyer ? await savedShipping(db, buyer.id) : null;
        let customerId = buyer?.stripeCustomerId ?? undefined;
        if (buyer && shipping && !customerId) {
          customerId = await gateway.ensureCustomer({ userId: buyer.id, email: buyer.email, name: buyer.name });
          await db.update(user).set({ stripeCustomerId: customerId }).where(eq(user.id, buyer.id));
        }
        const session = await gateway.createCheckoutSession({
          orderId,
          lines: [
            ...lines.map((l) => ({ name: l.description, unitAmountCents: l.unitPriceCents, quantity: l.quantity })),
            ...machineLines.map((l) => ({ name: l.description, unitAmountCents: l.unitPriceCents, quantity: l.quantity })),
          ],
          currency: "usd",
          email: parsed.data.email ?? buyer?.email,
          customerId: shipping ? customerId : undefined,
          shipping: shipping ?? undefined,
          successUrl: `${env.STOREFRONT_URL}/order/success?order=${orderId}`,
          cancelUrl: `${env.STOREFRONT_URL}/fragrances`,
          expiresAt: new Date(Date.now() + CHECKOUT_HOLD_MINUTES * 60_000),
        });
        await db.update(orders).set({ stripeSessionId: session.id }).where(eq(orders.id, orderId));
        return { orderId, url: session.url };
      } catch (err) {
        req.log.error({ err, orderId }, "Could not create checkout session; releasing hold");
        await cancelPendingOrder(db, orderId);
        return reply.code(502).send({ error: "Could not start checkout. Nothing was charged." });
      }
    });
  };
}
