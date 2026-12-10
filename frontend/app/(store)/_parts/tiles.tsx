"use client";

import { toast } from "@heroui/react";
import Image from "next/image";
import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { Bottle } from "./bottle";
import {
  PRICE_CENTS,
  COVERAGE_POLICY,
  SYSTEMS,
  formatCents,
  scentName,
  type Cadence,
  type DraftScent,
  type DraftSystem,
  type Size,
} from "./catalog";
import { useShop } from "./shop";
import { scentHref } from "./links";

const SIZE_LABEL: Record<Size, string> = { "8oz": "8 oz · 237 ml", "16oz": "16 oz · 473 ml" };

/** The printed label: what a bottle of this scent would say. */
export function Label({ scent, size, cadence }: { scent: DraftScent; size?: Size; cadence?: Cadence | null }) {
  return (
    <div className="lab-label w-[172px] max-w-full">
      <p className="lab-title text-[13px]">{scentName(scent)}</p>
      {scent.tagline ? <p>{scent.tagline.toLowerCase()}</p> : null}
      <hr />
      <p>fragrance refill</p>
      {size && <p>{SIZE_LABEL[size]}</p>}
      {cadence ? <p>refill: every {cadence} days</p> : <p>for: your room</p>}
    </div>
  );
}

/** Shared bottle on a wash of this scent's notes. The size tag turns up on hover. */
export function BottleFrame({
  scent,
  size,
  cadence,
  label = true,
  ratio = "aspect-[4/5]",
  stage = false,
}: {
  scent: DraftScent;
  size?: Size;
  cadence?: Cadence | null;
  label?: boolean;
  ratio?: string;
  /** Wide product photo: the short notes sit quiet on either side of one bottle. */
  stage?: boolean;
}) {
  const notes = scent.notes.split("·").map((note) => note.trim()).filter(Boolean);
  const [leftNote, ...rightNotes] = notes;
  return (
    <div
      className={`lab-frame relative overflow-hidden ${stage ? "lab-scent-stage aspect-[4/5] md:aspect-[2/1]" : ratio}`}
      style={{ "--scent-tone": scent.tone } as CSSProperties}
    >
      {scent.still && (
        <Image src={scent.still} alt="" fill sizes="100vw" className="object-cover" />
      )}
      <div aria-hidden className="lab-scent-wash" style={scent.still ? { opacity: 0.72 } : undefined} />
      {notes.length > 0 && <div aria-hidden className="lab-scent-notes lab-title">
        {stage ? (
          <>
            {leftNote && <span className="lab-note-left">{leftNote}</span>}
            {rightNotes.length > 0 && (
              <span className="lab-note-right">
                {rightNotes.map((note) => (
                  <span key={note}>{note}</span>
                ))}
              </span>
            )}
          </>
        ) : (
          notes.map((note) => <span key={note}>{note}</span>)
        )}
      </div>}
      {stage ? (
        <div className="absolute top-1/2 left-1/2 z-[1] w-[min(40%,200px)] -translate-x-1/2 -translate-y-1/2 motion-safe:transition-transform motion-safe:duration-700 motion-safe:ease-out group-hover:scale-[1.03] md:w-[min(22%,260px)]" style={{ aspectRatio: "2 / 3" }}>
          <Bottle scent={scent} fill />
        </div>
      ) : (
        <div className="absolute inset-[28%_10%_3%] z-[1] flex items-end justify-center motion-safe:transition-transform motion-safe:duration-700 motion-safe:ease-out group-hover:scale-[1.03]">
          {/* 2:3 matches the shared cutout, so the name lands on the printed oval. */}
          <div className="relative h-full max-w-full" style={{ aspectRatio: "2 / 3" }}>
            <Bottle scent={scent} fill />
          </div>
        </div>
      )}
      {label && (
        <div className="absolute bottom-3 left-3 z-[2] hidden translate-y-1 opacity-0 transition duration-300 group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:translate-y-0 group-hover:opacity-100 sm:block">
          <Label scent={scent} size={size} cadence={cadence} />
        </div>
      )}
    </div>
  );
}

