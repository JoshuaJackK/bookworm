// Set BOOKWORM_LARGE_DIR to a folder with 300.pdf, 500.pdf, 300.epub,
// 500.epub, 300.cbz and 500.cbz, then run node tests/offline.mjs.
import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";

export async function largeBooks(profile, dir) {
  const password = "test-only-password";
  const errors = [];
  async function open() {
    const session = await profile();
    const { page } = session;
    page.setDefaultTimeout(60000);
    let warnings = 0;
    page.on("dialog", async dialog => {
      if (!dialog.message().includes("runs out of memory")) errors.push(dialog.message());
      warnings++;
      await dialog.accept();
    });
    session.checkWarning = () => assert.equal(warnings, process.env.BOOKWORM_TOUCH ? 1 : 0);
    page.on("console", m => { if (m.text().includes("Could not render page")) errors.push(m.text()); });
    const guard = () => {
      const read = Blob.prototype.arrayBuffer;
      Blob.prototype.arrayBuffer = function() {
        if (this.size > 16 * 1024 * 1024) throw new Error("Unexpected whole-file read");
        return read.call(this);
      };
    };
    await page.addInitScript(guard);
    await page.evaluate(guard);
    await session.button("Add sample book").waitFor();
    return session;
  }
  for (const ext of ["pdf", "cbz", "epub"]) {
    const src = await open();
    const { page, button } = src;
    const input = page.locator("input[type=file]").first();
    for (const mb of [500, 300]) {
      const path = resolve(dir, mb + "." + ext);
      assert.equal((await stat(path)).size, mb * 1024 * 1024);
      await input.setInputFiles(path);
      if (mb === 500) {
        await page.getByText(/exceeds the 300 MB limit/).waitFor();
        await button("Done").click();
      }
    }
    await button("Open book").click();
    src.checkWarning();
    await button("Bookmark").waitFor();
    const counter = page.locator("span.tabular-nums").first();
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => document.querySelector("span.tabular-nums")?.textContent.startsWith("2"));
    await page.waitForTimeout(800);
    await page.keyboard.press("End");
    await page.waitForFunction(() => parseInt(document.querySelector("span.tabular-nums")?.textContent) > 3);
    await page.waitForTimeout(1000);
    const last = await counter.innerText();
    console.log(ext, "opened and reached", last);
    await page.waitForTimeout(2000);
    await src.offline(true);
    await page.reload();
    await button("Bookmark").waitFor();
    assert.equal(await counter.innerText(), last);
    await button("Back to library").click();
    await button("Library backup").click();
    for (const field of await page.locator("input[type=password]").all()) await field.fill(password);
    const waiting = page.waitForEvent("download");
    await button("Download archive").click();
    const download = await waiting;
    const archive = await download.path();
    assert.ok((await stat(archive)).size > 300 * 1024 * 1024);
    console.log(ext, "offline reload and backup passed");

    const dest = await open();
    await dest.offline(true);
    await dest.button("Library backup").click();
    await dest.button("Restore").click();
    await dest.page.getByLabel("Bookworm archive").setInputFiles(archive);
    await dest.page.getByLabel("Archive password").fill(password);
    await dest.button("Verify archive").click();
    await dest.button("Restore library").click();
    await dest.page.getByText(/New books 1/).waitFor();
    await dest.button("Done").click();
    dest.checkWarning();
    await dest.button("Continue reading").click();
    await dest.button("Bookmark").waitFor();
    assert.equal(await dest.page.locator("span.tabular-nums").first().innerText(), last);
    await dest.page.waitForTimeout(1500);
    assert.deepEqual(errors, []);
    await dest.close();
    await download.delete();
    await src.close();
    console.log(ext, "offline restore and reopen passed");
  }
}
