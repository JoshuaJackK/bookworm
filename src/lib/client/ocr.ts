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
    // TSV omits per-character alternatives and nested layout objects.
    const { data } = await worker.recognize(canvas, {}, { text: false, tsv: true });
    if (data.tsv == null) throw new Error("Missing OCR output");
    const words: Word[] = [];
    let line = 0;
    for (const row of data.tsv.split("\n")) {
      if (row.startsWith("4\t")) line++;
      if (!row.startsWith("5\t")) continue;
      const fields = row.split("\t");
      const [x, y, width, height] = fields.slice(6, 10).map(Number);
      const t = fields[11]?.trim();
      if (t && width > 0 && height > 0) words.push({
        t, line, x: x / canvas.width, y: y / canvas.height,
        w: width / canvas.width, h: height / canvas.height,
      });
    }
    return words;
  }

  close() {
    void this.worker?.then(worker => worker.terminate(), () => {});
  }
}

// Leave room for PDF rendering and the 3D reader. Each worker owns two
// language models and its own WebAssembly heap.
export function scanConcurrency() {
  const cores = navigator.hardwareConcurrency || 2;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (cores < 4 || (memory && memory <= 4)) return 1;
  return cores >= 8 && memory && memory >= 8 ? 3 : 2;
}

type ScanState = {
  status: "idle" | "running" | "done" | "failed" | "exporting" | "exported" | "exportFailed";
  completed: number;
  total: number;
  found: number;
};
type Listener = (page?: number) => void;

// One job per open book. Panels can subscribe and unsubscribe independently.
export class BookScan {
  private state: ScanState = { status: "idle", completed: 0, total: 0, found: 0 };
  private active?: AbortController;
  private listeners = new Set<Listener>();

  snapshot = () => this.state;
  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private publish(state: ScanState, page?: number) {
    this.state = state;
    this.listeners.forEach(listener => listener(page));
  }

  stop() {
    if (!this.active) return;
    this.active.abort();
    this.active = undefined;
    this.publish({ ...this.state, status: "idle" });
  }

  async run(store: import("./pageStore").PageStore, target: number[] | "book" | "pdf" = "book") {
    if (this.active) return;
    const job = new AbortController();
    this.active = job;
    const pages = Array.isArray(target) ? target : undefined;
    const total = pages?.length ?? store.count;
    const readers = Array.from({ length: Math.min(total, scanConcurrency()) }, () => new ScanReader());
    const release = () => readers.forEach(reader => reader.close());
    job.signal.addEventListener("abort", release, { once: true });
    let next = 0, completed = 0, found = 0;
    this.publish({ status: "running", completed, total, found });
    try {
      await Promise.all(readers.map(async reader => {
        while (!job.signal.aborted && next < total) {
          const index = next++;
          const page = pages ? pages[index] : index + 1;
          const words = await store.recognize(page, reader, job.signal);
          if (job.signal.aborted) return;
          if (words.length) found++;
          this.publish({ status: "running", completed: ++completed, total, found }, page);
        }
      }));
      if (job.signal.aborted) return;
      if (target === "pdf" && found) {
        job.signal.removeEventListener("abort", release);
        release();
        const report = (completed: number) => this.publish({ status: "exporting", completed, total, found });
        report(0);
        await store.exportPdf(job.signal, report);
        if (!job.signal.aborted) this.publish({ ...this.state, status: "exported" });
      } else {
        this.publish({ ...this.state, status: "done" });
      }
    } catch {
      if (!job.signal.aborted) this.publish({ ...this.state, status: this.state.status === "exporting" ? "exportFailed" : "failed" });
    } finally {
      if (this.active === job) {
        job.abort();
        this.active = undefined;
      }
    }
  }
}
