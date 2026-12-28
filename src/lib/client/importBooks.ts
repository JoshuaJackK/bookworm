import { MAX_FILE_SIZE, type BookMeta } from "../types";
import { downloadBook, patchBook, uploadBook } from "./api";
import { fingerprint } from "./backup";
import { findByContent } from "./matching";
import { openBook } from "./books";
import { rememberCover } from "./coverArt";
import { COVER_COLORS, hashString } from "./textures";
import { translate as tr } from "./i18n";
import { labels, type BookDetails } from "./classification";

export const extension = /\.(pdf|epub|fb2|txt|cbz)$/i;
export type ImportItem = {
  name: string;
  author?: string;
  load: () => Promise<{ file: File; details?: BookDetails }>;
  imported?: () => Promise<void>;
};

export async function droppedBooks(data: DataTransfer) {
  // Capture entries before the original drop event ends.
  const files = Array.from(data.files);
  const entries = Array.from(data.items, item => item.webkitGetAsEntry?.());
  if (!entries.some(item => item?.isDirectory)) return files;
  const found: File[] = [];
  async function walk(entry: FileSystemEntry, nested: boolean) {
    if (entry.isFile) {
      if (!nested || extension.test(entry.name))
        found.push(await new Promise<File>((ok, fail) => (entry as FileSystemFileEntry).file(ok, fail)));
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const children = await new Promise<FileSystemEntry[]>((ok, fail) => reader.readEntries(ok, fail));
      if (!children.length) return;
      for (const child of children) await walk(child, true);
    }
  }
  for (const entry of entries) if (entry) await walk(entry, false);
  return found;
}

async function identical(books: BookMeta[], bytes: Uint8Array<ArrayBuffer>, hash?: string) {
  if (hash) return findByContent(books, hash, bytes.length);
  // HTTP installations without Web Crypto can still compare byte-for-byte.
  for (const book of books) {
    if (book.size !== bytes.length) continue;
    const other = await downloadBook(book, () => {});
    if (other.every((b, i) => b === bytes[i])) return book;
  }
}

export async function importBook(file: File, known: BookMeta[], shelf: string, progress: (p: number) => void,
  details: BookDetails = {}) {
  const format = file.name.match(extension)?.[1].toLowerCase() ?? (file.type === "application/pdf" ? "pdf" : null);
  if (!format) throw new Error(tr("Поддерживаются PDF, EPUB, FB2, TXT и CBZ."));
  if (!file.size) throw new Error(tr("Пустой файл"));
  if (file.size > MAX_FILE_SIZE) throw new Error(tr("Файл больше 120 МБ."));
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sha256 = crypto.subtle ? await fingerprint(bytes) : undefined;
  progress(.1);
  const match = await identical(known, bytes, sha256);
  if (match) {
    const status = match.archivedAt ? "restored" : "duplicate";
    if (match.archivedAt) {
      await patchBook(match.id, { archivedAt: null });
      match.archivedAt = null;
    }
    return { book: match, status } as const;
  }
  const doc = await openBook(bytes, format);
  try {
    const name = file.name.replace(extension, "").replace(/_+/g, " ").trim() || file.name;
    const meta = doc.title;
    const title = details.title || (meta && meta.length > 2 && !/\\\d{3}|^microsoft|^untitled|\.(docx?|pdf|indd)$/i.test(meta) ? meta : name);
    const color = COVER_COLORS[hashString(title) % COVER_COLORS.length];
    progress(.25);
    const embedded: BookDetails = doc;
    const series = details.series || embedded.series;
    const book = await uploadBook(file, { sha256, title, author: details.author || doc.author || "", pageCount: doc.numPages, color, shelf,
      series, seriesIndex: series ? (details.series ? details.seriesIndex : embedded.seriesIndex) : null,
      collections: details.collections,
      genres: labels([...(details.genres ?? []), ...(embedded.genres ?? [])]),
      tags: labels([...(details.tags ?? []), ...(embedded.tags ?? [])]) },
      p => progress(.25 + p * .75));
    known.push(book);
    await rememberCover(book.id, doc);
    return { book, status: "added" } as const;
  } finally {
    await doc.pdf?.loadingTask.destroy().catch(() => {});
  }
}
