// Run after npm run build:pages with Chrome installed.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { strToU8, zipSync } from "fflate";

function zip(files) {
  const bytes = Object.entries(files).map(([name, data]) =>
    [name, typeof data === "string" ? strToU8(data) : data]);
  return Buffer.from(zipSync(Object.fromEntries(bytes)));
}

const text = "Литература и физика. Наблюдения за движением планет и звёзд.\n".repeat(65);
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
const base = "http://localhost/bookworm/";
const mime = { js: "text/javascript", mjs: "text/javascript", css: "text/css", html: "text/html",
  txt: "text/x-component", wasm: "application/wasm", woff2: "font/woff2", png: "image/png", webp: "image/webp" };

async function check(ext, buffer) {
  if (process.env.BOOKWORM_TEST_FORMAT && process.env.BOOKWORM_TEST_FORMAT !== ext) return;
  console.log("Checking", ext);
  const page = await browser.newPage({ deviceScaleFactor: 0.6, viewport: { width: 780, height: 540 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(90000);
  await page.route("**/*", async route => {
    const url = route.request().url().split("?")[0];
    if (!url.startsWith(base)) return route.abort();
    const path = url.slice(base.length) + (url.endsWith("/") ? "index.html" : "");
    const body = await readFile("site/out/" + path).catch(() => null);
    if (!body) return route.fulfill({ status: 404 });
    return route.fulfill({ body, contentType: mime[path.split(".").at(-1)] || "application/octet-stream" });
  });
  await page.goto(base);
  await page.getByText("Поставить на полку демо-книгу").waitFor();
  await page.locator("input[type=file]").first().setInputFiles({
    name: "Sample." + ext, mimeType: "application/octet-stream", buffer,
  });
  await page.getByText("Открыть книгу").waitFor();
  if (ext === "epub") {
    await page.getByText("Этюды", { exact: true }).first().waitFor();
    const lamp = page.getByLabel("Лампа", { exact: true });
    const chain = await page.locator(".lamp-pull svg").boundingBox();
    assert.ok(chain);
    await page.mouse.move(chain.x + chain.width / 2, chain.y + chain.height * .91);
    await page.mouse.down();
    await page.mouse.move(chain.x + chain.width / 2, chain.y + chain.height + 28, { steps: 5 });
    await page.mouse.up();
    await page.locator(".library-room[data-lit=false]").waitFor();
    await page.reload();
    await page.locator(".library-room[data-lit=false]").waitFor();
    await lamp.press("Enter");
    await page.locator(".library-room[data-lit=true]").waitFor();
    assert.equal(await page.locator(".library-room").getAttribute("data-opening"), "false");
    await page.locator(".shelf-stage canvas").waitFor();
    await page.getByText("Этюды", { exact: true }).first().waitFor();
  }
  if (ext === "epub" || ext === "cbz") {
    await page.locator(".shelf-stage canvas").click();
  } else if (ext === "txt") {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByText("Открыть книгу").click();
  } else {
    await page.getByLabel("Список", { exact: true }).click();
    await page.locator("ul button").first().click();
  }
  const ready = () => page.getByLabel("Вперёд", { exact: true }).waitFor();
  await ready();
  // The book opens over several frames even on software WebGL.
  const frames = n => page.evaluate(n => new Promise(resolve => {
    function frame() { if (--n) requestAnimationFrame(frame); else resolve(); }
    frame();
  }), n);
  await Promise.all([frames(48), page.waitForTimeout(2400)]);
  await page.keyboard.press("ArrowRight");
  const count = page.locator("span.tabular-nums").first();
  await page.waitForFunction(() => document.querySelector("span.tabular-nums")?.textContent.startsWith("2"));
  await Promise.all([frames(26), page.waitForTimeout(1500)]);
  assert.equal(await count.innerText(), "2–3");
  await page.reload();
  await ready();
  assert.equal(await count.innerText(), "2–3");
  if (ext === "pdf") {
    await page.keyboard.press("b");
    await page.getByLabel("Оглавление и заметки", { exact: true }).click();
    await page.getByRole("button", { name: "Заметки", exact: true }).click();
    async function save() {
      const event = page.waitForEvent("download");
      await page.getByText("Сохранить JSON").click();
      const path = await (await event).path();
      return { path, data: JSON.parse(await readFile(path, "utf8")) };
    }
    const copy = await save();
    assert.equal(copy.data.annotations.length, 1);
    assert.equal(copy.data.annotations[0].type, "bookmark");
    await page.keyboard.press("b");
    assert.equal((await save()).data.annotations.length, 0);
    for (let i = 0; i < 2; i++) {
      const chooser = page.waitForEvent("filechooser");
      await page.getByText("Загрузить JSON").click();
      page.once("dialog", dialog => dialog.accept());
      await (await chooser).setFiles(copy.path);
      await page.getByText("Добавлено пометок: " + (1 - i)).waitFor();
      assert.deepEqual((await save()).data.annotations, copy.data.annotations);
    }
    console.log("JSON export, restore and repeat import OK");
    // Keep the journal available while the main store rejects writes.
    await page.evaluate(() => {
      const remove = IDBObjectStore.prototype.delete;
      IDBObjectStore.prototype.delete = function (...args) {
        if (this.name === "marks") throw new Error("Simulated write failure");
        return remove.apply(this, args);
      };
    });
    await page.keyboard.press("b");
    await page.getByText("Повторить запись").waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await frames(6);
    assert.equal((await save()).data.annotations.length, 0);
    page.once("dialog", dialog => dialog.accept());
    await page.reload();
    await ready();
    await page.getByLabel("Оглавление и заметки", { exact: true }).click();
    await page.getByRole("button", { name: "Заметки", exact: true }).click();
    assert.equal((await save()).data.annotations.length, 0);
    console.log("Failed deletion survives a snapshot and reload");
    await page.keyboard.press("Escape");
    await Promise.all([frames(48), page.waitForTimeout(2400)]);
    await page.mouse.dblclick(490, 270);
    await frames(10);
    await page.keyboard.press("Escape");
    await Promise.all([frames(28), page.waitForTimeout(1800)]);
    assert.equal(await count.innerText(), "2–3");
    console.log("Double-click and Escape preserve the spread");
    page.setDefaultTimeout(15000);
    const dialog = page.getByRole("dialog", { name: "Закреплено · стр. 2" });
    const peek = page.getByLabel("Посмотреть стр. 2 (Q)", { exact: true });
    await page.keyboard.press("f");
    await peek.waitFor();
    await page.keyboard.press("ArrowRight");
    await page.getByText("4–5", { exact: true }).waitFor();
    await page.keyboard.down("q");
    await dialog.locator("canvas").waitFor();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Equal");
    await dialog.getByText("125%").waitFor();
    await page.keyboard.up("q");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await count.innerText(), "4–5");
    for (let i = 0; i < 100; i++) {
      await page.keyboard.down("q");
      await dialog.waitFor();
      await page.keyboard.up("q");
      await dialog.waitFor({ state: "hidden" });
    }
    assert.equal(await count.innerText(), "4–5");
    console.log("100 peek cycles kept the original spread");
    await peek.click();
    await dialog.getByText("125%").waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page.keyboard.press("t");
    const article = page.locator("article");
    await article.waitFor();
    await article.evaluate(el => { el.parentElement.scrollTop = 87; });
    const offset = await article.evaluate(el => el.parentElement.scrollTop);
    await page.keyboard.down("q");
    await dialog.locator("canvas").waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await page.keyboard.up("q");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await article.evaluate(el => el.parentElement.scrollTop), offset);
    await page.keyboard.press("t");
    await peek.click();
    await dialog.locator("canvas").waitFor();
    await page.reload();
    await ready();
    assert.equal(await count.innerText(), "4–5");
    await peek.click();
    await dialog.getByText("Перейти сюда").click();
    await page.getByText("2–3", { exact: true }).waitFor();
    await page.keyboard.press("r");
    await page.getByText("4–5", { exact: true }).waitFor();
    await peek.click();
    await dialog.getByText("Открепить", { exact: true }).click();
    await page.getByLabel("Закрепить страницу (F)").waitFor();
    console.log("Hold, zoom, blur, reading mode, reload, jump, return and unpin OK");
  }
  assert.deepEqual(errors, []);
  console.log(ext, "import, turn, reload OK");
  await page.close();
}

try {
  const cover = await readFile("public/library.png");
  await check("epub", zip({
    mimetype: "application/epub+zip",
    "META-INF/container.xml": '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>',
    "OPS/book.opf": '<package><metadata><title>Этюды</title></metadata><manifest><item id="b" href="ch/b.xhtml"/><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>',
    "OPS/a.xhtml": "<html><body><h1>Первая глава</h1><p>Начало книги</p></body></html>",
    "OPS/ch/b.xhtml": '<html><body><h1>Вторая глава</h1><img src="../art.png"/></body></html>',
    "OPS/art.png": cover,
  }));
  await check("fb2", Buffer.from("<FictionBook><body><section><p>" +
    text.replaceAll("\n", "</p><p>") + "</p></section></body></FictionBook>"));
  await check("txt", Buffer.from(text));
  await check("cbz", zip({ "10.png": cover, "1.png": cover, "2.png": cover }));
  await check("pdf", await readFile("public/demo.pdf"));
} finally {
  await browser.close();
}