export function useAddScent() {
  const { addScent, setBagOpen } = useShop();
  return (scent: DraftScent, size: Size, cadence: Cadence | null) => {
    addScent(scent, size, cadence);
    toast(`${scentName(scent)} added to your bag`, {
      description: cadence ? `${size === "8oz" ? "8 oz" : "16 oz"}, every ${cadence} days` : size === "8oz" ? "8 oz" : "16 oz",
      actionProps: { children: "View bag", onPress: () => setBagOpen(true) },
    });
  };
}

/** Collection and "popular creations" tile: image, name, typed notes, price line, optional add button. */
export function ScentTile({ scent, withButton = false }: { scent: DraftScent; withButton?: boolean }) {
  const add = useAddScent();
  return (
    <article className="group flex flex-col bg-[var(--lab-paper)]">
      <Link href={scentHref(scent)} className="block">
        <BottleFrame scent={scent} size="8oz" />
        <div className="flex flex-col gap-1 px-4 pt-4">
          <h3 className="lab-title text-[17px]">{scentName(scent)}</h3>
          {scent.tagline ? (
            <p className="lab-type text-[13px] text-[var(--lab-grey)]">{scent.tagline.toLowerCase()}</p>
          ) : null}
          {(scent.description || scent.longDescription) && (
            <p className="mt-1 text-[14px] leading-relaxed">
              {[...new Set([scent.description, scent.longDescription].filter(Boolean))].join(" ")}
            </p>
          )}
          {scent.notes && (
            <p className="lab-type mt-1 text-[12px] text-[var(--lab-grey)]">
              {scent.notes}
            </p>
          )}
        </div>
      </Link>
      <div className="mt-auto flex items-center justify-between gap-3 px-4 pt-3 pb-4">
        <p className="lab-type text-[12px]">
          {scent.forSale ? `8 oz · ${formatCents(PRICE_CENTS["8oz"])}` : "Coming soon"}
        </p>
        {withButton && scent.forSale && (
          <button type="button" className="lab-btn h-9 shrink-0 px-4 text-[12px] whitespace-nowrap" onClick={() => add(scent, "8oz", null)}>
            Add to bag
          </button>
        )}
      </div>
    </article>
  );
}

const CHART_ROWS: { label: string; cell: (system: DraftSystem) => string }[] = [
  { label: "Rated coverage", cell: (system) => system.coverage },
  { label: "Room", cell: (system) => system.room },
  { label: "Placement", cell: (system) => system.placement },
  { label: "Power source", cell: (system) => system.power },
  { label: "Capacity", cell: (system) => system.capacity },
  { label: "Fragrance direction", cell: (system) => system.direction },
  { label: "Integrated light", cell: (system) => system.light },
  { label: "Price", cell: (system) => formatCents(system.priceCents) },
];

function chartValue(system: DraftSystem, row: (typeof CHART_ROWS)[number]) {
  return row.cell(system) || "—";
}

