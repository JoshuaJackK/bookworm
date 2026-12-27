import * as local from "./browser";
import * as server from "./remote";

export const isStatic = process.env.NEXT_PUBLIC_BOOKWORM_STATIC === "true";
export const basePath = process.env.NEXT_PUBLIC_BOOKWORM_PATH || "";
export const readerPath = (id: string) => isStatic ? "/read/?id=" + encodeURIComponent(id) : "/read/" + id;
export { normalizeKey, libraryKey, setLibraryKey, formatKey, deviceName } from "./remote";

const storageKey = "bookworm.cloud.v1";
export const cloudCode = () => isStatic && typeof window !== "undefined" ? localStorage.getItem(storageKey) : null;
export function switchLibrary(code?: string) {
  if (code) localStorage.setItem(storageKey, code);
  else localStorage.removeItem(storageKey);
  window.location.replace(basePath + "/");
}
export function watchCloud(id: string | null, refresh: () => void, error: () => void) {
  const code = cloudCode();
  if (!code) return;
  let stopped = false;
  let stop: (() => void) | undefined;
  void import("./vault").then(v => v.currentVault(code)).then(v => {
    if (!stopped) stop = v.watch(id, refresh, error);
  }).catch(error);
  return () => { stopped = true; stop?.(); };
}
async function backend() {
  if (!isStatic) return server;
  const code = cloudCode();
  return code ? (await import("./vault")).currentVault(code) : local;
}
export const { loadSettings, storeSettings } = isStatic ? local : server;
export const listBooks = async (...args: Parameters<typeof server.listBooks>) => (await backend()).listBooks(...args);
export const getBook = async (...args: Parameters<typeof server.getBook>) => (await backend()).getBook(...args);
export const patchBook = async (...args: Parameters<typeof server.patchBook>) => (await backend()).patchBook(...args);
export const deleteBook = async (...args: Parameters<typeof server.deleteBook>) => (await backend()).deleteBook(...args);
export const annotationHistory = async (id: string, aid: string) => (await backend()).annotationHistory(id, aid);
export const importVersion = async (...args: Parameters<typeof server.importVersion>) => (await backend()).importVersion(...args);
export const saveAnnotation = async (...args: Parameters<typeof server.saveAnnotation>) => (await backend()).saveAnnotation(...args);
export const uploadBook = async (...args: Parameters<typeof server.uploadBook>) => (await backend()).uploadBook(...args);
export async function downloadBook(...args: Parameters<typeof server.downloadBook>) {
  const bytes = await (await backend()).downloadBook(...args);
  const [book] = args;
  if (bytes.length !== book.size) throw new Error("Invalid book size");
  return bytes;
}
