import { bookHash, source as fromBytes } from "./bookSource";
import { checkSpace } from "./capacity";
import { getBook, service } from "./api";
import * as browser from "./browser";
import { canonical, fingerprint } from "./backup";
import { openDevice } from "./offlineBooks";
import { libraryScope } from "./storage";
import { syncMark } from "./reading";
import type { BookMeta } from "../types";
import type { NoteVersion } from "./conflicts";

async function revisionId(mark: NoteVersion) {
  const hash = await fingerprint(new TextEncoder().encode(canonical(syncMark(mark))));
  return [hash.slice(0,8), hash.slice(8,12), hash.slice(12,16), hash.slice(16,20), hash.slice(20,32)].join("-");
}

// Copy local files between device profiles, or recover legacy originals. Never pass bytes to a writer on the network.
export async function migrateLibrary(source: "browser" | "legacy", progress: (fraction: number) => void) {
  const device = await openDevice();
  const remote = await service();
  const books = source === "browser" ? await browser.listBooks() : await remote.legacyBooks();
  const known = await device.list();
  for (const [index, old] of books.entries()) {
    if (device.scope !== libraryScope()) throw new Error("Library changed");
    const input = source === "browser" ? await browser.downloadBook(old, () => {}) : fromBytes(await remote.legacyFile(old));
    const sha256 = await bookHash(input);
    if (old.size !== input.size || (old.sha256 && old.sha256 !== sha256)) throw new Error("Invalid original");
    old.sha256 = sha256;
    const found = known.find(b => b.sha256 === sha256 || b.id === old.id);
    const book: BookMeta = { ...(found ?? old), sha256, chunkCount: 1, lastDevice: "", archivedAt: null };
    const annotations = source === "browser" ? (await browser.getBook(old.id)).annotations
      : await remote.legacyMarks(old.id);
    if (!found) {
      await checkSpace(old.size);
      await device.save({ book, annotations }, input);
      known.push(book);
    }
    if (await bookHash(await device.file(book)) !== sha256) throw new Error("Different local file");
    if (device.scope !== libraryScope()) throw new Error("Library changed");
    await remote.ensure(sha256);
    const synced = await remote.getReading(sha256);
    if (!synced.progress.lastOpenedAt && old.lastOpenedAt) await remote.saveProgress(sha256, old);
    const syncedById = new Map(synced.annotations.map(a => [a.id, a]));
    for (const mark of annotations) {
      if (device.scope !== libraryScope()) throw new Error("Library changed");
      const current = syncedById.get(mark.id);
      if (!current) await remote.saveAnnotation(sha256, mark);
      else if (mark.type === "note" && canonical(syncMark(current)) !== canonical(syncMark(mark)))
        await remote.importVersion(sha256, await revisionId(mark), mark);
      const history = source === "browser" ? await browser.annotationHistory(old.id, mark.id)
        : await remote.legacyHistory(old.id, mark.id);
      if (history.length) {
        const existing = await remote.annotationHistory(sha256, mark.id);
        const versions = new Set(existing.map(a => canonical(syncMark(a))));
        for (const item of history) {
          if (device.scope !== libraryScope()) throw new Error("Library changed");
          if (!versions.has(canonical(syncMark(item)))) await remote.importVersion(sha256, await revisionId(item), item);
        }
      }
    }
    await getBook(book.id);
    progress((index + 1) / books.length);
  }
  window.dispatchEvent(new Event("bookworm:synced"));
  return books;
}

// Called only after a separate confirmation. Recheck the device copy immediately before each deletion.
export async function removeLegacyFiles(books: BookMeta[]) {
  const device = await openDevice();
  const remote = await service();
  const local = await device.list();
  for (const old of books) {
    const match = local.find(b => b.id === old.id || (old.sha256 && b.sha256 === old.sha256));
    if (!match || !(old.sha256 || match.sha256)) throw new Error("Missing original");
    const sha256 = await bookHash(await device.file(match));
    if (sha256 !== (old.sha256 || match.sha256) || device.scope !== libraryScope()) throw new Error("Invalid original");
    await remote.removeLegacy({ ...old, sha256 });
  }
}
