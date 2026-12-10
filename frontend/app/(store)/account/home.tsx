"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { accountFetch, currentAccount, type AccountUser } from "../_parts/api";
import { CADENCES, formatCents, type Cadence } from "../_parts/catalog";
import { Footer } from "../_parts/footer";
import { Header } from "../_parts/header";

type Order = {
  id: string;
  orderNumber: number;
  status: string;
  fulfillmentStatus: "unfulfilled" | "packed" | "shipped" | "delivered";
  deliveryMethod: "ups" | "local_delivery";
  paidAt: string | null;
  createdAt: string;
  totalCents: number | null;
  subtotalCents: number;
  refundedCents: number;
  name: string | null;
  shippingAddress: Address | null;
  trackingUrl: string | null;
  items: { description: string; quantity: number; unitPriceCents: number }[];
};

type Address = {
  line1?: string;
  line2?: string | null;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
};

type Subscription = {
  id: string;
  variantId: string;
  description: string;
  quantity: number;
  cadenceDays: number;
  status: string;
  unitPriceCents: number;
  nextShipmentAt: string | null;
  nextShipmentSkipped: boolean;
  cancelAtPeriodEnd: boolean;
  paused: boolean;
  shippingName: string | null;
  shippingAddress: Address | null;
  canSkip: boolean;
};

type Choice = { id: string; label: string; available: boolean };

type CardOnFile = { brand: string; last4: string; expMonth: number; expYear: number };

type ProfileShipping = {
  name: string;
  address: Address | null;
};

function cardLine(card: CardOnFile) {
  const brand = card.brand.charAt(0).toUpperCase() + card.brand.slice(1);
  const month = String(card.expMonth).padStart(2, "0");
  const year = String(card.expYear).slice(-2);
  return `${brand} ending ${card.last4} · expires ${month}/${year}`;
}

const STEP: Record<Order["fulfillmentStatus"], string> = {
  unfulfilled: "Preparing",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
};

