import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cancelPendingOrder, releaseStaleOrders } from "../src/checkout/routes.js";
import { devices, oilMovements, oilPools, orders } from "../src/db/schema.js";
import { OWNER, setup, type Ctx } from "./helpers.js";

let ctx: Ctx;
let cookie: string;
beforeAll(async () => {
  ctx = await setup();
  cookie = await ctx.signIn(OWNER.email, OWNER.password);
});
afterAll(() => ctx.close());

const fragrance = async (slug: string) => (await ctx.app.inject({ url: `/fragrances/${slug}` })).json();
const variantOf = async (slug: string, size: string) => (await fragrance(slug)).variants.find((v: any) => v.size === size);
const inventory = async () => (await ctx.app.inject({ url: "/admin/inventory", headers: { cookie } })).json();
const poolFor = async (label: string) => (await inventory()).pools.find((p: any) => p.label === label);
const checkout = (items: { variantId: string; quantity: number }[]) =>
  ctx.app.inject({ method: "POST", url: "/checkout", payload: { items } });

describe("catalog", () => {
  it("lists eleven fragrances in two collections", async () => {
    const body = (await ctx.app.inject({ url: "/catalog" })).json();
    expect(body.collections.map((c: any) => [c.name, c.fragrances.length])).toEqual([["Boutique", 5], ["Essentials", 6]]);
  });

  it("shows sellable counts per size and hides internal data", async () => {
    const f = await fragrance("boutique-no-01");
    expect(f.label).toBe("Boutique No. 01");
    expect(f.name).toBeNull();
    expect(f.mood).toBe("Fresh bergamot meets rich mahogany and soft musk in a beautifully balanced composition.");
    expect(f.notes).toEqual({ top: ["Bergamot"], middle: ["Mahogany"], base: ["Soft musk"] });
    expect(f.variants.map((v: any) => [v.size, v.priceCents, v.sellable])).toEqual([["8 oz", 7900, 20], ["16 oz", 12000, 10]]);
    expect(JSON.stringify(f)).not.toMatch(/internalRef|onHandMl|reservedMl|Mesa Verde|Fermin/);
  });

  it("names each essential for the master guide", async () => {
    expect((await poolFor("Essentials No. 01")).inspiredBy).toBe("The Ritz-Carlton");
    expect((await poolFor("Essentials No. 02")).inspiredBy).toBe("Westin Hotels");
    expect((await inventory()).pools.filter((p: { label: string; status: string }) => p.status === "active" && p.label.startsWith("Boutique"))).toHaveLength(5);
    expect((await inventory()).devices.map((d: { slug: string; onHand: number }) => [d.slug, d.onHand])).toEqual([
      ["essential", 0],
      ["estate", 0],
      ["home", 0],
      ["studio", 0],
    ]);
  });

  it("keeps supplier names out of the public catalog", async () => {
    const body = (await ctx.app.inject({ url: "/catalog" })).body;
    expect(body).not.toMatch(/internalRef|Maxair|Fermin|Cabana|Chandelier|Sanders/);
  });

  it("404s an unknown fragrance", async () => {
    expect((await ctx.app.inject({ url: "/fragrances/nope" })).statusCode).toBe(404);
  });

  it("keeps a non-shop device on the admin inventory and out of the public catalog", async () => {
    await ctx.db.insert(devices).values({ slug: "card-check", name: "Card check", priceCents: 100, onHand: 5 });
    const catalog = (await ctx.app.inject({ url: "/catalog" })).json();
    expect(catalog.devices.map((d: { slug: string }) => d.slug).sort()).toEqual(["essential", "estate", "home", "studio"]);

    const listed = (await inventory()).devices.find((d: { slug: string }) => d.slug === "card-check");
    expect(listed).toMatchObject({ name: "Card check", onHand: 5 });
    const adjusted = await ctx.app.inject({
      method: "POST",
      url: `/admin/inventory/devices/${listed.deviceId}/adjust`,
      headers: { cookie },
      payload: { delta: 2, reason: "receive", note: "Staff can still receive this row" },
    });
    expect(adjusted.statusCode).toBe(200);
    expect(adjusted.json().device.onHand).toBe(7);

    const refused = await ctx.app.inject({ method: "POST", url: "/checkout", payload: { devices: [{ slug: "card-check", quantity: 1 }] } });
    expect(refused.statusCode).toBe(404);
  });
});

