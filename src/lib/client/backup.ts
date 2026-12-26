import type { Annotation, BookMeta } from "../types";

export async function fingerprint(bytes: Uint8Array<ArrayBuffer>) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

export function backup(book: BookMeta, sha256: string, page: number, annotations: Annotation[]) {
  return { format: "bookworm", version: 1, bookId: book.id, title: book.title,
    sha256, pageCount: book.pageCount, page, annotations };
}

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const coordinate = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1;
const pageOK = (n: number, count: number) => Number.isInteger(n) && n >= 1 && n <= count;
function valid(a: Annotation, count: number) {
  if (!a || typeof a.id !== "string" || !uuid.test(a.id) || !pageOK(a.page, count) ||
    typeof a.color !== "string" || !/^#[\da-f]{6}$/i.test(a.color) ||
    typeof a.createdAt !== "string" || !Number.isFinite(Date.parse(a.createdAt))) return false;
  const d = a.data;
  if (!d || typeof d !== "object" || Array.isArray(d) || JSON.stringify(d).length > 200000) return false;
  if (![d.label, d.quote, d.text].every(v => v === undefined || typeof v === "string") ||
      ![d.x, d.y, d.width].every(v => v === undefined || coordinate(v))) return false;
  if (d.wordRange !== undefined && !(Array.isArray(d.wordRange) && d.wordRange.length === 2 &&
      d.wordRange.every(n => Number.isSafeInteger(n) && n >= 0))) return false;
  if (d.points !== undefined && !(Array.isArray(d.points) && d.points.every(p =>
      Array.isArray(p) && p.length === 2 && p.every(coordinate)))) return false;
  if (d.rects !== undefined && !(Array.isArray(d.rects) && d.rects.every(r =>
      Array.isArray(r) && r.length === 4 && r.every(n => Number.isFinite(n) && n >= -0.1 && n <= 1.1)
      && r[2] >= 0 && r[3] >= 0))) return false;
  switch (a.type) {
    case "bookmark": return true;
    case "note": return d.x !== undefined && d.y !== undefined && typeof d.text === "string";
    case "pen": case "pencil": return !!d.points?.length;
    case "highlight": return !!(d.rects?.length || d.points?.length);
    case "underline": return !!d.rects?.length;
    default: return false;
  }
}

// Include the destination book because the SQL backend uses globally unique mark IDs.
async function destinationId(book: string, id: string) {
  const h = await fingerprint(new TextEncoder().encode(book + "/" + id));
  return [h.slice(0,8), h.slice(8,12), "4" + h.slice(13,16), "a" + h.slice(17,20), h.slice(20,32)].join("-");
}

export async function restore(raw: string, book: BookMeta, hash: string, existing: Annotation[]) {
  const data = JSON.parse(raw);
  if (data?.format !== "bookworm" || data.version !== 1 || !hash || data.sha256 !== hash ||
      data.pageCount !== book.pageCount || !pageOK(data.page, book.pageCount) ||
      typeof data.bookId !== "string" || !uuid.test(data.bookId) || !Array.isArray(data.annotations) ||
      !data.annotations.every((a: Annotation) => valid(a, book.pageCount))) throw new Error("Invalid backup");
  const ids = new Set<string>();
  const known = new Map(existing.map(a => [a.id, a]));
  const additions: Annotation[] = [];
  let conflicts = 0;
  for (const a of data.annotations as Annotation[]) {
    if (ids.has(a.id)) throw new Error("Duplicate ID");
    ids.add(a.id);
    const id = data.bookId === book.id ? a.id : await destinationId(book.id, a.id);
    const old = known.get(id);
    if (!old) additions.push({ ...a, id });
    else if (old.color !== a.color || old.page !== a.page || old.type !== a.type ||
      JSON.stringify(old.data) !== JSON.stringify(a.data)) conflicts++;
  }
  return { additions, conflicts, page: data.page as number };
}
