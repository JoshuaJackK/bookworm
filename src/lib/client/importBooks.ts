import { MAX_FILE_SIZE, type BookMeta } from "../types";
import { patchBook, uploadBook } from "./api";
import { bookHash, source } from "./bookSource";
import { checkSpace, warnMobile } from "./capacity";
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

export async function importBook(file: File, known: BookMeta[], shelf: string, progress: (p: number) => void,
  details: BookDetails = {}) {
  const format = file.name.match(extension)?.[1].toLowerCase() ?? (file.type === "application/pdf" ? "pdf" : null);
  if (!format) throw new Error(tr("Поддерживаются PDF, EPUB, FB2, TXT и CBZ."));
  if (!file.size) throw new Error(tr("Пустой файл"));
  if (file.size > MAX_FILE_SIZE) throw new Error(tr("Файл больше 300 МБ."));
  warnMobile(file.size);
  // An identical book needs no additional storage, even on a full device.
  const possibleMatch = known.some(book => book.size === file.size);
  if (!possibleMatch) await checkSpace(file.size);
  const input = source(file);
  const sha256 = await bookHash(input, (part, offset) => {
    progress(.1 * (offset + part.length) / file.size);
  });
  const match = await findByContent(known, sha256, file.size);
  if (match) {
    const status = match.archivedAt ? "restored" : "duplicate";
    if (match.archivedAt) {
      await patchBook(match.id, { archivedAt: null });
      match.archivedAt = null;
    }
    return { book: match, status } as const;
  }
  if (possibleMatch) await checkSpace(file.size);
  const doc = await openBook(input, format);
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
