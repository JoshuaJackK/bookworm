// Run after npm run build:pages and npm run build. All API traffic stays on loopback.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { chromium } from "playwright-core";
import { zipSync } from "fflate";
import next from "next";

const types = {
  ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".html": "text/html",
  ".txt": "text/x-component", ".wasm": "application/wasm", ".woff2": "font/woff2", ".webp": "image/webp",
  ".png": "image/png", ".webmanifest": "application/manifest+json", ".pdf": "application/pdf",
};
// Chrome disables PWA installation in incognito contexts. Use a temporary profile.
const context = await chromium.launchPersistentContext("", { channel: "chrome", args: ["--enable-unsafe-swiftshader"],
  viewport: process.env.BOOKWORM_TOUCH ? { width: 412, height: 860 } : { width: 940, height: 680 },
  hasTouch: !!process.env.BOOKWORM_TOUCH, reducedMotion: "reduce" });
const errors = [];
async function profile(handler, path = "/") {
  let disconnected = false;
  const server = createServer((req, res) => disconnected ? res.destroy() : handler(req, res));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port + path;
  await context.setOffline(false);
  const page = await context.newPage();
  const button = name => page.getByRole("button", { name, exact: true });
  page.on("pageerror", e => { errors.push(e.message); console.error(e); });
  page.setDefaultTimeout(20000);
  await page.goto(base);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel="manifest"]').href)).json());
  assert.equal(manifest.display, "standalone");
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  assert.deepEqual(installabilityErrors, []);
  await cdp.detach();
  async function offline(value) {
    disconnected = value;
    await page.context().setOffline(value);
  }
  return { page, button, offline, close: async () => { await page.close(); server.close(); } };
}

async function receiveSyncLink(page, field, code) {
  await field.fill("unfinished");
  await page.evaluate(value => { location.hash = "sync=" + value; }, code);
  await page.waitForFunction(() => !location.hash);
  await field.waitFor();
  assert.equal(await field.inputValue(), code);
}

function staticProfile() {
  return profile(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const path = resolve("site/out", "." + decodeURIComponent(url.pathname.slice("/bookworm".length)) +
      (url.pathname.endsWith("/") ? "index.html" : ""));
    if (path.startsWith(resolve("site/out") + sep)) {
      const data = await readFile(path).catch(() => null);
      if (data) return res.writeHead(200, { "Content-Type": types[extname(path)] ?? "application/octet-stream" }).end(data);
    }
    res.writeHead(404).end();
  }, "/bookworm/");
}

async function localTest() {
  const { page, button, offline, close } = await staticProfile();
  await offline(true);
  await page.reload();
  for (const code of ["rus", "eng", "spa", "deu", "ita", "fra"]) {
    const available = await page.evaluate(async code => {
      const model = await fetch(`./ocr/${code}.traineddata.gz`);
      return model.ok && (await model.blob()).size > 0;
    }, code);
    assert.ok(available, `Missing offline model: ${code}`);
  }
  await button("About Bookworm").click();
  await page.getByText("Bookworm is ready for offline use").waitFor();
  await page.keyboard.press("Escape");
  await button("Sync devices").click();
  const field = page.locator("#library-code");
  for (const code of ["a".repeat(64), "b".repeat(64), "b".repeat(64)]) {
    await receiveSyncLink(page, field, code);
    assert.equal(await page.evaluate(() => localStorage.getItem("bookworm.cloud.v1")), null);
  }
  await page.keyboard.press("Escape");
  await button("Sync devices").click();
  assert.equal(await field.inputValue(), "");
  await page.keyboard.press("Escape");
  await button("Add sample book").click();
  await button("Open book").waitFor();
  await button("Remind me in a week").click();
  await page.reload();
  await button("Open book").waitFor();
  assert.equal(await button("Remind me in a week").count(), 0);
  await page.evaluate(() => {
    navigator.storage.persisted = async () => false;
    navigator.storage.persist = async () => false;
  });
  await button("Library backup").click();
  await page.getByRole("progressbar").waitFor();
  await button("Request persistent storage").click();
  await page.getByText("Your browser declined persistent storage.").waitFor();
  await page.evaluate(() => { navigator.storage.persist = async () => true; });
  await button("Request persistent storage").click();
  await page.getByText(/Persistent storage is enabled/).waitFor();
  for (const input of await page.locator('input[type=password]').all()) await input.fill("offline-test-password");
  const download = page.waitForEvent("download");
  await button("Download archive").click();
  assert.match((await download).suggestedFilename(), /\.bookworm$/);
  await button("Done").click();
  await page.reload();
  await button("Library backup").click();
  await page.getByText("Last backup on this device", { exact: false }).waitFor();
  assert.equal(await page.getByText("No backups yet").count(), 0);
  await page.keyboard.press("Escape");
  await button("Open book").click();
  await button("Bookmark").waitFor();
  await page.reload();
  await button("Bookmark").waitFor();
  await button("Back to library").click();
  const scan = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 1200;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "black";
    ctx.font = "48px Arial";
    ctx.fillText("La biblioteca de Madrid", 80, 140);
    ctx.fillText("Un libro en español", 80, 230);
    return canvas.toDataURL().split(",")[1];
  });
  await page.locator("input[type=file]").first().setInputFiles({
    name: "Madrid.cbz", mimeType: "application/zip",
    buffer: Buffer.from(zipSync({ "1.png": Buffer.from(scan, "base64") })),
  });
  await button("Open book").click();
  await button("Search").click();
  await page.getByLabel("Recognition language").selectOption("spa");
  await button("Entire book").click();
  await page.getByText("Pages with text: 1 of 1").waitFor();
  await page.getByPlaceholder("Search this book…").fill("español");
  await page.locator("aside mark").filter({ hasText: "español" }).waitFor();
  await close();
  console.log("Offline startup, persistence, archive, reminders, PDF reader and Spanish OCR passed");
}

