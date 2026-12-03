"use client";

import { useState, type FormEvent } from "react";
import { formatCents } from "../_parts/catalog";
import { Footer } from "../_parts/footer";
import { Header } from "../_parts/header";
import { lookupOrder, type GuestOrder } from "./lookup";

const NOT_FOUND = "We couldn't find an order with that number and email.";

export default function OrderLookupPage() {
  const [number, setNumber] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [order, setOrder] = useState<GuestOrder | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setOrder(null);
    setMessage(null);
    try {
      const found = await lookupOrder(number, email);
      if (found) setOrder(found);
      else setMessage(NOT_FOUND);
    } catch {
      setMessage("Lookup is unavailable right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const total = order ? formatCents(order.totalCents ?? order.subtotalCents) : null;

  return (
    <>
      <Header />
      <main className="lab-gutter mx-auto max-w-6xl py-16 md:py-20">
        <div className="mx-auto flex max-w-md flex-col gap-8">
          <div className="flex flex-col gap-2 text-center">
            <h1 className="lab-title text-[24px]">Order lookup</h1>
            <p className="lab-type text-[13px] text-[var(--lab-grey)]">Enter the order number and the email used at checkout.</p>
          </div>

          <form className="flex flex-col gap-4" onSubmit={onSubmit}>
            <label className="flex flex-col gap-2">
              <span className="lab-title text-[13px]">Order number</span>
              <input
                name="number"
                required
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                autoComplete="off"
                placeholder="1042"
                className="lab-type h-10 border border-[var(--lab-rule-strong)] bg-white px-3 text-[13px] outline-none"
              />
            </label>
            <label className="flex flex-col gap-2">
              <span className="lab-title text-[13px]">Email</span>
              <input
                name="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                placeholder="you@example.com"
                className="lab-type h-10 border border-[var(--lab-rule-strong)] bg-white px-3 text-[13px] outline-none"
              />
            </label>
            <button type="submit" className="lab-btn" disabled={loading}>
              {loading ? "Looking up…" : "Look up"}
            </button>
          </form>

          {loading && <p className="lab-type text-center text-[13px] text-[var(--lab-grey)]">Looking up your order…</p>}

          {message && <p className="lab-type text-center text-[13px] text-[var(--lab-grey)]">{message}</p>}

          {order && (
            <section className="border border-[var(--lab-rule)] bg-white p-6">
              <h2 className="lab-title text-[18px]">Order #{order.orderNumber}</h2>
              <p className="lab-type mt-2 text-[13px] text-[var(--lab-grey)]">
                {order.status} · {order.fulfillmentStatus.replace(/_/g, " ")}
                {order.trackingNumber ? ` · ${order.carrier ?? "Tracking"} ${order.trackingNumber}` : ""}
              </p>
              <ul className="mt-5 flex flex-col gap-3">
                {order.items.map((item) => (
                  <li key={item.description} className="flex items-baseline justify-between gap-4">
                    <span className="text-[14px]">
                      {item.description}
                      {item.quantity > 1 ? ` × ${item.quantity}` : ""}
                    </span>
                    <span className="lab-type text-[13px]">{formatCents(item.unitPriceCents * item.quantity)}</span>
                  </li>
                ))}
              </ul>
              <p className="lab-title mt-5 flex items-baseline justify-between text-[16px]">
                <span>Total</span>
                <span>{total}</span>
              </p>
              {order.refundedCents > 0 && (
                <p className="lab-type mt-2 text-right text-[13px] text-[var(--lab-grey)]">Refunded {formatCents(order.refundedCents)}</p>
              )}
            </section>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
