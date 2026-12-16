import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureStaffUser, relabelConflicts, seedCatalog } from "../src/db/seed-data.js";
import { fragrances, oilMovements } from "../src/db/schema.js";
import { reorderPlan } from "../src/inventory/maths.js";
import { OWNER, setup, type Ctx } from "./helpers.js";

let ctx: Ctx;
let owner: string;
let staff: string;
beforeAll(async () => {
  ctx = await setup();
  owner = await ctx.signIn(OWNER.email, OWNER.password);
  await ensureStaffUser(ctx.db, ctx.auth, { email: "packer@test.local", password: "packer-password-1", name: "Packer", role: "staff" });
  staff = await ctx.signIn("packer@test.local", "packer-password-1");
});
afterAll(() => ctx.close());

const ML_8OZ = 241.3; // 236.6 mL + 2% fill loss
const get = (cookie: string, url: string) => ctx.app.inject({ url, headers: { cookie } });
const send = (cookie: string, method: "POST" | "PATCH", url: string, payload?: object) =>
  ctx.app.inject({ method, url, headers: { cookie }, payload });
const variantOf = async (slug: string, size: string) =>
  (await ctx.app.inject({ url: `/fragrances/${slug}` })).json().variants.find((v: any) => v.size === size);
const poolFor = async (label: string) => (await get(owner, "/admin/inventory")).json().pools.find((p: any) => p.label === label);

let n = 0;
/** A guest order, paid through the real checkout + webhook path. */
async function paidOrder(slug: string, quantity: number, email: string, name = "Guest Buyer") {
  n++;
  const v = await variantOf(slug, "8 oz");
  const res = await ctx.app.inject({ method: "POST", url: "/checkout", payload: { items: [{ variantId: v.id, quantity }] } });
  const orderId = res.json().orderId as string;
  await ctx.completed(`evt_admin_${n}`, orderId, {
    amount_total: 7900 * quantity,
    payment_intent: `pi_admin_${n}`,
    customer_details: { email, name, address: { country: "US", line1: "1 Main St", city: "Belton", state: "TX", postal_code: "76513" } },
  });
  return { orderId, paymentIntent: `pi_admin_${n}` };
}
const order = async (id: string) => (await get(owner, `/admin/orders/${id}`)).json();
const fulfil = (cookie: string, id: string, payload: object) => send(cookie, "POST", `/admin/orders/${id}/fulfillment`, payload);

