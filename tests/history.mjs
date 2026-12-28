// Build Pages first. Without an emulator, run the local IndexedDB tests only.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";

const emulator = process.env.FIRESTORE_EMULATOR_HOST;
if (emulator) assert.match(emulator, /^127\.0\.0\.1:\d+$/);
const base = "http://" + (emulator || "localhost") + "/bookworm/";
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
const errors = [];
const button = (p, name) => p.getByRole("button", { name, exact: true });
const click = (p, name) => button(p, name).click();
const dialog = p => p.getByRole("dialog", { name: "История изменений" });
const text = (p, value) => p.getByText(value, { exact: true });
async function client() {
  const p = await browser.newPage({ viewport: { width: 1060, height: 720 }, deviceScaleFactor: .7 });
  p.setDefaultTimeout(18000);
  p.on("pageerror", e => errors.push(e.message));
  await p.addInitScript(host => {
    if (host) window.__FIREBASE_DEFAULTS__ = { emulatorHosts: { firestore: host } };
    localStorage.setItem("bookworm.language", "ru");
  }, emulator);
  await p.route("**/*", async route => {
    const url = route.request().url().split("?")[0];
    if (emulator && !url.startsWith(base) && url.startsWith("http://" + emulator + "/")) return route.continue();
    if (!url.startsWith(base)) return route.abort();
    const path = url.slice(base.length) + (url.endsWith("/") ? "index.html" : "");
    const body = await readFile("site/out/" + path).catch(() => null);
    if (!body) return route.fulfill({ status: 404 });
    const mime = { js: "text/javascript", mjs: "text/javascript", css: "text/css", html: "text/html",
      txt: "text/x-component", wasm: "application/wasm", woff2: "font/woff2", png: "image/png", webp: "image/webp" };
    return route.fulfill({ body, contentType: mime[path.split(".").at(-1)] || "application/octet-stream" });
  });
  await p.goto(base);
  await text(p, "Поставить на полку демо-книгу").waitFor();
  return p;
}

