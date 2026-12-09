"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ALL_SCENTS, BOUTIQUE, ESSENTIALS, scentId, type DraftScent } from "../_parts/catalog";
import { Footer } from "../_parts/footer";
import { Header } from "../_parts/header";
import { FRAGRANCES, goHome, matchesQuery } from "../_parts/links";
import { ScentTile } from "../_parts/tiles";

export function Collection() {
  const query = useSearchParams().get("q") ?? "";
  const scents = ALL_SCENTS.filter((s) => matchesQuery(s, query));

  return (
    <>
      <Header query={query} />
      <main className="lab-gutter mx-auto max-w-6xl pt-6 pb-20">
        <nav aria-label="Breadcrumb" className="lab-type text-[12px] text-[var(--lab-grey)]">
          <Link href="/" className="hover:underline" onClick={goHome}>home</Link> / <span>fragrances</span>
        </nav>

        <div className="mt-8 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--lab-rule)] pb-4">
          <div>
            <p className="lab-type text-[12px] text-[var(--lab-grey)]">aironé</p>
            <h1 className="lab-title mt-1 text-[30px]">Fragrances</h1>
            <p className="lab-type mt-1 text-[13px] text-[var(--lab-grey)]">
              {query ? (
                <>
                  results for “{query}” · <Link href={FRAGRANCES} className="underline">clear</Link>
                </>
              ) : (
                "boutique and essentials…"
              )}
            </p>
          </div>
        </div>

        {query ? (
          scents.length === 0 ? (
            <p className="lab-type py-24 text-center text-[14px] text-[var(--lab-grey)]">no scent matches that… try a note, like “cedar” or “sandalwood”.</p>
          ) : (
            <ScentGrid scents={scents} />
          )
        ) : (
          <>
            <CollectionBlock title="Boutique" line="distinctive fragrances, composed for the room…" scents={BOUTIQUE} cols="lg:grid-cols-4" />
            <CollectionBlock title="Essentials" line="familiar scents from hotels and hospitality…" scents={ESSENTIALS} cols="lg:grid-cols-4" />
          </>
        )}
      </main>
      <Footer />
    </>
  );
}

function CollectionBlock({ title, line, scents, cols }: { title: string; line: string; scents: DraftScent[]; cols: string }) {
  return (
    <section className="mt-12">
      <h2 className="lab-title text-[22px]">{title}</h2>
      <p className="lab-type mt-1 text-[13px] text-[var(--lab-grey)]">{line}</p>
      <ScentGrid scents={scents} cols={cols} />
    </section>
  );
}

function ScentGrid({ scents, cols = "lg:grid-cols-3" }: { scents: DraftScent[]; cols?: string }) {
  return (
    <div className={`lab-grid mt-8 grid grid-cols-1 sm:grid-cols-2 ${cols}`}>
      {scents.map((s) => (
        <ScentTile key={scentId(s)} scent={s} withButton />
      ))}
    </div>
  );
}
