/* eslint-disable @typescript-eslint/no-require-imports */
// Read-only QA screenshots, saved locally under QAQC/<host>/.
// Playwright is not a project dependency; run with it on NODE_PATH.
// Pass the public storefront URL (or set BASE_URL):
//   NODE_PATH=<dir>/node_modules node scripts/shoot-drafts.cjs https://example.com
// Set CHROME to a Chromium binary if Playwright's bundled browser is not installed.
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright-core");

const BASE = (process.argv[2] || process.env.BASE_URL || "http://localhost:3100").replace(/\/$/, "");
let hostSlug = "local";
try {
  const url = new URL(BASE);
  hostSlug = `${url.hostname}${url.port ? `_${url.port}` : ""}`.replace(/[^\w.-]/g, "_");
} catch {
  console.error(`Not a URL: ${BASE}`);
  process.exit(1);
}
const OUT = path.resolve(__dirname, "../../QAQC", hostSlug);
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "source.txt"), `${BASE}\n`);

const PAGES = [
  { slug: "/", name: "home" },
  { slug: "/fragrances", name: "fragrances" },
  { slug: "/fragrances?q=bergamot", name: "fragrances-bergamot" },
  { slug: "/fragrances?q=zzzz", name: "fragrances-empty" },
  { slug: "/fragrances/airone-no-1", name: "scent-no-1" },
  { slug: "/fragrances/airone-no-2", name: "scent-no-2" },
  { slug: "/fragrances/airone-no-3", name: "scent-no-3" },
  { slug: "/fragrances/airone-no-4", name: "scent-no-4" },
  { slug: "/sign-in", name: "sign-in" },
  { slug: "/sign-up", name: "sign-up" },
];
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
];

(async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const problems = [];
  let current = "boot";

  for (const vp of VIEWPORTS) {
    const page = await browser.newPage({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: vp.name === "mobile" ? 2 : 1,
    });
    page.on("console", (m) => m.type() === "error" && problems.push(`${current} console: ${m.text()}`));
    page.on("pageerror", (e) => problems.push(`${current} pageerror: ${e.message}`));

    const settle = async () => {
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => document.fonts.ready);
      await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
      await page.waitForTimeout(300);
    };
    const shot = async (name, fullPage = true) => {
      current = `${name}-${vp.name}`;
      await settle();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      const file = path.join(OUT, `${current}.png`);
      await page.screenshot({ path: file, fullPage });
      console.log(`${path.basename(file)}  overflow=${overflow}px`);
    };
    const open = async (slug) => {
      current = slug;
      await page.goto(`${BASE}${slug}`, { waitUntil: "networkidle" });
    };

    for (const p of PAGES) {
      await open(p.slug);
      if (p.name === "fragrances-empty") await page.getByText("no scent matches").waitFor();
      if (p.name === "fragrances-bergamot") await page.getByText(/results for/).waitFor();
      if (p.name.startsWith("scent-")) await page.getByRole("heading", { level: 1 }).waitFor();
      await shot(p.name);
    }

    // Fragrance mega-menu is desktop only; phones follow the nav link.
    if (vp.name === "desktop") {
      await open("/");
      await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Fragrances" }).hover();
      await page.getByText("Fine home fragrance").waitFor();
      await shot("menu-fragrances", false);
    }

    await open("/");
    await page.locator("#lab-search").click();
    await shot("search-open", false);

    await page.getByRole("button", { name: /Bag,/ }).click();
    await page.getByText("your bag is empty").waitFor();
    await shot("bag-empty", false);
    await page.keyboard.press("Escape");

    await open("/fragrances/airone-no-1");
    await page.getByRole("tab", { name: "Subscription" }).click();
    await page.getByRole("radio", { name: "30" }).waitFor();
    await shot("scent-no-1-subscribe");

    await page.close();
  }

  const shots = fs.readdirSync(OUT).filter((f) => f.endsWith(".png")).sort();
  const cards = shots
    .map(
      (file) =>
        `<figure><a href="${file}"><img src="${file}" alt=""></a><figcaption>${file.replace(/\.png$/, "")}</figcaption></figure>`,
    )
    .join("\n");
  fs.writeFileSync(
    path.join(OUT, "index.html"),
    `<!doctype html>
<meta charset="utf-8">
<title>Aironé QA — ${hostSlug}</title>
<style>
  body { margin: 24px; font: 14px/1.4 ui-sans-serif, system-ui, sans-serif; background: #f4f4f0; color: #14110d; }
  h1 { font-size: 20px; font-weight: 500; }
  p { color: #5c5a55; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; }
  figure { margin: 0; background: #fff; border: 1px solid #e4e2dc; }
  img { display: block; width: 100%; height: 220px; object-fit: cover; object-position: top; }
  figcaption { padding: 8px 10px; font-size: 12px; }
</style>
<h1>Aironé storefront</h1>
<p>Captured from <a href="${BASE}">${BASE}</a>. ${shots.length} local files in this folder.</p>
<div class="grid">
${cards}
</div>
`,
  );

  console.log(`saved ${shots.length} shots to ${OUT}`);
  console.log(problems.length ? `PROBLEMS:\n${problems.join("\n")}` : "no browser errors");
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
