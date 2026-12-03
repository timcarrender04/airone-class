export type CatalogVariant = {
  id: string;
  size: string;
  priceCents: number;
  inStock: boolean;
};

export type CatalogFragrance = {
  id: string;
  label: string;
  mood: string | null;
  notes: {
    top: string[];
    middle: string[];
    base: string[];
  };
  variants: CatalogVariant[];
};

export type CatalogResponse = {
  collections: {
    slug: string;
    name: string;
    description: string | null;
    fragrances: CatalogFragrance[];
  }[];
};

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/$/, "");
const REQUEST_TIMEOUT_MS = 10_000;

export async function fetchCatalog(signal?: AbortSignal): Promise<CatalogResponse> {
  const timeoutSignal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
  const response = await fetch(`${API_URL}/catalog`, { signal: requestSignal });
  if (!response.ok) {
    throw new Error(`Catalog request failed with status ${response.status}`);
  }
  return response.json() as Promise<CatalogResponse>;
}
