/* eslint-disable @typescript-eslint/no-require-imports */
// Local QA overlay. Open the printed URL, paste the public storefront, browse it,
// then save a screenshot and a note. Files land in QAQC/<host>/.
// Playwright is not a project dependency. Example:
//   NODE_PATH=<dir>/node_modules node scripts/qaqc.cjs https://the-public-store
//   CHROME=/path/to/chrome   if Playwright's browser is not installed
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");

const PORT = Number(process.env.QAQC_PORT || 3199);
const START_URL = process.argv[2] || "";
const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};

function findChrome() {
  if (process.env.CHROME && fs.existsSync(process.env.CHROME)) return process.env.CHROME;
  const root = path.join(process.env.HOME || "", ".cache/ms-playwright");
  if (!fs.existsSync(root)) return undefined;
  const hits = fs
    .readdirSync(root)
    .filter((name) => name.startsWith("chromium-"))
    .sort()
    .reverse();
  for (const name of hits) {
    const bin = path.join(root, name, "chrome-linux", "chrome");
    if (fs.existsSync(bin)) return bin;
  }
  return undefined;
}

function hostSlug(raw) {
  const url = new URL(raw);
  return `${url.hostname}${url.port ? `_${url.port}` : ""}`.replace(/[^\w.-]/g, "_");
}

function shotSlug(raw) {
  const url = new URL(raw);
  const stem = (url.pathname.replace(/^\//, "") || "home").replace(/[^\w.-]+/g, "-").replace(/^-|-$/g, "") || "home";
  const query = url.searchParams.get("q");
  return (query ? `${stem}-${query}` : stem).slice(0, 70);
}

function esc(value) {
  return String(value).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
}

let browser;
let page;
let cdp;
let outDir = "";
let frame = Buffer.alloc(0);
let frameN = 0;
let frameSize = { width: 1440, height: 900 };
let viewportName = "desktop";
let notes = [];
const clients = new Set();
let queue = Promise.resolve();

function enqueue(task) {
  const run = queue.then(task);
  queue = run.catch((error) => {
    broadcast({ type: "status", text: error.message || String(error) });
  });
  return run;
}

function broadcast(message) {
  const line = `data: ${JSON.stringify(message)}\n\n`;
  for (const res of clients) res.write(line);
}

function loadNotes() {
  const file = path.join(outDir, "notes.json");
  notes = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
}

function writeNotes() {
  fs.writeFileSync(path.join(outDir, "notes.json"), JSON.stringify(notes, null, 2));
  const cards = notes
    .map(
      (item) => `<article id="${esc(item.id)}">
        <h2>${esc(item.title)} <span>${esc(item.viewport)}</span></h2>
        <p><a href="${esc(item.url)}">${esc(item.url)}</a></p>
        <img src="${esc(item.file)}" alt="">
        <p class="note">${esc(item.note).replaceAll("\n", "<br>")}</p>
      </article>`,
    )
    .join("\n");
  fs.writeFileSync(
    path.join(outDir, "writeup.html"),
    `<!doctype html>
<meta charset="utf-8">
<title>QA writeup</title>
<style>
  body { margin: 32px auto; max-width: 920px; font: 15px/1.5 ui-sans-serif, system-ui, sans-serif; color: #14110d; background: #f4f4f0; }
  article { background: #fff; border: 1px solid #e4e2dc; padding: 16px; margin: 16px 0; }
  img { width: 100%; height: auto; border: 1px solid #e4e2dc; }
  h2 { font-size: 18px; font-weight: 500; margin: 0 0 4px; }
  h2 span, a { color: #5c5a55; font-size: 13px; font-weight: 400; }
  .note { white-space: normal; }
</style>
<h1>QA writeup</h1>
<p>Saved locally from ${esc(fs.readFileSync(path.join(outDir, "source.txt"), "utf8").trim())}.</p>
${cards || "<p>No notes yet.</p>"}
`,
  );
}

function useFolder(raw) {
  const next = path.resolve(__dirname, "../../QAQC", hostSlug(raw));
  if (next === outDir) return;
  outDir = next;
  fs.mkdirSync(outDir, { recursive: true });
  const origin = new URL(raw).origin;
  fs.writeFileSync(path.join(outDir, "source.txt"), `${origin}\n`);
  loadNotes();
}

async function ensureBrowser() {
  if (browser) return;
  const executablePath = findChrome();
  browser = await chromium.launch(executablePath ? { executablePath } : {});
  page = await browser.newPage({ viewport: VIEWPORTS.desktop });
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) broadcast({ type: "nav", url: frame.url() });
  });
}

