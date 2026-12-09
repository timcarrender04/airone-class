import { readdirSync } from "node:fs";
import path from "node:path";
import "./brand.css";
import "./lab.css";
import { PhotosProvider } from "./_parts/bottle";
import { fontVars } from "./_parts/fonts";
import { Providers } from "./_parts/providers";

/** Bottle photos present in public/airone, keyed by scent id: scent-airone-no-1.png -> "airone-no-1". */
function bottlePhotos(): Record<string, string> {
  const photos: Record<string, string> = {};
  try {
    for (const file of readdirSync(path.join(process.cwd(), "public", "airone"))) {
      const match = /^scent-(airone-no-\d+)\.(png|jpe?g|webp)$/.exec(file);
      if (match) photos[match[1]] = `/airone/${file}`;
    }
  } catch {
    // No folder yet: every scent uses the drawn bottle.
  }
  return photos;
}

/**
 * The storefront ("Lab" design): utility header with search and mega-menu, a full-bleed hero split into
 * hairline columns, hairline product grids with printed labels, and a page per scent.
 */
export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`airone-draft draft-lab ${fontVars}`}>
      <PhotosProvider photos={bottlePhotos()}>
        <Providers>{children}</Providers>
      </PhotosProvider>
    </div>
  );
}
