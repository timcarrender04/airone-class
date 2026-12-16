"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Size } from "./catalog";

type Variant = { size: string; inStock: boolean; subscription: { available: boolean } };
type Catalog = {
  devices: { slug: string; inStock: boolean }[];
  collections: { fragrances: { slug: string; variants: Variant[] }[] }[];
};

/** Storefront slugs (`airone-no-1`) are not the API slugs (`boutique-no-01`). */
function apiSlug(scentKey: string): string | null {
  const boutique = /^airone-no-(\d+)$/.exec(scentKey);
  const essential = /^airone-essential-no-(\d+)$/.exec(scentKey);
  if (boutique) return `boutique-no-${boutique[1].padStart(2, "0")}`;
  if (essential) return `essentials-no-${essential[1].padStart(2, "0")}`;
  return null;
}

type Stock = {
  /** False until the live catalog has been fetched. Buttons stay disabled until then. */
  ready: boolean;
  scentInStock: (scentKey: string, size: Size) => boolean;
  subscriptionAvailable: (scentKey: string, size: Size) => boolean;
  deviceInStock: (slug: string) => boolean;
};

const StockContext = createContext<Stock | null>(null);

export function StockProvider({ children }: { children: ReactNode }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/catalog")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Catalog | null) => {
        if (cancelled) return;
        setCatalog(data);
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo<Stock>(() => {
    const variant = (scentKey: string, size: Size) => {
      const slug = apiSlug(scentKey);
      const label = size === "16oz" ? "16 oz" : "8 oz";
      if (!slug || !catalog) return null;
      for (const collection of catalog.collections) {
        const found = collection.fragrances.find((fragrance) => fragrance.slug === slug)?.variants.find((item) => item.size === label);
        if (found) return found;
      }
      return null;
    };
    return {
      ready,
      scentInStock: (scentKey, size) => ready && !!variant(scentKey, size)?.inStock,
      subscriptionAvailable: (scentKey, size) => ready && !!variant(scentKey, size)?.subscription.available,
      deviceInStock: (slug) => ready && !!catalog?.devices.some((device) => device.slug === slug && device.inStock),
    };
  }, [catalog, ready]);

  return <StockContext.Provider value={value}>{children}</StockContext.Provider>;
}

export function useStock() {
  const stock = useContext(StockContext);
  if (!stock) throw new Error("useStock must be used inside StockProvider");
  return stock;
}