async function startScreencast() {
  if (cdp) {
    await cdp.send("Page.stopScreencast").catch(() => {});
    await cdp.detach().catch(() => {});
  }
  cdp = await page.context().newCDPSession(page);
  cdp.on("Page.screencastFrame", (event) => {
    frame = Buffer.from(event.data, "base64");
    frameN += 1;
    frameSize = { width: event.metadata.deviceWidth, height: event.metadata.deviceHeight };
    cdp.send("Page.screencastFrameAck", { sessionId: event.sessionId }).catch(() => {});
    broadcast({ type: "frame", n: frameN, width: frameSize.width, height: frameSize.height });
  });
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 45,
    everyNthFrame: 1,
    maxWidth: 1440,
    maxHeight: 900,
  });
}

async function recordShot(note, fullPage, urlLabel) {
  if (!page || !outDir) throw new Error("Open a URL first.");
  const text = String(note || "").trim();
  if (!text) throw new Error("Write what needs to change before saving.");
  const current = urlLabel || page.url();
  const id = String(notes.length + 1).padStart(2, "0");
  const file = `note-${id}-${shotSlug(current)}-${viewportName}.png`;
  await page.screenshot({ path: path.join(outDir, file), fullPage: Boolean(fullPage) });
  const item = {
    id,
    file,
    title: shotSlug(current),
    url: current,
    viewport: viewportName,
    fullPage: Boolean(fullPage),
    note: text,
  };
  notes.push(item);
  writeNotes();
  broadcast({ type: "folder", folder: outDir, notes });
  return item;
}

async function openUrl(raw, name) {
  const url = new URL(raw);
  useFolder(url.href);
  viewportName = VIEWPORTS[name] ? name : "desktop";
  await ensureBrowser();
  await page.setViewportSize(VIEWPORTS[viewportName]);
  await startScreencast();
  await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 45000 });
  broadcast({ type: "status", text: `Showing ${page.url()}` });
  broadcast({ type: "nav", url: page.url() });
  broadcast({ type: "folder", folder: outDir, notes });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

