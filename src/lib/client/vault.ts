import { initializeApp, getApps } from "firebase/app";
import {
  Bytes, collection, deleteDoc, doc, getDoc, getDocs, getFirestore, onSnapshot,
  runTransaction, setDoc, writeBatch, type DocumentSnapshot, type DocumentReference,
} from "firebase/firestore";
import config from "./firebase-config.json";
import type { Annotation, BookMeta } from "../types";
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
  const saveAnnotation = (id: string, a: Annotation) => put(doc(marks(id), a.id), a);
  const removeAnnotation = (id: string, aid: string) => deleteDoc(doc(marks(id), aid));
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
  async function uploadBook(file: Blob, meta: Pick<BookMeta, "title"|"author"|"pageCount"|"color">,
    progress: Progress, annotations: Annotation[] = []) {
    const book: BookMeta = { id: crypto.randomUUID(), lastPage: 1, lastDevice: "", lastOpenedAt: null,
      createdAt: new Date().toISOString(), ...meta, size: file.size, chunkCount: Math.ceil(file.size / size) };
    await transfer(book.chunkCount, progress, async i => {
      await put(chunk(book.id, i), await file.slice(i*size, (i+1)*size).arrayBuffer());
    });
    for (const mark of annotations) await saveAnnotation(book.id, mark);
    // Publish metadata last, so another device never opens a partial transfer.
    await put(ref(book.id), book);
    return book;
  }
  async function importLocal(progress: Progress) {
    const known = new Set((await listBooks()).map(b => b.id));
    const missing = (await local.listBooks()).filter(b => !known.has(b.id));
    for (const [i, book] of missing.entries()) {
      const { annotations } = await local.getBook(book.id);
      const bytes = await local.downloadBook(book, () => {});
      await uploadBook(new Blob([bytes]), book, p => progress((i+p)/missing.length), annotations);
    }
    return missing.length;
  }
  async function downloadBook(book: BookMeta, progress: Progress) {
    const bytes = new Uint8Array(book.size);
    await transfer(book.chunkCount, progress, async i => {
      bytes.set(new Uint8Array(await unpack(await getDoc(chunk(book.id, i)))), i*size);
    });
    return bytes;
  }
  async function deleteBook(id: string) {
    const { book, annotations } = await getBook(id);
    const deletions = [...annotations.map(a => doc(marks(id), a.id)),
      ...Array.from({length: book.chunkCount}, (_, i) => chunk(id, i)), ref(id)];
    while (deletions.length) {
      const batch = writeBatch(db);
      for (const target of deletions.splice(0, 400)) batch.delete(target);
      await batch.commit();
    }
  }
  function watch(id: string | null, notify: () => void, error: () => void) {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(notify, 180); };
    const stop = id ? [onSnapshot(ref(id), refresh, error), onSnapshot(marks(id), refresh, error)]
      : [onSnapshot(books, refresh, error)];
    return () => { clearTimeout(timer); stop.forEach(unsubscribe => unsubscribe()); };
  }
  return { verify, listBooks, getBook, patchBook, saveAnnotation, removeAnnotation,
    uploadBook, downloadBook, deleteBook, importLocal, watch };
}

export async function connectVault(code: string, create = false) {
  const vault = await open(code);
  await vault.verify(create);
  return vault;
}
let active: ReturnType<typeof open> | undefined;
export const currentVault = (code: string) => active ??= open(code);
