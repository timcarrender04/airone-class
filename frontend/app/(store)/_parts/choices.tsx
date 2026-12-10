"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useState } from "react";
import { BOUTIQUE, COVERAGE_POLICY, ESSENTIALS, SYSTEMS, scentId, type DraftScent } from "./catalog";
import { replaceHomeHash } from "./links";
import { ScentTile, SystemChart, SystemTile } from "./tiles";

type Step = "oils" | "diffusers" | "discovery";
type Line = "boutique" | "essentials";

const LINES: { id: Line; label: string; detail: string; scents: DraftScent[] }[] = [
  {
    id: "boutique",
    label: "Boutique",
    detail: "Distinctive fragrances, composed for the room.",
    scents: BOUTIQUE,
  },
  {
    id: "essentials",
    label: "Essentials",
    detail: "Familiar scents from hotels and hospitality.",
    scents: ESSENTIALS,
  },
];

const SETS = [
  { id: "boutique", name: "Boutique Discovery Set", detail: "The boutique fragrances, in vials." },
  { id: "essential", name: "Essential Discovery Set", detail: "The essential fragrances, in vials." },
];

const BOXES: { id: Step; title: string; image: string; soon?: boolean; hash: string; target: string }[] = [
  { id: "oils", title: "Diffuser Oils", image: "/airone/airone-2.jpg", hash: "#oils", target: "oils" },
  { id: "diffusers", title: "Diffusers", image: "/airone/system-estate.jpg", hash: "#system", target: "system" },
  { id: "discovery", title: "Discovery Set", image: "/airone/discovery-set.jpg", soon: true, hash: "#discovery", target: "discovery" },
];

function scrollToId(id: string) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

/** What a homepage hash should open. An empty hash, `#about`, and anything else stay closed. */
function stepForHash(hash: string): { step: Step; line: Line | null; target: string } | null {
  if (hash === "#oils") return { step: "oils", line: null, target: "oils" };
  if (hash === "#oils-boutique") return { step: "oils", line: "boutique", target: "oils-scents" };
  if (hash === "#oils-essentials") return { step: "oils", line: "essentials", target: "oils-scents" };
  if (hash === "#system") return { step: "diffusers", line: null, target: "system" };
  if (hash.startsWith("#system-")) return { step: "diffusers", line: null, target: hash.slice(1) };
  if (hash === "#discovery") return { step: "discovery", line: null, target: "discovery" };
  return null;
}

/**
 * The three shop choices under the film. A pick opens the next step on this page.
 * Oils asks Boutique or Essentials and then shows that line. Diffusers lists the four machines.
 * Discovery Set opens the two sets and stays unavailable.
 */
