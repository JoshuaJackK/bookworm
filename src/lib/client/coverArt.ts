import type { BookMeta } from "../types";
import { downloadBook, cloudCode, isStatic } from "./api";
import { openBook, type BookDocument } from "./books";
import { makeCanvas } from "./textures";

// Only keep small previews in memory. A disconnected vault must leave no plaintext thumbnails.
const previews = new Map<string, HTMLCanvasElement | null>();

async function preview(doc: BookDocument) {
  if (doc.pdf) {
    const page = await doc.pdf.getPage(1);
    const content = await page.getTextContent();
    // Avoid using an ordinary page of body text as a dust jacket.
    if (content.items.map(i => "str" in i ? i.str : "").join("").length > 240) return null;
    const { OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    if (!(await page.getOperatorList()).fnArray.some(op =>
      op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject)) return null;
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 1088 / Math.max(base.width, base.height) });
    const canvas = makeCanvas(viewport.width, viewport.height);
    await page.render({ canvas, viewport }).promise;
    return canvas;
  }
  if (!doc.cover) return null;
  const bmp = await createImageBitmap(doc.cover);
  try {
    const ratio = Math.min(1, 1088 / Math.max(bmp.width, bmp.height));
    const canvas = makeCanvas(bmp.width * ratio, bmp.height * ratio);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally { bmp.close(); }
}

export async function rememberCover(id: string, doc: BookDocument) {
  if (!previews.has(id)) {
    const art = await preview(doc).catch(() => null);
    if (previews.size >= 8) previews.delete(previews.keys().next().value!);
    previews.set(id, art);
  }
  return previews.get(id);
}

export async function shelfCover(book: BookMeta) {
  if (previews.has(book.id)) return previews.get(book.id);
  // Do not fetch a remote book just to display its cover. Opening it populates the cache.
  if (!isStatic || cloudCode()) return;
  const doc = await openBook(await downloadBook(book, () => {}));
  try { return await rememberCover(book.id, doc); }
  finally { await doc.pdf?.loadingTask.destroy(); }
}
