import type { FastifyInstance } from "fastify";
import { requireUser, type Auth } from "../auth/auth.js";
import type { PaymentGateway } from "../checkout/gateway.js";
import type { Env } from "../env.js";

/**
 * The card on file, and a portal session to replace it. Shipping for later
 * deliveries stays on the subscription. Nothing here returns a Stripe id.
 */
export function accountBillingRoutes(env: Env, auth: Auth, gateway: PaymentGateway | null) {
  return async (app: FastifyInstance) => {
    app.addHook("preHandler", requireUser(auth));

    app.get("/account/billing", async (req, reply) => {
      const customerId = req.account!.stripeCustomerId;
      if (!customerId) return { card: null };
      if (!gateway) return reply.code(503).send({ error: "Payments are not configured" });
      try {
        return { card: await gateway.cardOnFile(customerId) };
      } catch {
        return reply.code(502).send({ error: "Could not load the card on file." });
      }
    });

    app.post("/account/billing/portal", async (req, reply) => {
      const customerId = req.account!.stripeCustomerId;
      if (!customerId) return reply.code(409).send({ error: "A card is saved when you subscribe." });
      if (!gateway) return reply.code(503).send({ error: "Payments are not configured" });
      try {
        const session = await gateway.billingPortal(customerId, `${env.STOREFRONT_URL}/account`);
        return { url: session.url };
      } catch {
        return reply.code(502).send({ error: "Could not open billing." });
      }
    });
  };
}
