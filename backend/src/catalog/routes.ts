import { asc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { Db } from "../db/client.js";
import { collections, devices, fragrances, variants } from "../db/schema.js";
import { getFillLossPct } from "../inventory/service.js";
import { sellableUnits } from "../inventory/maths.js";
import { CADENCE_DAYS, subscriptionPriceCents } from "../subscriptions/pricing.js";

/** Machines the shop sells. Other device rows stay on the admin inventory only. */
export const SHOP_DEVICE_SLUGS = new Set(["essential", "studio", "home", "estate"]);

const pad = (n: number) => String(n).padStart(2, "0");

export const fragranceLabel = (collectionName: string, number: number) => `${collectionName} No. ${pad(number)}`;

type FragranceRow = Awaited<ReturnType<typeof loadActive>>[number];

function loadActive(db: Db) {
  return db.query.fragrances.findMany({
    where: eq(fragrances.status, "active"),
    orderBy: [asc(fragrances.number)],
    with: { collection: true, pool: true, variants: { orderBy: [asc(variants.volumeMl)] } },
  });
}

/** Public shape. internalRef and raw oil volumes are deliberately left out. */
function present(f: FragranceRow, fillLossPct: number) {
  return {
    id: f.id,
    slug: f.slug,
    collection: { slug: f.collection.slug, name: f.collection.name },
    number: f.number,
    label: fragranceLabel(f.collection.name, f.number),
    name: f.marketedName,
    mood: f.mood,
    notes: { top: f.notesTop, middle: f.notesMiddle, base: f.notesBase },
    scentColor: f.scentColor,
    variants: f.variants
      .filter((v) => v.active)
      .map((v) => {
        const sellable = f.pool ? sellableUnits(f.pool.onHandMl, f.pool.reservedMl, v.volumeMl, fillLossPct) : 0;
        return {
          id: v.id,
          size: v.sizeLabel,
          priceCents: v.priceCents,
          sellable,
          inStock: sellable > 0,
          // A new subscriber needs oil for the first bottle and the next one.
          subscription: { priceCents: subscriptionPriceCents(v.priceCents), cadences: CADENCE_DAYS, available: sellable >= 2 },
        };
      }),
  };
}

export function catalogRoutes(db: Db) {
  return async (app: FastifyInstance) => {
    app.get("/catalog", async () => {
      const [cols, rows, fillLossPct, machines] = await Promise.all([
        db.select().from(collections).orderBy(asc(collections.sortOrder)),
        loadActive(db),
        getFillLossPct(db),
        db.select().from(devices).orderBy(asc(devices.name)),
      ]);
      return {
        devices: machines
          .filter((device) => SHOP_DEVICE_SLUGS.has(device.slug))
          .map((device) => {
            const sellable = device.onHand - device.reserved;
            return { slug: device.slug, name: device.name, priceCents: device.priceCents, sellable, inStock: sellable > 0 };
          }),
        collections: cols.map((c) => ({
          slug: c.slug,
          name: c.name,
          description: c.description,
          fragrances: rows.filter((f) => f.collectionId === c.id).map((f) => present(f, fillLossPct)),
        })),
      };
    });

    app.get<{ Params: { slug: string } }>("/fragrances/:slug", async (req, reply) => {
      const [rows, fillLossPct] = await Promise.all([loadActive(db), getFillLossPct(db)]);
      const found = rows.find((f) => f.slug === req.params.slug);
      if (!found) return reply.code(404).send({ error: "Fragrance not found" });
      return present(found, fillLossPct);
    });
  };
}