function when(value: string | null) {
  if (!value) return "";
  return new Date(value).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

function addressLines(address: Address | null) {
  if (!address?.line1 && !address?.city) return [];
  const city = [address.city, address.state, address.postal_code].filter(Boolean).join(", ");
  return [address.line1, address.line2, city].filter((line): line is string => Boolean(line));
}

function orderStatus(order: Order) {
  if (order.status === "refunded") return "Refunded";
  if (order.refundedCents > 0) return `Partly refunded · ${STEP[order.fulfillmentStatus]}`;
  if (order.deliveryMethod === "local_delivery" && (order.fulfillmentStatus === "shipped" || order.fulfillmentStatus === "delivered")) {
    return "Hand delivery";
  }
  return STEP[order.fulfillmentStatus];
}

export function AccountHome() {
  const [user, setUser] = useState<AccountUser | null | undefined>(undefined);
  const [orders, setOrders] = useState<Order[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [card, setCard] = useState<CardOnFile | null | undefined>(undefined);
  const [shipping, setShipping] = useState<ProfileShipping | null>(null);
  const [billingError, setBillingError] = useState<string | null>(null);
  const [openingBilling, setOpeningBilling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    setStarted(new URLSearchParams(window.location.search).has("started"));
    void currentAccount().then(async (account) => {
      if (!account) {
        window.location.replace("/sign-in");
        return;
      }
      setUser(account);
      try {
        const [orderBody, subBody, catalog, billing, profile] = await Promise.all([
          accountFetch<{ orders: Order[] }>("/api/account/orders"),
          accountFetch<{ subscriptions: Subscription[] }>("/api/account/subscriptions"),
          accountFetch<{
            collections: { fragrances: { label: string; variants: { id: string; size: string; subscription: { available: boolean } }[] }[] }[];
          }>("/api/catalog"),
          accountFetch<{ card: CardOnFile | null }>("/api/account/billing"),
          accountFetch<ProfileShipping>("/api/account/shipping"),
        ]);
        setOrders(orderBody.orders);
        setSubscriptions(subBody.subscriptions);
        setCard(billing.card);
        setShipping(profile);
        setChoices(
          catalog.collections.flatMap((collection) =>
            collection.fragrances.flatMap((fragrance) =>
              fragrance.variants.map((variant) => ({
                id: variant.id,
                label: `${fragrance.label} · ${variant.size}`,
                available: variant.subscription.available,
              })),
            ),
          ),
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load the account.");
      }
    });
  }, []);

  async function signOut() {
    await fetch("/api/auth/sign-out", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    window.location.assign("/sign-in");
  }

  async function updateCard() {
    setOpeningBilling(true);
    setBillingError(null);
    try {
      const { url } = await accountFetch<{ url: string }>("/api/account/billing/portal", { method: "POST" });
      window.location.assign(url);
    } catch (err) {
      setBillingError(err instanceof Error ? err.message : "Could not open billing.");
      setOpeningBilling(false);
    }
  }

  function replaceSubscription(next: Subscription) {
    setSubscriptions((rows) => rows.map((row) => (row.id === next.id ? next : row)));
  }

  return (
    <>
      <Header />
      <main className="lab-gutter mx-auto max-w-3xl py-10 md:py-16">
        <p className="lab-type text-[12px] text-[var(--lab-grey)]">account</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <h1 className="lab-title text-[30px]">{user ? user.name || user.email : "Your account"}</h1>
          {user && (
            <button type="button" className="lab-type text-[13px] underline" onClick={() => void signOut()}>
              Sign out
            </button>
          )}
        </div>
        {user && <p className="lab-type mt-2 text-[13px] text-[var(--lab-grey)]">{user.email}</p>}
        {started && <p className="mt-4 text-[14px]">Your subscription is set up.</p>}
        {error && (
          <p role="alert" className="mt-4 text-[14px]">
            {error}
          </p>
        )}
        {user === undefined && !error && <p className="mt-8 text-[14px] text-[var(--lab-grey)]">Loading your account.</p>}

        {user && (
          <div className="mt-10 flex flex-col gap-12">
            <section>
              <h2 className="lab-title text-[18px]">Orders</h2>
              {orders.length === 0 ? (
                <p className="mt-3 text-[14px] text-[var(--lab-grey)]">
                  No orders yet. <Link href="/fragrances" className="underline">See the fragrances</Link>
                </p>
              ) : (
                <ul className="mt-4 flex flex-col gap-6">
                  {orders.map((order) => (
                    <li key={order.id} className="border-t border-[var(--lab-rule)] pt-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="lab-title text-[15px]">Order {order.orderNumber}</p>
                        <p className="lab-type text-[13px]">{orderStatus(order)}</p>
                      </div>
                      <p className="lab-type mt-1 text-[12px] text-[var(--lab-grey)]">{when(order.paidAt ?? order.createdAt)}</p>
                      <ul className="mt-3 flex flex-col gap-1 text-[14px]">
                        {order.items.map((item, index) => (
                          <li key={`${order.id}-${index}`} className="flex justify-between gap-4">
                            <span>
                              {item.description}
                              {item.quantity > 1 ? ` × ${item.quantity}` : ""}
                            </span>
                            <span>{formatCents(item.unitPriceCents * item.quantity)}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-right text-[14px]">{formatCents(order.totalCents ?? order.subtotalCents)}</p>
                      {addressLines(order.shippingAddress).length > 0 && (
                        <p className="lab-type mt-2 text-[12px] text-[var(--lab-grey)]">
                          {order.name ? `${order.name}, ` : ""}
                          {addressLines(order.shippingAddress).join(", ")}
                        </p>
                      )}
                      {order.trackingUrl && (
                        <a href={order.trackingUrl} className="lab-type mt-2 inline-block text-[13px] underline">
                          Track shipment
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <h2 className="lab-title text-[18px]">Shipping and billing</h2>
              {shipping && <ShippingForm initial={shipping} onSaved={setShipping} />}
              {card === undefined ? null : card ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[14px]">{cardLine(card)}</p>
                  <button type="button" className="lab-btn h-11 px-5" disabled={openingBilling} onClick={() => void updateCard()}>
                    {openingBilling ? "Opening…" : "Update card"}
                  </button>
                </div>
              ) : (
                <p className="mt-3 text-[14px] text-[var(--lab-grey)]">No card on file. A card is saved when you subscribe.</p>
              )}
              {billingError && (
                <p role="alert" className="mt-3 text-[14px]">
                  {billingError}
                </p>
              )}
            </section>

            <section>
              <h2 className="lab-title text-[18px]">Subscriptions</h2>
              {subscriptions.length === 0 ? (
                <p className="mt-3 text-[14px] text-[var(--lab-grey)]">No subscription yet. A bottle can be set to refill from its page, at 20% off.</p>
              ) : (
                <ul className="mt-4 flex flex-col gap-8">
                  {subscriptions.map((subscription) => (
                    <SubscriptionRow
                      key={subscription.id}
                      subscription={subscription}
                      choices={choices}
                      onChange={replaceSubscription}
                    />
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </main>
      <Footer />
    </>
  );
}

function ShippingForm({ initial, onSaved }: { initial: ProfileShipping; onSaved: (next: ProfileShipping) => void }) {
  const [name, setName] = useState(initial.name);
  const [line1, setLine1] = useState(initial.address?.line1 ?? "");
  const [line2, setLine2] = useState(initial.address?.line2 ?? "");
  const [city, setCity] = useState(initial.address?.city ?? "");
  const [state, setState] = useState(initial.address?.state ?? "");
  const [postal, setPostal] = useState(initial.address?.postal_code ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const field = "h-11 w-full border border-[var(--lab-rule)] bg-white px-3 text-[14px]";

  return (
    <form
      className="mt-4 flex max-w-xl flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setMessage(null);
        void accountFetch<ProfileShipping>("/api/account/shipping", {
          method: "PUT",
          body: { name, address: { line1, line2: line2 || null, city, state, postal_code: postal, country: "US" } },
        })
          .then((saved) => {
            onSaved(saved);
            setMessage("Saved. Checkout will use this address.");
          })
          .catch((err: unknown) => setMessage(err instanceof Error ? err.message : "Could not save the address."))
          .finally(() => setBusy(false));
      }}
    >
      <p className="lab-type text-[11px] tracking-[0.14em] uppercase text-[var(--lab-grey)]">Shipping</p>
      <input className={field} aria-label="Name" value={name} onChange={(event) => setName(event.target.value)} required />
      <input className={field} aria-label="Address" value={line1} onChange={(event) => setLine1(event.target.value)} required />
      <input className={field} aria-label="Apartment" value={line2} onChange={(event) => setLine2(event.target.value)} placeholder="Apartment, optional" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_5rem_7rem]">
        <input className={field} aria-label="City" value={city} onChange={(event) => setCity(event.target.value)} required />
        <input className={field} aria-label="State" value={state} onChange={(event) => setState(event.target.value)} maxLength={2} required />
        <input className={`${field} col-span-2 sm:col-span-1`} aria-label="ZIP code" value={postal} onChange={(event) => setPostal(event.target.value)} required />
      </div>
      <button type="submit" className="lab-btn h-11 w-fit px-5" disabled={busy}>
        {busy ? "Saving…" : "Save address"}
      </button>
      {message && <p className="text-[14px]">{message}</p>}
    </form>
  );
}

function SubscriptionRow({
  subscription,
  choices,
  onChange,
}: {
  subscription: Subscription;
  choices: Choice[];
  onChange: (next: Subscription) => void;
}) {
  const [variantId, setVariantId] = useState(subscription.variantId);
  const [cadence, setCadence] = useState<Cadence>(
    CADENCES.includes(subscription.cadenceDays as Cadence) ? (subscription.cadenceDays as Cadence) : CADENCES[0],
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [name, setName] = useState(subscription.shippingName ?? "");
  const [line1, setLine1] = useState(subscription.shippingAddress?.line1 ?? "");
  const [line2, setLine2] = useState(subscription.shippingAddress?.line2 ?? "");
  const [city, setCity] = useState(subscription.shippingAddress?.city ?? "");
  const [state, setState] = useState(subscription.shippingAddress?.state ?? "");
  const [postal, setPostal] = useState(subscription.shippingAddress?.postal_code ?? "");

  const editable = subscription.status === "active" && !subscription.paused && !subscription.cancelAtPeriodEnd;
  const options = choices.filter((choice) => choice.available || choice.id === subscription.variantId);

  async function run(label: string, task: () => Promise<Subscription>) {
    setBusy(label);
    setMessage(null);
    try {
      onChange(await task());
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  const field = "h-11 w-full border border-[var(--lab-rule)] bg-white px-3 text-[14px]";

  return (
    <li className="border-t border-[var(--lab-rule)] pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="lab-title text-[15px]">{subscription.description}</p>
        <p className="lab-type text-[13px]">
          {formatCents(subscription.unitPriceCents)}
          {subscription.quantity > 1 ? ` × ${subscription.quantity}` : ""} · every {subscription.cadenceDays} days
        </p>
      </div>
      <p className="lab-type mt-1 text-[12px] text-[var(--lab-grey)]">
        {subscription.paused
          ? "Paused."
          : subscription.cancelAtPeriodEnd
            ? "This subscription ends after the current period."
            : subscription.nextShipmentSkipped
              ? `The next delivery is skipped. It resumes ${when(subscription.nextShipmentAt)}.`
              : subscription.nextShipmentAt
                ? `Next delivery ${when(subscription.nextShipmentAt)}.`
                : subscription.status}
      </p>

      {subscription.paused && subscription.status === "active" && (
        <button
          type="button"
          className="lab-type mt-3 text-[13px] underline"
          disabled={busy !== null}
          onClick={() =>
            void run("resume", () => accountFetch<Subscription>(`/api/account/subscriptions/${subscription.id}/resume`, { method: "POST" }))
          }
        >
          {busy === "resume" ? "Resuming…" : "Resume"}
        </button>
      )}

      {editable && (
        <div className="mt-4 flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="lab-type text-[11px] tracking-[0.14em] uppercase text-[var(--lab-grey)]">Fragrance</span>
            <select className={field} value={variantId} onChange={(event) => setVariantId(event.target.value)}>
              {options.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="lab-type text-[11px] tracking-[0.14em] uppercase text-[var(--lab-grey)]">Delivery</span>
            <select className={field} value={cadence} onChange={(event) => setCadence(Number(event.target.value) as Cadence)}>
              {CADENCES.map((days) => (
                <option key={days} value={days}>
                  Every {days} days
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="lab-btn h-11 w-fit px-5"
            disabled={busy !== null || (variantId === subscription.variantId && cadence === subscription.cadenceDays)}
            onClick={() =>
              void run("save", () =>
                accountFetch<Subscription>(`/api/account/subscriptions/${subscription.id}/change`, {
                  method: "POST",
                  body: { variantId, cadenceDays: cadence },
                }),
              )
            }
          >
            {busy === "save" ? "Saving…" : "Save changes"}
          </button>
          <div className="flex flex-wrap gap-3">
            {subscription.canSkip && (
              <button
                type="button"
                className="lab-type text-[13px] underline"
                disabled={busy !== null}
                onClick={() =>
                  void run("skip", () => accountFetch<Subscription>(`/api/account/subscriptions/${subscription.id}/skip`, { method: "POST" }))
                }
              >
                Skip next delivery
              </button>
            )}
            <button
              type="button"
              className="lab-type text-[13px] underline"
              disabled={busy !== null}
              onClick={() =>
                void run("pause", () => accountFetch<Subscription>(`/api/account/subscriptions/${subscription.id}/pause`, { method: "POST" }))
              }
            >
              {busy === "pause" ? "Pausing…" : "Pause"}
            </button>
            {confirmCancel ? (
              <button
                type="button"
                className="lab-type text-[13px] underline"
                disabled={busy !== null}
                onClick={() =>
                  void run("cancel", () => accountFetch<Subscription>(`/api/account/subscriptions/${subscription.id}/cancel`, { method: "POST" }))
                }
              >
                Confirm cancel
              </button>
            ) : (
              <button type="button" className="lab-type text-[13px] underline" onClick={() => setConfirmCancel(true)}>
                Cancel subscription
              </button>
            )}
          </div>
        </div>
      )}

      {subscription.status !== "cancelled" && (
        <form
          className="mt-5 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run("address", () =>
              accountFetch<Subscription>(`/api/account/subscriptions/${subscription.id}/address`, {
                method: "PATCH",
                body: {
                  name,
                  address: { line1, line2: line2 || null, city, state, postal_code: postal, country: "US" },
                },
              }),
            );
          }}
        >
          <p className="lab-type text-[11px] tracking-[0.14em] uppercase text-[var(--lab-grey)]">Shipping for future deliveries</p>
          <input className={field} aria-label="Name" value={name} onChange={(event) => setName(event.target.value)} required />
          <input className={field} aria-label="Address" value={line1} onChange={(event) => setLine1(event.target.value)} required />
          <input className={field} aria-label="Apartment" value={line2} onChange={(event) => setLine2(event.target.value)} placeholder="Apartment, optional" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_5rem_7rem]">
            <input className={field} aria-label="City" value={city} onChange={(event) => setCity(event.target.value)} required />
            <input className={field} aria-label="State" value={state} onChange={(event) => setState(event.target.value)} maxLength={2} required />
            <input className={`${field} col-span-2 sm:col-span-1`} aria-label="ZIP code" value={postal} onChange={(event) => setPostal(event.target.value)} required />
          </div>
          <button type="submit" className="lab-btn h-11 w-fit px-5" disabled={busy !== null}>
            {busy === "address" ? "Saving…" : "Save address"}
          </button>
        </form>
      )}

      {message && (
        <p role="alert" className="mt-3 text-[14px]">
          {message}
        </p>
      )}
    </li>
  );
}