const PAGE = `<!doctype html>
<meta charset="utf-8">
<title>QA overlay</title>
<style>
  body { margin: 0; height: 100vh; display: grid; grid-template-rows: auto 1fr; background: #1c1b19; color: #f4f1ea; font: 14px/1.4 ui-sans-serif, system-ui, sans-serif; }
  header { display: flex; gap: 8px; align-items: center; padding: 10px; background: #14110d; }
  input[type="url"] { flex: 1; height: 36px; padding: 0 10px; border: 1px solid #3a3834; background: #0e0d0b; color: inherit; }
  button, select { height: 36px; padding: 0 12px; border: 0; background: #f4f1ea; color: #14110d; cursor: pointer; }
  #stage { position: relative; overflow: auto; display: grid; place-items: start center; }
  #view { display: block; max-width: 100%; height: auto; background: #fff; }
  #panel { position: absolute; top: 12px; right: 12px; width: min(320px, calc(100% - 24px)); display: flex; flex-direction: column; gap: 8px; padding: 12px; background: #14110df2; border: 1px solid #3a3834; }
  #panel.hidden { width: auto; }
  #panel.hidden :not(#toggle) { display: none; }
  textarea { min-height: 110px; resize: vertical; padding: 8px; border: 1px solid #3a3834; background: #0e0d0b; color: inherit; font: inherit; }
  label { display: flex; gap: 8px; align-items: center; color: #c8c4bb; font-size: 12px; }
  #status, #saved { color: #c8c4bb; font-size: 12px; }
  #saved a { color: #f4f1ea; }
  #list { margin: 0; padding-left: 18px; max-height: 160px; overflow: auto; }
  #list a { color: #f4f1ea; }
</style>
<header>
  <input id="url" type="url" placeholder="https://the-public-storefront" value="${esc(START_URL)}">
  <select id="viewport">
    <option value="desktop">Desktop</option>
    <option value="mobile">Mobile</option>
  </select>
  <button id="open" type="button">Open</button>
</header>
<div id="stage" tabindex="0">
  <img id="view" alt="Live page">
  <form id="panel">
    <button id="toggle" type="button">Hide overlay</button>
    <strong>What needs to change</strong>
    <textarea id="note" placeholder="Write the fix for this screen."></textarea>
    <label><input id="full" type="checkbox"> Full page</label>
    <button id="save" type="submit">Save screenshot and note</button>
    <div id="status">Paste the public URL, then open it.</div>
    <ol id="list"></ol>
    <div id="saved"></div>
  </form>
</div>
<script>
  const urlInput = document.getElementById("url");
  const view = document.getElementById("view");
  const stage = document.getElementById("stage");
  const panel = document.getElementById("panel");
  const status = document.getElementById("status");
  const list = document.getElementById("list");
  let size = { width: 1440, height: 900 };
  let painting = false;

  function post(path, body) {
    return fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((res) => res.json());
  }
  function point(event) {
    const rect = view.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) * size.width) / rect.width,
      y: ((event.clientY - rect.top) * size.height) / rect.height,
    };
  }
  function renderNotes(notes) {
    list.innerHTML = "";
    for (const item of notes || []) {
      const li = document.createElement("li");
      const link = document.createElement("a");
        link.href = "/shots/writeup.html#" + item.id;
      link.target = "_blank";
      link.textContent = item.title;
      li.append(link);
      list.append(li);
    }
  }

  document.getElementById("open").onclick = () => {
    status.textContent = "Opening…";
    post("/go", { url: urlInput.value, viewport: document.getElementById("viewport").value }).then((res) => {
      if (res.error) status.textContent = res.error;
    });
  };
  document.getElementById("viewport").onchange = (event) => {
    if (!urlInput.value) return;
    post("/go", { url: urlInput.value, viewport: event.target.value });
  };
  document.getElementById("toggle").onclick = () => {
    panel.classList.toggle("hidden");
    document.getElementById("toggle").textContent = panel.classList.contains("hidden") ? "Show overlay" : "Hide overlay";
  };
  panel.onsubmit = (event) => {
    event.preventDefault();
    const note = document.getElementById("note").value.trim();
    if (!note) {
      status.textContent = "Write what needs to change before saving.";
      return;
    }
    status.textContent = "Saving…";
    post("/save", { note, fullPage: document.getElementById("full").checked }).then((res) => {
      if (res.error) {
        status.textContent = res.error;
        return;
      }
      document.getElementById("note").value = "";
      status.textContent = "Saved " + res.item.file;
      renderNotes(res.notes);
      document.getElementById("saved").innerHTML = '<a href="/shots/writeup.html" target="_blank">Open the writeup</a>';
    });
  };

  view.addEventListener("pointerdown", (event) => {
    if (!view.src) return;
    stage.focus();
    post("/input", Object.assign({ kind: "down" }, point(event)));
  });
  view.addEventListener("pointerup", (event) => post("/input", Object.assign({ kind: "up" }, point(event))));
  view.addEventListener("pointermove", (event) => {
    if (event.buttons) post("/input", Object.assign({ kind: "move" }, point(event)));
  });
  stage.addEventListener("wheel", (event) => {
    if (panel.contains(event.target)) return;
    event.preventDefault();
    post("/input", Object.assign({ kind: "wheel", dy: event.deltaY }, point(event)));
  }, { passive: false });
  stage.addEventListener("keydown", (event) => {
    if (panel.contains(event.target)) return;
    event.preventDefault();
    post("/input", { kind: "key", key: event.key });
  });

  const events = new EventSource("/events");
  events.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.type === "frame" && !painting) {
      painting = true;
      size = { width: msg.width, height: msg.height };
      view.onload = () => { painting = false; };
      view.onerror = () => { painting = false; };
      view.src = "/frame.jpg?n=" + msg.n;
    }
    if (msg.type === "nav") urlInput.value = msg.url;
    if (msg.type === "status") status.textContent = msg.text;
    if (msg.type === "folder") renderNotes(msg.notes);
  };
  if (urlInput.value) document.getElementById("open").click();
</script>
`;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  try {
    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(PAGE);
      return;
    }
    if (req.method === "GET" && url.pathname === "/events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
      res.write("\n");
      clients.add(res);
      req.on("close", () => clients.delete(res));
      if (outDir) broadcast({ type: "folder", folder: outDir, notes });
      return;
    }
    if (req.method === "GET" && url.pathname === "/frame.jpg") {
      if (!frame.length) {
        res.writeHead(204);
        res.end();
        return;
      }
      res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "no-store" });
      res.end(frame);
      return;
    }
    if (req.method === "GET" && url.pathname.startsWith("/shots/")) {
      const name = path.basename(url.pathname);
      const allowed = name.endsWith(".png") || name === "writeup.html";
      const file = path.join(outDir, name);
      if (!outDir || !allowed || !file.startsWith(outDir) || !fs.existsSync(file)) {
        res.writeHead(404);
        res.end();
        return;
      }
      const type = name.endsWith(".png") ? "image/png" : "text/html; charset=utf-8";
      res.writeHead(200, { "content-type": type });
      res.end(fs.readFileSync(file));
      return;
    }
    if (req.method === "POST" && url.pathname === "/go") {
      const body = await readBody(req);
      await enqueue(() => openUrl(body.url, body.viewport));
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.method === "POST" && url.pathname === "/input") {
      const body = await readBody(req);
      enqueue(async () => {
        if (!page) return;
        const x = Number(body.x) || 0;
        const y = Number(body.y) || 0;
        if (body.kind === "down") {
          await page.mouse.move(x, y);
          await page.mouse.down();
        } else if (body.kind === "up") {
          await page.mouse.move(x, y);
          await page.mouse.up();
        } else if (body.kind === "move") {
          await page.mouse.move(x, y);
        } else if (body.kind === "wheel") {
          await page.mouse.move(x, y);
          await page.mouse.wheel(0, Number(body.dy) || 0);
        } else if (body.kind === "key") {
          const key = body.key === " " ? "Space" : body.key;
          if (key) await page.keyboard.press(key);
        }
      });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.method === "POST" && (url.pathname === "/save" || url.pathname === "/capture")) {
      const body = await readBody(req);
      let item;
      await enqueue(async () => {
        if (url.pathname === "/capture") {
          const shown = new URL(body.url);
          shown.searchParams.delete("qa");
          const target = new URL(shown.href);
          target.searchParams.set("qa", "0");
          await openUrl(target.href, body.viewport === "mobile" ? "mobile" : "desktop");
          await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
          item = await recordShot(body.note, body.fullPage, shown.href);
          return;
        }
        item = await recordShot(body.note, body.fullPage);
      });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(item ? { item, notes } : { error: "Could not save." }));
      return;
    }
    res.writeHead(404);
    res.end();
  } catch (error) {
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: error.message || String(error) }));
  }
});

// 0.0.0.0 so the storefront container can ask this process to save a shot.
server.listen(PORT, "0.0.0.0", () => {
  console.log(`QA overlay: http://127.0.0.1:${PORT}`);
  if (START_URL) console.log(`Opening ${START_URL} when you load that page`);
});
