"use client";

import Image from "next/image";
import { createContext, useContext, type ReactNode } from "react";
import { scentId, scentName, type DraftScent } from "./catalog";

/**
 * Bottle photography. Drop a file named after the scent into `frontend/public/airone/`, for example
 * `scent-airone-no-1.png` (also .jpg or .webp). The store layout reads that folder on the server
 * and passes the file names down through this context. A matched photo is shown as printed.
 * Boutique No. 1–4 carry the circular diffuser-oil labels. Anything without its own photo uses
 * the shared cutout, with the line and number covering the printed oval.
 */
const SHARED_CUTOUT = "/airone/scent-airone-no-1.webp";
/** `scent-airone-no-1.webp` is 1024×1536. The name oval is positioned for this frame. */
const CUTOUT_RATIO = 1024 / 1536;

const PhotosContext = createContext<Record<string, string>>({});

export function PhotosProvider({ photos, children }: { photos: Record<string, string>; children: ReactNode }) {
  return <PhotosContext.Provider value={photos}>{children}</PhotosContext.Provider>;
}

/** Bottle photos by scent id (`airone-no-1`). Portalled drawers still see this context. */
export function usePhotos(): Record<string, string> {
  return useContext(PhotosContext);
}

/** The new name, covering the retired line on the shared cutout. */
function BottleName({ scent }: { scent: DraftScent }) {
  return (
    <div className="bottle-name" aria-hidden>
      <p className="lab-title">{scent.collection === "Boutique" ? "Boutique" : "Essential"}</p>
      <p className="lab-title">No. {scent.number}</p>
    </div>
  );
}

/**
 * The scent's own photograph when one has been added, otherwise the shared cutout with the
 * line and number laid over the printed oval. The parent of a `fill` bottle must be this
 * cutout's 2:3 frame, or the name will miss the oval.
 */
export function Bottle({
  scent,
  height = 220,
  fill = false,
}: {
  scent: DraftScent;
  height?: number;
  /** Fill a positioned parent, so the bottle scales with its tile. */
  fill?: boolean;
}) {
  const own = useContext(PhotosContext)[scentId(scent)];
  const photo = own ?? SHARED_CUTOUT;
  return (
    <div
      className={fill ? "relative h-full w-full" : "relative shrink-0"}
      style={fill ? undefined : { height, width: Math.round(height * CUTOUT_RATIO) }}
    >
      <Image
        src={photo}
        alt={`${scentName(scent)} refill bottle`}
        fill
        sizes={fill ? "(min-width: 1024px) 280px, 70vw" : `${Math.round(height * CUTOUT_RATIO)}px`}
        className="object-contain drop-shadow-[0_18px_24px_rgba(12,10,7,0.28)]"
      />
      {own ? null : <BottleName scent={scent} />}
    </div>
  );
}
