import { openDB } from "idb";
import { cloudCode, isStatic, libraryKey, patchBook, deviceName, saveAnnotation } from "./api";
import { Outbox, type Edit } from "./outbox";

const identity = () => isStatic ? cloudCode() ?? "browser" : libraryKey();
const text = new TextEncoder();

export async function createJournal(id: string, status: (failed: boolean) => void, saved: (stamp: string) => void) {
  const owner = identity();
  const scope = [isStatic ? "site" : "server", id, owner].join("/");
  // Plain HTTP self-hosting lacks Web Crypto. Never store a library code or
  // plaintext remote notes in the journal in that case.
  const durable = owner === "browser" || !!crypto.subtle;
  const secret = owner === "browser" || !durable ? null : await crypto.subtle.digest("SHA-256", text.encode(scope));
  const key = secret && await crypto.subtle.importKey("raw", secret, "AES-GCM", false, ["encrypt", "decrypt"]);
  const prefix = secret ? Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", secret))).join(".") : scope;
  const db = openDB("bookworm-pending", 1, { upgrade(db) { db.createObjectStore("edits"); } });
  const address = (name: string) => [prefix, name];
  const journal = {
    async put(edit: Edit) {
      if (!durable) return;
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const record = key ? { iv, data: await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key,
        text.encode(JSON.stringify(edit))) } : edit;
      await (await db).put("edits", record, address(edit.key));
    },
    async remove(name: string) { if (durable) await (await db).delete("edits", address(name)); },
  };
  // A large JSON restore may contain thousands of strokes. Bound the number
  // of simultaneous requests without blocking the local journal.
  const waiters: (() => void)[] = [];
  let slots = 6;
  const send = async ({ value, bases, restore }: Edit) => {
    if (owner !== identity()) throw new Error("Library changed");
    if (typeof value === "number") {
      const { book } = await patchBook(id, { lastPage: value, lastDevice: deviceName() });
      saved([book.lastPage, book.lastDevice].join("|"));
      return undefined;
    }
    // Replay old unversioned deletions conservatively.
    if (!value) return "rejected" as const;
    return saveAnnotation(id, value, bases, restore);
  };
  const queue = new Outbox(journal, async edit => {
    if (slots) slots--;
    else await new Promise<void>(resolve => waiters.push(resolve));
    try {
      return await send(edit);
    } finally {
      const next = waiters.shift();
      if (next) next();
      else slots++;
    }
  }, status);
  const range = IDBKeyRange.bound(address(""), address("\uffff"));
  const rows = durable ? await (await db).getAll("edits", range) : [];
  const edits: Edit[] = await Promise.all(rows.map(async row => key
    ? JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: row.iv }, key, row.data)))
    : row));
  return { queue, edits };
}
