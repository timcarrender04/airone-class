import { and, eq, gt } from "drizzle-orm";
import type { Auth } from "../auth/auth.js";
import { adjustPool } from "../inventory/service.js";
import type { Db } from "./client.js";
import { collections, devices, fragrances, oilMovements, oilPools, orderItems, settings, subscriptions, user, variants } from "./schema.js";

const COLLECTIONS = [
  { slug: "boutique", name: "Boutique", count: 5, sortOrder: 1 },
  { slug: "essentials", name: "Essentials", count: 6, sortOrder: 2 },
];

type FragranceCopy = {
  mood: string;
  notesTop: string[];
  notesMiddle: string[];
  notesBase: string[];
  scentColor: string;
  /** The supplier's name for the oil, then the supplier: "Cabana · Maxair". Admin only. */
  internalRef: string;
  /** Essential only. The hotel or fragrance the number follows. Admin only. */
  inspiredBy?: string;
};

/**
 * Customer-facing copy from the fragrance master guide (QAQC/Airone master guide.pdf), plus the
 * supplier's name for the oil in internalRef only. marketedName stays empty, so the public label
 * is "Boutique No. 01". Boutique notes are to be checked against the perfumer's final blends.
 */
const FRAGRANCE_COPY: Record<string, FragranceCopy> = {
  "boutique-no-01": {
    mood: "Fresh bergamot meets rich mahogany and soft musk in a beautifully balanced composition.",
    notesTop: ["Bergamot"],
    notesMiddle: ["Mahogany"],
    notesBase: ["Soft musk"],
    scentColor: "#8a8f4e",
    internalRef: "Mesa Verde · Fermin",
  },
  "boutique-no-02": {
    mood: "Vibrant grapefruit, tropical fruits and delicate florals grounded in earthy patchouli.",
    notesTop: ["Pink grapefruit", "Tropical fruits"],
    notesMiddle: ["Cyclamen", "Jasmine"],
    notesBase: ["Patchouli", "Woods", "Subtle spice"],
    scentColor: "#d9785f",
    internalRef: "Big Sur · Fermin",
  },
  "boutique-no-03": {
    mood: "A deeply aromatic composition of creamy sandalwood, earthy vetiver and warm amber wood.",
    notesTop: ["Cedarwood"],
    notesMiddle: ["Sandalwood", "Vetiver"],
    notesBase: ["Amber wood"],
    scentColor: "#a8753f",
    internalRef: "Yucca Palm · Fermin",
  },
  "boutique-no-04": {
    mood: "Luminous tropical fruits unfold into textured leather, aromatic spices and sophisticated woods.",
    notesTop: ["Orange", "Tropical fruits"],
    notesMiddle: ["Leather", "Cardamom", "Vetiver", "Violet"],
    notesBase: ["Sandalwood", "Iris", "Cedar"],
    scentColor: "#c9792b",
    internalRef: "The Way · Fermin",
  },
  "boutique-no-05": {
    mood: "A contemporary interpretation of sandalwood, brightened by fresh aromatics and layered with soft leather and amber.",
    notesTop: ["Cardamom", "Cucumber"],
    notesMiddle: ["Amber", "Leather", "Violet"],
    notesBase: ["Musk", "Sandalwood", "Cedar", "Fir"],
    scentColor: "#7d5a3c",
    internalRef: "Sanders · Fermin",
  },
  "essentials-no-01": {
    mood: "Bright citrus and delicate jasmine meet coastal freshness and warm amber.",
    notesTop: ["Lemon", "Bergamot"],
    notesMiddle: ["Jasmine", "Marine accord"],
    notesBase: ["Amber", "Musk"],
    scentColor: "#c9b23f",
    internalRef: "Cabana · Maxair",
    inspiredBy: "The Ritz-Carlton",
  },
  "essentials-no-02": {
    mood: "A calming composition of white tea, fresh botanicals and soft, comforting woods.",
    notesTop: ["White tea", "Aloe vera", "Ginger"],
    notesMiddle: ["Cedarwood", "Vanilla", "Amber"],
    notesBase: ["Lily", "Sandalwood", "Musk"],
    scentColor: "#9aa57a",
    internalRef: "Dream On · Maxair",
    inspiredBy: "Westin Hotels",
  },
  "essentials-no-03": {
    mood: "Rich sandalwood and earthy papyrus softened by an understated musk.",
    notesTop: ["Sandalwood"],
    notesMiddle: ["Papyrus"],
    notesBase: ["Musk"],
    scentColor: "#a3623c",
    internalRef: "Santal · Maxair",
    inspiredBy: "Le Labo Santal 33",
  },
  "essentials-no-04": {
    mood: "Smooth leather, aromatic spices and rich woods create a warm, inviting atmosphere.",
    notesTop: ["Leather", "Cardamom", "Lemon"],
    notesMiddle: ["Sandalwood", "Cedarwood", "Cinnamon"],
    notesBase: ["Vetiver", "Amber", "Musk"],
    scentColor: "#7a4a2e",
    internalRef: "My Way · Maxair",
    inspiredBy: "1 Hotel South Beach, Miami",
  },
  "essentials-no-05": {
    mood: "Vibrant citrus and luminous white florals grounded in soft woods and musk.",
    notesTop: ["Bergamot", "Lemon", "Lemongrass"],
    notesMiddle: ["Magnolia", "Jasmine", "Lily"],
    notesBase: ["Koa wood", "Musk"],
    scentColor: "#d6b45a",
    internalRef: "24K Magic · Maxair",
    inspiredBy: "W Hotels",
  },
  "essentials-no-06": {
    mood: "An elegant blend of saffron, precious woods and golden amber with a delicate sweetness.",
    notesTop: ["Bergamot", "Sandalwood", "Oud"],
    notesMiddle: ["Jasmine", "Saffron", "Sweet berry"],
    notesBase: ["Oakmoss", "Amber", "Vanilla"],
    scentColor: "#b0402f",
    internalRef: "Chandelier · Maxair",
    inspiredBy: "Baccarat Rouge 540",
  },
};

