import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/* ---------- Auth (Better Auth). Property names must match its field names. ---------- */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role").notNull().default("customer"), // customer | staff | owner
  stripeCustomerId: text("stripe_customer_id"),
  /** Recipient and address Checkout prefills. Null until the customer saves one. */
  shippingName: text("shipping_name"),
  shippingAddress: jsonb("shipping_address"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- Catalog ---------- */

export const fragranceStatus = pgEnum("fragrance_status", ["draft", "active", "retired"]);

export const collections = pgTable("collections", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const fragrances = pgTable(
  "fragrances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    collectionId: uuid("collection_id").notNull().references(() => collections.id),
    number: integer("number").notNull(),
    slug: text("slug").notNull().unique(),
    marketedName: text("marketed_name"),
    mood: text("mood"),
    notesTop: text("notes_top").array().notNull().default(sql`'{}'::text[]`),
    notesMiddle: text("notes_middle").array().notNull().default(sql`'{}'::text[]`),
    notesBase: text("notes_base").array().notNull().default(sql`'{}'::text[]`),
    scentColor: text("scent_color"),
    status: fragranceStatus("status").notNull().default("draft"),
    /** Supplier or perfumer reference. Never returned by public routes. */
    internalRef: text("internal_ref"),
    /** Hotel or fragrance the Essential follows. Admin only; boutique stays empty. */
    inspiredBy: text("inspired_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("fragrances_collection_number").on(t.collectionId, t.number)],
);

export const variants = pgTable(
  "variants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fragranceId: uuid("fragrance_id").notNull().references(() => fragrances.id),
    sizeLabel: text("size_label").notNull(), // "8 oz"
    volumeMl: numeric("volume_ml", { precision: 10, scale: 1, mode: "number" }).notNull(),
    priceCents: integer("price_cents").notNull(),
    active: boolean("active").notNull().default(true),
  },
  (t) => [
    uniqueIndex("variants_fragrance_size").on(t.fragranceId, t.sizeLabel),
    check("variants_volume_positive", sql`${t.volumeMl} > 0`),
    check("variants_price_nonnegative", sql`${t.priceCents} >= 0`),
  ],
);

/* ---------- Oil inventory, in millilitres ---------- */

export const oilPools = pgTable(
  "oil_pools",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fragranceId: uuid("fragrance_id").notNull().unique().references(() => fragrances.id),
    /** Cached sum of oil_movements.delta_ml. Only the inventory service writes it. */
    onHandMl: numeric("on_hand_ml", { precision: 12, scale: 1, mode: "number" }).notNull().default(0),
    /** Cached sum of oil_movements.reserved_delta_ml: oil promised to unpaid checkouts. */
    reservedMl: numeric("reserved_ml", { precision: 12, scale: 1, mode: "number" }).notNull().default(0),
    /** Days from placing a supplier order to oil on the shelf. Drives the reorder point. */
    leadTimeDays: integer("lead_time_days").notNull().default(30),
    /** Extra days of stock kept as a buffer on top of the lead time. */
    safetyDays: integer("safety_days").notNull().default(14),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("oil_pools_reserved_nonnegative", sql`${t.reservedMl} >= 0`)],
);

export const movementReason = pgEnum("oil_movement_reason", [
  "receive",
  "sale",
  "adjustment",
  "bottling",
  "reservation",
  "release",
  /** Unopened bottles from a refunded order, put back on hand. */
  "return",
]);

/** Append-only ledger. Rows are never updated or deleted. */
export const oilMovements = pgTable(
  "oil_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    poolId: uuid("pool_id").notNull().references(() => oilPools.id),
    reason: movementReason("reason").notNull(),
    deltaMl: numeric("delta_ml", { precision: 12, scale: 1, mode: "number" }).notNull().default(0),
    reservedDeltaMl: numeric("reserved_delta_ml", { precision: 12, scale: 1, mode: "number" }).notNull().default(0),
    orderId: uuid("order_id").references(() => orders.id),
    subscriptionId: uuid("subscription_id").references(() => subscriptions.id),
    note: text("note"),
    actorId: text("actor_id").references(() => user.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("oil_movements_pool_created").on(t.poolId, t.createdAt)],
);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

/* ---------- Diffusers, counted in units ---------- */

export const deviceMovementReason = pgEnum("device_movement_reason", [
  "receive",
  "sale",
  "adjustment",
  "reservation",
  "release",
  "return",
]);

export const devices = pgTable(
  "devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    priceCents: integer("price_cents").notNull(),
    /** Cached sum of device_movements.delta. Only the device service writes it. */
    onHand: integer("on_hand").notNull().default(0),
    /** Units promised to unpaid checkouts. */
    reserved: integer("reserved").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("devices_reserved_nonnegative", sql`${t.reserved} >= 0`), check("devices_price_nonnegative", sql`${t.priceCents} >= 0`)],
);

