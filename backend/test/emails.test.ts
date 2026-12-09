import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { orders } from "../src/db/schema.js";
import { OWNER, setup, type Ctx } from "./helpers.js";

let ctx: Ctx;
let owner: string;

beforeAll(async () => {
  ctx = await setup();
  owner = await ctx.signIn(OWNER.email, OWNER.password);
});
afterAll(() => ctx.close());

const TRACKING = "1Z999AA10123456784";
const to = (email: string) => ctx.sent.filter((message) => message.to === email);
const bodyOf = (email: string) => to(email).map((message) => `${message.subject}\n${message.text}\n${message.html}`).join("\n");

async function variant(slug: string) {
  const page = await ctx.app.inject({ url: `/fragrances/${slug}` });
  return page.json().variants.find((v: { size: string; id: string }) => v.size === "8 oz") as { id: string };
}

/** A paid guest order. Returns the ids needed to replay the webhook. */
async function pay(slug: string, email: string, name = "Ada Buyer") {
  const n = ctx.sent.length + 1;
  const v = await variant(slug);
  const created = await ctx.app.inject({ method: "POST", url: "/checkout", payload: { items: [{ variantId: v.id, quantity: 1 }] } });
  const orderId = created.json().orderId as string;
  const eventId = `evt_mail_${email}_${n}`;
  const paymentIntent = `pi_mail_${email}_${n}`;
  const paid = await ctx.completed(eventId, orderId, {
    amount_total: 7900,
    payment_intent: paymentIntent,
    customer_details: {
      email,
      name,
      address: { line1: "9 Oak", city: "Belton", state: "TX", postal_code: "76513", country: "US" },
    },
  });
  expect(paid.json().result).toBe("paid");
  return { orderId, eventId, paymentIntent };
}

const fulfil = (id: string, payload: object) =>
  ctx.app.inject({ method: "POST", url: `/admin/orders/${id}/fulfillment`, headers: { cookie: owner }, payload });

