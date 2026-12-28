import { initializeApp, getApps } from "firebase/app";
import {
  Bytes, collection, doc, getDocFromServer as getDoc, getDocsFromServer as getDocs, getFirestore, onSnapshot,
  runTransaction, setDoc, writeBatch, type DocumentSnapshot, type DocumentReference,
} from "firebase/firestore";
import config from "./firebase-config.json";
import type { Annotation, BookMeta } from "../types";
import { resolveWrite, type NoteVersion } from "./conflicts";
import { isHash, projectProgress, syncMark, type Progress } from "./reading";

const db = getFirestore(getApps().find(app => app.name === "bookworm") ?? initializeApp(config, "bookworm"));
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
export const newCode = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const normalize = (value: string) => value.replace(/[\s-]/g, "").toLowerCase();

async function open(code: string) {
  if (!/^[0-9a-f]{64}$/.test(code)) throw new Error("Проверьте код библиотеки. В нём должно быть 64 символа.");
  const secret = Uint8Array.from(code.match(/../g)!, s => parseInt(s, 16));
  const address = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", secret)));
  const key = await crypto.subtle.importKey("raw", secret, "AES-GCM", false, ["encrypt", "decrypt"]);
  const root = doc(db, "vaults", address);
  const legacy = collection(root, "books");
  const reading = collection(root, "reading");
  const ref = (hash: string) => {
    if (!isHash(hash)) throw new Error("Invalid SHA-256");
    return doc(reading, hash);
  };
  function params(path: string, iv: Uint8Array<ArrayBuffer>) {
    return { name: "AES-GCM", iv, additionalData: encoder.encode(path) };
  }
  async function seal(target: DocumentReference, value: unknown) {
    const bytes = encoder.encode(JSON.stringify(value));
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
  // The document key is the SHA-256. No filename, cover, page count or device identifier.
  async function ensure(hash: string) {
    const target = ref(hash);
    await runTransaction(db, async tx => {
      if (!(await tx.get(target)).exists())
        tx.set(target, await seal(target, { lastPage: 1, lastOpenedAt: null }));
    });
  }
  const marks = (hash: string) => collection(ref(hash), "marks");
  async function getReading(hash: string) {
    const [snap, notes] = await Promise.all([getDoc(ref(hash)), getDocs(marks(hash))]);
    const progress = snap.exists() ? projectProgress(await read<Progress>(snap)) : { lastPage: 1, lastOpenedAt: null };
    const annotations = await Promise.all(notes.docs.map(read<Annotation>));
    return { progress, annotations: annotations.sort((a,b) => a.createdAt.localeCompare(b.createdAt)) };
  }
  async function saveProgress(hash: string, progress: Progress) {
    await put(ref(hash), projectProgress(progress));
  }
  const history = (id: string, aid: string) => collection(doc(marks(id), aid), "history");
  async function annotationHistory(id: string, aid: string) {
    const snapshots = await getDocs(history(id, aid));
    return Promise.all(snapshots.docs.map(read<NoteVersion>));
  }
  async function importVersion(id: string, key: string, snapshot: NoteVersion) {
    const target = doc(history(id, snapshot.id), key);
    await runTransaction(db, async tx => {
      if (!(await tx.get(target)).exists()) tx.set(target, await seal(target, syncMark(snapshot)));
    });
  }
  async function saveAnnotation(id: string, a: Annotation, bases?: string[], restore = false) {
    a = syncMark(a);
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

  // Read-only compatibility with the old file store. Only an explicit migration can remove it.
  const legacyBooks = async () => Promise.all((await getDocs(legacy)).docs.map(read<BookMeta>));
  async function legacyFile(book: BookMeta) {
    const bytes = new Uint8Array(book.size);
    const parent = doc(legacy, book.id);
    let offset = 0;
    for (let i = 0; i < book.chunkCount; i++) {
      const block = new Uint8Array(await unpack(await getDoc(doc(parent, "chunks", String(i)))));
      bytes.set(block, offset);
      offset += block.length;
    }
    if (offset !== book.size) throw new Error("Invalid size");
    return bytes;
  }
  async function legacyMarks(id: string) {
    const snapshots = await getDocs(collection(doc(legacy, id), "marks"));
    return Promise.all(snapshots.docs.map(read<Annotation>));
  }
  async function legacyHistory(id: string, aid: string) {
    const snapshots = await getDocs(collection(doc(legacy, id), "marks", aid, "history"));
    return Promise.all(snapshots.docs.map(read<NoteVersion>));
  }
  async function removeLegacy(book: BookMeta) {
    const batch = writeBatch(db);
    const parent = doc(legacy, book.id);
    for (let i = 0; i < book.chunkCount; i++) batch.delete(doc(parent, "chunks", String(i)));
    batch.delete(parent);
    await batch.commit();
  }
  function watch(hash: string, notify: () => void, error: () => void) {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(notify, 180); };
    const stop = [onSnapshot(ref(hash), refresh, error), onSnapshot(marks(hash), refresh, error)];
    return () => { clearTimeout(timer); stop.forEach(unsubscribe => unsubscribe()); };
  }
  return { verify, ensure, getReading, saveProgress, annotationHistory, importVersion, saveAnnotation,
    legacyBooks, legacyFile, legacyMarks, legacyHistory, removeLegacy, watch };
}

export async function connectVault(code: string, create = false) {
  const vault = await open(code);
  await vault.verify(create);
  return vault;
}
let active: { code: string; vault: ReturnType<typeof open> } | undefined;
export function currentVault(code: string) {
  if (active?.code !== code) active = { code, vault: open(code) };
  return active.vault;
}