/** Append-only. Rows are never updated or deleted. */
export const deviceMovements = pgTable(
  "device_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    deviceId: uuid("device_id").notNull().references(() => devices.id),
    reason: deviceMovementReason("reason").notNull(),
    delta: integer("delta").notNull().default(0),
    reservedDelta: integer("reserved_delta").notNull().default(0),
    orderId: uuid("order_id").references(() => orders.id),
    note: text("note"),
    actorId: text("actor_id").references(() => user.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("device_movements_device_created").on(t.deviceId, t.createdAt)],
);

export const orderDevices = pgTable(
  "order_devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    deviceId: uuid("device_id").notNull().references(() => devices.id),
    description: text("description").notNull(),
    quantity: integer("quantity").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    /** Units already put back in stock after a refund. Never above quantity. */
    restockedQuantity: integer("restocked_quantity").notNull().default(0),
  },
  (t) => [check("order_devices_quantity_positive", sql`${t.quantity} > 0`)],
);

/* ---------- Orders ---------- */

export const orderStatus = pgEnum("order_status", ["pending", "paid", "cancelled", "refunded"]);
export const fulfillmentStatus = pgEnum("fulfillment_status", ["unfulfilled", "packed", "shipped", "delivered"]);
export const deliveryMethod = pgEnum("delivery_method", ["ups", "local_delivery"]);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderNumber: serial("order_number").notNull().unique(),
    status: orderStatus("status").notNull().default("pending"),
    email: text("email"),
    customerName: text("customer_name"),
    shippingAddress: jsonb("shipping_address"),
    currency: text("currency").notNull().default("usd"),
    subtotalCents: integer("subtotal_cents").notNull(),
    /** What the customer actually paid, from the payment provider. Null until paid. */
    totalCents: integer("total_cents"),
    stripeSessionId: text("stripe_session_id").unique(),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    /** Set for orders created by a subscription shipment. */
    subscriptionId: uuid("subscription_id").references(() => subscriptions.id),
    userId: text("user_id").references(() => user.id),
    stripeInvoiceId: text("stripe_invoice_id").unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    /* Fulfilment. Only orders/service.ts changes these. */
    fulfillmentStatus: fulfillmentStatus("fulfillment_status").notNull().default("unfulfilled"),
    deliveryMethod: deliveryMethod("delivery_method").notNull().default("ups"),
    carrier: text("carrier"),
    trackingNumber: text("tracking_number"),
    packedAt: timestamp("packed_at", { withTimezone: true }),
    shippedAt: timestamp("shipped_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    /** Sum of order_refunds.amount_cents. Equal to totalCents means fully refunded. */
    refundedCents: integer("refunded_cents").notNull().default(0),
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
  },
  (t) => [
    index("orders_status_created").on(t.status, t.createdAt),
    index("orders_fulfillment").on(t.fulfillmentStatus, t.paidAt),
    index("orders_email").on(sql`lower(${t.email})`),
    check("orders_refunded_nonnegative", sql`${t.refundedCents} >= 0`),
  ],
);

export const orderItems = pgTable("order_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  variantId: uuid("variant_id").notNull().references(() => variants.id),
  poolId: uuid("pool_id").notNull().references(() => oilPools.id),
  description: text("description").notNull(), // snapshot, e.g. "Boutique No. 01 · 8 oz"
  quantity: integer("quantity").notNull(),
  unitPriceCents: integer("unit_price_cents").notNull(),
  /** Total oil this line draws from the pool, fill loss included. */
  mlConsumed: numeric("ml_consumed", { precision: 12, scale: 1, mode: "number" }).notNull(),
  /** Bottles from this line already put back in stock after a refund. Never above quantity. */
  restockedQuantity: integer("restocked_quantity").notNull().default(0),
});

export const orderEventType = pgEnum("order_event_type", ["note", "fulfillment", "refund", "payment"]);

/** Append-only order timeline: staff notes and every fulfilment or refund change. */
export const orderEvents = pgTable(
  "order_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    type: orderEventType("type").notNull(),
    message: text("message").notNull(),
    data: jsonb("data"),
    actorId: text("actor_id").references(() => user.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("order_events_order").on(t.orderId, t.createdAt)],
);

/** One row per payment-provider refund, so the admin call and its webhook echo count once. */
export const orderRefunds = pgTable(
  "order_refunds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull().references(() => orders.id),
    stripeRefundId: text("stripe_refund_id").notNull().unique(),
    amountCents: integer("amount_cents").notNull(),
    note: text("note"),
    actorId: text("actor_id").references(() => user.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("order_refunds_amount_positive", sql`${t.amountCents} > 0`)],
);

