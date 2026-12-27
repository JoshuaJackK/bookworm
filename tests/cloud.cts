// Run with the Firestore emulator and tsx. Refuse any non-local destination.
import assert from "node:assert/strict";
import { initializeApp } from "firebase/app";
import { connectFirestoreEmulator, getFirestore, terminate } from "firebase/firestore";

async function check() {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  assert.match(host ?? "", /^127\.0\.0\.1:\d+$/);
  const app = initializeApp({ projectId: "demo-bookworm" }, "bookworm");
  const db = getFirestore(app);
  connectFirestoreEmulator(db, "127.0.0.1", Number(host!.split(":")[1]));
  try {
    const { connectVault, newCode } = require("../src/lib/client/vault.ts");
    const code = newCode();
    const first = await connectVault(code, true);
    const second = await connectVault(code);
    const ignore = () => {};
    const book = await first.uploadBook(new Blob(["one"]), { title: "A", author: "B", pageCount: 1, color: "#112233" }, ignore);
    const createdAt = new Date().toISOString();
    const mark = { id: crypto.randomUUID(), type: "bookmark", data: {}, page: 1, color: "#112233", createdAt };
    await first.saveAnnotation(book.id, mark);
    const empty = { listBooks: async () => [] };
    assert.equal(await second.importLocal(ignore, empty), 0);
    const damaged = { ...book, id: crypto.randomUUID(), sha256: "0".repeat(64) };
    await assert.rejects(second.importLocal(ignore, {
      listBooks: async () => [damaged], getBook: async () => ({ annotations: [] }),
      downloadBook: async () => new TextEncoder().encode("bad"),
    }));
    assert.deepEqual(await second.listBooks(), [book]);
    assert.equal(new TextDecoder().decode(await second.downloadBook(book, ignore)), "one");
    const a = { ...mark, updatedAt: "2030-01-01T00:00:00Z", color: "#112244" };
    const b = { ...a, color: "#112255" };
    await Promise.all([first.saveAnnotation(book.id, a, [createdAt]), second.saveAnnotation(book.id, b, [createdAt])]);
    await second.saveAnnotation(book.id, { ...mark, deletedAt: createdAt }, [createdAt]);
    const result = await first.getBook(book.id);
    assert.deepEqual(result.annotations.map((m: typeof mark) => m.color).sort(), [a.color, b.color]);
    assert.ok(result.annotations.every((m: {deletedAt?: string}) => !m.deletedAt));
    await second.deleteBook(book.id);
    assert.ok((await first.getBook(book.id)).book.archivedAt);
    await first.patchBook(book.id, { archivedAt: null });
    assert.equal((await second.getBook(book.id)).annotations.length, 2);
    const { revise, versionOf } = require("../src/lib/client/conflicts.ts");
    const original = { ...mark, id: crypto.randomUUID(), type: "note", data: { text: "seed", x: .3, y: .2 } };
    const edit = (source: typeof original, text: string) => revise(source, { ...source, data: { ...source.data, text } });
    const note = async () => (await first.getBook(book.id)).annotations.find((m: typeof mark) => m.id === original.id);
    await first.saveAnnotation(book.id, original);
    const left = edit(original, "first"), right = edit(original, "second");
    await first.saveAnnotation(book.id, left, [createdAt]);
    assert.equal(await second.saveAnnotation(book.id, right, [createdAt]), "copy");
    await second.saveAnnotation(book.id, right, [createdAt]);
    assert.equal((await second.getBook(book.id)).annotations.length, 4);
    assert.equal(await second.saveAnnotation(book.id, revise(original, null), [createdAt]), "rejected");
    assert.equal((await note()).data.text, "first");
    const tombstone = revise(left, null);
    await first.saveAnnotation(book.id, tombstone, [versionOf(left)]);
    const draft = edit(left, "delayed");
    for (let i = 0; i < 2; i++) {
      assert.equal(await second.saveAnnotation(book.id, draft, [versionOf(left)]), "draft");
    }
    assert.ok((await note()).deletedAt);
    const history = await second.annotationHistory(book.id, original.id);
    assert.equal(history.length, 3);
    const pending = history.find((v: {draft?: boolean}) => v.draft);
    assert.equal(pending.data.text, "delayed");
    const restore = edit(tombstone, pending.data.text);
    restore.deletedAt = null;
    assert.equal(await first.saveAnnotation(book.id, restore, [versionOf(tombstone)], true), "write");
    assert.equal((await note()).data.text, "delayed");
    assert.equal(await second.saveAnnotation(book.id, edit(original, "stale"), [createdAt], true), "rejected");
    assert.equal((await first.annotationHistory(book.id, original.id)).length, 4);
    console.log("Encrypted history, replay, stale deletion, late draft, guarded restore and archive OK");
  } finally { await terminate(db); }
}

check().catch(e => { console.error(e); process.exitCode = 1; });