describe("fulfilment", () => {
  let id: string;

  it("puts a paid order in the packing queue", async () => {
    ({ orderId: id } = await paidOrder("boutique-no-02", 1, "ship.me@example.com"));
    const queue = (await get(staff, "/admin/orders?fulfillment=open")).json();
    expect(queue.orders.map((o: any) => o.id)).toContain(id);
    expect((await order(id)).fulfillmentStatus).toBe("unfulfilled");
  });

  it("tells whoever packs the supplier's name for the oil", async () => {
    expect((await order(id)).items).toMatchObject([{ description: "Boutique No. 02 · 8 oz", internalRef: "Big Sur · Fermin" }]);
    expect((await poolFor("Essentials No. 05")).internalRef).toBe("24K Magic · Maxair");
  });

  it("packs, refuses to ship UPS without a valid tracking number, then ships", async () => {
    expect((await fulfil(staff, id, { status: "packed" })).json()).toMatchObject({ fulfillmentStatus: "packed" });
    expect((await fulfil(staff, id, { status: "shipped" })).json().code).toBe("tracking_required");
    expect((await fulfil(staff, id, { status: "shipped", trackingNumber: "hello" })).json().code).toBe("bad_tracking");
    const shipped = (await fulfil(staff, id, { status: "shipped", trackingNumber: "1z 999 aa1 01 2345 6784" })).json();
    expect(shipped).toMatchObject({
      fulfillmentStatus: "shipped",
      carrier: "UPS",
      trackingNumber: "1Z999AA10123456784",
      trackingUrl: "https://www.ups.com/track?tracknum=1Z999AA10123456784",
    });
    expect(shipped.packedAt).toBeTruthy();
    expect(shipped.shippedAt).toBeTruthy();
    expect((await get(staff, "/admin/orders?fulfillment=open")).json().orders.map((o: any) => o.id)).not.toContain(id);
  });

  it("steps back only one stage at a time, with a reason", async () => {
    expect((await fulfil(staff, id, { status: "unfulfilled", note: "oops" })).json().code).toBe("bad_step");
    expect((await fulfil(staff, id, { status: "packed" })).json().code).toBe("note_required");
    const back = (await fulfil(staff, id, { status: "packed", note: "Label printed twice" })).json();
    expect(back).toMatchObject({ fulfillmentStatus: "packed", shippedAt: null });
    await fulfil(staff, id, { status: "delivered" }); // forward again, skipping a step; the tracking number is kept
    const o = await order(id);
    expect(o).toMatchObject({ fulfillmentStatus: "delivered", trackingNumber: "1Z999AA10123456784" });
    expect(o.events.map((e: any) => e.message)).toEqual([
      "Marked packed",
      "Marked shipped · UPS 1Z999AA10123456784",
      "Moved back to packed — Label printed twice",
      "Marked delivered · UPS 1Z999AA10123456784",
    ]);
    expect(o.events[0].actorEmail).toBe("packer@test.local");
  });

  it("handles Bell County hand delivery without tracking", async () => {
    const { orderId } = await paidOrder("boutique-no-02", 1, "local@example.com");
    const res = (await fulfil(staff, orderId, { status: "shipped", method: "local_delivery" })).json();
    expect(res).toMatchObject({ fulfillmentStatus: "shipped", deliveryMethod: "local_delivery", carrier: null, trackingNumber: null, trackingUrl: null });
  });

  it("refuses to fulfil an unpaid order", async () => {
    const v = await variantOf("boutique-no-02", "8 oz");
    const pending = (await ctx.app.inject({ method: "POST", url: "/checkout", payload: { items: [{ variantId: v.id, quantity: 1 }] } })).json();
    expect((await fulfil(staff, pending.orderId, { status: "packed" })).json().code).toBe("not_paid");
  });
});

describe("search and notes", () => {
  it("finds orders by number, email or name", async () => {
    const { orderId } = await paidOrder("essentials-no-01", 1, "Findable.Person@Example.com", "Findable Person");
    const number = (await order(orderId)).orderNumber;
    for (const q of [String(number), `#${number}`, "findable.person", "Findable Per"]) {
      const res = (await get(staff, `/admin/orders?q=${encodeURIComponent(q)}`)).json();
      expect(res.orders.map((o: any) => o.id)).toContain(orderId);
    }
    expect((await get(staff, "/admin/orders?q=nobody-like-this")).json()).toMatchObject({ orders: [], total: 0 });
  });

  it("adds staff notes to the timeline", async () => {
    const { orderId } = await paidOrder("essentials-no-01", 1, "note@example.com");
    expect((await send(staff, "POST", `/admin/orders/${orderId}/notes`, { message: "Customer asked for gift wrap" })).statusCode).toBe(201);
    expect((await send(staff, "POST", `/admin/orders/${orderId}/notes`, { message: "  " })).statusCode).toBe(400);
    expect((await order(orderId)).events).toMatchObject([{ type: "note", message: "Customer asked for gift wrap", actorEmail: "packer@test.local" }]);
  });
});

