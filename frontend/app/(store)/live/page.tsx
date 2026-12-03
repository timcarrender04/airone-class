"use client";

import { useEffect, useState } from "react";
import { formatCents } from "../_parts/catalog";
import { Footer } from "../_parts/footer";
import { Header } from "../_parts/header";
import { fetchCatalog, type CatalogResponse } from "./catalog";

export default function LiveCatalogPage() {
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    fetchCatalog(controller.signal)
      .then(setCatalog)
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.error("Unable to load the live catalog", error);
        setUnavailable(true);
      });

    return () => controller.abort();
  }, []);

  return (
    <>
      <Header />
      <main className="lab-gutter mx-auto min-h-[50vh] max-w-6xl py-16 md:py-20">
        <header className="pb-10 text-center">
          <p className="lab-type text-[12px] uppercase tracking-[0.16em] text-[var(--lab-grey)]">Aironé fragrances</p>
          <h1 className="lab-title mt-3 text-[32px] md:text-[42px]">Live catalog</h1>
          <p className="lab-type mt-3 text-[14px] text-[var(--lab-grey)]">What is available from the house today.</p>
        </header>
        {!catalog && !unavailable && (
          <p className="lab-type py-12 text-center text-[14px] text-[var(--lab-grey)]" role="status">
            Loading the catalog…
          </p>
        )}

        {unavailable && (
          <p className="lab-type py-12 text-center text-[14px] text-[var(--lab-grey)]" role="alert">
            The catalog is unavailable right now. Please try again later.
          </p>
        )}

        {catalog?.collections.map((collection) => (
          <section key={collection.slug} className="pb-14">
            <header className="pb-8 text-center">
              <h2 className="lab-title text-[24px]">{collection.name}</h2>
              {collection.description && (
                <p className="lab-type mt-2 text-[13px] text-[var(--lab-grey)]">{collection.description}</p>
              )}
            </header>
            <div className="lab-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
              {collection.fragrances.map((fragrance) => (
                <article key={fragrance.id} className="bg-white p-6 md:p-8">
                  <h3 className="lab-title text-[19px]">{fragrance.label}</h3>
                  {fragrance.mood && (
                    <p className="lab-type mt-2 text-[13px] text-[var(--lab-grey)]">{fragrance.mood}</p>
                  )}
                  <dl className="mt-6 space-y-4">
                    {([
                      ["Top notes", fragrance.notes.top],
                      ["Middle notes", fragrance.notes.middle],
                      ["Base notes", fragrance.notes.base],
                    ] as const).map(([label, notes]) => (
                      <div key={label}>
                        <dt className="lab-title text-[12px]">{label}</dt>
                        <dd className="lab-type mt-1 text-[13px] text-[var(--lab-grey)]">
                          {notes.length > 0 ? notes.join(", ") : "—"}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <ul className="mt-6 divide-y divide-[var(--lab-rule)] border-y border-[var(--lab-rule)]">
                    {fragrance.variants.map((variant) => (
                      <li key={variant.id} className="lab-type flex items-center justify-between gap-4 py-3 text-[13px]">
                        <span>{variant.size}</span>
                        <span>{formatCents(variant.priceCents)}</span>
                        <span className="text-[var(--lab-grey)]">{variant.inStock ? "In stock" : "Sold out"}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </section>
        ))}
      </main>
      <Footer />
    </>
  );
}
