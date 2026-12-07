"use client";

import { toast } from "@heroui/react";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { Bottle } from "./bottle";
import {
  PRICE_CENTS,
  formatCents,
  scentName,
  type Cadence,
  type DraftScent,
  type DraftSystem,
  type Size,
} from "./catalog";
import { useShop } from "./shop";
import { scentHref, trailing } from "./links";

const SIZE_LABEL: Record<Size, string> = { "8oz": "8 oz · 237 ml", "16oz": "16 oz · 473 ml" };

/** The printed label: what a bottle of this scent would say. */
export function Label({ scent, size, cadence }: { scent: DraftScent; size?: Size; cadence?: Cadence | null }) {
  return (
    <div className="lab-label w-[172px] max-w-full">
      <p className="lab-title text-[13px]">{scentName(scent)}</p>
      <p>{scent.tagline?.toLowerCase()}</p>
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
}: {
  scent: DraftScent;
  size?: Size;
  cadence?: Cadence | null;
  label?: boolean;
  ratio?: string;
}) {
  const notes = scent.notes.split("·").map((note) => note.trim()).filter(Boolean);
  return (
    <div className={`lab-frame relative ${ratio} overflow-hidden`} style={{ "--scent-tone": scent.tone } as CSSProperties}>
      <div aria-hidden className="lab-scent-wash" />
      <div aria-hidden className="lab-scent-notes lab-title">
        {notes.map((note) => (
          <span key={note}>{note}</span>
        ))}
      </div>
      <div className="absolute inset-[8%_6%_4%] z-[1] flex items-end justify-center motion-safe:transition-transform motion-safe:duration-700 motion-safe:ease-out group-hover:scale-[1.03]">
        {/* 2:3 matches the shared cutout, so the name lands on the printed oval. */}
        <div className="relative h-full max-w-full" style={{ aspectRatio: "2 / 3" }}>
          <Bottle scent={scent} fill />
        </div>
      </div>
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
          ) : (
            <p className="lab-type text-[13px] text-[var(--lab-grey)]">{trailing(undefined)}</p>
          )}
          {(scent.description || scent.longDescription) && (
            <p className="mt-1 text-[14px] leading-relaxed">
              {[...new Set([scent.description, scent.longDescription].filter(Boolean))].join(" ")}
            </p>
          )}
          <p className="lab-type mt-1 text-[12px] text-[var(--lab-grey)]">
            {scent.notes}
          </p>
        </div>
      </Link>
      <div className="mt-auto flex items-center justify-between gap-3 px-4 pt-3 pb-4">
        <p className="lab-type text-[12px]">
          from {formatCents(PRICE_CENTS["8oz"])}
        </p>
        {withButton && (
          <button type="button" className="lab-btn h-9 shrink-0 px-4 text-[12px] whitespace-nowrap" onClick={() => add(scent, "8oz", null)}>
            Add to bag
          </button>
        )}
      </div>
    </article>
  );
}

export function SystemTile({ system }: { system: DraftSystem }) {
  const { addSystem, setBagOpen } = useShop();
  return (
    <article className="group flex flex-col bg-[var(--lab-paper)]">
      <div className="relative aspect-[4/5] overflow-hidden">
        <Image
          src={system.image}
          alt={system.name}
          fill
          sizes="(min-width: 1024px) 25vw, 50vw"
          className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
        />
        {system.preOrder && (
          <span className="lab-label absolute top-3 left-3 px-2 py-1 text-[11px]">pre-order</span>
        )}
      </div>
      <div className="flex flex-col gap-1 px-4 pt-4">
        <h3 className="lab-title text-[17px]">{system.name}</h3>
        <p className="lab-type text-[13px] text-[var(--lab-grey)]">{system.type.toLowerCase()}</p>
        <p className="mt-1 text-[14px] leading-relaxed">{system.description}</p>
        <p className="lab-type mt-1 text-[12px] text-[var(--lab-grey)]">
          {system.coverage} · takes {system.refill === "8oz" ? "8 oz" : "16 oz"} refills
        </p>
      </div>
      <div className="mt-auto flex items-center justify-between gap-3 px-4 pt-3 pb-4">
        <p className="lab-type text-[12px]">{formatCents(system.priceCents)}</p>
        <button
          type="button"
          className="lab-btn h-9 shrink-0 px-4 text-[12px] whitespace-nowrap"
          onClick={() => {
            addSystem(system);
            toast(`${system.name} added to your bag`, {
              description: system.preOrder ? "Pre-order" : system.type,
              actionProps: { children: "View bag", onPress: () => setBagOpen(true) },
            });
          }}
        >
          {system.preOrder ? "Pre-order" : "Add to bag"}
        </button>
      </div>
    </article>
  );
}
