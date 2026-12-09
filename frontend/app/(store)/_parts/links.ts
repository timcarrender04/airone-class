import { ALL_SCENTS, scentId, scentName, type DraftScent } from "./catalog";

export const FRAGRANCES = "/fragrances";

/** Point the homepage at a step. The same hash again still notifies listeners, so a second click scrolls back to it. */
export function replaceHomeHash(hash: string) {
  if (typeof window === "undefined") return;
  if (window.location.hash === hash) {
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else {
    window.location.hash = hash;
  }
}

/**
 * The wordmark means the top of the homepage. On the homepage itself, drop any open section and
 * scroll up. From any other page the link navigates as usual.
 */
export function goHome(event: { preventDefault(): void }) {
  if (typeof window === "undefined" || window.location.pathname !== "/") return;
  event.preventDefault();
  if (window.location.hash) {
    window.history.pushState(null, "", "/");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }
  window.scrollTo({ top: 0, behavior: "auto" });
}

/**
 * On the homepage, open a hash step in place. From any other page the link navigates as usual.
 */
export function openHomeHash(event: { preventDefault(): void }, hash: string) {
  if (typeof window === "undefined" || window.location.pathname !== "/") return;
  event.preventDefault();
  replaceHomeHash(hash);
}

/** `/fragrances/airone-no-1`. */
export const scentSlug = (s: DraftScent) => scentId(s);
export const scentHref = (s: DraftScent) => `${FRAGRANCES}/${scentSlug(s)}`;
export const scentBySlug = (slug: string) => ALL_SCENTS.find((s) => scentSlug(s) === slug);

/** The scent's one-liner, written the house way: lower case, trailing off. */
export function trailing(text: string | undefined): string {
  if (!text) return "notes to come…";
  return `${text.replace(/[.\s]+$/, "").toLowerCase()}…`;
}

/** Matches the search box against name, notes, mood words and rooms. */
export function matchesQuery(s: DraftScent, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    scentName(s),
    s.collection,
    s.notes,
    s.tagline,
    s.description,
    ...(s.profile ?? []),
    ...(s.perfectFor ?? []),
    ...(s.pyramid ? [...s.pyramid.top, ...s.pyramid.heart, ...s.pyramid.base] : []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return q.split(/\s+/).every((word) => haystack.includes(word));
}
