import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";
import path from "node:path";

// One .env at the repository root serves backend/, frontend/ and admin/.
// Only NEXT_PUBLIC_* values ever reach the browser.
loadEnvConfig(path.join(process.cwd(), ".."));

const nextConfig: NextConfig = {
  // Public Cloudflare Tunnel hostname; without this the dev server blocks its HMR and asset requests.
  allowedDevOrigins: ["airone.demodev.dev", "127.0.0.1"],
  // The optimizer's default attachment disposition keeps some phone browsers from painting the image.
  images: { contentDispositionType: "inline" },
  // Auth stays on the storefront origin. The browser sends the session cookie here,
  // and Next forwards /api/auth/* to the API (API_URL).
  async rewrites() {
    // An unset Docker build arg arrives as an empty string, so `||`, not `??`.
    const api = process.env.API_URL || "http://localhost:4000";
    return [
      { source: "/api/auth/:path*", destination: `${api}/api/auth/:path*` },
      { source: "/api/account/:path*", destination: `${api}/account/:path*` },
      { source: "/api/catalog", destination: `${api}/catalog` },
      { source: "/api/checkout", destination: `${api}/checkout` },
    ];
  },
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
