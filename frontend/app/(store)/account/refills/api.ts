export type RefillSubscription = {
  id: string;
  description: string;
  quantity: number;
  cadenceDays: number;
  status: "incomplete" | "active" | "past_due" | "cancelled";
  unitPriceCents: number;
  nextShipmentAt: string | null;
  nextShipmentSkipped: boolean;
  skippedShipmentAt: string | null;
  cancelAtPeriodEnd: boolean;
  paused: boolean;
  canSkip: boolean;
  createdAt: string;
};

export class RefillApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export async function refillApi<T>(path: string, init: { method?: "GET" | "POST" } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: init.method ?? "GET",
      credentials: "include",
    });
  } catch {
    throw new RefillApiError(0, "Can't reach the API. Is it running?");
  }

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    throw new RefillApiError(response.status, data?.error ?? `Request failed (${response.status})`);
  }
  return data as T;
}
