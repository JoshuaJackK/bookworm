import { scanRange, type ScanCache } from "./scanCache";
import { openDB, type DBSchema } from "idb";
import type { BookMeta, Annotation } from "../types";
import { fingerprint } from "./backup";
import { translate as tr } from "./i18n";
import { deviceScope, libraryScope, storageId } from "./storage";

export type Snapshot = { book: BookMeta; annotations: Annotation[] };
type Box = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer };
type Store = { key: [string, string]; value: Box };
interface Copies extends DBSchema {
  snapshots: Store;
  files: { key: Store["key"] | [string, string, string, number]; value: Box };
}
const connect = () => openDB<Copies>("bookworm-offline", 1, {
  upgrade(db) {
    db.createObjectStore("snapshots");
    db.createObjectStore("files");
  },
});
let connection: ReturnType<typeof connect> | undefined;
const encoder = new TextEncoder();

export async function openDevice() {
  const scope = libraryScope();
  const identity = storageId();
  const secret = await crypto.subtle.digest("SHA-256", encoder.encode("bookworm-offline/v1/" + await deviceScope(scope)));
  const key = await crypto.subtle.importKey("raw", secret, "AES-GCM", false, ["encrypt", "decrypt"]);
  const db = await (connection ??= connect());
  const prefix = await identity;
  const address = (id: string): [string, string] => [prefix, id];
  const range = IDBKeyRange.bound(address(""), address("\uffff"));
  const params = (path: string, iv: Uint8Array<ArrayBuffer>) =>
    ({ name: "AES-GCM", iv, additionalData: encoder.encode(path) });
  const seal = async (path: string, bytes: Uint8Array<ArrayBuffer>) => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return { iv, data: await crypto.subtle.encrypt(params(path, iv), key, bytes) };
  };
  const unseal = (path: string, box: Box) => crypto.subtle.decrypt(params(path, box.iv), key, box.data);
  async function snapshot(id: string) {
    const box = await db.get("snapshots", address(id));
    if (!box) return;
    const data = JSON.parse(new TextDecoder().decode(await unseal("snapshot/" + id, box))) as Snapshot;
    if (!data.book.sha256) {
      data.book.sha256 = await fingerprint(await file(data.book));
      await save(data);
    }
    return data;
  }
  async function save(data: Snapshot, bytes?: Uint8Array<ArrayBuffer>) {
    const id = data.book.id;
    const box = await seal("snapshot/" + id, encoder.encode(JSON.stringify(data)));
    const file = bytes && await seal("file/" + id, bytes);
    if (scope !== libraryScope()) throw new Error("Library changed");
    const tx = db.transaction(["snapshots", "files"], "readwrite");
    // A late refresh must not recreate a file removed on this device.
    const files = tx.objectStore("files");
    if (file) {
      await Promise.all([files.put(file, address(id)), tx.objectStore("snapshots").put(box, address(id)), tx.done]);
    } else if (await files.getKey(address(id))) {
      await Promise.all([tx.objectStore("snapshots").put(box, address(id)), tx.done]);
    }
  }
  async function get(id: string) {
    const data = await snapshot(id);
    if (!data) throw new Error(tr("Книга не найдена в этом браузере"));
    if (scope !== libraryScope()) throw new Error("Library changed");
    return data;
  }
  async function list() {
    const keys = await db.getAllKeys("snapshots", range);
    const books: BookMeta[] = [];
    // Bound concurrent decryption and release annotation data between batches.
    for (let i = 0; i < keys.length; i += 16) {
      const batch = await Promise.all(keys.slice(i, i + 16).map(([, id]) => snapshot(id)));
      for (const data of batch) if (data) books.push(data.book);
    }
    return books;
  }
  async function remove(id: string) {
    const tx = db.transaction(["snapshots", "files"], "readwrite");
    await Promise.all([tx.objectStore("snapshots").delete(address(id)),
      tx.objectStore("files").delete(address(id)), tx.objectStore("files").delete(scanRange(address(id))), tx.done]);
  }
  async function file(book: BookMeta) {
    const box = await db.get("files", address(book.id));
    if (!box) throw new Error(tr("Файл книги не найден в браузере"));
    const bytes = new Uint8Array(await unseal("file/" + book.id, box));
    if (bytes.length !== book.size || (book.sha256 && await fingerprint(bytes) !== book.sha256))
      throw new Error(tr("Файл книги повреждён."));
    return bytes;
  }
  async function scanCache(id: string, hash: string): Promise<ScanCache> {
    const keys = await db.getAllKeys("files", scanRange([prefix, id, hash]));
    const path = (page: number) => "ocr/" + id + "/" + hash + "/" + page;
    return {
      pages: new Set(keys.flatMap(key => key.length === 4 ? [key[3]] : [])),
      async load(page) {
        const box = await db.get("files", [prefix, id, hash, page]);
        if (box) return new TextDecoder().decode(await unseal(path(page), box));
      },
      async save(page, json) {
        const box = await seal(path(page), encoder.encode(json));
        if (scope !== libraryScope()) throw new Error("Library changed");
        const tx = db.transaction("files", "readwrite");
        if (await tx.store.getKey(address(id))) {
          await Promise.all([tx.store.put(box, [prefix, id, hash, page]), tx.done]);
        }
      },
    };
  }
  return { get, list, remove, file, save, scope, scanCache };
}
