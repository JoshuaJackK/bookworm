// Run after npm run build:pages. Use a disposable Chrome profile and its private file system.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1100, height: 750 }, reducedMotion: "reduce" });
const base = "https://localhost/bookworm/";
const mime = { js: "text/javascript", mjs: "text/javascript", css: "text/css", html: "text/html",
  txt: "text/x-component", wasm: "application/wasm", woff2: "font/woff2", png: "image/png", webp: "image/webp" };
const errors = [];
page.on("pageerror", e => errors.push(e.message));
page.setDefaultTimeout(12000);
const button = name => page.getByRole("button", { name, exact: true });
const click = name => button(name).click();
const fixture = {
  "/calibre/opds": '<feed xmlns="http://www.w3.org/2005/Atom"><title>City Library</title><entry><title>Stories</title><link href="shelf" type="application/atom+xml" rel="subsection"/></entry></feed>',
  "/calibre/shelf": `<feed xmlns="http://www.w3.org/2005/Atom"><title>Fiction</title>
    <entry><title>Cloud</title><author><name>Rin</name></author><category term="Weather"/>
    <link href="/cloud" type="text/plain" rel="http://opds-spec.org/acquisition/open-access"/></entry>
    <link rel="next" href="/more"/></feed>`,
  "/more": JSON.stringify({ metadata: { title: "More" }, groups: [{ publications: [
    { metadata: { title: "Ocean", author: { name: "Aria" }, belongsTo: { series: [{ name: "Tides", position: 2 }] } },
      links: [{ rel: "http://opds-spec.org/acquisition", href: "/ocean.txt" }] },
    { metadata: { title: "Unavailable" }, links: [{ rel: "http://opds-spec.org/acquisition/buy", href: "/buy.txt" }] },
  ] }] }),
  "/cloud": "In the sky.\n".repeat(40), "/ocean.txt": "Along the shore.\n".repeat(55),
};
await page.route("**/*", async route => {
  const url = new URL(route.request().url());
  const denied = url.pathname.match(/^\/(401|403|404)(?:\/opds)?$/);
  if (denied) return route.fulfill({ status: Number(denied[1]), body: "" });
  if (Object.hasOwn(fixture, url.pathname)) return route.fulfill({ body: fixture[url.pathname], contentType: "text/plain" });
  if (!url.href.startsWith(base)) return route.abort();
  const path = url.pathname.slice("/bookworm/".length) || "index.html";
  const body = await readFile("site/out/" + path).catch(() => null);
  return route.fulfill(body ? { body, contentType: mime[path.split(".").at(-1)] || "application/octet-stream" } : { status: 404 });
});
await page.addInitScript(() => {
  window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("My Calibre", { create: true });
  window.writeBookFile = async (name, text) => {
    const dir = await (await window.showDirectoryPicker()).getDirectoryHandle("Author", { create: true });
    const file = await dir.getFileHandle(name, { create: true });
    const writer = await file.createWritable();
    await writer.write(text);
    await writer.close();
  };
});
try {
  await page.goto(base);
  await button("Add sample book").waitFor();
  await click("Sync devices");
  await page.getByText(/Collections, series, genres and tags stay on this device/).waitFor();
  await page.keyboard.press("Escape");
  await click("Sources");
  const readOnly = page.getByText("Bookworm imports from Calibre but does not write back.");
  await readOnly.waitFor();
  const address = page.getByLabel("Catalog URL");
  async function expectFailure(url, message) {
    await address.fill(url);
    await click("Connect");
    await page.getByRole("alert").filter({ hasText: message }).waitFor();
    assert.equal(await button("Disconnect source").count(), 0);
  }
  await expectFailure("https://localhost/403", /HTTP 403/);
  await expectFailure("https://localhost/404", /HTTP 404/);
  await expectFailure("https://catalog.invalid/feed", /CORS/);
  await expectFailure("http://catalog.invalid/feed", /HTTP request from an HTTPS page/);
  await page.getByLabel("Calibre server").check();
  await readOnly.waitFor();
  await expectFailure("https://localhost/401", /requires authentication .*HTTP 401/);
  await address.fill("https://localhost/calibre/");
  await click("Connect");
  await click("Stories");
  await page.getByText("Cloud.txt").waitFor();
  await click("Next page");
  await page.getByText("Ocean.txt").waitFor();
  assert.equal(await page.getByRole("checkbox").count(), 1);
  await click("Select all · 1");
  await click("Add · 1");
  await page.getByRole("heading", { name: "Ocean" }).waitFor();
  await page.getByText(/Tides № 2/).waitFor();
  await click("Sources");
  await page.getByText("City Library").click();
  await click("Stories");
  await page.getByText("Cloud.txt").click();
  await click("Add · 1");
  await page.getByRole("heading", { name: "Cloud" }).waitFor();
  console.log("Calibre server, OPDS XML and JSON navigation, relative URLs and selected imports");
  await page.evaluate(async () => {
    await window.writeBookFile("metadata.opf", '<package><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>River</dc:title><dc:creator>Rin</dc:creator><dc:subject>Travel</dc:subject><meta name="calibre:series" content="Tides"/><meta name="calibre:series_index" content="1"/></metadata></package>');
    await window.writeBookFile("a.txt", "On the water.\n".repeat(40));
  });
  await click("Sources");
  await click("Calibre folder");
  await page.getByText("Author/a.txt").click();
  await readOnly.waitFor();
  await click("Add · 1");
  await page.getByRole("heading", { name: "River" }).waitFor();
  await page.reload();
  await click("Sources");
  await page.getByText("My Calibre").click();
  await page.getByText("No new books").waitFor();
  await page.evaluate(async () => {
    await window.writeBookFile("second.fb2", "<FictionBook><description><title-info><genre>history</genre><book-title>New</book-title></title-info></description><body><p>New volume</p></body></FictionBook>");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.getByText("Author/second.fb2").waitFor();
  await page.keyboard.press("Escape");
  console.log("Stored folder, OPF metadata, detection after reload, and rescan without duplicates");
  await click("List view");
  await click("Edit · River");
  await page.locator('[name="collections"]').fill("Weekend, Shelf A");
  await page.locator('[name="genres"]').fill("Adventure");
  await click("Save");
  await page.getByText("Weekend · Shelf A · Adventure · #Travel").waitFor();
  await click("Collections");
  await page.getByLabel("Series", { exact: true }).selectOption("Tides");
  await click("Show books · 2");
  assert.deepEqual(await page.locator("li .text-lg").allTextContents(), ["River", "Ocean"]);
  await click("Collections");
  await click("Edit books together · 2");
  await page.getByLabel("Category").selectOption("tags");
  await page.getByPlaceholder("Title", { exact: true }).fill("Summer");
  await click("Save");
  await page.getByText(/#Summer/).first().waitFor();
  await page.reload();
  await click("List view");
  await click("Search");
  await page.locator("header input").fill("summer");
  await page.waitForFunction(() => document.querySelectorAll("li .text-lg").length === 2);
  for (const width of [320, 375, 520, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 740 });
    assert.ok(await page.locator("header").evaluate(el => el.scrollWidth <= el.clientWidth + 1), "toolbar width " + width);
  }
  await click("Search");
  await click("Sources");
  await page.getByLabel("Catalog URL").fill("https://localhost/cloud");
  await click("Connect");
  await page.getByRole("dialog").getByRole("alert").filter({ hasText: "Cannot read this OPDS catalog." }).waitFor();
  assert.equal(await button("Disconnect source").count(), 2);
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: /My Calibre/ }).locator("..").getByRole("button", { name: "Disconnect source" }).click();
  await page.getByText("My Calibre").waitFor({ state: "hidden" });
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("li .text-lg").count(), 3);

  // Large profile of metadata only. Exercise filtering without creating 1,000 book files.
  await page.evaluate(async () => {
    const db = await new Promise(resolve => {
      const request = indexedDB.open("bookworm-library");
      request.onsuccess = () => resolve(request.result);
    });
    const tx = db.transaction("books", "readwrite");
    const store = tx.objectStore("books");
    const query = store.getAll();
    query.onsuccess = () => {
      for (let i = 0; i < 1000; i++) {
        const id = "bulk" + i;
        store.put({ ...query.result[0], id, title: "Volume " + i, tags: ["Batch " + (i % 10)] }, id);
      }
    };
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = reject; });
    db.close();
    window.dispatchEvent(new Event("focus"));
  });
  await click("Show more · 100 / 1003");
  assert.equal(await page.locator("li .text-lg").count(), 200);
  await click("Collections");
  await page.getByLabel("Tags", { exact: true }).selectOption("Batch 7");
  await click("Show books · 100");
  assert.equal(await page.locator("li .text-lg").count(), 100);
  console.log("Invalid feed, unlinking a directory and filtering 1,003 local records");
  assert.deepEqual(errors, []);
  console.log("Edit, series filter and order, bulk tags, search, persistence and mobile toolbar");
} catch (e) {
  console.error(await page.locator("body").innerText(), errors);
  throw e;
} finally { await browser.close(); }