describe("refunds", () => {
  let id: string;
  let pi: string;
  let itemId: string;
  const refund = (cookie: string, orderId: string, payload: object) => send(cookie, "POST", `/admin/orders/${orderId}/refund`, payload);

  it("is owner-only", async () => {
    ({ orderId: id, paymentIntent: pi } = await paidOrder("boutique-no-03", 2, "refund.me@example.com"));
    itemId = (await order(id)).items[0].id;
    expect((await refund(staff, id, { amountCents: 100, note: "test" })).statusCode).toBe(403);
    expect(ctx.refunds).toHaveLength(0);
  });

  it("checks amounts and bottles before any money moves", async () => {
    expect((await refund(owner, id, { amountCents: 15801, note: "too much" })).json().code).toBe("too_much");
    expect((await refund(owner, id, { amountCents: 100, note: "x", restock: [] })).statusCode).toBe(400); // note too short
    const tooMany = await refund(owner, id, { amountCents: 7900, note: "three back", restock: [{ orderItemId: itemId, quantity: 3 }] });
    expect(tooMany.json().code).toBe("too_many");
    expect(ctx.refunds).toHaveLength(0);
  });

  it("refunds one of two bottles and puts its oil back", async () => {
    const before = await poolFor("Boutique No. 03");
    const res = await refund(owner, id, { amountCents: 7900, note: "One bottle arrived broken", restock: [{ orderItemId: itemId, quantity: 1 }] });
    expect(res.statusCode).toBe(200);
    expect(ctx.refunds.at(-1)).toMatchObject({ paymentIntentId: pi, amountCents: 7900, orderId: id });
    expect(res.json().order).toMatchObject({ status: "paid", refundedCents: 7900 });
    expect((await poolFor("Boutique No. 03")).onHandMl).toBe(before.onHandMl + ML_8OZ);
    const returns = await ctx.db.select().from(oilMovements).where(eq(oilMovements.orderId, id));
    expect(returns.filter((m) => m.reason === "return").map((m) => m.deltaMl)).toEqual([ML_8OZ]);
    const o = await order(id);
    expect(o.refundableCents).toBe(7900);
    expect(o.items[0].restockedQuantity).toBe(1);
    expect(o.events.map((e: any) => e.message)).toEqual([
      "Partial refund: $79.00 — One bottle arrived broken",
      `Returned 1 bottle(s) to stock (${ML_8OZ} mL)`,
    ]);
  });

  it("ignores the webhook echo of a refund it already recorded", async () => {
    const refundId = ctx.refunds.at(-1)!.id;
    const echo = await ctx.sendEvent({
      id: "evt_refund_echo",
      type: "refund.created",
      data: { object: { id: refundId, object: "refund", amount: 7900, status: "succeeded", payment_intent: pi, metadata: { order_id: id } } },
    });
    expect(echo.json().result).toBe("refund_already_recorded");
    expect((await order(id)).refundedCents).toBe(7900);
  });

  it("marks the order refunded once the whole amount is back, and stops fulfilment", async () => {
    const res = await refund(owner, id, { amountCents: 7900, note: "Customer changed their mind" });
    expect(res.json().order).toMatchObject({ status: "refunded", refundedCents: 15800 });
    expect((await refund(owner, id, { amountCents: 1, note: "again" })).json().code).toBe("not_refundable");
    expect((await fulfil(staff, id, { status: "packed" })).json().code).toBe("not_paid");
  });

  it("picks up a refund made in the Stripe dashboard by payment intent", async () => {
    const { orderId, paymentIntent } = await paidOrder("boutique-no-03", 1, "dash@example.com");
    const res = await ctx.sendEvent({
      id: "evt_dash_refund",
      type: "refund.created",
      data: { object: { id: "re_dashboard_1", object: "refund", amount: 2000, status: "succeeded", payment_intent: paymentIntent, metadata: {}, reason: "requested_by_customer" } },
    });
    expect(res.json().result).toBe("refund_recorded");
    const o = await order(orderId);
    expect(o).toMatchObject({ status: "paid", refundedCents: 2000 });
    expect(o.events.at(-1).message).toBe("Partial refund: $20.00 (made in Stripe) — Stripe reason: requested_by_customer");
    const unknown = await ctx.sendEvent({
      id: "evt_unknown_refund",
      type: "refund.created",
      data: { object: { id: "re_unknown", object: "refund", amount: 100, status: "succeeded", payment_intent: "pi_nobody", metadata: {} } },
    });
    expect(unknown.json().result).toBe("unknown_order");
  });
});

