import type { Worker } from "tesseract.js";
import type { Word } from "./pdf";

async function start() {
  const { createWorker } = await import("tesseract.js");
  const base = (process.env.NEXT_PUBLIC_BOOKWORM_PATH || "") + "/ocr";
  // Initialization failures while loading language data go to errorHandler.
  return new Promise<Worker>((resolve, reject) => {
    createWorker(["rus", "eng"], 1, {
      workerPath: base + "/worker.min.js", workerBlobURL: false,
      corePath: base, langPath: base, cacheMethod: "none", errorHandler: reject,
    }).then(resolve, reject);
  });
}

// Reuse one worker for the batch, only starting it for a page without text.
export class ScanReader {
  private worker?: Promise<Worker>;

  async read(canvas: HTMLCanvasElement, signal: AbortSignal) {
    const worker = await (this.worker ??= start());
    signal.throwIfAborted();
    const { data } = await worker.recognize(canvas, {}, { blocks: true });
    const words: Word[] = [];
    let line = 0;
    for (const block of data.blocks ?? []) {
      for (const paragraph of block.paragraphs) {
        for (const row of paragraph.lines) {
          line++;
          for (const word of row.words) {
            const { x0, y0, x1, y1 } = word.bbox;
            const t = word.text.trim();
            if (t && x1 > x0 && y1 > y0) words.push({
              t, line, x: x0 / canvas.width, y: y0 / canvas.height,
              w: (x1 - x0) / canvas.width, h: (y1 - y0) / canvas.height,
            });
          }
        }
      }
    }
    return words;
  }

  close() {
    void this.worker?.then(worker => worker.terminate(), () => {});
  }
}
