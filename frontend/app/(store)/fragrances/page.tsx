import { Suspense } from "react";
import { Collection } from "./collection";

export const metadata = {
  title: "Fragrances — Boutique and Essentials",
  description: "Aironé Boutique and Aironé Essential fragrance refills.",
};

/** The search box submits here as `?q=`; reading it needs a Suspense boundary for prerendering. */
export default function FragrancesPage() {
  return (
    <Suspense>
      <Collection />
    </Suspense>
  );
}
