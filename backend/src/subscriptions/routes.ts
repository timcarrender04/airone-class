import { desc, eq } from "drizzle-orm";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { requireUser, type Auth } from "../auth/auth.js";
import type { PaymentGateway } from "../checkout/gateway.js";
import type { Db } from "../db/client.js";
import { subscriptions } from "../db/schema.js";
import type { Env } from "../env.js";
import { CADENCE_DAYS, isCadence } from "./pricing.js";
import {
  cancelSubscription,
  changeSubscription,
  pauseSubscription,
  resumeSubscription,
  skipNextShipment,
  startSubscription,
  updateShippingAddress,
  SubscriptionError,
} from "./service.js";

const cadence = z.number().int().refine(isCadence, { message: `cadenceDays must be one of ${CADENCE_DAYS.join(", ")}` });

const startBody = z.object({
  variantId: z.string().uuid(),
  cadenceDays: cadence,
  quantity: z.number().int().min(1).max(6).default(1),
});

const changeBody = z.object({
  variantId: z.string().uuid(),
  cadenceDays: cadence,
});

const addressBody = z.object({
  name: z.string().trim().min(1).max(200),
  address: z.object({
    line1: z.string().trim().min(1).max(200),
    line2: z.string().trim().max(200).nullish(),
    city: z.string().trim().min(1).max(100),
    state: z.string().trim().regex(/^[A-Za-z]{2}$/, "Use the two-letter state code").transform((s) => s.toUpperCase()),
    postal_code: z.string().trim().regex(/^\d{5}(-\d{4})?$/, "Use a 5-digit ZIP code"),
    country: z.literal("US"),
  }),
});

type Row = typeof subscriptions.$inferSelect;

/** What a customer sees. Stripe ids and raw oil volumes stay server-side. */
const present = (s: Row) => ({
  id: s.id,
  variantId: s.variantId,
  description: s.description,
  quantity: s.quantity,
  cadenceDays: s.cadenceDays,
  status: s.status,
  unitPriceCents: s.unitPriceCents,
  nextShipmentAt: s.nextShipmentAt,
  nextShipmentSkipped: s.skippedShipmentAt !== null,
  skippedShipmentAt: s.skippedShipmentAt,
  cancelAtPeriodEnd: s.cancelAtPeriodEnd,
  paused: s.pausedAt !== null,
  shippingName: s.shippingName,
  shippingAddress: s.shippingAddress,
  canSkip:
    s.status === "active" && !s.cancelAtPeriodEnd && s.pausedAt === null && s.skippedShipmentAt === null && s.nextShipmentAt !== null,
  createdAt: s.createdAt,
});

function fail(reply: FastifyReply, err: unknown) {
  if (err instanceof SubscriptionError) return reply.code(err.status).send({ error: err.message, code: err.code });
  throw err;
}

export function subscriptionRoutes(db: Db, env: Env, auth: Auth, gateway: PaymentGateway | null) {
  return async (app: FastifyInstance) => {
    app.addHook("preHandler", requireUser(auth));

    app.get("/account/subscriptions", async (req) => {
      const rows = await db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.userId, req.account!.id))
        .orderBy(desc(subscriptions.createdAt));
      // Abandoned checkouts are noise to the customer.
      return { subscriptions: rows.filter((s) => !(s.status === "cancelled" && !s.stripeSubscriptionId)).map(present) };
    });

    app.post("/account/subscriptions/checkout", async (req, reply) => {
      if (!gateway) return reply.code(503).send({ error: "Payments are not configured" });
      const parsed = startBody.safeParse(req.body);
      if (!parsed.success) return reply.code(400).send({ error: "Invalid request", issues: parsed.error.issues });
      try {
        return await startSubscription(db, gateway, env, req.account!, parsed.data as Parameters<typeof startSubscription>[4]);
      } catch (err) {
        return fail(reply, err);
      }
    });

    app.post<{ Params: { id: string } }>("/account/subscriptions/:id/skip", async (req, reply) => {
      if (!gateway) return reply.code(503).send({ error: "Payments are not configured" });
      if (!z.string().uuid().safeParse(req.params.id).success) return reply.code(404).send({ error: "Subscription not found" });
      try {
        return present(await skipNextShipment(db, gateway, { userId: req.account!.id }, req.params.id));
      } catch (err) {
        return fail(reply, err);
      }
    });

    app.post<{ Params: { id: string } }>("/account/subscriptions/:id/cancel", async (req, reply) => {
      if (!gateway) return reply.code(503).send({ error: "Payments are not configured" });
      if (!z.string().uuid().safeParse(req.params.id).success) return reply.code(404).send({ error: "Subscription not found" });
      try {
        return present(await cancelSubscription(db, gateway, { userId: req.account!.id }, req.params.id));
      } catch (err) {
        return fail(reply, err);
      }
    });

    app.post<{ Params: { id: string } }>("/account/subscriptions/:id/pause", async (req, reply) => {
      if (!gateway) return reply.code(503).send({ error: "Payments are not configured" });
      if (!z.string().uuid().safeParse(req.params.id).success) return reply.code(404).send({ error: "Subscription not found" });
      try {
        return present(await pauseSubscription(db, gateway, { userId: req.account!.id }, req.params.id));
      } catch (err) {
        return fail(reply, err);
      }
    });

    app.post<{ Params: { id: string } }>("/account/subscriptions/:id/resume", async (req, reply) => {
      if (!gateway) return reply.code(503).send({ error: "Payments are not configured" });
      if (!z.string().uuid().safeParse(req.params.id).success) return reply.code(404).send({ error: "Subscription not found" });
      try {
        return present(await resumeSubscription(db, gateway, { userId: req.account!.id }, req.params.id));
      } catch (err) {
        return fail(reply, err);
      }
    });

    app.post<{ Params: { id: string } }>("/account/subscriptions/:id/change", async (req, reply) => {
      if (!gateway) return reply.code(503).send({ error: "Payments are not configured" });
      if (!z.string().uuid().safeParse(req.params.id).success) return reply.code(404).send({ error: "Subscription not found" });
      const parsed = changeBody.safeParse(req.body);
      if (!parsed.success) return reply.code(400).send({ error: "Invalid request", issues: parsed.error.issues });
      try {
        return present(await changeSubscription(db, gateway, { userId: req.account!.id }, req.params.id, parsed.data));
      } catch (err) {
        return fail(reply, err);
      }
    });

    app.patch<{ Params: { id: string } }>("/account/subscriptions/:id/address", async (req, reply) => {
      if (!z.string().uuid().safeParse(req.params.id).success) return reply.code(404).send({ error: "Subscription not found" });
      const parsed = addressBody.safeParse(req.body);
      if (!parsed.success) return reply.code(400).send({ error: "Invalid request", issues: parsed.error.issues });
      try {
        return present(await updateShippingAddress(db, { userId: req.account!.id }, req.params.id, parsed.data));
      } catch (err) {
        return fail(reply, err);
      }
    });
  };
}