describe("staff subscription actions", () => {
  let subId: string;
  const base = () => `/admin/subscriptions/${subId}`;

  it("starts an active subscription", async () => {
    const carol = await ctx.signUp("carol@test.local");
    const v = await variantOf("essentials-no-02", "8 oz");
    const res = await send(carol, "POST", "/account/subscriptions/checkout", { variantId: v.id, cadenceDays: 30 });
    subId = res.json().subscriptionId;
    await ctx.invoiceEvent("invoice.paid", "evt_carol_1", subId, { stripeSubscriptionId: "sub_carol" });
    expect((await get(staff, base())).json()).toMatchObject({ status: "active", customerEmail: "carol@test.local", shipments: [{ status: "paid" }] });
  });

  it("changes the shipping address", async () => {
    const bad = await send(staff, "PATCH", `${base()}/address`, { name: "Carol", address: { line1: "2 Oak", city: "Temple", state: "Texas", postal_code: "76501", country: "US" } });
    expect(bad.statusCode).toBe(400);
    const ok = await send(staff, "PATCH", `${base()}/address`, { name: "Carol C", address: { line1: "2 Oak", city: "Temple", state: "tx", postal_code: "76501", country: "US" } });
    expect(ok.json()).toMatchObject({ shippingName: "Carol C", shippingAddress: { state: "TX", line2: null } });
  });

  it("pauses and resumes, keeping the held oil", async () => {
    const held = (await get(staff, base())).json().heldMl;
    expect((await send(staff, "POST", `${base()}/pause`)).json().pausedAt).toBeTruthy();
    expect(ctx.paused).toContain("sub_carol");
    expect((await send(staff, "POST", `${base()}/skip`)).json().code).toBe("paused");
    expect((await send(staff, "POST", `${base()}/pause`)).json().code).toBe("already_paused");
    expect((await get(staff, "/admin/subscriptions?status=paused")).json().subscriptions.map((s: any) => s.id)).toEqual([subId]);
    const resumed = (await send(staff, "POST", `${base()}/resume`)).json();
    expect(resumed).toMatchObject({ pausedAt: null, heldMl: held });
    expect(ctx.resumed).toContain("sub_carol");
  });

  it("skips and cancels on the customer's behalf", async () => {
    expect((await send(staff, "POST", `${base()}/skip`)).json().skippedShipmentAt).toBeTruthy();
    const cancelled = (await send(staff, "POST", `${base()}/cancel`)).json();
    expect(cancelled).toMatchObject({ cancelAtPeriodEnd: true, heldMl: 0 });
    const moves = (await get(staff, base())).json().movements;
    expect(moves[0]).toMatchObject({ reason: "release", note: "Cancelled by staff" });
  });
});

describe("reorder point", () => {
  it("does the maths in tenths", () => {
    // 3,000 mL sold in 30 days = 100 mL/day; 30 + 14 days → 4,400 mL, plus 500 held.
    expect(reorderPlan({ soldMl: 3000, availableMl: 4000, heldForSubscriptionsMl: 500, leadTimeDays: 30, safetyDays: 14 })).toEqual({
      dailyMlSold: 100,
      reorderPointMl: 4900,
      daysOfCover: 40,
      belowReorderPoint: true,
      // target 100 × 74 + 500 = 7,900, less 4,000 available
      suggestedOrderMl: 3900,
    });
    expect(reorderPlan({ soldMl: 0, availableMl: 5000, heldForSubscriptionsMl: 0, leadTimeDays: 30, safetyDays: 14 })).toEqual({
      dailyMlSold: 0,
      reorderPointMl: 0,
      daysOfCover: null,
      belowReorderPoint: false,
      suggestedOrderMl: 0,
    });
  });

  it("reports recent sales per pool and lets only the owner change lead times", async () => {
    const pool = await poolFor("Boutique No. 03");
    expect(pool.soldLast30DaysMl).toBeCloseTo(ML_8OZ * 3, 1);
    expect(reorderPlan({ soldMl: 3001, availableMl: 4000, heldForSubscriptionsMl: 0, leadTimeDays: 30, safetyDays: 14 }).suggestedOrderMl).toBe(3500); // 7,402.5 − 4,000 → up to 3,500
    expect(pool.reorder.dailyMlSold).toBeCloseTo((ML_8OZ * 3) / 30, 1);
    const url = `/admin/inventory/${pool.poolId}/settings`;
    expect((await send(staff, "PATCH", url, { leadTimeDays: 45 })).statusCode).toBe(403);
    expect((await send(owner, "PATCH", url, {})).statusCode).toBe(400);
    expect((await send(owner, "PATCH", url, { leadTimeDays: 45, safetyDays: 7 })).json().pool).toMatchObject({ leadTimeDays: 45, safetyDays: 7 });
    expect((await poolFor("Boutique No. 03")).reorder.reorderPointMl).toBeGreaterThan(pool.reorder.reorderPointMl);
  });
});