/** A short chart for choosing a machine. Coverage figures are manufacturer-rated. */
export function SystemChart() {
  return (
    <>
      <div className="grid gap-10 md:hidden">
        {SYSTEMS.map((system) => (
          <div key={system.id}>
            <p className="lab-title text-[15px]">{system.name.replace("Aironé ", "")}</p>
            <dl className="mt-3">
              {CHART_ROWS.map((row) => (
                <div key={row.label} className="grid grid-cols-[9.5rem_1fr] gap-3 border-b border-[var(--lab-rule)] py-2.5">
                  <dt className="lab-type text-[12px] text-[var(--lab-grey)]">{row.label}</dt>
                  <dd className="text-[14px] leading-snug">{chartValue(system, row)}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[720px] border-collapse text-left">
          <caption className="sr-only">
            Essential, Studio, Home, and Estate. Each has its own form, its own way of working, and its own way of sending fragrance into the room.
          </caption>
          <thead>
            <tr className="border-b border-[var(--lab-rule)]">
              <th scope="col" className="sticky left-0 bg-[var(--lab-ground)] py-3 pr-4">
                <span className="sr-only">Specification</span>
              </th>
              {SYSTEMS.map((system) => (
                <th key={system.id} scope="col" className="lab-title min-w-44 px-3 py-3 text-[13px] font-normal">
                  {system.name.replace("Aironé ", "")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {CHART_ROWS.map((row) => (
              <tr key={row.label} className="border-b border-[var(--lab-rule)]">
                <th scope="row" className="lab-type sticky left-0 bg-[var(--lab-ground)] py-3 pr-4 text-left text-[12px] font-normal whitespace-nowrap text-[var(--lab-grey)]">
                  {row.label}
                </th>
                {SYSTEMS.map((system) => (
                  <td key={system.id} className="min-w-44 px-3 py-3 text-[14px] leading-snug">
                    {chartValue(system, row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const CARD_ROWS: { label: string; cell: (system: DraftSystem) => string }[] = [
  { label: "Manufacturer-rated coverage", cell: (system) => system.coverage },
  { label: "Ideal spaces", cell: (system) => system.room },
  { label: "Power source", cell: (system) => system.power },
  { label: "Oil capacity", cell: (system) => system.capacity },
];

function specRows(system: DraftSystem): { label: string; value: string }[] {
  return [
    { label: "Dimensions", value: system.dimensions },
    { label: "Material", value: system.material },
    { label: "Finish", value: system.finish },
    { label: "Electrical", value: `${system.electrical}, ${system.watts}` },
    { label: "Weight", value: system.weight },
    { label: "Oil use", value: system.oilUse },
    { label: "Rated volume", value: system.volume },
    ...(system.noise ? [{ label: "Noise", value: system.noise }] : []),
  ];
}

export function SystemTile({ system }: { system: DraftSystem }) {
  const { addSystem, setBagOpen } = useShop();
  const [open, setOpen] = useState(false);
  const tank = `${system.capacity} canister`;
  return (
    <article className="group flex h-full flex-col bg-[var(--lab-paper)]">
      <button
        type="button"
        className="relative aspect-[4/5] overflow-hidden bg-[var(--lab-ground)] text-left"
        aria-expanded={open}
        aria-label={`${open ? "Close" : "Open"} details for ${system.name}`}
        onClick={() => setOpen((value) => !value)}
      >
        <Image
          src={system.image}
          alt=""
          fill
          sizes="(min-width: 1024px) 25vw, 50vw"
          className={`${system.fit === "contain" ? "object-contain p-8" : "object-cover"} transition-transform duration-700 ease-out group-hover:scale-[1.03]`}
        />
      </button>
      <div className="flex flex-col gap-1 px-4 pt-4">
        <h3 className="lab-title text-[17px]">{system.name}</h3>
        <p className="mt-1 text-[14px] leading-relaxed">{system.description}</p>
        <dl className="mt-3 flex flex-col gap-2">
          {CARD_ROWS.map((row) => (
            <div key={row.label}>
              <dt className="lab-type text-[12px] text-[var(--lab-grey)]">{row.label}</dt>
              <dd className="text-[14px] leading-snug">{row.cell(system)}</dd>
              {row.label === "Manufacturer-rated coverage" && (
                <dd className="mt-1 text-[13px] leading-snug">{COVERAGE_POLICY}</dd>
              )}
            </div>
          ))}
        </dl>
      </div>
      {open && (
        <div className="px-4 pt-3">
          <dl>
            {specRows(system).map((row) => (
              <div key={row.label} className="grid grid-cols-[6.5rem_1fr] gap-3 border-b border-[var(--lab-rule)] py-2">
                <dt className="lab-type text-[12px] text-[var(--lab-grey)]">{row.label}</dt>
                <dd className="text-[14px] leading-snug">{row.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-[13px] leading-relaxed text-[var(--lab-grey)]">Dimensions and weights are rounded.</p>
          <ul className="mt-3 flex flex-col gap-2 text-[14px] leading-relaxed">
            {system.facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-auto flex items-center justify-between gap-3 px-4 pt-3 pb-4">
        <p className="lab-type text-[12px]">{formatCents(system.priceCents)}</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="lab-type h-9 px-2 text-[12px] underline"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? "Close" : "Details"}
          </button>
          <button
            type="button"
            className="lab-btn h-9 shrink-0 px-4 text-[12px] whitespace-nowrap"
            onClick={() => {
              addSystem(system);
              toast(`${system.name} added to your bag`, {
                description: tank,
                actionProps: { children: "View bag", onPress: () => setBagOpen(true) },
              });
            }}
          >
            Add to bag
          </button>
        </div>
      </div>
    </article>
  );
}
