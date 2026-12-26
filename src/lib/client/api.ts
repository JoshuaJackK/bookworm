import * as local from "./browser";
import * as server from "./remote";

export const isStatic = process.env.NEXT_PUBLIC_BOOKWORM_STATIC === "true";
export const basePath = process.env.NEXT_PUBLIC_BOOKWORM_PATH || "";
export const readerPath = (id: string) => isStatic ? "/read/?id=" + encodeURIComponent(id) : "/read/" + id;
export { normalizeKey, libraryKey, setLibraryKey, formatKey, deviceName } from "./remote";

export const { listBooks, getBook, patchBook, deleteBook, saveAnnotation, removeAnnotation,
  loadSettings, storeSettings, uploadBook, downloadBook } = isStatic ? local : server;
