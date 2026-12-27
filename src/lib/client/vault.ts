import { initializeApp, getApps } from "firebase/app";
import {
  Bytes, collection, doc, getDoc, getDocs, getFirestore, onSnapshot,
  runTransaction, setDoc, type DocumentSnapshot, type DocumentReference,
} from "firebase/firestore";
import config from "./firebase-config.json";
import type { Annotation, BookMeta } from "../types";
import { resolveWrite, type NoteVersion } from "./conflicts";
import { fingerprint, valid } from "./backup";
import * as local from "./browser";

const db = getFirestore(getApps().find(app => app.name === "bookworm") ?? initializeApp(config, "bookworm"));
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const size = 768 * 1024;
type Progress = (fraction: number) => void;
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
export const newCode = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const normalize = (value: string) => value.replace(/[\s-]/g, "").toLowerCase();

async function open(code: string) {
  if (!/^[0-9a-f]{64}$/.test(code)) throw new Error("Проверьте код библиотеки. В нём должно быть 64 символа.");
  const secret = Uint8Array.from(code.match(/../g)!, s => parseInt(s, 16));
  const address = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", secret)));
  const key = await crypto.subtle.importKey("raw", secret, "AES-GCM", false, ["encrypt", "decrypt"]);
  const root = doc(db, "vaults", address);
  const books = collection(root, "books");
  const ref = (id: string) => doc(books, id);
  function params(path: string, iv: Uint8Array<ArrayBuffer>) {
    return { name: "AES-GCM", iv, additionalData: encoder.encode(path) };
  }
  async function seal(target: DocumentReference, value: unknown) {
    const bytes = value instanceof ArrayBuffer ? value : encoder.encode(JSON.stringify(value));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt(params(target.path, iv), key, bytes);
    const data = new Uint8Array(12 + cipher.byteLength);
    data.set(iv);
    data.set(new Uint8Array(cipher), 12);
    return { box: Bytes.fromUint8Array(data) };
  }
  async function unpack(snap: DocumentSnapshot) {
    if (!snap.exists()) throw new Error("Запись не найдена в облачной библиотеке.");
    const box: Uint8Array = snap.get("box").toUint8Array();
    return crypto.subtle.decrypt(params(snap.ref.path, box.slice(0,12)), key, box.slice(12));
  }
  async function read<T>(snap: DocumentSnapshot): Promise<T> {
    return JSON.parse(decoder.decode(await unpack(snap)));
  }
  async function put(target: DocumentReference, value: unknown) {
    await setDoc(target, await seal(target, value));
  }
  async function verify(create: boolean) {
    if (create) await put(root, "Bookworm");
    const snap = await getDoc(root);
    if (!snap.exists() || await read<string>(snap) !== "Bookworm") throw new Error("Библиотека не найдена. Проверьте код.");
  }
  const listBooks = async () => Promise.all((await getDocs(books)).docs.map(read<BookMeta>));
  const marks = (id: string) => collection(ref(id), "marks");
  async function getBook(id: string) {
    const [book, notes] = await Promise.all([getDoc(ref(id)).then(read<BookMeta>), getDocs(marks(id))]);
    const annotations = await Promise.all(notes.docs.map(read<Annotation>));
    return { book, annotations: annotations.sort((a,b) => a.createdAt.localeCompare(b.createdAt)) };
  }
  const history = (id: string, aid: string) => collection(doc(marks(id), aid), "history");
  async function annotationHistory(id: string, aid: string) {
    const snapshots = await getDocs(history(id, aid));
    return Promise.all(snapshots.docs.map(read<NoteVersion>));
  }
  async function importVersion(id: string, key: string, snapshot: NoteVersion) {
    const target = doc(history(id, snapshot.id), key);
    await runTransaction(db, async tx => {
      if (!(await tx.get(target)).exists()) tx.set(target, await seal(target, snapshot));
    });
  }
  async function saveAnnotation(id: string, a: Annotation, bases?: string[], restore = false) {
    const target = doc(marks(id), a.id);
    return runTransaction(db, async tx => {
      const snap = await tx.get(target);
      const old = snap.exists() ? await read<Annotation>(snap) : undefined;
      const action = resolveWrite(old, a, bases, restore);
      if (action === "skip" || action === "rejected") return action;
      if (action === "copy" || action === "draft") {
        // A retried journal entry must not create another copy.
        const key = a.revision ?? crypto.randomUUID();
        const dest = doc(action === "copy" ? marks(id) : history(id, a.id), key);
        if (!(await tx.get(dest)).exists()) {
          const value = action === "copy" ? { ...a, id: key } : { ...a, draft: true };
          tx.set(dest, await seal(dest, value));
        }
        return action;
      }
      if (old) {
        const revision = doc(collection(target, "history"));
        tx.set(revision, await seal(revision, old));
      }
      tx.set(target, await seal(target, a));
      return action;
    });
  }
  const patchBook = (id: string, patch: Record<string, unknown>) => runTransaction(db, async tx => {
    const target = ref(id);
    const old = await read<BookMeta>(await tx.get(target));
    const book = { ...old, ...patch, id };
    if (patch.lastPage !== undefined) book.lastOpenedAt = new Date().toISOString();
    tx.set(target, await seal(target, book));
    return { book };
  });
  const chunk = (id: string, index: number) => doc(ref(id), "chunks", String(index));
  async function transfer(count: number, progress: Progress, task: (i: number) => Promise<void>) {
    let done = 0;
    for (let i = 0; i < count; i += 4) {
      await Promise.all(Array.from({length: Math.min(count - i, 4)}, async (_, j) => {
        await task(i + j);
        progress(++done / count);
      }));
    }
  }
  async function uploadBook(file: Blob, meta: Pick<BookMeta, "title"|"author"|"pageCount"|"color"|"shelf" | "sha256">,
    progress: Progress, annotations: Annotation[] = []) {
    if (!file.size || !Number.isSafeInteger(meta.pageCount) || meta.pageCount < 1 ||
        !annotations.every(a => valid(a, meta.pageCount))) throw new Error("Invalid local book");
    const sha256 = await fingerprint(new Uint8Array(await file.arrayBuffer()));
    if (meta.sha256 && meta.sha256 !== sha256) throw new Error("Invalid local file");
    const book: BookMeta = { lastPage: 1, lastDevice: "", lastOpenedAt: null,
      createdAt: new Date().toISOString(), ...meta, id: crypto.randomUUID(), sha256,
      size: file.size, chunkCount: Math.ceil(file.size / size) };
    await transfer(book.chunkCount, progress, async i => {
      await put(chunk(book.id, i), await file.slice(i*size, (i+1)*size).arrayBuffer());
    });
    for (const mark of annotations) await saveAnnotation(book.id, mark);
    // Publish metadata last, so another device never opens a partial transfer.
    await put(ref(book.id), book);
    return book;
  }
  async function importLocal(progress: Progress, source: Pick<typeof local, "listBooks" | "getBook" | "downloadBook"> = local) {
    const known = await listBooks();
    const before = known.length;
    const missing = (await source.listBooks()).filter(b => !known.some(k => k.id === b.id || (b.sha256 && b.sha256 === k.sha256)));
    for (const [i, book] of missing.entries()) {
      const { annotations } = await source.getBook(book.id);
      const bytes = await source.downloadBook(book, () => {});
      if (bytes.length !== book.size) throw new Error("Invalid local size");
      const sha256 = await fingerprint(bytes);
      if (known.some(k => k.sha256 === sha256)) continue;
      known.push(await uploadBook(new Blob([bytes]), book, p => progress((i+p)/missing.length), annotations));
    }
    return known.length - before;
  }
  async function downloadBook(book: BookMeta, progress: Progress) {
    const bytes = new Uint8Array(book.size);
    await transfer(book.chunkCount, progress, async i => {
      bytes.set(new Uint8Array(await unpack(await getDoc(chunk(book.id, i)))), i*size);
    });
    if (book.sha256 && await fingerprint(bytes) !== book.sha256) throw new Error("Invalid cloud file");
    return bytes;
  }
  async function deleteBook(id: string) {
    await patchBook(id, { archivedAt: new Date().toISOString() });
  }
  function watch(id: string | null, notify: () => void, error: () => void) {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(notify, 180); };
    const stop = id ? [onSnapshot(ref(id), refresh, error), onSnapshot(marks(id), refresh, error)]
      : [onSnapshot(books, refresh, error)];
    return () => { clearTimeout(timer); stop.forEach(unsubscribe => unsubscribe()); };
  }
  return { verify, listBooks, getBook, annotationHistory, importVersion, patchBook, saveAnnotation,
    uploadBook, downloadBook, deleteBook, importLocal, watch };
}

export async function connectVault(code: string, create = false) {
  const vault = await open(code);
  await vault.verify(create);
  return vault;
}
let active: ReturnType<typeof open> | undefined;
export const currentVault = (code: string) => active ??= open(code);
