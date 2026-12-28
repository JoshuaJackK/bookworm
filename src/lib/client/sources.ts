import { openDB, type DBSchema } from "idb";
import { storageId } from "./storage";
import { extension, type ImportItem } from "./importBooks";
import { packageDetails } from "./books";
import { translate as tr } from "./i18n";

type Directory = FileSystemDirectoryHandle & {
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
  queryPermission(): Promise<PermissionState>;
  requestPermission(): Promise<PermissionState>;
};
export type Folder = { id: string; kind: "folder" | "calibre"; name: string; handle: Directory };
export type Source = Folder | { id: string; kind: "opds"; name: string; url: string };
interface Sources extends DBSchema {
  links: { key: [string, string]; value: Source };
  seen: { key: [string, string, string]; value: string };
}

const connect = () => openDB<Sources>("bookworm-sources", 1, {
  upgrade(db) {
    db.createObjectStore("links");
    db.createObjectStore("seen");
  },
});
let connection: ReturnType<typeof connect> | undefined;
const database = () => connection ??= connect();
const range = (...prefix: string[]) => IDBKeyRange.bound([...prefix, ""], [...prefix, []]);

export async function listSources() {
  return (await database()).getAll("links", range(await storageId()));
}
export async function saveSource(source: Source) {
  await (await database()).put("links", source, [await storageId(), source.id]);
}
export async function unlink(source: Source) {
  const scope = await storageId();
  const tx = (await database()).transaction(["links", "seen"], "readwrite");
  await Promise.all([tx.objectStore("links").delete([scope, source.id]),
    tx.objectStore("seen").delete(range(scope, source.id)), tx.done]);
}
export function pickFolder() {
  return (window as unknown as { showDirectoryPicker(options: { mode: "read" }): Promise<Directory> })
    .showDirectoryPicker({ mode: "read" });
}

const preference = ["epub", "fb2", "pdf", "cbz", "txt"];
const rank = (handle: FileSystemFileHandle) => preference.indexOf(handle.name.match(extension)![1].toLowerCase());

async function readDetails(handle: FileSystemFileHandle) {
  const opf = await handle.getFile();
  if (opf.size > 4 * 1024 * 1024) return;
  return packageDetails(new DOMParser().parseFromString(await opf.text(), "application/xml"));
}

// Scans read file attributes only. Read the actual book and sidecar when its queue slot starts.
export async function scanFolder(source: Folder, interactive: boolean, signal: AbortSignal) {
  const permission = interactive ? await source.handle.requestPermission() : await source.handle.queryPermission();
  if (permission !== "granted") throw new Error(tr("Нужен доступ к папке. Нажмите «Проверить»."));
  const scope = await storageId();
  const db = await database();
  const tx = db.transaction("seen");
  const keyRange = range(scope, source.id);
  const [keys, stamps] = await Promise.all([tx.store.getAllKeys(keyRange), tx.store.getAll(keyRange)]);
  const seen = new Map(keys.map((key, i) => [key[2], stamps[i]]));
  const items: ImportItem[] = [];
  async function walk(dir: Directory, path: string) {
    const files: FileSystemFileHandle[] = [];
    let opf: FileSystemFileHandle | undefined;
    for await (const [name, handle] of dir.entries()) {
      signal.throwIfAborted();
      if (name.startsWith(".")) continue;
      if (handle.kind === "directory") await walk(handle as Directory, path + name + "/");
      else if (extension.test(name)) files.push(handle as FileSystemFileHandle);
      else if (name.toLowerCase() === "metadata.opf") opf = handle as FileSystemFileHandle;
    }
    if (source.kind === "calibre" && opf && files.length > 1) {
      files.sort((a,b) => rank(a) - rank(b));
      files.length = 1;
    }
    for (const handle of files) {
      signal.throwIfAborted();
      const name = path + handle.name;
      const file = await handle.getFile();
      const stamp = file.size + "/" + file.lastModified;
      if (seen.get(name) === stamp) continue;
      items.push({
        name,
        load: async () => ({
          file: await handle.getFile(),
          details: source.kind === "calibre" && opf ? await readDetails(opf).catch(() => undefined) : undefined,
        }),
        imported: async () => { await db.put("seen", stamp, [scope, source.id, name]); },
      });
    }
  }
  await walk(source.handle, "");
  return items.sort((a,b) => a.name.localeCompare(b.name));
}