const ready = p => button(p, "Оглавление и заметки").waitFor();
async function open(p) {
  await click(p, "Список");
  await p.locator("ul button").first().click();
  await ready(p);
}
const points = [[395,305],[395,375],[395,440],[630,305],[630,375],[630,440]];
async function edit(p, i, value, old) {
  await p.mouse.click(...points[i]);
  const field = p.locator("textarea");
  assert.equal(await field.inputValue(), old);
  if (value) await field.fill(value);
}
async function notes(p) {
  await click(p, "Оглавление и заметки");
  await click(p, "Заметки");
}
async function choose(p, value) {
  const row = dialog(p).locator("article").filter({ hasText: value });
  p.once("dialog", d => d.accept());
  await click(row, "Восстановить версию");
  await dialog(p).waitFor({ state: "hidden" });
}
const closePanel = p => p.keyboard.press("Escape");
const settle = p => p.waitForTimeout(1800);
try {
  const a = await client();
  let b;
  if (emulator) {
    b = await client();
    await click(a, "Синхронизация");
    await click(a, "Создать облачную библиотеку");
    await text(a,"Библиотека создана. Сохраните код в надёжном месте.").waitFor();
    const key = await a.evaluate(() => localStorage.getItem("bookworm.cloud.v1"));
    await click(a.getByRole("dialog"), "Закрыть");
    await click(b, "Синхронизация");
    await b.locator("#library-code").fill(key);
    await click(b, "Подключить библиотеку");
    await Promise.all([a,b].map(p => text(p, "Облачная библиотека подключена").waitFor()));
  }
  await a.locator("input[type=file]").first().setInputFiles("public/demo.pdf");
  if (b) {
    assert.equal(await button(b, "Открыть книгу").count(), 0);
    await b.locator("input[type=file]").first().setInputFiles({
      name: "Different filename.pdf", mimeType: "application/pdf", buffer: await readFile("public/demo.pdf"),
    });
  }
  const pages = b ? [a,b] : [a];
  const all = fn => Promise.all(pages.map(fn));
  await all(p => button(p, "Открыть книгу").waitFor());
  if (b) {
    const previous = await b.evaluate(() => localStorage.getItem("bookworm.cloud.v1"));
    await click(a, "Синхронизация");
    await click(a, "Сменить код и ссылку");
    await click(a, "Подтвердить смену");
    await a.getByText(/Код и ссылка заменены/).waitFor();
    await a.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {value: {writeText: async value => { window.link = value; }}});
    });
    await click(a, "Личная ссылка");
    const link = await a.evaluate(() => window.link);
    assert.ok(link.startsWith(base + "#sync=") && !link.includes(previous));
    await closePanel(a);
    await click(b, "Синхронизация");
    await b.getByText(/Код отозван/).waitFor();
    await b.goto(link);
    await b.waitForFunction(code => !location.hash && document.querySelector("#library-code")?.value === code, link.split("=")[1]);
    assert.equal(await b.evaluate(() => localStorage.getItem("bookworm.cloud.v1")), previous);
    b.once("dialog", d => d.accept());
    await Promise.all([b.waitForEvent("load"), click(b, "Подключить библиотеку")]);
    await b.waitForFunction(code => localStorage.getItem("bookworm.cloud.v1") === code, link.split("=")[1]);
    await button(b, "Открыть книгу").waitFor();
    console.log("Cloud rotation and reconnection via the new link kept both copies");
  }
  await all(open);
  await a.waitForTimeout(2800);
  await a.keyboard.press("ArrowRight");
  if (b) await click(b, "Перейти");
  await all(p => text(p, "2–3").waitFor());
  await settle(a);
  for (let i = 0; i < (b ? points.length : 1); i++) {
    await a.keyboard.press("n");
    await edit(a, i, "seed" + i, "");
    await click(a, "Готово");
    await a.waitForTimeout(220);
  }
  await a.keyboard.press("v");
  await settle(a);
  await edit(a, 0, "changed", "seed0");
  await click(a, "Готово");
  await settle(a);
  await notes(a);
  await click(a.locator("aside div").filter({ hasText: "changed" }).last(), "История изменений");
  await choose(a, "seed0");
  await text(a, "seed0").waitFor();
  await click(a.locator("aside div").filter({ hasText: "seed0" }).last(), "История изменений");
  await text(dialog(a), "changed").waitFor();
  await click(dialog(a), "Закрыть");
  await closePanel(a);
  console.log("Earlier text restored and replaced version retained");
  if (b) {
    const drafts = (i, x, y) => Promise.all([edit(a,i,x,"seed"+i),edit(b,i,y,"seed"+i)]);
    const done = p => click(p,"Готово");
    const remove = p => click(p,"Удалить заметку");
    await drafts(1,"first","second");
    await done(a);
    await settle(a);
    await done(b);
    await settle(a);
    await all(notes);
    await all(async p => {
      await text(p,"first").waitFor();
      await text(p,"second").waitFor();
      await closePanel(p);
    });
    console.log("Both edits from open editors retained");
    await drafts(2,null,"newer");
    await done(b);
    await settle(a);
    a.once("dialog", d => d.dismiss());
    await remove(a);
    await a.locator("textarea").waitFor();
    await a.locator("textarea").press("Escape");
    await notes(a);
    await text(a, "newer").waitFor();
    await closePanel(a);
    console.log("Stale deletion canceled");
    await drafts(3,null,"late draft");
    await remove(a);
    await settle(a);
    await done(b);
    await settle(a);
    await drafts(4,"online edit",null);
    await b.context().setOffline(true);
    await remove(b);
    await done(a);
    await settle(a);
    await b.context().setOffline(false);
    await all(notes);
    await all(async p => {
      await text(p,"online edit").waitFor({ timeout: 45000 });
      assert.equal(await text(p,"late draft").count(),0);
      await closePanel(p);
    });
    console.log("Offline deletion rejected and clients reconciled without refresh");
    await drafts(5, null, "racing edit");
    await Promise.all([remove(a), done(b)]);
    await a.waitForTimeout(4000);
    await all(notes);
    const states = await all(async p => {
      const event = p.waitForEvent("download");
      await click(p,"Сохранить JSON");
      const data = JSON.parse(await readFile(await (await event).path(),"utf8"));
      return data.annotations.sort((x, y) => x.id.localeCompare(y.id));
    });
    assert.deepEqual(states[0], states[1]);
    const deletedFirst = !states[0].some(m => m.data.text === "racing edit" && !m.deletedAt);
    await all(closePanel);
    console.log("Concurrent edit/delete converged without any subsequent write");
    await b.goto(base);
    await click(b, "Все пометки");
    await click(b, "Корзина");
    await text(b,"seed3").waitFor();
    if (deletedFirst) {
      await click(text(b,"seed5").locator("../.."),"История изменений");
      await text(dialog(b),"racing edit").waitFor();
      await click(dialog(b),"Закрыть");
    }
    await click(text(b,"seed3").locator("../.."),"История изменений");
    await text(dialog(b),"Черновик после удаления").waitFor();
    await choose(b,"late draft");
    await notes(a);
    await text(a,"late draft").waitFor();
    console.log("Deleted note stayed in trash until draft explicitly restored");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
