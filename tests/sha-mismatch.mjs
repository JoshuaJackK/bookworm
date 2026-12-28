// Run with node tests/sha-mismatch.mjs. Chrome calls the real SQL handlers in memory.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { require as load } from "tsx/cjs/api";
import { chromium } from "playwright-core";
import { build } from "esbuild";
import { strToU8, zipSync } from "fflate";

function epub(day) {
  // Repack so the ZIP checksums remain valid. Only one digit in the OPF changes.
  return zipSync({
    mimetype: strToU8("application/epub+zip"),
    "META-INF/container.xml": strToU8('<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>'),
    "book.opf": strToU8(`<package><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
      <dc:title>Field notes</dc:title><dc:creator>Alex</dc:creator><dc:date>2024-01-0${day}</dc:date>
      </metadata><manifest><item id="text" href="text.xhtml" media-type="application/xhtml+xml"/></manifest>
      <spine><itemref idref="text"/></spine></package>`),
    "text.xhtml": strToU8("<html><body>" + "<p>A walk along the river.</p>".repeat(60) + "</body></html>"),
  }, { level: 0, mtime: new Date(2024, 0, 1) });
}

test("EPUB metadata changes isolate reading data and the original reconnects after removal", async t => {
  delete process.env.DATABASE_URL;
  process.env.NODE_ENV = "test";
  const client = new PGlite();
  t.after(() => client.close());
  const db = drizzle(client);
  await migrate(db, { migrationsFolder: "drizzle" });
  globalThis.folioLocalDb = Promise.resolve(db);
  const books = load("../src/app/api/books/route.ts", import.meta.url);
  const reading = load("../src/app/api/books/[id]/route.ts", import.meta.url);
  const marks = load("../src/app/api/books/[id]/annotations/route.ts", import.meta.url);

  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route("**/*", async route => {
    const r = route.request();
    const path = new URL(r.url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: "<title>Reading test</title>" });
    const match = path.match(/^\/api\/books(?:\/([a-f0-9]{64})(\/annotations)?)?$/);
    if (!match) return route.abort();
    const handler = (match[2] ? marks : match[1] ? reading : books)[r.method()];
    const req = new Request(r.url(), { method: r.method(), headers: r.headers(), body: r.postData() });
    const response = await handler(req, { params: Promise.resolve({ id: match[1] }) });
    await route.fulfill({ status: response.status, contentType: "application/json", body: await response.text() });
  });
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import * as api from "./src/lib/client/api";
      import { importBook } from "./src/lib/client/importBooks";
      window.api = api;
      window.add = async (bytes, name) => {
        const file = new File([new Uint8Array(bytes)], name, { type: "application/epub+zip" });
        return importBook(file, await api.listBooks(), "", () => {});
      };` },
    define: { "process.env.NEXT_PUBLIC_BOOKWORM_STATIC": '"false"', "process.env.NEXT_PUBLIC_BOOKWORM_PATH": '""' },
    bundle: true, write: false, platform: "browser",
  });
  await page.goto("http://localhost/");
  await page.addScriptTag({ content: bundle.outputFiles[0].text });

  const original = epub(1), modified = epub(2);
  const digest = bytes => createHash("sha256").update(bytes).digest("hex");
  assert.equal(original.length, modified.length);
  assert.notEqual(digest(original), digest(modified));
  const add = (bytes, name = "field.epub") => page.evaluate(([data, name]) => window.add(data, name), [[...bytes], name]);
  const a = await add(original);
  assert.equal(a.book.sha256, digest(original));
  assert.ok(a.book.pageCount >= 2);
  const highlight = { id: randomUUID(), type: "highlight", page: 2, color: "#ffee66",
    data: { rects: [[.1, .2, .3, .04]] }, createdAt: new Date().toISOString() };
  await page.evaluate(async ({ id, highlight }) => {
    await window.api.patchBook(id, { lastPage: 2 });
    await window.api.saveAnnotation(id, highlight);
  }, { id: a.book.id, highlight });

  const b = await add(modified);
  assert.equal(b.status, "added");
  assert.equal(b.book.sha256, digest(modified));
  assert.equal(b.book.title, a.book.title);
  assert.equal(b.book.pageCount, a.book.pageCount);
  assert.notEqual(b.book.id, a.book.id);
  assert.equal((await page.evaluate(() => window.api.listBooks())).length, 2);
  const get = id => page.evaluate(id => window.api.getBook(id), id);
  assert.equal(b.book.lastPage, 1);
  assert.deepEqual((await get(b.book.id)).annotations, []);
  assert.equal((await get(a.book.id)).annotations[0].id, highlight.id);

  await page.evaluate(id => window.api.deleteBook(id), a.book.id);
  assert.deepEqual(await page.evaluate(async () => (await window.api.listBooks()).map(b => b.id)), [b.book.id]);
  const again = await add(original, "renamed.epub");
  assert.equal(again.status, "added");
  assert.notEqual(again.book.id, a.book.id);
  assert.equal(again.book.lastPage, 2);
  const restored = await get(again.book.id);
  assert.deepEqual(restored.annotations.map(m => [m.id, m.page, m.type, m.data]),
    [[highlight.id, 2, "highlight", highlight.data]]);
  assert.deepEqual((await get(b.book.id)).annotations, []);
  assert.deepEqual((await client.query("select sha256 from books")).rows.map(r => r.sha256).sort(),
    [digest(original), digest(modified)].sort());
});