describe("admin access", () => {
  it("rejects anonymous callers", async () => {
    for (const url of ["/admin/orders", "/admin/inventory", "/admin/dashboard"]) {
      expect((await ctx.app.inject({ url })).statusCode).toBe(401);
    }
  });

  it("rejects a signed-in customer, and sign-up cannot grant itself a role", async () => {
    const res = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      payload: { email: "shopper@test.local", password: "shopper-password-1", name: "Shopper", role: "owner" },
    });
    // Better Auth may refuse the extra field outright or ignore it; either way no staff access results.
    if (res.statusCode !== 200) {
      await ctx.app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        payload: { email: "shopper@test.local", password: "shopper-password-1", name: "Shopper" },
      });
    }
    const customerCookie = await ctx.signIn("shopper@test.local", "shopper-password-1");
    expect((await ctx.app.inject({ url: "/admin/orders", headers: { cookie: customerCookie } })).statusCode).toBe(403);
  });

  it("lets the owner in", async () => {
    const me = await ctx.app.inject({ url: "/admin/me", headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ email: OWNER.email, role: "owner" });
  });
});

describe("checkout → payment → oil deduction", () => {
  let orderId: string;

  it("reserves oil when checkout starts", async () => {
    const v = await variantOf("boutique-no-01", "8 oz");
    const res = await checkout([{ variantId: v.id, quantity: 1 }]);
    expect(res.statusCode).toBe(200);
    orderId = res.json().orderId;
    expect(res.json().url).toMatch(/^https:\/\/checkout\.test\//);
    expect(ctx.sessions.at(-1)).toMatchObject({ orderId, lines: [{ name: "Boutique No. 01 · 8 oz", unitAmountCents: 7900, quantity: 1 }] });

    const pool = await poolFor("Boutique No. 01");
    expect(pool).toMatchObject({ onHandMl: 5000, reservedMl: 241.3, availableMl: 4758.7 });
    expect((await variantOf("boutique-no-01", "8 oz")).sellable).toBe(19);
  });

  it("deducts the oil once payment completes", async () => {
    const res = await ctx.completed("evt_paid_1", orderId);
    expect(res.json()).toEqual({ received: true, result: "paid" });

    const pool = await poolFor("Boutique No. 01");
    expect(pool).toMatchObject({ onHandMl: 4758.7, reservedMl: 0, availableMl: 4758.7 });
    expect(pool.sizes.map((s: any) => s.sellable)).toEqual([19, 9]);
  });

  it("ignores a redelivered event and a second event for the same order", async () => {
    expect((await ctx.completed("evt_paid_1", orderId)).json().result).toBe("duplicate");
    expect((await ctx.completed("evt_paid_other", orderId)).json().result).toBe("already_paid");
    expect((await poolFor("Boutique No. 01")).onHandMl).toBe(4758.7);
  });

  it("shows the paid order and its ledger entries in admin", async () => {
    const order = (await ctx.app.inject({ url: `/admin/orders/${orderId}`, headers: { cookie } })).json();
    expect(order).toMatchObject({ status: "paid", totalCents: 7900, email: "buyer@example.com", stripePaymentIntentId: "pi_test_1" });
    expect(order.items).toHaveLength(1);
    expect(order.items[0]).toMatchObject({ description: "Boutique No. 01 · 8 oz", quantity: 1, mlConsumed: 241.3 });
    expect(order.movements.map((m: any) => [m.reason, m.deltaMl, m.reservedDeltaMl])).toEqual([
      ["reservation", 0, 241.3],
      ["sale", -241.3, -241.3],
    ]);
    const list = (await ctx.app.inject({ url: "/admin/orders?status=paid", headers: { cookie } })).json();
    expect(list.orders.map((o: any) => o.id)).toContain(orderId);
  });

  it("reports this month's revenue on the dashboard", async () => {
    const dash = (await ctx.app.inject({ url: "/admin/dashboard", headers: { cookie } })).json();
    expect(dash).toMatchObject({ revenueCents: 7900, orderCount: 1 });
    expect(dash.lowestPools[0].label).toBe("Boutique No. 01");
  });

  it("keeps the cached pool totals equal to the ledger", async () => {
    const pools = await ctx.db.select().from(oilPools);
    for (const pool of pools) {
      const [sum] = await ctx.db
        .select({
          onHand: sql<number>`coalesce(sum(${oilMovements.deltaMl}), 0)::float8`,
          reserved: sql<number>`coalesce(sum(${oilMovements.reservedDeltaMl}), 0)::float8`,
        })
        .from(oilMovements)
        .where(eq(oilMovements.poolId, pool.id));
      expect([pool.onHandMl, pool.reservedMl]).toEqual([sum!.onHand, sum!.reserved]);
    }
  });
});

describe("diffuser stock", () => {
  it("holds a unit at checkout and takes it off the shelf when paid", async () => {
    const received = await ctx.app.inject({
      method: "POST",
      url: `/admin/inventory/devices/${(await ctx.db.select().from(devices).where(eq(devices.slug, "home")))[0]!.id}/adjust`,
      headers: { cookie },
      payload: { delta: 2, reason: "receive", note: "Two Home units on the shelf" },
    });
    expect(received.statusCode).toBe(200);

    const started = await ctx.app.inject({ method: "POST", url: "/checkout", payload: { devices: [{ slug: "home", quantity: 1 }] } });
    expect(started.statusCode).toBe(200);
    const orderId = started.json().orderId as string;
    expect(ctx.sessions.at(-1)?.lines).toEqual([{ name: "Aironé Home", unitAmountCents: 24900, quantity: 1 }]);
    expect((await ctx.db.select().from(devices).where(eq(devices.slug, "home")))[0]).toMatchObject({ onHand: 2, reserved: 1 });

    expect((await ctx.completed("evt_device_paid", orderId, { amount_total: 24900 })).json().result).toBe("paid");
    expect((await ctx.db.select().from(devices).where(eq(devices.slug, "home")))[0]).toMatchObject({ onHand: 1, reserved: 0 });

    const refused = await ctx.app.inject({ method: "POST", url: "/checkout", payload: { devices: [{ slug: "studio", quantity: 1 }] } });
    expect(refused.statusCode).toBe(409);
  });
});

describe("holds that do not turn into sales", () => {
  it("releases the hold when the session expires", async () => {
    const v = await variantOf("boutique-no-02", "16 oz");
    const { orderId } = (await checkout([{ variantId: v.id, quantity: 2 }])).json();
    expect((await poolFor("Boutique No. 02")).reservedMl).toBe(965.4);

    const res = await ctx.sendEvent({
      id: "evt_expired_1",
      type: "checkout.session.expired",
      data: { object: { id: "cs_x", object: "checkout.session", payment_status: "unpaid", metadata: { order_id: orderId } } },
    });
    expect(res.json().result).toBe("released");
    expect(await poolFor("Boutique No. 02")).toMatchObject({ onHandMl: 5000, reservedMl: 0 });
    const [order] = await ctx.db.select().from(orders).where(eq(orders.id, orderId));
    expect(order!.status).toBe("cancelled");
  });

  it("still records the sale if payment arrives after the hold was released", async () => {
    const v = await variantOf("boutique-no-03", "8 oz");
    const { orderId } = (await checkout([{ variantId: v.id, quantity: 1 }])).json();
    await cancelPendingOrder(ctx.db, orderId);
    expect((await poolFor("Boutique No. 03")).reservedMl).toBe(0);

    expect((await ctx.completed("evt_late_paid", orderId)).json().result).toBe("paid");
    expect(await poolFor("Boutique No. 03")).toMatchObject({ onHandMl: 4758.7, reservedMl: 0 });
  });

  it("releases the hold if the payment provider fails, and charges nothing", async () => {
    const v = await variantOf("boutique-no-04", "8 oz");
    ctx.gateway.fail = true;
    const res = await checkout([{ variantId: v.id, quantity: 1 }]);
    ctx.gateway.fail = false;
    expect(res.statusCode).toBe(502);
    expect(await poolFor("Boutique No. 04")).toMatchObject({ onHandMl: 5000, reservedMl: 0 });
  });

  it("sweeps holds that were never resolved", async () => {
    const v = await variantOf("boutique-no-05", "8 oz");
    const { orderId } = (await checkout([{ variantId: v.id, quantity: 1 }])).json();
    expect(await releaseStaleOrders(ctx.db, 60)).toBe(0);
    await ctx.db.update(orders).set({ createdAt: new Date(Date.now() - 2 * 3600_000) }).where(eq(orders.id, orderId));
    expect(await releaseStaleOrders(ctx.db, 60)).toBe(1);
    expect((await poolFor("Boutique No. 05")).reservedMl).toBe(0);
  });
});

describe("stock limits", () => {
  it("refuses more than the pool can fill, across sizes of one fragrance", async () => {
    const eight = await variantOf("essentials-no-01", "8 oz");
    const sixteen = await variantOf("essentials-no-01", "16 oz");
    // 10 × 482.7 + 1 × 241.3 = 5068.3 mL, more than the 5000 mL on hand.
    const res = await checkout([{ variantId: sixteen.id, quantity: 10 }, { variantId: eight.id, quantity: 1 }]);
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe("insufficient_stock");
    expect((await poolFor("Essentials No. 01")).reservedMl).toBe(0);
    const [{ n }] = (await ctx.db.execute(sql`select count(*)::int as n from orders where status = 'pending'`)).rows as any;
    expect(n).toBe(0);
  });

  it("never oversells when two checkouts race for the last bottles", async () => {
    const v = await variantOf("essentials-no-02", "16 oz");
    // Ten bottles fit; eight shoppers each ask for two at the same moment, so exactly five succeed.
    const results = await Promise.all(Array.from({ length: 8 }, () => checkout([{ variantId: v.id, quantity: 2 }])));
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 200, 200, 200, 200, 409, 409, 409]);
    expect(await poolFor("Essentials No. 02")).toMatchObject({ reservedMl: 4827, availableMl: 173 });
  });

  it("marks a size sold out after an admin adjustment and rejects checkout for it", async () => {
    const pool = await poolFor("Essentials No. 03");
    const adjust = await ctx.app.inject({
      method: "POST",
      url: `/admin/inventory/${pool.poolId}/adjust`,
      headers: { cookie },
      payload: { deltaMl: -4700, reason: "adjustment", note: "Spill during decanting" },
    });
    expect(adjust.statusCode).toBe(200);
    expect(adjust.json().pool.onHandMl).toBe(300);

    const f = await fragrance("essentials-no-03");
    expect(f.variants.map((v: any) => [v.size, v.sellable, v.inStock])).toEqual([["8 oz", 1, true], ["16 oz", 0, false]]);
    const sixteen = f.variants[1];
    expect((await checkout([{ variantId: sixteen.id, quantity: 1 }])).statusCode).toBe(409);

    const log = (await ctx.app.inject({ url: `/admin/inventory/${pool.poolId}/movements`, headers: { cookie } })).json();
    expect(log.movements[0]).toMatchObject({ reason: "adjustment", deltaMl: -4700, note: "Spill during decanting", actorEmail: OWNER.email });

    const received = await ctx.app.inject({
      method: "POST",
      url: `/admin/inventory/${pool.poolId}/adjust`,
      headers: { cookie },
      payload: { deltaMl: 500, reason: "receive", note: "Bottle of oil received" },
    });
    expect(received.statusCode).toBe(200);
    expect((await fragrance("essentials-no-03")).variants[1]).toMatchObject({ inStock: true });
  });

  it("requires a note for adjustments and a positive amount for receipts", async () => {
    const pool = await poolFor("Essentials No. 04");
    const post = (payload: object) =>
      ctx.app.inject({ method: "POST", url: `/admin/inventory/${pool.poolId}/adjust`, headers: { cookie }, payload });
    expect((await post({ deltaMl: 100, reason: "adjustment" })).statusCode).toBe(400);
    expect((await post({ deltaMl: 100, reason: "adjustment", note: "  " })).statusCode).toBe(400);
    expect((await post({ deltaMl: -100, reason: "receive", note: "wrong sign" })).statusCode).toBe(400);
    expect((await post({ deltaMl: 0, reason: "adjustment", note: "nothing" })).statusCode).toBe(400);
    expect((await poolFor("Essentials No. 04")).onHandMl).toBe(5000);
  });
});

describe("request validation", () => {
  it("rejects bad checkout bodies and unknown variants", async () => {
    expect((await checkout([])).statusCode).toBe(400);
    expect((await checkout([{ variantId: "not-a-uuid", quantity: 1 }])).statusCode).toBe(400);
    expect((await checkout([{ variantId: "00000000-0000-4000-8000-000000000000", quantity: 1 }])).statusCode).toBe(404);
  });

  it("rejects webhooks with a bad or missing signature", async () => {
    const payload = JSON.stringify({ id: "evt_forged", type: "checkout.session.completed", data: { object: {} } });
    const bad = await ctx.app.inject({
      method: "POST",
      url: "/webhooks/stripe",
      headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=deadbeef" },
      payload,
    });
    expect(bad.statusCode).toBe(400);
    const none = await ctx.app.inject({ method: "POST", url: "/webhooks/stripe", headers: { "content-type": "application/json" }, payload });
    expect(none.statusCode).toBe(400);
  });
});
