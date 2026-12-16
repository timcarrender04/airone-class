"use client";

import { Accordion } from "@heroui/react";
import Link from "next/link";
import { useState } from "react";
import {
  BULK_MIN_ITEMS,
  BULK_PERCENT_OFF,
  CADENCES,
  FREE_SHIPPING_CENTS,
  PRICE_CENTS,
  QUESTIONS,
  SIZES,
  SUBSCRIBE_PERCENT_OFF,
  formatCents,
  scentId,
  scentName,
  scentType,
  unitCents,
  type Cadence,
  type DraftScent,
  type Size,
} from "../../_parts/catalog";
import { Footer } from "../../_parts/footer";
import { Header } from "../../_parts/header";
import { FRAGRANCES, goHome, trailing } from "../../_parts/links";
import { useStock } from "../../_parts/stock";
import { BottleFrame, useAddScent } from "../../_parts/tiles";

type Format = "once" | "subscribe";

const SIZE_FIT: Record<Size, string> = {
  "8oz": "suggested for Essential and Studio",
  "16oz": "suggested for Home and Estate",
};

/** Which bottle fits which machine. A suggestion, not a rule. */
function SizeAdvice() {
  return (
    <ul className="flex flex-col gap-2">
      <li>The 8 oz bottle (237 ml) is the size we suggest for the Aironé Essential and the Aironé Studio. The Essential canister holds 400 ml. The Studio canister holds 120 ml, so an 8 oz bottle is more than one fill.</li>
      <li>The 16 oz bottle (473 ml) is the size we suggest for the Aironé Home and the Aironé Estate. The Home canister holds 1,000 ml, and the Estate canister is the same size. One 16 oz bottle is about half of that.</li>
      <li>An 8 oz bottle will not fill the Home or Estate canister. It can still be used there.</li>
    </ul>
  );
}