describe("order emails", () => {
  it("confirms a paid order once, and stays quiet when checkout expires", async () => {
    const v = await variant("boutique-no-02");
    const created = await ctx.app.inject({ method: "POST", url: "/checkout", payload: { items: [{ variantId: v.id, quantity: 1 }] } });
    const before = ctx.sent.length;
    const expired = await ctx.sendEvent({
      id: "evt_mail_expired",
      type: "checkout.session.expired",
      data: { object: { id: "cs_expired", object: "checkout.session", payment_status: "unpaid", metadata: { order_id: created.json().orderId } } },
    });
    expect(expired.json().result).toBe("released");
    expect(ctx.sent.length).toBe(before);

    const { orderId, eventId } = await pay("boutique-no-01", "ada@example.com");
    const [order] = await ctx.db.select().from(orders).where(eq(orders.id, orderId));
    const messages = to("ada@example.com");
    expect(messages).toHaveLength(1);
    expect(messages[0]?.subject).toBe(`Your Aironé order #${order!.orderNumber}`);
    expect(messages[0]?.text).toContain("We'll prepare it now.");
    expect(messages[0]?.text).toContain("Boutique No. 01 · 8 oz × 1");
    expect(messages[0]?.text).toContain("Total paid $79.00");
    expect(messages[0]?.text).toContain("9 Oak");
    expect(messages[0]?.text).toContain("http://localhost:3100/account");
    expect(bodyOf("ada@example.com")).not.toMatch(/mL|241\.3|internalRef/);

    const replay = await ctx.completed(eventId, orderId);
    expect(replay.json().result).toBe("duplicate");
    expect(to("ada@example.com")).toHaveLength(1);
  });

  it("mails shipped and delivered only when fulfilment moves forward", async () => {
    const { orderId } = await pay("boutique-no-01", "ship@example.com");
    expect((await fulfil(orderId, { status: "packed" })).statusCode).toBe(200);
    expect(to("ship@example.com")).toHaveLength(1);

    const shipped = await fulfil(orderId, { status: "shipped", trackingNumber: TRACKING });
    expect(shipped.statusCode).toBe(200);
    expect(to("ship@example.com").map((m) => m.subject)).toEqual([
      expect.stringMatching(/^Your Aironé order #\d+$/),
      expect.stringMatching(/^Your Aironé order #\d+ has shipped$/),
    ]);
    expect(to("ship@example.com")[1]?.text).toContain(`https://www.ups.com/track?tracknum=${TRACKING}`);

    const back = await fulfil(orderId, { status: "packed", note: "Label was wrong" });
    expect(back.statusCode).toBe(200);
    expect(to("ship@example.com")).toHaveLength(2);

    await fulfil(orderId, { status: "shipped", trackingNumber: TRACKING });
    expect(to("ship@example.com")).toHaveLength(3);

    await fulfil(orderId, { status: "delivered" });
    const subjects = to("ship@example.com").map((m) => m.subject);
    expect(subjects.at(-1)).toMatch(/was delivered$/);
    expect(to("ship@example.com").at(-1)?.text).toContain(`https://www.ups.com/track?tracknum=${TRACKING}`);
    expect(bodyOf("ship@example.com")).not.toMatch(/mL|Label was wrong/);
  });

  it("sends only the delivered note when a parcel skips straight there", async () => {
    const { orderId } = await pay("boutique-no-03", "jump@example.com");
    const res = await fulfil(orderId, { status: "delivered", trackingNumber: TRACKING });
    expect(res.statusCode).toBe(200);
    expect(to("jump@example.com").map((m) => m.subject)).toEqual([
      expect.stringMatching(/^Your Aironé order #\d+$/),
      expect.stringMatching(/was delivered$/),
    ]);
  });

  it("tells a Bell County delivery there is no tracking link", async () => {
    const { orderId } = await pay("boutique-no-04", "local@example.com");
    const res = await fulfil(orderId, { status: "shipped", method: "local_delivery" });
    expect(res.statusCode).toBe(200);
    const shipped = to("local@example.com")[1];
    expect(shipped?.text).toContain("We'll bring this to you in Bell County.");
    expect(`${shipped?.text}${shipped?.html}`).not.toContain("ups.com");
  });

  it("emails a refund once, including one made in Stripe, and leaves the staff note out", async () => {
    const { orderId, paymentIntent } = await pay("boutique-no-01", "refund@example.com");
    const partial = await ctx.app.inject({
      method: "POST",
      url: `/admin/orders/${orderId}/refund`,
      headers: { cookie: owner },
      payload: { amountCents: 1000, note: "STAFF-ONLY-NOTE" },
    });
    expect(partial.statusCode).toBe(200);
    expect(to("refund@example.com")).toHaveLength(2);
    expect(to("refund@example.com")[1]?.subject).toMatch(/^Refund for Aironé order #\d+$/);
    expect(to("refund@example.com")[1]?.text).toContain("We refunded $10.00 to your original payment method. The rest of the order stands.");
    expect(bodyOf("refund@example.com")).not.toContain("STAFF-ONLY-NOTE");

    const echo = await ctx.sendEvent({
      id: "evt_mail_refund_echo",
      type: "refund.created",
      data: {
        object: {
          id: ctx.refunds.at(-1)!.id,
          object: "refund",
          amount: 1000,
          status: "succeeded",
          payment_intent: paymentIntent,
          metadata: { order_id: orderId },
        },
      },
    });
    expect(echo.json().result).toBe("refund_already_recorded");
    expect(to("refund@example.com")).toHaveLength(2);

    const full = await ctx.app.inject({
      method: "POST",
      url: `/admin/orders/${orderId}/refund`,
      headers: { cookie: owner },
      payload: { amountCents: 6900, note: "STAFF-ONLY-NOTE" },
    });
    expect(full.statusCode).toBe(200);
    expect(to("refund@example.com")).toHaveLength(3);
    expect(to("refund@example.com")[2]?.text).toContain("We refunded $69.00, the full amount of this order, to your original payment method.");

    const { orderId: otherId, paymentIntent: otherPi } = await pay("boutique-no-02", "dash@example.com");
    const dashboard = await ctx.sendEvent({
      id: "evt_mail_dash_refund",
      type: "refund.created",
      data: {
        object: {
          id: "re_mail_dashboard",
          object: "refund",
          amount: 2000,
          status: "succeeded",
          payment_intent: otherPi,
          metadata: {},
          reason: "requested_by_customer",
        },
      },
    });
    expect(dashboard.json().result).toBe("refund_recorded");
    expect(to("dash@example.com")).toHaveLength(2);
    expect(to("dash@example.com")[1]?.text).toContain("We refunded $20.00 to your original payment method. The rest of the order stands.");
    expect(bodyOf("dash@example.com")).not.toContain("requested_by_customer");
    expect(otherId).toBeTruthy();
  });

  it("confirms a subscription shipment and ignores a failed renewal charge", async () => {
    const v = await variant("boutique-no-01");
    const cookie = await ctx.signUp("renewal@test.local");
    const started = await ctx.app.inject({
      method: "POST",
      url: "/account/subscriptions/checkout",
      headers: { cookie },
      payload: { variantId: v.id, cadenceDays: 30 },
    });
    expect(started.statusCode).toBe(200);
    const subId = started.json().subscriptionId as string;
    const paid = await ctx.invoiceEvent("invoice.paid", "evt_mail_sub", subId, { stripeSubscriptionId: "sub_mail_1" });
    expect(paid.json().result).toBe("shipped");
    const messages = to("subscriber@example.com");
    expect(messages).toHaveLength(1);
    expect(messages[0]?.subject).toMatch(/^Your Aironé order #\d+$/);
    expect(messages[0]?.text).toContain("This bottle is your subscription delivery.");
    expect(`${messages[0]?.text}${messages[0]?.html}`).not.toMatch(/mL|241\.3/);

    const saved = await ctx.sendEvent({
      id: "evt_mail_sub_saved",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_mail_sub",
          object: "checkout.session",
          mode: "subscription",
          payment_status: "paid",
          metadata: { subscription_id: subId },
          collected_information: { shipping_details: { name: "Ada Buyer", address: { country: "US", line1: "9 Oak", city: "Belton" } } },
        },
      },
    });
    expect(saved.json().result).toBe("shipping_saved");
    expect(to("subscriber@example.com")).toHaveLength(1);

    const failed = await ctx.invoiceEvent("invoice.payment_failed", "evt_mail_sub_fail", subId);
    expect(failed.json().result).toBe("past_due");
    expect(to("subscriber@example.com")).toHaveLength(1);
  });
});