const DEVICES = [
  { slug: "essential", name: "Aironé Essential", priceCents: 9900 },
  { slug: "studio", name: "Aironé Studio", priceCents: 9900 },
  { slug: "home", name: "Aironé Home", priceCents: 24900 },
  { slug: "estate", name: "Aironé Estate", priceCents: 24900 },
];

const slugFor = (collectionSlug: string, number: number) => `${collectionSlug}-no-${String(number).padStart(2, "0")}`;
/** "Cabana · Maxair" and "cabana" are the same oil. */
const oilName = (ref: string | null) => (ref ?? "").split("·")[0]!.trim().toLowerCase();

/** Draft pricing from the proposal. 8 oz = 236.6 mL, 16 oz = 473.2 mL. */
const SIZES = [
  { sizeLabel: "8 oz", volumeMl: 236.6, priceCents: 7900 },
  { sizeLabel: "16 oz", volumeMl: 473.2, priceCents: 12000 },
];

export const OPENING_BALANCE_ML = 5000;

/**
 * A pool counts one physical oil. Giving a number a different supplier oil, or retiring it, would
 * leave any stock, orders or subscriptions on that pool counted against the wrong oil. Returns one
 * line per fragrance where that would happen.
 */
export async function relabelConflicts(db: Db): Promise<string[]> {
  const conflicts: string[] = [];
  for (const c of COLLECTIONS) {
    const [collection] = await db.select().from(collections).where(eq(collections.slug, c.slug));
    if (!collection) continue;
    const rows = await db.select().from(fragrances).where(eq(fragrances.collectionId, collection.id));
    for (const f of rows) {
      const copy = FRAGRANCE_COPY[f.slug];
      const retiring = f.number > c.count && f.status !== "retired";
      const renaming = f.number <= c.count && !!copy && !!f.internalRef && oilName(f.internalRef) !== oilName(copy.internalRef);
      if (!retiring && !renaming) continue;

      const [pool] = await db.select().from(oilPools).where(eq(oilPools.fragranceId, f.id));
      if (!pool) continue;
      const [[movement], [item], [subscription]] = await Promise.all([
        db.select({ id: oilMovements.id }).from(oilMovements).where(eq(oilMovements.poolId, pool.id)).limit(1),
        db.select({ id: orderItems.id }).from(orderItems).where(eq(orderItems.poolId, pool.id)).limit(1),
        db.select({ id: subscriptions.id }).from(subscriptions).where(eq(subscriptions.poolId, pool.id)).limit(1),
      ]);
      const found = [
        pool.onHandMl !== 0 && `${pool.onHandMl} mL on hand`,
        !!movement && "stock history",
        !!item && "orders",
        !!subscription && "subscriptions",
      ].filter(Boolean);
      if (found.length === 0) continue;
      const change = retiring ? "would be retired" : `would change from "${f.internalRef}" to "${copy!.internalRef}"`;
      conflicts.push(`${f.slug} ${change}, but its pool has ${found.join(", ")}`);
    }
  }
  return conflicts;
}