export function ScentPage({ scent }: { scent: DraftScent }) {
  const [format, setFormat] = useState<Format>("once");
  const [cadence, setCadence] = useState<Cadence>(CADENCES[0]);
  const [size, setSize] = useState<Size>("8oz");
  const add = useAddScent();
  const stock = useStock();
  const name = scentName(scent);
  const kind = scentType(scent);
  const subscribe = format === "subscribe";
  const inStock = stock.scentInStock(scentId(scent), size);
  const canSubscribe = stock.subscriptionAvailable(scentId(scent), size);
  const waiting = scent.forSale && !stock.ready;
  const available = scent.forSale && !waiting && (subscribe ? canSubscribe : inStock);

  const details = [
    scent.longDescription && { id: "story", title: "The scent", body: <p>{scent.longDescription}</p> },
    scent.pyramid && {
      id: "notes",
      title: "Notes",
      body: (
        <>
          <dl className="lab-type grid grid-cols-[80px_1fr] gap-y-1 text-[13px]">
            {(["top", "heart", "base"] as const).map((tier) => (
              <div key={tier} className="contents">
                <dt className="text-[var(--lab-grey)]">{tier}</dt>
                <dd>{scent.pyramid![tier].join(", ").toLowerCase()}</dd>
              </div>
            ))}
          </dl>
        </>
      ),
    },
    scent.perfectFor && { id: "rooms", title: "Perfect For", body: <p>{scent.perfectFor.join(" · ")}</p> },
    scent.inspiration && {
      id: "inspiration",
      title: "The Inspiration",
      body: (
        <>
          <p>{scent.inspiration}</p>
          {scent.caption && <p className="lab-type mt-2 text-[12px]">{scent.caption.toLowerCase()}</p>}
        </>
      ),
    },
    { id: "fit", title: "Which scent size?", body: <SizeAdvice /> },
    { id: "shipping", title: "Shipping", body: <p>{QUESTIONS[3].a}</p> },
  ].filter(Boolean) as { id: string; title: string; body: React.ReactNode }[];

  return (
    <>
      <Header />
      <main>
        <div className="mx-auto max-w-6xl pt-6">
          <nav aria-label="Breadcrumb" className="lab-gutter lab-type text-[12px] text-[var(--lab-grey)]">
            <Link href="/" className="hover:underline" onClick={goHome}>home</Link> / <Link href={FRAGRANCES} className="hover:underline">fragrances</Link> /{" "}
            <span>{scent.collection.toLowerCase()}</span>
          </nav>
          <div className="mt-4 sm:lab-gutter sm:mt-6">
            <BottleFrame scent={scent} stage label={false} />
          </div>
        </div>

        <div className="lab-gutter mx-auto max-w-6xl">
          <div className="py-8">
            <p className="lab-type text-[12px] text-[var(--lab-grey)]">{kind.toLowerCase()}</p>
            <h1 className="lab-title mt-1 text-[30px] md:text-[36px]">{name}</h1>
            {scent.tagline ? <p className="lab-title mt-1 text-[16px] text-[var(--lab-grey)]">{scent.tagline}</p> : null}
            <p className="lab-type mt-3 text-[13px] text-[var(--lab-grey)]">{scent.notes}</p>
            <p className="lab-type mt-3 max-w-2xl text-[14px] text-[var(--lab-grey)]">
              {trailing(scent.description ?? scent.longDescription ?? scent.tagline)}
            </p>
            {scent.profile && (
              <ul className="mt-4 flex flex-wrap gap-2">
                {scent.profile.map((p) => (
                  <li key={p} className="lab-type border border-[var(--lab-rule-strong)] px-2 py-1 text-[11px]">{p.toLowerCase()}</li>
                ))}
              </ul>
            )}
          </div>

          {/* Format switcher, like tabs on a shelf label. */}
          <div role="tablist" aria-label="Format" className="flex gap-6 border-b border-[var(--lab-rule)]">
            {(
              [
                ["once", "Refill"],
                ["subscribe", "Subscription"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={format === id}
                onClick={() => setFormat(id)}
                className="lab-type -mb-px border-b border-transparent pb-3 text-[12px] text-[var(--lab-grey)] aria-selected:border-[var(--lab-ink)] aria-selected:text-[var(--lab-ink)]"
              >
                {label}
              </button>
            ))}
          </div>

          <section aria-labelledby="format-title" className="pt-6">
            <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
              <div>
                <h2 id="format-title" className="lab-title text-[20px]">
                  {subscribe ? "Subscription" : kind}
                </h2>
                <p className="lab-type mt-1 text-[12px] text-[var(--lab-grey)]">
                  {subscribe
                    ? `${SUBSCRIBE_PERCENT_OFF}% off each refill. Skip or pause any time.`
                    : "One bottle, from the same oil, in either size."}
                </p>
              </div>
              {subscribe && (
                <div role="radiogroup" aria-label="Refill every" className="flex items-center gap-3">
                  <span className="lab-type text-[12px] text-[var(--lab-grey)]">every</span>
                  <div className="flex">
                    {CADENCES.map((d) => (
                      <button
                        key={d}
                        type="button"
                        role="radio"
                        aria-checked={cadence === d}
                        onClick={() => setCadence(d)}
                        className="lab-type -ml-px h-9 w-12 border border-[var(--lab-rule-strong)] text-[13px] aria-checked:border-[var(--lab-ink)] aria-checked:bg-[var(--lab-ink)] aria-checked:text-white"
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                  <span className="lab-type text-[12px] text-[var(--lab-grey)]">days</span>
                </div>
              )}
            </div>

            <div role="radiogroup" aria-label="Bottle size" className="grid sm:grid-cols-2">
              {SIZES.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={size === option.id}
                  onClick={() => setSize(option.id)}
                  className="-mt-px border border-[var(--lab-rule-strong)] px-4 py-4 text-left sm:-ml-px sm:mt-0 aria-checked:border-[var(--lab-ink)] aria-checked:bg-[var(--lab-paper)]"
                >
                  <span className="lab-title block text-[16px]">{option.label}</span>
                  <span className="lab-type mt-1 block text-[12px] text-[var(--lab-grey)]">{SIZE_FIT[option.id]}</span>
                </button>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-end gap-4">
              <p className="lab-type text-[15px]">
                {subscribe && <s className="mr-2 text-[var(--lab-grey)]">{formatCents(PRICE_CENTS[size])}</s>}
                {formatCents(unitCents(size, subscribe))}
              </p>
              <button
                type="button"
                disabled={!available}
                className="lab-btn h-9 shrink-0 px-4 text-[12px] whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40"
                onClick={() => add(scent, size, subscribe ? cadence : null)}
              >
                {!scent.forSale ? "Coming soon" : waiting || available ? (subscribe ? "Subscribe" : "Add to bag") : "Sold out"}
              </button>
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-[1.6fr_1fr] md:items-center">
              <div className="border border-[var(--lab-rule-strong)] bg-white px-5 py-4">
                <p className="lab-title text-[13px]">Buy more, save more</p>
                <p className="lab-type mt-1 text-[12px] leading-relaxed text-[var(--lab-grey)]">
                  {BULK_MIN_ITEMS} items or more, and {BULK_PERCENT_OFF}% comes off the order at checkout.
                </p>
              </div>
              <p className="lab-type text-[12px] text-[var(--lab-grey)] md:text-right">
                Orders of {formatCents(FREE_SHIPPING_CENTS)} or more ship free. Returns within 30 days.
              </p>
            </div>
          </section>

          <section aria-label="Details" className="grid gap-10 py-14 md:grid-cols-[1fr_1.6fr]">
            <h2 className="lab-title text-[20px]">Details</h2>
            <Accordion className="w-full border-t border-[var(--lab-rule)]" defaultExpandedKeys={[details[0]?.id]}>
              {details.map((d) => (
                <Accordion.Item key={d.id} id={d.id} className="border-b border-[var(--lab-rule)]">
                  <Accordion.Heading>
                    <Accordion.Trigger className="lab-title rounded-none px-0 py-4 text-left text-[14px]">
                      {d.title}
                      <Accordion.Indicator />
                    </Accordion.Trigger>
                  </Accordion.Heading>
                  <Accordion.Panel>
                    <Accordion.Body className="max-w-xl px-0 pb-5 text-[14px] leading-relaxed text-[var(--lab-grey)]">{d.body}</Accordion.Body>
                  </Accordion.Panel>
                </Accordion.Item>
              ))}
            </Accordion>
          </section>

        </div>
      </main>
      <Footer />
    </>
  );
}
