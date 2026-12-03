import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fragrances, orderItems, orders } from "../src/db/schema.js";
import { setup, type Ctx } from "./helpers.js";

let ctx: Ctx;
let number: number;

beforeAll(async () => {
  ctx = await setup();
  const fragrance = await ctx.db.query.fragrances.findFirst({
    where: eq(fragrances.slug, "boutique-no-01"),
    with: { variants: true, pool: true },
  });
  if (!fragrance?.pool) throw new Error("boutique-no-01 is not seeded");
  const variant = fragrance.variants.find((v) => v.sizeLabel === "8 oz");
  if (!variant) throw new Error("8 oz variant is missing");

  const [order] = await ctx.db
    .insert(orders)
    .values({
      status: "paid",
      email: "Buyer@Example.com",
      subtotalCents: 7900,
      totalCents: 7900,
      carrier: "UPS",
      trackingNumber: "1Z999AA10123456784",
      refundedCents: 0,
    })
    .returning();
  if (!order) throw new Error("order insert failed");
  number = order.orderNumber;

  await ctx.db.insert(orderItems).values({
    orderId: order.id,
    variantId: variant.id,
    poolId: fragrance.pool.id,
    description: "Boutique No. 01 · 8 oz",
    quantity: 1,
    unitPriceCents: 7900,
    mlConsumed: 241.3,
  });
});
afterAll(() => ctx.close());

const lookup = (query: string) => ctx.app.inject({ url: `/orders/lookup${query}` });

describe("guest order lookup", () => {
  it("returns the order when the number and email match", async () => {
    const res = await lookup(`?number=${number}&email=Buyer@Example.com`);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toEqual({
      orderNumber: number,
      status: "paid",
      fulfillmentStatus: "unfulfilled",
      deliveryMethod: "ups",
      carrier: "UPS",
      trackingNumber: "1Z999AA10123456784",
      items: [{ description: "Boutique No. 01 · 8 oz", quantity: 1, unitPriceCents: 7900 }],
      subtotalCents: 7900,
      totalCents: 7900,
      refundedCents: 0,
    });
    expect(JSON.stringify(body)).not.toMatch(/ml|poolId|stripe|userId|internalRef/i);
  });

  it("accepts a hash prefix and a differently cased, padded email", async () => {
    const res = await lookup(`?number=${encodeURIComponent(`#${number}`)}&email=${encodeURIComponent("  buyer@example.com ")}`);
    expect(res.statusCode).toBe(200);
    expect(res.json().orderNumber).toBe(number);
  });

  it("hides a wrong email the same way as an unknown number", async () => {
    const wrongEmail = await lookup(`?number=${number}&email=other@example.com`);
    const unknown = await lookup("?number=999999&email=Buyer@Example.com");
    const notANumber = await lookup("?number=abc&email=Buyer@Example.com");
    expect(wrongEmail.statusCode).toBe(404);
    expect(unknown.statusCode).toBe(404);
    expect(notANumber.statusCode).toBe(404);
    expect(wrongEmail.json()).toEqual({ error: "Order not found" });
    expect(unknown.json()).toEqual(wrongEmail.json());
    expect(notANumber.json()).toEqual(wrongEmail.json());
  });

  it("rejects a missing number or email", async () => {
    expect((await lookup("?email=buyer@example.com")).statusCode).toBe(400);
    expect((await lookup(`?number=${number}`)).statusCode).toBe(400);
    expect((await lookup("?number=&email=")).statusCode).toBe(400);
  });
});
