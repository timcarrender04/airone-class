import Stripe from "stripe";
import { buildApp } from "./app.js";
import { createAuth } from "./auth/auth.js";
import { createStripeGateway } from "./checkout/gateway.js";
import { releaseStaleOrders } from "./checkout/routes.js";
import { createDb } from "./db/client.js";
import { deliverPendingEmails } from "./email/orders.js";
import { mailerFromEnv } from "./email/mailer.js";
import { loadEnv } from "./env.js";

const env = loadEnv();
const { db, pool } = createDb(env.DATABASE_URL);
const auth = createAuth(db, env);
// Without a key the client can still verify webhook signatures; it just cannot call Stripe.
const stripe = new Stripe(env.STRIPE_SECRET_KEY ?? "sk_test_not_configured");
const gateway = env.STRIPE_SECRET_KEY ? createStripeGateway(stripe) : null;
const mailer = mailerFromEnv(env);

const app = await buildApp({ db, env, auth, gateway, stripe, mailer });
if (!gateway) app.log.warn("STRIPE_SECRET_KEY is not set: POST /checkout will answer 503");
if ((!env.ORDER_FROM_EMAIL && !env.BREVO_FROM_EMAIL) || !env.BREVO_SMTP_USER || !env.BREVO_SMTP_API_KEY) {
  app.log.warn("Order email is not configured; messages stay queued until a from address and Brevo SMTP are set");
}

const sweep = setInterval(() => {
  releaseStaleOrders(db).then(
    (n) => n > 0 && app.log.info({ released: n }, "released stale checkout holds"),
    (err) => app.log.error({ err }, "stale order sweep failed"),
  );
  deliverPendingEmails(db, mailer, { storefrontUrl: env.STOREFRONT_URL, log: app.log }).catch((err) => {
    app.log.error({ err }, "order mail sweep failed");
  });
}, 5 * 60_000);

const shutdown = async () => {
  clearInterval(sweep);
  await app.close();
  await pool.end();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

await app.listen({ port: env.PORT, host: "0.0.0.0" });
void deliverPendingEmails(db, mailer, { storefrontUrl: env.STOREFRONT_URL, log: app.log });