export const outboundEmailKind = pgEnum("outbound_email_kind", ["confirmation", "shipped", "delivered", "refund"]);

/**
 * One row per customer email we intend to send. Written in the same transaction as the
 * payment, shipment, or refund, then sent after commit. `dedupe_key` stops a webhook
 * echo or a replayed event from mailing twice; a later shipment gets a new key.
 */
export const outboundEmails = pgTable(
  "outbound_emails",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    kind: outboundEmailKind("kind").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Set while a worker is sending. Another flush can claim the row again after five minutes. */
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("outbound_emails_dedupe").on(t.orderId, t.kind, t.dedupeKey),
    index("outbound_emails_unsent").on(t.sentAt),
  ],
);

/* ---------- Subscriptions ---------- */

export const subscriptionStatus = pgEnum("subscription_status", ["incomplete", "active", "past_due", "cancelled"]);

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id),
    variantId: uuid("variant_id").notNull().references(() => variants.id),
    poolId: uuid("pool_id").notNull().references(() => oilPools.id),
    description: text("description").notNull(), // snapshot, e.g. "Boutique No. 01 · 8 oz"
    quantity: integer("quantity").notNull().default(1),
    cadenceDays: integer("cadence_days").notNull(),
    status: subscriptionStatus("status").notNull().default("incomplete"),
    unitPriceCents: integer("unit_price_cents").notNull(),
    /** Oil one shipment draws from the pool, fill loss included. */
    mlPerShipment: numeric("ml_per_shipment", { precision: 12, scale: 1, mode: "number" }).notNull(),
    /** Oil currently held in the pool for this subscription. Only the inventory service writes it. */
    heldMl: numeric("held_ml", { precision: 12, scale: 1, mode: "number" }).notNull().default(0),
    nextShipmentAt: timestamp("next_shipment_at", { withTimezone: true }),
    /** The shipment date the customer skipped; cleared when the next shipment goes out. */
    skippedShipmentAt: timestamp("skipped_shipment_at", { withTimezone: true }),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    /** Set while billing is paused. The next shipment stays held. */
    pausedAt: timestamp("paused_at", { withTimezone: true }),
    /** Where shipments go, captured at checkout. Stripe does not repeat it on renewal invoices. */
    shippingName: text("shipping_name"),
    shippingAddress: jsonb("shipping_address"),
    stripeSubscriptionId: text("stripe_subscription_id").unique(),
    stripeSessionId: text("stripe_session_id").unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (t) => [
    index("subscriptions_user").on(t.userId),
    index("subscriptions_status_next").on(t.status, t.nextShipmentAt),
    check("subscriptions_held_nonnegative", sql`${t.heldMl} >= 0`),
  ],
);

/** Stripe event ids already handled, so a redelivered webhook is a no-op. */
export const stripeEvents = pgTable("stripe_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- Relations ---------- */

export const collectionsRelations = relations(collections, ({ many }) => ({ fragrances: many(fragrances) }));
export const fragrancesRelations = relations(fragrances, ({ one, many }) => ({
  collection: one(collections, { fields: [fragrances.collectionId], references: [collections.id] }),
  variants: many(variants),
  pool: one(oilPools, { fields: [fragrances.id], references: [oilPools.fragranceId] }),
}));
export const variantsRelations = relations(variants, ({ one }) => ({
  fragrance: one(fragrances, { fields: [variants.fragranceId], references: [fragrances.id] }),
}));
export const oilPoolsRelations = relations(oilPools, ({ one }) => ({
  fragrance: one(fragrances, { fields: [oilPools.fragranceId], references: [fragrances.id] }),
}));
export const ordersRelations = relations(orders, ({ many }) => ({
  items: many(orderItems),
  devices: many(orderDevices),
  events: many(orderEvents),
  refunds: many(orderRefunds),
}));
export const devicesRelations = relations(devices, ({ many }) => ({
  movements: many(deviceMovements),
}));
export const orderDevicesRelations = relations(orderDevices, ({ one }) => ({
  order: one(orders, { fields: [orderDevices.orderId], references: [orders.id] }),
  device: one(devices, { fields: [orderDevices.deviceId], references: [devices.id] }),
}));
export const orderEventsRelations = relations(orderEvents, ({ one }) => ({
  order: one(orders, { fields: [orderEvents.orderId], references: [orders.id] }),
}));
export const orderRefundsRelations = relations(orderRefunds, ({ one }) => ({
  order: one(orders, { fields: [orderRefunds.orderId], references: [orders.id] }),
}));
export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  user: one(user, { fields: [subscriptions.userId], references: [user.id] }),
  variant: one(variants, { fields: [subscriptions.variantId], references: [variants.id] }),
  pool: one(oilPools, { fields: [subscriptions.poolId], references: [oilPools.id] }),
}));
export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
}));
