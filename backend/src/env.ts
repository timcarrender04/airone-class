import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  /** API_PORT in the shared root .env; PORT when a host such as Coolify sets it. */
  API_PORT: z.coerce.number().int().optional(),
  PORT: z.coerce.number().int().optional(),
  DATABASE_URL: z.string().min(1),
  API_URL: z.string().url().default("http://localhost:4000"),
  STOREFRONT_URL: z.string().url().default("http://localhost:3100"),
  ADMIN_URL: z.string().url().default("http://localhost:3101"),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  STRIPE_SECRET_KEY: z.string().optional().transform((v) => v || undefined),
  STRIPE_WEBHOOK_SECRET: z.string().optional().transform((v) => v || undefined),
  OWNER_EMAIL: z.string().email().optional(),
  OWNER_PASSWORD: z.string().min(8).optional(),
  /** Project-note sender. Customer order mail uses ORDER_FROM_EMAIL, not this address. */
  BREVO_FROM_EMAIL: z
    .string()
    .optional()
    .transform((v) => v || undefined)
    .refine((v) => v === undefined || z.string().email().safeParse(v).success, "BREVO_FROM_EMAIL must be an email"),
  BREVO_SMTP_USER: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  BREVO_SMTP_API_KEY: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  BREVO_SMTP_SERVER: z
    .string()
    .optional()
    .transform((v) => v || "smtp-relay.brevo.com"),
  BREVO_SMTP_PORT: z.coerce.number().int().optional(),
  /** Address customers see on order mail. Empty keeps those messages queued. */
  ORDER_FROM_EMAIL: z
    .string()
    .optional()
    .transform((v) => v || undefined)
    .refine((v) => v === undefined || z.string().email().safeParse(v).success, "ORDER_FROM_EMAIL must be an email"),
  ORDER_FROM_NAME: z
    .string()
    .optional()
    .transform((v) => v || "Aironé"),
});

/** The localhost defaults are for development. In production they would break cookies, CORS and Stripe return URLs. */
const PUBLIC_URLS = ["API_URL", "STOREFRONT_URL", "ADMIN_URL"] as const;

function productionUrlProblems(source: NodeJS.ProcessEnv) {
  const problems: string[] = [];
  for (const name of PUBLIC_URLS) {
    const value = source[name];
    if (!value) {
      problems.push(`  ${name}: required in production`);
      continue;
    }
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      continue; // The schema reports a malformed URL.
    }
    if (url.protocol !== "https:") problems.push(`  ${name}: must be https in production`);
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      problems.push(`  ${name}: must not be localhost in production`);
    }
  }
  return problems;
}

export type Env = Omit<z.infer<typeof schema>, "API_PORT" | "PORT"> & { PORT: number };

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  const problems = parsed.success ? [] : parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
  if (source.NODE_ENV === "production") problems.push(...productionUrlProblems(source));
  if (!parsed.success || problems.length > 0) {
    throw new Error(`Invalid environment:\n${problems.join("\n")}`);
  }
  const { API_PORT, PORT, ...rest } = parsed.data;
  return { ...rest, PORT: PORT ?? API_PORT ?? 4000 };
}