describe("customers", () => {
  it("merges guest orders and accounts by email", async () => {
    await paidOrder("essentials-no-03", 1, "Carol@Test.local", "Carol Guest");
    const list = (await get(staff, "/admin/customers?q=carol")).json();
    expect(list.customers).toMatchObject([{ key: "carol@test.local", hasAccount: true, orderCount: 2 }]);
    const detail = (await get(staff, `/admin/customers/${encodeURIComponent("carol@test.local")}`)).json();
    expect(detail.account.email).toBe("carol@test.local");
    expect(detail.orders).toHaveLength(2);
    expect(detail.subscriptions).toHaveLength(1);
    expect(detail.summary.spentCents).toBe(6320 + 7900);
  });

  it("nets refunds out of spend and 404s an unknown email", async () => {
    const refunded = (await get(staff, `/admin/customers/${encodeURIComponent("refund.me@example.com")}`)).json();
    expect(refunded.summary).toMatchObject({ orderCount: 1, spentCents: 0, refundedCents: 15800 });
    expect((await get(staff, "/admin/customers/nobody%40example.com")).statusCode).toBe(404);
  });
});

describe("dashboard", () => {
  it("shows the packing queue and net revenue", async () => {
    const d = (await get(staff, "/admin/dashboard")).json();
    expect(d.shipping.toShip).toBeGreaterThan(0);
    expect(d.shipping.oldestPaidAt).toBeTruthy();
    expect(Array.isArray(d.belowReorderPoint)).toBe(true);
    expect(d.subscriptions).toHaveProperty("pausedSubscribers", 0);
  });
});

describe("catalog seed guard", () => {
  const refOf = async (slug: string) => (await ctx.db.select().from(fragrances).where(eq(fragrances.slug, slug)))[0]!.internalRef;

  it("finds nothing to stop when no number switches oils", async () => {
    expect(await relabelConflicts(ctx.db)).toEqual([]);
    await seedCatalog(ctx.db); // the same oil with the supplier added is not a switch
  });

  it("writes nothing when a number holding stock would switch to a different oil", async () => {
    await ctx.db.update(fragrances).set({ internalRef: "Hilton" }).where(eq(fragrances.slug, "essentials-no-01"));
    await ctx.db.update(fragrances).set({ mood: "Old copy." }).where(eq(fragrances.slug, "boutique-no-01"));
    expect(await relabelConflicts(ctx.db)).toEqual([expect.stringMatching(/^essentials-no-01 would change from "Hilton" to "Cabana · Maxair"/)]);
    await expect(seedCatalog(ctx.db)).rejects.toThrow(/essentials-no-01/);
    expect(await refOf("essentials-no-01")).toBe("Hilton");
    expect((await ctx.db.select().from(fragrances).where(eq(fragrances.slug, "boutique-no-01")))[0]!.mood).toBe("Old copy.");
  });

  it("relabels when told the stock is placeholder", async () => {
    await seedCatalog(ctx.db, { allowRelabelWithStock: true });
    expect(await refOf("essentials-no-01")).toBe("Cabana · Maxair");
  });

  it("refuses to retire a number that holds stock", async () => {
    const [boutique] = await ctx.db.select().from(fragrances).where(eq(fragrances.slug, "boutique-no-05"));
    // Stand-in for a number dropped from the line-up: move No. 05 out to No. 09.
    await ctx.db.update(fragrances).set({ number: 9 }).where(eq(fragrances.id, boutique!.id));
    expect(await relabelConflicts(ctx.db)).toEqual([expect.stringMatching(/^boutique-no-05 would be retired/)]);
    await expect(seedCatalog(ctx.db)).rejects.toThrow(/would be retired/);
    await ctx.db.update(fragrances).set({ number: 5 }).where(eq(fragrances.id, boutique!.id));
  });
});
