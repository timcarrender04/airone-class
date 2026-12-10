import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser, type Auth } from "../auth/auth.js";
import type { ProfileShipping } from "../checkout/gateway.js";
import type { Db } from "../db/client.js";
import { user } from "../db/schema.js";

const address = z.object({
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).nullable().optional(),
  city: z.string().trim().min(1).max(100),
  state: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/, "Use the two-letter state"),
  postal_code: z.string().trim().regex(/^\d{5}(-\d{4})?$/, "Use a 5-digit ZIP code"),
  country: z.literal("US"),
});

const body = z.object({
  name: z.string().trim().min(1).max(120),
  address,
});

function storedAddress(value: unknown): ProfileShipping["address"] | null {
  const parsed = address.safeParse(value);
  if (!parsed.success) return null;
  return { ...parsed.data, line2: parsed.data.line2 ?? null, state: parsed.data.state.toUpperCase() };
}

/** The address Checkout should prefill, or null when the customer has not saved one. */
export async function savedShipping(db: Db, userId: string): Promise<ProfileShipping | null> {
  const [row] = await db
    .select({ name: user.name, shippingName: user.shippingName, shippingAddress: user.shippingAddress })
    .from(user)
    .where(eq(user.id, userId));
  if (!row) return null;
  const saved = storedAddress(row.shippingAddress);
  if (!saved) return null;
  return { name: row.shippingName?.trim() || row.name, address: saved };
}

export function accountShippingRoutes(db: Db, auth: Auth) {
  return async (app: FastifyInstance) => {
    app.addHook("preHandler", requireUser(auth));

    app.get("/account/shipping", async (req) => {
      const [row] = await db
        .select({ name: user.name, shippingName: user.shippingName, shippingAddress: user.shippingAddress })
        .from(user)
        .where(eq(user.id, req.account!.id));
      return {
        name: row?.shippingName?.trim() || row?.name || req.account!.name,
        address: storedAddress(row?.shippingAddress),
      };
    });

    app.put("/account/shipping", async (req, reply) => {
      const parsed = body.safeParse(req.body);
      if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? "Invalid request" });
      const saved: ProfileShipping = {
        name: parsed.data.name,
        address: { ...parsed.data.address, line2: parsed.data.address.line2 ?? null, state: parsed.data.address.state.toUpperCase() },
      };
      await db
        .update(user)
        .set({ shippingName: saved.name, shippingAddress: saved.address })
        .where(eq(user.id, req.account!.id));
      return saved;
    });
  };
}
