"use client";

import { Accordion } from "@heroui/react";
import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { Bottle } from "../../_parts/bottle";
import {
  BULK_MIN_ITEMS,
  BULK_PERCENT_OFF,
  CADENCES,
  FREE_SHIPPING_CENTS,
  PRICE_CENTS,
  QUESTIONS,
  SIZES,
  SUBSCRIBE_PERCENT_OFF,
  SCENT_TYPE,
  SYSTEMS,
  formatCents,
  scentName,
  unitCents,
  type Cadence,
  type DraftScent,
} from "../../_parts/catalog";
import { Footer } from "../../_parts/footer";
import { Header } from "../../_parts/header";
import { FRAGRANCES, trailing } from "../../_parts/links";
import { BottleFrame, SystemTile, useAddScent } from "../../_parts/tiles";

type Format = "once" | "subscribe";

/** Size advice in the earlier site's words. */
function SizeAdvice() {
  return (
    <ul className="flex flex-col gap-2">
      <li>The 8 oz refill is recommended for the Aironé Essential (400 ml tank) and Aironé Studio (120 ml tank). One 8 oz refill is 237 ml.</li>
      <li>The 8 oz refill is not recommended for the larger Aironé Home and Aironé Estate systems.</li>
      <li>The 16 oz refill is for the Aironé Home and Aironé Estate (1,000 ml tank each). One 16 oz refill is 473 ml: roughly half a tank, so two refills fill it completely.</li>
    </ul>
  );
}

