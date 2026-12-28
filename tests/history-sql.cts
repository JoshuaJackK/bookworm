// Isolated SQL API test. Never connect to an external database or open .folio-db.
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { GET as read, PATCH, DELETE } from "../src/app/api/books/[id]/route";
import { GET as legacyList, POST } from "../src/app/api/books/route";
import { GET, PUT } from "../src/app/api/books/[id]/annotations/route";
import { GET as checkKey, POST as rotate } from "../src/app/api/sync-key/route";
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
    const rejected = await POST(new Request(url, { method: "POST", headers,
      body: JSON.stringify({ sha256: "a".repeat(64), title: "Private", size: 12, pageCount: 4 }) }));
    assert.equal(rejected.status, 400);
    const book = { id: "a".repeat(64) };
    const response = await POST(new Request(url, { method: "POST", headers,
      body: JSON.stringify({ sha256: book.id }) }));
    assert.equal(response.status, 200);
    assert.deepEqual((await client.query("select title, size, chunk_count from books")).rows, [{title:"", size:0, chunk_count:0}]);
    assert.equal((await client.query("select * from book_chunks")).rows.length, 0);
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
    const patch = (body: unknown) => PATCH(new Request(url, {method:"PATCH", headers, body:JSON.stringify(body)}), ctx);
    assert.equal((await patch({title:"leak"})).status,400);
    assert.equal((await patch({lastPage:3,lastOpenedAt:original.createdAt})).status,200);
    const state = await (await read(new Request(url,{headers}),ctx)).json();
    assert.deepEqual(Object.keys(state).sort(), ["annotations","progress"]);
    assert.deepEqual(state.progress,{lastPage:3,lastOpenedAt:original.createdAt});
    assert.equal((await legacyList(new Request(url,{headers}))).status,200);
    const old = crypto.randomUUID();
    await client.query("insert into books (id,owner,title,size,chunk_count,page_count,color,ready) select $1,owner,'Old',1,1,4,'#000000',1 from books limit 1",[old]);
    await client.query("insert into book_chunks values ($1,0,$2)",[old,Buffer.from("a")]);
    const cleanup = await DELETE(new Request(url, {method:"DELETE",headers,body:JSON.stringify({sha256:book.id})}),
      { params: Promise.resolve({id:old}) });
    assert.equal(cleanup.status,200);
    assert.equal((await client.query("select * from book_chunks")).rows.length,0);
    assert.deepEqual((await legacyList(new Request(url,{headers}))).status,200);
    assert.deepEqual(await (await read(new Request(url,{headers}),ctx)).json(),state);
    const next = "W".repeat(16);
    const changeKey = (code: string) => rotate(new Request(url, { method:"POST", headers, body: JSON.stringify({ next:code }) }));
    const fresh = { "x-library-key": next };
    const versions = await (await GET(new Request(endpoint,{headers}),ctx)).json();
    assert.equal((await changeKey(next)).status, 200);
    assert.equal((await changeKey(next)).status, 200);
    assert.equal((await changeKey("T".repeat(16))).status, 410);
    assert.equal((await checkKey(new Request(url,{headers}))).status, 410);
    assert.equal((await read(new Request(url,{headers}),ctx)).status, 404);
    assert.equal((await POST(new Request(url,{method:"POST", headers, body: JSON.stringify({sha256:book.id})}))).status,410);
    assert.equal((await patch({lastPage:2,lastOpenedAt:original.createdAt})).status,404);
    assert.deepEqual(await (await read(new Request(url,{headers:fresh}),ctx)).json(),state);
    assert.deepEqual(await (await GET(new Request(endpoint,{headers:fresh}),ctx)).json(),versions);
    assert.deepEqual(await (await checkKey(new Request(url,{headers:{...fresh,"x-previous-key":headers["x-library-key"]}}))).json(),{replaces:true});
    assert.equal((await rotate(new Request(url,{method:"POST",headers:fresh,
      body:JSON.stringify({next:headers["x-library-key"]})}))).status,409);
    console.log("SQL API hash-only writes, legacy cleanup, history, isolation and conflicts OK");
  } finally { await client.close(); }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
