import { resolveWrite } from "./conflicts";
import { openDB, type DBSchema } from "idb";
import type { Annotation, BookMeta } from "../types";
import type { Settings } from "./settings";

interface Library extends DBSchema {
  books: { key: string; value: BookMeta };
  files: { key: string; value: Blob };
  marks: { key: [string, string]; value: Annotation };
}
function connect() {
  return openDB<Library>("bookworm-library", 1, {
    upgrade(db) {
      db.createObjectStore("books");
      db.createObjectStore("files");
      db.createObjectStore("marks");
    },
  });
}
let connection: ReturnType<typeof connect> | undefined;
const library = () => connection ??= connect();
const range = (id: string) => IDBKeyRange.bound([id, ""], [id, "\uffff"]);

export const listBooks = async () => (await library()).getAll("books");
export async function getBook(id: string) {
  const tx = (await library()).transaction(["books", "marks"]);
  const [book, annotations] = await Promise.all([
    tx.objectStore("books").get(id), tx.objectStore("marks").getAll(range(id)),
  ]);
  if (!book) throw new Error("Книга не найдена в этом браузере");
  return { book, annotations: annotations.sort((a,b) => a.createdAt.localeCompare(b.createdAt)) };
}

export async function patchBook(id: string, patch: Record<string, unknown>) {
  const tx = (await library()).transaction("books", "readwrite");
  const old = await tx.store.get(id);
  if (!old) throw new Error("Книга не найдена");
  const book = { ...old, ...patch, id };
  if (patch.lastPage !== undefined) book.lastOpenedAt = new Date().toISOString();
  await tx.store.put(book, id);
  await tx.done;
  return { book };
}

export async function deleteBook(id: string) {
  const tx = (await library()).transaction(["books", "files", "marks"], "readwrite");
  await Promise.all([tx.objectStore("files").delete(id), tx.objectStore("books").delete(id),
    tx.objectStore("marks").delete(range(id)), tx.done]);
}
export async function saveAnnotation(id: string, mark: Annotation, bases?: string[]) {
  const tx = (await library()).transaction("marks", "readwrite");
  const old = await tx.store.get([id, mark.id]);
  const action = resolveWrite(old, mark, bases);
  if (action === "copy") mark = { ...mark, id: crypto.randomUUID() };
  if (action !== "skip") await tx.store.put(mark, [id, mark.id]);
  await tx.done;
}
export const removeAnnotation = async (id: string, aid: string) =>
  (await library()).delete("marks", [id, aid]);

// useSettings already persists preferences in localStorage.
export const loadSettings = async (): Promise<Partial<Settings> | null> => null;
export const storeSettings = async () => {};

export async function uploadBook(file: Blob, meta: Pick<BookMeta, "title"|"author"|"pageCount"|"color"|"shelf" | "sha256">,
  progress: (p: number) => void) {
  const book: BookMeta = { ...meta, id: crypto.randomUUID(), size: file.size, chunkCount: 1,
    createdAt: new Date().toISOString(), lastPage: 1, lastOpenedAt: null, lastDevice: "" };
  const tx = (await library()).transaction(["books", "files"], "readwrite");
  await Promise.all([tx.objectStore("files").add(file, book.id),
    tx.objectStore("books").add(book, book.id), tx.done]);
  progress(1);
  return book;
}

export async function downloadBook(book: BookMeta, progress: (p: number) => void) {
  const file = await (await library()).get("files", book.id);
  if (!file) throw new Error("Файл книги не найден в браузере");
  const bytes = new Uint8Array(await file.arrayBuffer());
  progress(1);
  return bytes;
}
