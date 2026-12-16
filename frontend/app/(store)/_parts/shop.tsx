"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import {
  bagTotals,
  scentId,
  scentName,
  unitCents,
  type Cadence,
  type DraftScent,
  type DraftSystem,
  type BagTotals,
  type Size,
} from "./catalog";

export type BagLine = {
  id: string;
  kind: "scent" | "system";
  name: string;
  detail: string;
  /** Integer cents for one unit. */
  unitCents: number;
  /** Days between refills, or null for a one-time purchase. */
  cadence: Cadence | null;
  qty: number;
  /** Bottle size, so a scent line can switch between one-time and subscription. */
  size?: Size;
  /** A scent shows its bottle photo (looked up by this id), or a tinted drawing without one. */
  scentId?: string;
  tone?: string;
  image?: string;
  note?: string;
  /** Diffuser slug (`essential`, `studio`, `home`, `estate`) when kind is system. */
  systemId?: string;
};

function scentLineId(scentKey: string, size: Size, cadence: Cadence | null) {
  return `${scentKey}_${size}_${cadence ?? "once"}`;
}

type Shop = {
  lines: BagLine[];
  count: number;
  /** Subtotal, discounts, shipping and total, by the earlier site's rules. */
  totals: BagTotals;
  addScent: (scent: DraftScent, size: Size, cadence: Cadence | null) => void;
  addSystem: (system: DraftSystem) => void;
  setQty: (id: string, qty: number) => void;
  /** Switch a scent line between one-time (`null`) and a refill cadence. Merges into a matching line. */
  setPurchase: (id: string, cadence: Cadence | null) => void;
  remove: (id: string) => void;
  bagOpen: boolean;
  setBagOpen: (open: boolean) => void;
  quickView: DraftScent | null;
  openQuickView: (scent: DraftScent | null) => void;
};

const ShopContext = createContext<Shop | null>(null);

/** Draft shop state: the bag lives in memory and is lost on reload. Nothing calls the API. */
export function ShopProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<BagLine[]>([]);
  const [bagOpen, setBagOpen] = useState(false);
  const [quickView, openQuickView] = useState<DraftScent | null>(null);

  const add = useCallback((line: Omit<BagLine, "qty">) => {
    setLines((prev) =>
      prev.some((l) => l.id === line.id)
        ? prev.map((l) => (l.id === line.id ? { ...l, qty: l.qty + 1 } : l))
        : [...prev, { ...line, qty: 1 }],
    );
  }, []);

  const addScent = useCallback<Shop["addScent"]>(
    (scent, size, cadence) =>
      add({
        id: scentLineId(scentId(scent), size, cadence),
        kind: "scent",
        name: scentName(scent),
        detail: scent.notes ? `${size === "8oz" ? "8 oz" : "16 oz"} · ${scent.notes}` : size === "8oz" ? "8 oz" : "16 oz",
        unitCents: unitCents(size, cadence !== null),
        cadence,
        size,
        scentId: scentId(scent),
        tone: scent.tone,
      }),
    [add],
  );

  const addSystem = useCallback<Shop["addSystem"]>(
    (system) =>
      add({
        id: `system_${system.id}`,
        kind: "system",
        name: system.name,
        detail: system.type,
        unitCents: system.priceCents,
        cadence: null,
        image: system.image,
        systemId: system.id,
      }),
    [add],
  );

  const setQty = useCallback<Shop["setQty"]>((id, qty) => {
    setLines((prev) => (qty < 1 ? prev.filter((l) => l.id !== id) : prev.map((l) => (l.id === id ? { ...l, qty } : l))));
  }, []);

  const setPurchase = useCallback<Shop["setPurchase"]>((id, cadence) => {
    setLines((prev) => {
      const line = prev.find((l) => l.id === id);
      if (!line || line.kind !== "scent" || !line.size || !line.scentId || line.cadence === cadence) return prev;
      const nextId = scentLineId(line.scentId, line.size, cadence);
      const next = { ...line, id: nextId, cadence, unitCents: unitCents(line.size, cadence !== null) };
      const existing = prev.find((l) => l.id === nextId);
      if (existing) {
        return prev.filter((l) => l.id !== id).map((l) => (l.id === nextId ? { ...l, qty: l.qty + line.qty } : l));
      }
      return prev.map((l) => (l.id === id ? next : l));
    });
  }, []);

  const remove = useCallback<Shop["remove"]>((id) => setLines((prev) => prev.filter((l) => l.id !== id)), []);

  const value = useMemo<Shop>(
    () => ({
      lines,
      count: lines.reduce((n, l) => n + l.qty, 0),
      totals: bagTotals(lines),
      addScent,
      addSystem,
      setQty,
      setPurchase,
      remove,
      bagOpen,
      setBagOpen,
      quickView,
      openQuickView,
    }),
    [lines, addScent, addSystem, setQty, setPurchase, remove, bagOpen, quickView],
  );

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

export function useShop(): Shop {
  const shop = useContext(ShopContext);
  if (!shop) throw new Error("useShop must be used inside ShopProvider");
  return shop;
}