async function remoteTest() {
  const app = next({ dev: false });
  await app.prepare();
  const handler = app.getRequestHandler();
  const bytes = await readFile("public/demo-en.pdf");
  const hash = (await import("node:crypto")).createHash("sha256").update(bytes).digest("hex");
  const progress = { lastPage: 1, lastOpenedAt: null };
  const traffic = [];
  const annotations = [];
  const legacy = { id: crypto.randomUUID(), size: bytes.length, chunkCount: 1, sha256: hash };
  let removed = false;
  let revoked, replacement;
  const { page, button, offline, close } = await profile(async (req, res) => {
    if (!req.url.startsWith("/api/")) return handler(req, res);
    const json = value => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(value));
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    if (req.url === "/api/sync-key") {
      const key = req.headers["x-library-key"];
      if (req.method === "POST") {
        const { next } = JSON.parse(body);
        if (!replacement) {
          revoked = key;
          replacement = next;
          // Lose the first response after a successful server commit.
          return res.writeHead(504).end();
        }
        if (key === revoked && next === replacement) return json({ rotated: true });
      }
      if (key === revoked) return res.writeHead(410).end(JSON.stringify({error:"Код отозван. Подключитесь с новым кодом."}));
      return json({replaces: false});
    }
    if (req.url === "/api/books" && req.method === "GET") return json({ books: removed ? [] : [legacy] });
    if (req.url === "/api/books/" + legacy.id + "/chunks/0") return res.end(bytes);
    if (req.url === "/api/books/" + legacy.id) {
      if (req.method === "DELETE") removed = true;
      return json({ annotations: [] });
    }
    traffic.push({ path: req.url, method: req.method, body: body.toString() });
    if (req.method === "POST") return json({ok: true});
    if (req.method === "PUT") { annotations.push(JSON.parse(body)); return json({ action: "write" }); }
    if (req.method === "PATCH") Object.assign(progress, JSON.parse(body));
    return json({ progress, annotations });
  });
  await button("Add sample book").waitFor();
  await page.locator("input[type=file]").first().setInputFiles({name:"private-file.pdf", mimeType:"application/pdf", buffer:bytes});
  await button("Open book").waitFor();
  await offline(true);
  await page.reload();
  await button("Open book").click();
  await button("Bookmark").click();
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(async () => {
    const db = await new Promise(resolve => {
      const req = indexedDB.open("bookworm-pending");
      req.onsuccess = () => resolve(req.result);
    });
    const n = await new Promise(resolve => {
      const req = db.transaction("edits").objectStore("edits").count();
      req.onsuccess = () => resolve(req.result);
    });
    db.close();
    return n >= 2;
  });
  await button("Back to library").click();
  await button("All annotations").waitFor();
  await button("All annotations").click();
  await page.getByRole("dialog").getByText(/Bookmark/).first().waitFor();
  await page.keyboard.press("Escape");
  const replay = Promise.all([
    page.waitForResponse(response => response.request().method() === "PUT" && response.ok()),
    page.waitForResponse(response => response.request().method() === "PATCH" && response.ok()),
  ]);
  await offline(false);
  await replay;
  assert.ok(progress.lastPage > 1);
  assert.equal(annotations.length, 1);
  assert.equal(annotations[0].type, "bookmark");
  assert.ok(traffic.some(r => r.method === "POST"));
  for (const r of traffic) {
    assert.ok(["/api/books","/api/books/" + hash,"/api/books/" + hash + "/annotations"].includes(r.path),r.path);
    assert.doesNotMatch(r.body, /%PDF|private-file|author|title|shelf|chunkCount|lastDevice|quote|prefix|suffix/);
    if (r.method === "POST") assert.deepEqual(JSON.parse(r.body), {sha256:hash});
    if (r.method === "PATCH") assert.deepEqual(Object.keys(JSON.parse(r.body)).sort(), ["lastOpenedAt","lastPage"]);
  }
  const original = await page.evaluate(() => localStorage.getItem("folio.key"));
  await button("Sync devices").click();
  await page.getByText(/Collections, series, genres and tags stay on this device/).waitFor();
  await page.getByText("Books from an earlier version").click();
  await button("Transfer to this device").click();
  const reminder = page.getByText(/Cloud copies are still stored/);
  await reminder.waitFor();
  assert.equal(removed, false);
  page.once("dialog", dialog => dialog.dismiss());
  await button("Remove verified files from the cloud").click();
  await reminder.waitFor();
  assert.equal(removed, false);
  page.once("dialog", dialog => dialog.accept());
  await button("Remove verified files from the cloud").click();
  await page.getByText("Old files removed from the cloud.").waitFor();
  assert.equal(removed, true);
  assert.equal(await reminder.count(), 0);
  console.log("Legacy transfer reminder, cancellation and explicit removal passed");
  await button("Change code and link").click();
  await button("Cancel").click();
  assert.equal(replacement, undefined);
  await button("Change code and link").click();
  await button("Confirm change").click();
  await page.getByRole("dialog").getByRole("alert").waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("folio.key")), original);
  await page.reload();
  await button("Sync devices").click();
  await page.getByText(/Code change interrupted/).waitFor();
  await button("Change code and link").click();
  await button("Confirm change").click();
  await page.getByText(/Code and link changed/).waitFor();
  assert.equal(revoked, original);
  assert.notEqual(replacement, original);
  assert.equal(await page.evaluate(() => localStorage.getItem("folio.key")), replacement);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {value: {writeText: async text => { window.copied = text; }}});
  });
  await button("Link for another device").click();
  assert.equal(await page.evaluate(() => window.copied), new URL(page.url()).origin + "/#sync=" + replacement);
  await receiveSyncLink(page, page.getByPlaceholder("XXXX-XXXX-XXXX-XXXX"), original);
  await button("Connect").click();
  await page.getByText(/This code has been revoked/).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("folio.key")), replacement);
  await page.reload();
  await button("All annotations").click();
  await page.getByRole("dialog").getByText(/Bookmark/).first().waitFor();
  console.log("Code change, lost response, reconnect link, retired link rejection and preserved bookmark passed");
  await close();
  await app.close();
  console.log("Device-only file, hash-only registration, closed-book replay and bookmark passed");
}

try {
  if (process.env.BOOKWORM_LARGE_DIR) {
    const { largeBooks } = await import("./large-books.mjs");
    if (process.env.BOOKWORM_ENCRYPTED) {
      const app = next({ dev: false });
      await app.prepare();
      const handler = app.getRequestHandler();
      const encryptedProfile = () => {
        let progress = { lastPage: 1, lastOpenedAt: null };
        return profile(async (req, res) => {
          if (!req.url.startsWith("/api/")) return handler(req, res);
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          if (req.method === "PATCH") progress = JSON.parse(Buffer.concat(chunks));
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ progress, annotations: [], books: [] }));
        });
      };
      try { await largeBooks(encryptedProfile, process.env.BOOKWORM_LARGE_DIR); }
      finally { await app.close(); }
    } else await largeBooks(staticProfile, process.env.BOOKWORM_LARGE_DIR);
  } else {
    await localTest();
    await remoteTest();
  }
  assert.deepEqual(errors, []);
} catch (e) {
  for (const page of context.pages()) {
    console.error(page.url(), await page.locator("body").innerText().catch(() => ""));
  }
  console.error(e);
  process.exitCode = 1;
} finally {
  await context.close();
  process.exit(process.exitCode ?? 0);
}
