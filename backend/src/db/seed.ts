import { createAuth } from "../auth/auth.js";
import { loadEnv } from "../env.js";
import { createDb } from "./client.js";
import { ensureStaffUser, seedCatalog, seedOpeningBalances } from "./seed-data.js";

const env = loadEnv();
if (!env.OWNER_EMAIL || !env.OWNER_PASSWORD) {
  throw new Error("Set OWNER_EMAIL and OWNER_PASSWORD before seeding.");
}
const { db, pool } = createDb(env.DATABASE_URL);
const auth = createAuth(db, env);

// Dev stock is placeholder, so numbers may switch oils freely. In production the seed stops,
// writing nothing, if a number that switches oils already holds stock, orders or subscriptions.
const withStock = env.NODE_ENV !== "production";
await seedCatalog(db, { allowRelabelWithStock: withStock });
const owner = await ensureStaffUser(db, auth, {
  email: env.OWNER_EMAIL,
  password: env.OWNER_PASSWORD,
  name: "Owner",
  role: "owner",
});
// The opening balance is placeholder stock. The ledger is append-only, so production
// starts empty and real oil is received through the admin.
if (withStock) await seedOpeningBalances(db, owner.id);
await pool.end();
console.log(`Seeded catalog${withStock ? ", opening balances" : ""} and owner ${owner.email}.`);
