import type { BookMeta } from "../types";
import { downloadBook as readFile } from "./api";
import { fingerprint } from "./backup";

export async function verifiedHash(book: BookMeta) {
  const hash = await fingerprint(await readFile(book, () => {}));
  if (book.sha256 && book.sha256 !== hash) throw new Error("Invalid book digest");
  return hash;
}

export async function findByContent(books: BookMeta[], hash: string, size?: number) {
  const exact = books.find(b => b.sha256 === hash);
  if (exact) return exact;
  // Libraries created before v2 have no digest. Hash one candidate at a time.
  for (const book of books) {
    if (!book.sha256 && (size === undefined || book.size === size) && await verifiedHash(book) === hash)
      return book;
  }
}
