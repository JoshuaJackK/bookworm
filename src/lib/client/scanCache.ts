import type { Word } from "./pdf";

// Store derived pages alongside the original, under longer keys. This permits
// atomic cleanup without upgrading databases held open by other reader tabs.
export function scanRange(prefix: string[]) {
  return IDBKeyRange.bound(prefix, [...prefix, []], true, true);
}

export interface ScanCache {
  pages: Set<number>;
  load(page: number): Promise<string | undefined>;
  save(page: number, json: string): Promise<void>;
}

export function decodeScan(json: string): Word[] {
  const words: Word[] = JSON.parse(json);
  if (!Array.isArray(words) || !words.every(w => w && typeof w.t === "string" &&
    Number.isInteger(w.line) && [w.x, w.y, w.w, w.h].every(v => Number.isFinite(v) && v >= 0 && v <= 1))) {
    throw new Error("Invalid OCR record");
  }
  return words;
}
