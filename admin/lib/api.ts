/**
 * Talks to the Aironé API from the browser. The session is Better Auth's HTTP-only
 * cookie, sent with credentials: "include". See API-guide.md for every route.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? "GET",
      credentials: "include",
      headers: init.body !== undefined ? { "content-type": "application/json" } : undefined,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Can't reach the API. Is it running?");
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const issue = data?.issues?.[0]?.message as string | undefined;
    throw new ApiError(res.status, issue ?? data?.error ?? `Request failed (${res.status})`, data?.code);
  }
  return data as T;
}

export const signIn = (email: string, password: string) =>
  api<{ user: { id: string; email: string } }>("/api/auth/sign-in/email", { method: "POST", body: { email, password } });

export const signOut = () => api("/api/auth/sign-out", { method: "POST", body: {} });

/* ---------- Response types (mirror API-guide.md) ---------- */

export type Staff = { id: string; email: string; role: "staff" | "owner" };

export type OrderStatus = "pending" | "paid" | "cancelled" | "refunded";
export type FulfillmentStatus = "unfulfilled" | "packed" | "shipped" | "delivered";
export type DeliveryMethod = "ups" | "local_delivery";

export type Address = {
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  country?: string | null;
};

export type OrderItem = {
  id: string;
  description: string;
  quantity: number;
  unitPriceCents: number;
  mlConsumed: number;
  restockedQuantity: number;
  poolId?: string;
};

export type Order = {
  id: string;
  orderNumber: number;
  status: OrderStatus;
  fulfillmentStatus: FulfillmentStatus;
  deliveryMethod: DeliveryMethod;
  carrier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  email: string | null;
  customerName: string | null;
  shippingAddress: Address | null;
  subtotalCents: number;
  totalCents: number | null;
  refundedCents: number;
  subscriptionId: string | null;
  userId: string | null;
  stripePaymentIntentId: string | null;
  stripeInvoiceId: string | null;
  createdAt: string;
  paidAt: string | null;
  packedAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  items: OrderItem[];
};

export type OrderEvent = {
  id: string;
  type: "note" | "fulfillment" | "refund" | "payment";
  message: string;
  actorEmail: string | null;
  createdAt: string;
};

export type Movement = {
  id: string;
  reason: "receive" | "sale" | "adjustment" | "bottling" | "reservation" | "release" | "return";
  deltaMl: number;
  reservedDeltaMl: number;
  orderId: string | null;
  subscriptionId?: string | null;
  note: string | null;
  actorEmail?: string | null;
  createdAt: string;
};

export type OrderDetail = Omit<Order, "items"> & {
  /** Each item with the supplier's name for its oil. */
  items: (OrderItem & { internalRef: string | null })[];
  refundableCents: number;
  customerKey: string | null;
  account: { id: string; email: string; name: string } | null;
  subscription: { id: string; description: string; status: string; cadenceDays: number } | null;
  events: OrderEvent[];
  refunds: { id: string; stripeRefundId: string; amountCents: number; note: string | null; createdAt: string }[];
  movements: Movement[];
};

export type Subscription = {
  id: string;
  description: string;
  quantity: number;
  cadenceDays: number;
  status: "incomplete" | "active" | "past_due" | "cancelled";
  unitPriceCents: number;
  mlPerShipment: number;
  heldMl: number;
  nextShipmentAt: string | null;
  skippedShipmentAt: string | null;
  cancelAtPeriodEnd: boolean;
  pausedAt: string | null;
  shippingName: string | null;
  shippingAddress: Address | null;
  stripeSubscriptionId: string | null;
  customerEmail: string;
  customerName: string;
  createdAt: string;
};

export type SubscriptionDetail = Subscription & { shipments: Order[]; movements: Movement[] };

export type Pool = {
  poolId: string;
  label: string;
  name: string | null;
  internalRef: string | null;
  inspiredBy: string | null;
  status: "draft" | "active" | "retired";
  onHandMl: number;
  reservedMl: number;
  availableMl: number;
  reservedForSubscriptionsMl: number;
  overCommitted: boolean;
  sizes: { variantId: string; size: string; mlPerUnit: number; sellable: number }[];
  leadTimeDays: number;
  safetyDays: number;
  soldLast30DaysMl: number;
  reorder: {
    dailyMlSold: number;
    reorderPointMl: number;
    daysOfCover: number | null;
    belowReorderPoint: boolean;
    suggestedOrderMl: number;
  };
};

export type DeviceStock = {
  deviceId: string;
  slug: string;
  name: string;
  priceCents: number;
  onHand: number;
  reserved: number;
  available: number;
};

export type Customer = {
  key: string;
  email: string;
  name: string | null;
  hasAccount: boolean;
  orderCount: number;
  spentCents: number;
  lastOrderAt: string | null;
  activeSubscriptions: number;
};

export type CustomerDetail = {
  key: string;
  account: { id: string; email: string; name: string; createdAt: string } | null;
  name: string | null;
  summary: { orderCount: number; spentCents: number; refundedCents: number; firstOrderAt: string | null; lastOrderAt: string | null };
  orders: Order[];
  subscriptions: Subscription[];
};

export type Dashboard = {
  revenueCents: number;
  orderCount: number;
  shipping: { toShip: number; oldestPaidAt: string | null };
  belowReorderPoint: ({ poolId: string; label: string; availableMl: number } & Pool["reorder"])[];
  lowestPools: { poolId: string; label: string; availableMl: number; sizes: Pool["sizes"] }[];
  subscriptions: {
    activeSubscribers: number;
    pausedSubscribers: number;
    mrrCents: number;
    renewalsNext30Days: { subscriptionId: string; description: string; quantity: number; nextShipmentAt: string; mlPerShipment: number }[];
    overCommittedPools: { poolId: string; label: string; availableMl: number }[];
  };
};
