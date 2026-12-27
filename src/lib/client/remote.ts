"use client";

import { translate as tr } from "@/lib/client/i18n";
import type { WriteAction, NoteVersion } from "./conflicts";
import { Annotation, BookMeta, CHUNK_SIZE } from "@/lib/types";
import type { Settings } from "./settings";

const KEY = "folio.key";
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export function normalizeKey(raw: string) {
  const k = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return k.length === 16 ? k : null;
}

export function libraryKey() {
  let k = localStorage.getItem(KEY);
  if (!k) {
    k = generateKey();
    localStorage.setItem(KEY, k);
  }
  return k;
}

export const setLibraryKey = (k: string) => localStorage.setItem(KEY, k);
export const formatKey = (k: string) => k.match(/.{1,4}/g)?.join("-") ?? k;

export function deviceName() {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Mac/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "Windows"
            : "Linux";
  let id = localStorage.getItem("folio.device");
  if (!id) {
    id = generateKey().slice(0, 3);
    localStorage.setItem("folio.device", id);
  }
  return `${os} · ${id}`;
}

async function call<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: { "x-library-key": libraryKey(), ...init.headers },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ? tr(body.error) : tr("Ошибка сервера ({0})", res.status));
  }
  return res.json() as Promise<T>;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export const listBooks = () => call<{ books: BookMeta[] }>("/api/books").then((r) => r.books);

export const getBook = (id: string) =>
  call<{ book: BookMeta; annotations: Annotation[] }>(`/api/books/${id}`);

export const patchBook = (id: string, patch: Record<string, unknown>) =>
  call<{ book: BookMeta }>(`/api/books/${id}`, { ...json("PATCH", patch), keepalive: true });

export const deleteBook = (id: string) => call(`/api/books/${id}`, { method: "DELETE" });

export const annotationHistory = (bookId: string, aid: string) =>
  call<NoteVersion[]>(`/api/books/${bookId}/annotations?aid=${encodeURIComponent(aid)}`);

export const importVersion = (id: string, key: string, snapshot: NoteVersion) =>
  call(`/api/books/${id}/annotations`, json("POST", { key, snapshot }));

export const saveAnnotation = (bookId: string, a: Annotation, bases?: string[], restore = false) =>
  call<{ action: WriteAction }>(`/api/books/${bookId}/annotations`, json("PUT", { ...a, bases, restore }))
    .then(result => result.action);

export const loadSettings = () =>
  call<{ settings: Partial<Settings> | null }>("/api/settings").then((r) => r.settings);

export const storeSettings = (s: Settings) => call("/api/settings", json("PUT", s));

export async function uploadBook(
  file: Blob,
  meta: Pick<BookMeta, "title" | "author" | "pageCount" | "color" | "shelf" | "sha256">,
  onProgress: (p: number) => void,
) {
  const { book } = await call<{ book: BookMeta }>("/api/books", json("POST", { ...meta, size: file.size }));
  try {
    for (let i = 0; i < book.chunkCount; i++) {
      await call(`/api/books/${book.id}/chunks/${i}`, {
        method: "PUT",
        body: file.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
      });
      onProgress((i + 1) / book.chunkCount);
    }
    await patchBook(book.id, { ready: true });
  } catch (e) {
    await deleteBook(book.id).catch(() => {});
    throw e;
  }
  return book;
}

export async function downloadBook(book: BookMeta, onProgress: (p: number) => void) {
  const data = new Uint8Array(book.size);
  let offset = 0;
  for (let i = 0; i < book.chunkCount; i++) {
    const res = await fetch(`/api/books/${book.id}/chunks/${i}`, {
      headers: { "x-library-key": libraryKey() },
    });
    if (!res.ok) throw new Error(tr("Не удалось загрузить файл книги"));
    const part = new Uint8Array(await res.arrayBuffer());
    data.set(part, offset);
    offset += part.length;
    onProgress((i + 1) / book.chunkCount);
  }
  return data;
}