function NoteColumn({ groups, align }: { groups: { title: string; notes: string[] }[]; align: "left" | "right" }) {
  return (
    <div className={`flex flex-col justify-center gap-8 ${align === "right" ? "md:items-end md:text-right" : ""}`}>
      {groups.map((g) => (
        <div key={g.title}>
          <p className="lab-type text-[11px] tracking-[0.12em] text-white/50 uppercase">{g.title}</p>
          <ul className="mt-2 flex flex-col gap-1">
            {g.notes.map((n) => (
              <li key={n} className="lab-title text-[17px] text-white/90 md:text-[19px]">{n}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function ScentPage({ scent }: { scent: DraftScent }) {
  const [format, setFormat] = useState<Format>("once");
  const [cadence, setCadence] = useState<Cadence>(CADENCES[0]);
  const add = useAddScent();
  const name = scentName(scent);
  const available = Boolean(scent.pyramid);
  const subscribe = format === "subscribe";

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
          <p className="lab-type mt-3 text-[12px]">Notes are preliminary.</p>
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
        {/* Specimen band: the bottle in the middle, its notes typed out either side. */}
        <section className="relative bg-[var(--lab-band)] text-white">
          <nav aria-label="Breadcrumb" className="lab-type lab-gutter absolute top-4 left-0 text-[12px] text-white/60">
            <Link href="/" className="hover:underline">home</Link> / <Link href={FRAGRANCES} className="hover:underline">fragrances</Link> /{" "}
            <span>{scent.collection.toLowerCase()}</span>
          </nav>
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-40"
            style={{ background: `radial-gradient(ellipse 45% 60% at 50% 60%, ${scent.tone}55, transparent 70%)` }}
          />
          <div className="lab-gutter relative mx-auto grid max-w-6xl gap-8 pt-16 pb-10 md:grid-cols-[1fr_auto_1fr] md:py-14">
            {scent.pyramid ? (
              <NoteColumn align="right" groups={[{ title: "top", notes: scent.pyramid.top }, { title: "heart", notes: scent.pyramid.heart }]} />
            ) : (
              <div className="hidden md:block" />
            )}
            <div className="order-first flex justify-center md:order-none">
              <div className="lab-frame relative w-[min(280px,70vw)]" style={{ "--scent-tone": scent.tone } as CSSProperties}>
                <div aria-hidden className="lab-scent-wash" />
                <div className="relative aspect-[2/3] w-full">
                  <Bottle scent={scent} fill />
                </div>
              </div>
            </div>
            {scent.pyramid ? (
              <NoteColumn
                align="left"
                groups={[
                  { title: "base", notes: scent.pyramid.base },
                  ...(scent.profile?.length ? [{ title: "scent profile", notes: scent.profile }] : []),
                ]}
              />
            ) : (
              <p className="lab-type self-center text-[13px] text-white/60">notes to come…</p>
            )}
          </div>
        </section>

        <div className="lab-gutter mx-auto max-w-6xl">
          {/* Format switcher, like tabs on a shelf label. */}
          <div role="tablist" aria-label="Format" className="flex gap-6 border-b border-[var(--lab-rule)] pt-4">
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
            <a href="#pairs" className="lab-type pb-3 text-[12px] text-[var(--lab-grey)] hover:text-[var(--lab-ink)]">
              The System
            </a>
          </div>

          <div className="py-8">
            <p className="lab-type text-[12px] text-[var(--lab-grey)]">{SCENT_TYPE.toLowerCase()}</p>
            <h1 className="lab-title mt-1 text-[30px] md:text-[36px]">{name}</h1>
            <p className="lab-title mt-1 text-[16px] text-[var(--lab-grey)]">{scent.tagline}</p>
            <p className="lab-type mt-3 max-w-2xl text-[14px] text-[var(--lab-grey)]">
              {trailing(scent.description ?? scent.longDescription ?? scent.tagline)}
            </p>
          </div>

          <section aria-labelledby="format-title" className="border-t border-[var(--lab-rule)] pt-6">
            <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
              <div>
                <h2 id="format-title" className="lab-title text-[20px]">
                  {subscribe ? "Subscription" : SCENT_TYPE}
                </h2>
                <p className="lab-type mt-1 text-[12px] text-[var(--lab-grey)]">
                  {subscribe
                    ? `${SUBSCRIBE_PERCENT_OFF}% off every refill · skip or pause any time…`
                    : "one bottle, poured from the same oil in either size…"}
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

            <div className="lab-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
              {SIZES.map((size) => (
                <article key={size.id} className="group flex flex-col bg-[var(--lab-paper)]">
                  <BottleFrame scent={scent} size={size.id} cadence={subscribe ? cadence : null} />
                  <div className="flex flex-col gap-1 px-4 pt-4">
                    <h3 className="lab-title text-[16px]">{name}</h3>
                    <p className="lab-type text-[12px] text-[var(--lab-grey)]">
                      {size.label} refill
                      {subscribe && ` · every ${cadence} days`}
                    </p>
                    <p className="lab-type text-[12px] text-[var(--lab-grey)]">
                      {size.id === "8oz" ? "for the Essential and Studio" : "for the Home and Estate"}
                    </p>
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-3 px-4 pt-3 pb-4">
                    <p className="lab-type text-[13px]">
                      {subscribe && <s className="mr-2 text-[var(--lab-grey)]">{formatCents(PRICE_CENTS[size.id])}</s>}
                      {formatCents(unitCents(size.id, subscribe))}
                    </p>
                    <button
                      type="button"
                      disabled={!available}
                      className="lab-btn h-9 shrink-0 px-4 text-[12px] whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40"
                      onClick={() => add(scent, size.id, subscribe ? cadence : null)}
                    >
                      {!available ? "Coming soon" : subscribe ? "Subscribe" : "Add to bag"}
                    </button>
                  </div>
                </article>
              ))}
              {/* The other two cells describe the oil, so the grid keeps its four-across rhythm. */}
              <div className="flex flex-col justify-between gap-6 bg-[var(--lab-ground)] p-6 sm:col-span-2">
                <div>
                  <p className="lab-title text-[14px]">{scent.tagline ?? scent.collection}</p>
                  <p className="mt-3 max-w-md text-[14px] leading-relaxed text-[var(--lab-grey)]">
                    {scent.description ?? "Details for this scent are still being written."}
                  </p>
                </div>
                {scent.profile && (
                  <ul className="flex flex-wrap gap-2">
                    {scent.profile.map((p) => (
                      <li key={p} className="lab-type border border-[var(--lab-rule-strong)] px-2 py-1 text-[11px]">{p.toLowerCase()}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* The earlier site's savings note and promise, word for word. */}
            <div className="mt-6 grid gap-4 md:grid-cols-[1.6fr_1fr] md:items-center">
              <div className="border border-[var(--lab-rule-strong)] bg-white px-5 py-4">
                <p className="lab-title text-[13px]">Buy more, save more</p>
                <p className="lab-type mt-1 text-[12px] leading-relaxed text-[var(--lab-grey)]">
                  Order any {BULK_MIN_ITEMS} items or more and {BULK_PERCENT_OFF}% comes off your entire purchase automatically at
                  checkout. No code needed.
                </p>
              </div>
              <p className="lab-type text-[12px] text-[var(--lab-grey)] md:text-right">
                Free shipping over {formatCents(FREE_SHIPPING_CENTS)} · Returns within 30 days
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

          <section id="pairs" className="scroll-mt-28 border-t border-[var(--lab-rule)] py-14">
            <div className="pb-6">
              <h2 className="lab-title text-[20px]">Pairs with</h2>
              <p className="lab-type mt-1 text-[12px] text-[var(--lab-grey)]">every aironé scent, in 8 oz or 16 oz — pour it into the system&rsquo;s built-in container and take $10 off each refill.</p>
            </div>
            <div className="lab-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
              {SYSTEMS.map((s) => (
                <SystemTile key={s.id} system={s} />
              ))}
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
