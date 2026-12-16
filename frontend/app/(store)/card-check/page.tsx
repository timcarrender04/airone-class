"use client";

import { Footer } from "../_parts/footer";
import { Header } from "../_parts/header";
import { SYSTEMS, formatCents, type DraftSystem } from "../_parts/catalog";
import { useShop } from "../_parts/shop";

/** Not in the shop menu. One dollar, so a live card can be tried without buying a machine. */
const ITEM: DraftSystem = {
  ...SYSTEMS[0],
  id: "card-check",
  name: "Card check",
  type: "Payment test",
  description: "A one-dollar charge to confirm the live card. This is not a diffuser.",
  priceCents: 100,
  image: "/airone/story-light.jpg",
  facts: ["This is a payment test. It is not a product for the shop."],
};

export default function CardCheckPage() {
  const { addSystem } = useShop();
  return (
    <>
      <Header />
      <main className="lab-gutter mx-auto max-w-xl py-16">
        <p className="lab-type text-[12px] text-[var(--lab-grey)]">payment test</p>
        <h1 className="lab-title mt-2 text-[32px]">{ITEM.name}</h1>
        <p className="mt-4 text-[15px] leading-relaxed text-[var(--lab-grey)]">
          {ITEM.description} Stripe charges {formatCents(ITEM.priceCents)}. The bag also shows the usual $10 shipping line, which is not sent to Stripe.
        </p>
        <p className="lab-title mt-8 text-[28px]">{formatCents(ITEM.priceCents)}</p>
        <button type="button" className="lab-btn mt-6" onClick={() => addSystem(ITEM)}>
          Add to bag
        </button>
      </main>
      <Footer />
    </>
  );
}
