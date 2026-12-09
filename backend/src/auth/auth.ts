import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Db } from "../db/client.js";
import * as schema from "../db/schema.js";
import type { Env } from "../env.js";

/** localhost and 127.0.0.1 are different origins. Trust both when one is configured. */
export function browserOrigins(urls: string[]) {
  const origins = new Set<string>();
  for (const url of urls) {
    origins.add(url);
    const parsed = new URL(url);
    if (parsed.hostname === "localhost") parsed.hostname = "127.0.0.1";
    else if (parsed.hostname === "127.0.0.1") parsed.hostname = "localhost";
    else continue;
    origins.add(parsed.origin);
  }
  return [...origins];
}

/**
 * Origins a browser may send. The dev tunnel is the same host Next allows in
 * `allowedDevOrigins`; production does not trust it. The session cookie is
 * host-only: the storefront proxies auth, so the browser stores it for
 * whichever host it called.
 */
export function publicOrigins(env: { STOREFRONT_URL: string; ADMIN_URL: string; NODE_ENV?: string }) {
  const origins = [env.STOREFRONT_URL, env.ADMIN_URL];
  if (env.NODE_ENV !== "production") origins.push("https://airone.demodev.dev");
  return browserOrigins(origins);
}

export function createAuth(db: Db, env: Env) {
  return betterAuth({
    baseURL: env.API_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: publicOrigins(env),
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: { enabled: true, minPasswordLength: 8 },
    // Tests skip the origin check unless this is set. Production already checks it.
    advanced: { disableOriginCheck: false },
    user: {
      additionalFields: {
        // input: false means a sign-up request cannot set its own role.
        role: { type: "string", required: false, defaultValue: "customer", input: false },
        stripeCustomerId: { type: "string", required: false, input: false },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;

const STAFF_ROLES = new Set(["staff", "owner"]);

declare module "fastify" {
  interface FastifyRequest {
    staff?: { id: string; email: string; role: string };
    account?: { id: string; email: string; name: string; stripeCustomerId: string | null };
  }
}

/** Fastify preHandler: 401 without a session, 403 for a signed-in customer. */
export function requireStaff(auth: Auth) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) return reply.code(401).send({ error: "Not signed in" });
    const role = (session.user as { role?: string }).role ?? "customer";
    if (!STAFF_ROLES.has(role)) return reply.code(403).send({ error: "Staff access required" });
    req.staff = { id: session.user.id, email: session.user.email, role };
  };
}

/**
 * Route-level preHandler for owner-only actions (refunds, stock settings). Runs after
 * requireStaff, so req.staff is already set: a staff member gets 403, not 401.
 */
export async function requireOwner(req: FastifyRequest, reply: FastifyReply) {
  if (req.staff?.role !== "owner") return reply.code(403).send({ error: "Only the owner can do this" });
}

type Account = { id: string; email: string; name: string; stripeCustomerId: string | null };

/** The signed-in customer, or null. Checkout uses this so a guest can still pay. */
export async function optionalAccount(auth: Auth, req: FastifyRequest): Promise<Account | null> {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session) return null;
  const u = session.user as { id: string; email: string; name: string; stripeCustomerId?: string | null };
  return { id: u.id, email: u.email, name: u.name, stripeCustomerId: u.stripeCustomerId ?? null };
}

/** Fastify preHandler for customer routes: any signed-in user. */
export function requireUser(auth: Auth) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const account = await optionalAccount(auth, req);
    if (!account) return reply.code(401).send({ error: "Not signed in" });
    req.account = account;
  };
}
