"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { accountFetch, currentAccount } from "../../_parts/api";
import { formatCents } from "../../_parts/catalog";
import { Footer } from "../../_parts/footer";
import { Header } from "../../_parts/header";

type Order = {
  id: string;
  orderNumber: number;
  totalCents: number | null;
  subtotalCents: number;
  name: string | null;
  shippingAddress: {
    line1?: string;
    line2?: string | null;
    city?: string;
    state?: string;
    postal_code?: string;
  } | null;
  items: { description: string; quantity: number; unitPriceCents: number }[];
};

function addressLine(order: Order) {
  const address = order.shippingAddress;
  if (!address?.line1 && !address?.city) return order.name;
  const city = [address.city, address.state, address.postal_code].filter(Boolean).join(", ");
  return [order.name, address.line1, address.line2, city].filter(Boolean).join(", ");
}

export function Receipt() {
  const [order, setOrder] = useState<Order | null>(null);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("order");
    if (!id) return;
    let stopped = false;
    let attempts = 0;

    async function look() {
      const account = await currentAccount();
      if (!account || stopped) return;
      const body = await accountFetch<{ orders: Order[] }>("/api/account/orders").catch(() => null);
      const found = body?.orders.find((row) => row.id === id) ?? null;
      if (stopped) return;
      if (found) {
        setOrder(found);
        return;
      }
      attempts += 1;
      if (attempts < 8) window.setTimeout(() => void look(), 1500);
    }

    void look();
    return () => {
      stopped = true;
    };
  }, []);

  const shippedTo = order ? addressLine(order) : null;

  return (
    <>
      <Header />
      <main className="lab-gutter mx-auto max-w-3xl py-10 md:py-16">
        <p className="lab-type text-[12px] text-[var(--lab-grey)]">order</p>
        <h1 className="lab-title mt-2 text-[30px]">Thank you</h1>
        <p className="mt-4 max-w-md text-[15px] leading-relaxed">
          Your payment is in. A receipt is on its way.
        </p>

        {order && (
          <section className="mt-10 border-t border-[var(--lab-rule)] pt-4">
            <p className="lab-title text-[15px]">Order {order.orderNumber}</p>
            <ul className="mt-3 flex flex-col gap-1 text-[14px]">
              {order.items.map((item, index) => (
                <li key={index} className="flex justify-between gap-4">
                  <span>
                    {item.description}
                    {item.quantity > 1 ? ` × ${item.quantity}` : ""}
                  </span>
                  <span>{formatCents(item.unitPriceCents * item.quantity)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-right text-[14px]">{formatCents(order.totalCents ?? order.subtotalCents)}</p>
            {shippedTo && <p className="lab-type mt-2 text-[12px] text-[var(--lab-grey)]">{shippedTo}</p>}
          </section>
        )}

        <div className="mt-10 flex flex-wrap gap-6">
          <Link href="/account" className="lab-btn h-11 px-5">
            Your account
          </Link>
          <Link href="/fragrances" className="lab-type self-center text-[13px] underline">
            Back to the fragrances
          </Link>
        </div>
      </main>
      <Footer />
    </>
  );
}