/**
 * Safe to run repeatedly. Missing collections, fragrances, variants and pools are inserted.
 * Fragrance copy is refreshed, and numbers above a collection's count are retired. Prices,
 * variants and oil pools already on file are left alone.
 *
 * Unless `allowRelabelWithStock` is set, nothing is written when `relabelConflicts` finds a pool
 * whose oil would change under it.
 */
export async function seedCatalog(db: Db, { allowRelabelWithStock = false }: { allowRelabelWithStock?: boolean } = {}) {
  if (!allowRelabelWithStock) {
    const conflicts = await relabelConflicts(db);
    if (conflicts.length > 0) {
      throw new Error(`Catalog not changed. These numbers switch to a different oil while holding stock or history:\n- ${conflicts.join("\n- ")}`);
    }
  }

  await db.insert(settings).values({ key: "fill_loss_pct", value: 2 }).onConflictDoNothing();

  for (const c of COLLECTIONS) {
    await db.insert(collections).values({ slug: c.slug, name: c.name, sortOrder: c.sortOrder }).onConflictDoNothing();
    const [collection] = await db.select().from(collections).where(eq(collections.slug, c.slug));

    await db
      .update(fragrances)
      .set({ status: "retired" })
      .where(and(eq(fragrances.collectionId, collection!.id), gt(fragrances.number, c.count)));

    for (let number = 1; number <= c.count; number++) {
      const slug = slugFor(c.slug, number);
      await db
        .insert(fragrances)
        .values({ collectionId: collection!.id, number, slug, status: "active" })
        .onConflictDoNothing();
      const [fragrance] = await db.select().from(fragrances).where(eq(fragrances.slug, slug));

      const copy = FRAGRANCE_COPY[slug];
      if (copy) {
        await db
          .update(fragrances)
          .set({
            mood: copy.mood,
            notesTop: copy.notesTop,
            notesMiddle: copy.notesMiddle,
            notesBase: copy.notesBase,
            scentColor: copy.scentColor,
            internalRef: copy.internalRef,
            inspiredBy: copy.inspiredBy ?? null,
          })
          .where(eq(fragrances.slug, slug));
      }

      for (const size of SIZES) {
        await db.insert(variants).values({ fragranceId: fragrance!.id, ...size }).onConflictDoNothing();
      }
      await db.insert(oilPools).values({ fragranceId: fragrance!.id }).onConflictDoNothing();
    }
  }

  for (const device of DEVICES) {
    await db.insert(devices).values(device).onConflictDoNothing();
    await db.update(devices).set({ name: device.name, priceCents: device.priceCents }).where(eq(devices.slug, device.slug));
  }
}

/** Give every pool that has no history an opening balance, recorded in the ledger. */
export async function seedOpeningBalances(db: Db, actorId: string, ml = OPENING_BALANCE_ML) {
  const pools = await db.select().from(oilPools);
  for (const pool of pools) {
    const [existing] = await db.select({ id: oilMovements.id }).from(oilMovements).where(eq(oilMovements.poolId, pool.id)).limit(1);
    if (existing) continue;
    await adjustPool(db, { poolId: pool.id, deltaMl: ml, reason: "receive", note: "Opening balance (seed data)", actorId });
  }
}

export async function ensureStaffUser(db: Db, auth: Auth, input: { email: string; password: string; name: string; role: "owner" | "staff" }) {
  const [existing] = await db.select().from(user).where(eq(user.email, input.email));
  if (!existing) {
    await auth.api.signUpEmail({ body: { email: input.email, password: input.password, name: input.name } });
  }
  const [updated] = await db.update(user).set({ role: input.role }).where(eq(user.email, input.email)).returning();
  return updated!;
}
