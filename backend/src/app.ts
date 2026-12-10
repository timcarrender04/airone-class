import cors from "@fastify/cors";
import Fastify from "fastify";
import Stripe from "stripe";
import { adminRoutes } from "./admin/routes.js";
import { publicOrigins, type Auth } from "./auth/auth.js";
import { authRoutes } from "./auth/routes.js";
import { accountBillingRoutes } from "./account/billing.js";
import { accountOrderRoutes } from "./account/orders.js";
import { accountShippingRoutes } from "./account/shipping.js";
import { catalogRoutes } from "./catalog/routes.js";
import type { PaymentGateway } from "./checkout/gateway.js";
import { checkoutRoutes } from "./checkout/routes.js";
import { webhookRoutes } from "./checkout/webhook.js";
import type { Db } from "./db/client.js";
import type { Mailer } from "./email/mailer.js";
import type { Env } from "./env.js";
import { subscriptionRoutes } from "./subscriptions/routes.js";

export interface AppDeps {
  db: Db;
  env: Env;
  auth: Auth;
  /** Null when no Stripe key is configured; checkout then answers 503. */
  gateway: PaymentGateway | null;
  /** Used only to verify webhook signatures, which needs no network access. */
  stripe: Stripe;
  mailer: Mailer;
}

export async function buildApp({ db, env, auth, gateway, stripe, mailer }: AppDeps) {
  const app = Fastify({ logger: env.NODE_ENV === "test" ? false : { level: "info" }, trustProxy: true });

  await app.register(cors, {
    origin: publicOrigins(env),
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  });

  app.get("/health", async () => ({ ok: true }));
  await app.register(authRoutes(auth, env.API_URL));
  await app.register(catalogRoutes(db));
  await app.register(checkoutRoutes(db, env, gateway, auth));
  await app.register(accountOrderRoutes(db, auth));
  await app.register(accountShippingRoutes(db, auth));
  await app.register(accountBillingRoutes(env, auth, gateway));
  await app.register(webhookRoutes(db, stripe, env.STRIPE_WEBHOOK_SECRET, mailer, env.STOREFRONT_URL));
  await app.register(subscriptionRoutes(db, env, auth, gateway));
  await app.register(adminRoutes(db, auth, gateway, mailer, env.STOREFRONT_URL));

  return app;
}
