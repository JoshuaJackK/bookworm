// Isolated SQL API test. Never connect to an external database or open .folio-db.
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { POST } from "../src/app/api/books/route";
import { GET, PUT } from "../src/app/api/books/[id]/annotations/route";
import { revise, versionOf } from "../src/lib/client/conflicts";
import type { Annotation } from "../src/lib/types";

async function check() {
  delete process.env.DATABASE_URL;
  process.env.NODE_ENV = "test";
  const client = new PGlite();
  try {
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: "drizzle" });
    Object.assign(globalThis, { folioLocalDb: Promise.resolve(db) });
    const headers = { "x-library-key": "Q".repeat(16) };
    const url = "http://localhost/api/books";
    const response = await POST(new Request(url, { method: "POST", headers,
      body: JSON.stringify({ title: "Test", size: 12, pageCount: 4 }) }));
    const { book } = await response.json();
    const ctx = { params: Promise.resolve({ id: book.id }) };
    const original: Annotation = { id: crypto.randomUUID(), color: "#112233", type: "note", page: 1,
      data: { text: "original", x: .2, y: .3 }, createdAt: new Date().toISOString() };
    const endpoint = url + "/" + book.id + "/annotations?aid=" + original.id;
    const save = async (mark: Annotation, source?: Annotation, restore = false) => {
      const result = await PUT(new Request(endpoint, { method: "PUT", headers,
        body: JSON.stringify({ ...mark, bases: source ? [versionOf(source)] : [], restore }) }), ctx);
      assert.equal(result.status, 200);
      return (await result.json()).action;
    };
    assert.equal(await save(original), "write");
    const change = revise(original, { ...original, data: { ...original.data, text: "new" } });
    assert.equal(await save(change, original), "write");
    assert.equal(await save(revise(original, null), original), "rejected");
    const tombstone = revise(change, null);
    assert.equal(await save(tombstone, change), "write");
    assert.equal(await save(revise(original, original), original), "draft");
    const history = await (await GET(new Request(endpoint, { headers }), ctx)).json();
    assert.equal(history.length, 3);
    assert.equal(history.filter((m: {draft?: boolean}) => m.draft).length, 1);
    assert.equal((await GET(new Request(endpoint, { headers: { "x-library-key": "Y".repeat(16) } }), ctx)).status, 404);
    assert.equal(await save(revise(tombstone, original), tombstone, true), "write");
    assert.equal(await save(revise(tombstone, original), tombstone, true), "rejected");
    console.log("SQL API history, library isolation, stale delete, draft and restore OK");
  } finally { await client.close(); }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