export function Choices() {
  const [step, setStep] = useState<Step | null>(null);
  const [line, setLine] = useState<Line | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [scrollKey, setScrollKey] = useState(0);

  function aim(next: Step, id: string) {
    setStep(next);
    setTarget(id);
    setScrollKey((n) => n + 1);
  }

  useLayoutEffect(() => {
    if (window.location.hash) return;
    window.scrollTo(0, 0);
    const frame = window.requestAnimationFrame(() => {
      if (!window.location.hash) window.scrollTo(0, 0);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    function fromHash() {
      const next = stepForHash(window.location.hash);
      if (!next) {
        setStep(null);
        setLine(null);
        setTarget(null);
        return;
      }
      setStep(next.step);
      setLine(next.line);
      setTarget(next.target);
      setScrollKey((n) => n + 1);
    }
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  useEffect(() => {
    if (!target) return;
    scrollToId(target);
  }, [target, scrollKey]);

  function openStep(next: Step, hash: string, id: string) {
    aim(next, id);
    if (next !== "oils") setLine(null);
    replaceHomeHash(hash);
  }

  const chosen = LINES.find((item) => item.id === line);

  return (
    <div>
      {BOXES.map((box) => {
        const frame = (
          <>
            <Image
              src={box.image}
              alt=""
              fill
              sizes="100vw"
              className="object-cover motion-safe:transition-transform motion-safe:duration-700 motion-safe:ease-out group-hover:scale-[1.03]"
            />
            <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#14110d99] via-[#14110d22] to-transparent" />
            <span className="relative mt-auto flex flex-col gap-2 p-8 md:p-12">
              <span className="lab-title text-[32px] text-white md:text-[44px]">{box.title}</span>
              {box.soon && <span className="lab-type text-[14px] text-white">Coming Soon</span>}
            </span>
          </>
        );
        const className = "group relative flex min-h-[70svh] w-full overflow-hidden text-left";
        return (
          <div key={box.id}>
            <button type="button" className={className} onClick={() => openStep(box.id, box.hash, box.target)}>
              {frame}
            </button>
            {box.id === "oils" && step === "oils" && (
              <section id="oils" className="scroll-mt-28 border-t border-[var(--lab-rule)]" aria-label="Diffuser Oils">
                <div className="lab-grid grid sm:grid-cols-2">
                  {LINES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={line === item.id}
                      className={`px-8 py-16 text-left md:px-12 md:py-24 ${line === item.id ? "bg-[var(--lab-ink)] text-white" : "bg-white"}`}
                      onClick={() => {
                        setLine(item.id);
                        setTarget("oils-scents");
                        setScrollKey((n) => n + 1);
                        replaceHomeHash(item.id === "boutique" ? "#oils-boutique" : "#oils-essentials");
                      }}
                    >
                      <span className="lab-title block text-[28px] md:text-[36px]">{item.label}</span>
                      <span className={`lab-type mt-3 block max-w-sm text-[14px] leading-relaxed ${line === item.id ? "text-white/80" : "text-[var(--lab-grey)]"}`}>
                        {item.detail}
                      </span>
                    </button>
                  ))}
                </div>
                {chosen && (
                  <div id="oils-scents" className="lab-gutter mx-auto max-w-6xl scroll-mt-28 py-16 md:py-20">
                    <div className="lab-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
                      {chosen.scents.map((scent) => (
                        <ScentTile key={scentId(scent)} scent={scent} withButton />
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}
            {box.id === "diffusers" && step === "diffusers" && (
              <section id="system" aria-label="Diffusers" className="lab-gutter mx-auto max-w-6xl scroll-mt-28 border-t border-[var(--lab-rule)] py-16 md:py-20">
                <p className="max-w-xl text-[15px] leading-relaxed md:text-[17px]">
                  Essential, Studio, Home, and Estate. Each has its own form, its own way of working, and its own way of sending fragrance into the room.
                </p>
                <aside className="mt-10 border border-[var(--lab-rule-strong)] bg-[var(--lab-paper)] px-6 py-8 md:px-10 md:py-10">
                  <h2 className="lab-type text-[12px] tracking-[0.14em] uppercase">Coverage policy</h2>
                  <p className="mt-4 max-w-4xl text-[22px] leading-snug md:text-[32px]">{COVERAGE_POLICY}</p>
                  <p className="lab-type mt-5 max-w-2xl text-[13px] leading-relaxed text-[var(--lab-grey)]">
                    The square footage and volume on each machine are manufacturer-rated.
                  </p>
                </aside>
                <div className="mt-10">
                  <SystemChart />
                </div>
                <div className="lab-grid mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
                  {SYSTEMS.map((system) => (
                    <div key={system.id} id={`system-${system.id}`} className="scroll-mt-28 h-full">
                      <SystemTile system={system} />
                    </div>
                  ))}
                </div>
              </section>
            )}
            {box.id === "discovery" && step === "discovery" && (
              <section id="discovery" aria-label="Discovery Set" className="scroll-mt-28 border-t border-[var(--lab-rule)]">
                <div className="lab-grid grid sm:grid-cols-2">
                  {SETS.map((set) => (
                    <div key={set.id} className="bg-white px-8 py-16 md:px-12 md:py-24">
                      <h2 className="lab-title text-[28px] md:text-[36px]">{set.name}</h2>
                      <p className="lab-type mt-3 max-w-sm text-[14px] leading-relaxed text-[var(--lab-grey)]">{set.detail}</p>
                      <p className="lab-type mt-6 text-[13px]">Coming soon</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        );
      })}
    </div>
  );
}
