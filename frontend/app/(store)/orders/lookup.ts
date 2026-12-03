const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export type GuestOrder = {
  orderNumber: number;
  status: string;
  fulfillmentStatus: string;
  deliveryMethod: string;
  carrier: string | null;
  trackingNumber: string | null;
  items: { description: string; quantity: number; unitPriceCents: number }[];
  subtotalCents: number;
  totalCents: number | null;
  refundedCents: number;
};

/** `null` when the number and email do not match. Throws on any other failure. */
export async function lookupOrder(number: string, email: string): Promise<GuestOrder | null> {
  const params = new URLSearchParams({ number, email });
  const res = await fetch(`${API_URL}/orders/lookup?${params}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Lookup failed (${res.status})`);
  return res.json() as Promise<GuestOrder>;
}
