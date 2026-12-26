import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { Outbox, overlay } from "../src/lib/client/outbox.ts";
import { backup, restore, fingerprint } from "../src/lib/client/backup.ts";
import { regionAt } from "../src/lib/client/smartZoom.ts";

function setup(send) {
  const disk = new Map(), status = [];
  const queue = new Outbox({
    put: async edit => disk.set(edit.key, edit),
    remove: async key => disk.delete(key),
  }, send, failed => status.push(failed));
  return { queue, disk, status };
}

test("failed progress survives retry and newer progress wins during a slow save", async () => {
  let release;
  const sent = [];
  const { queue, disk, status } = setup(async edit => {
    sent.push(edit.value);
    if (sent.length === 1) throw Error("offline");
    if (sent.length === 2) await new Promise(resolve => { release = resolve; });
  });
  const page = value => queue.add({ key: "page", value });
  page(45);
  await tick();
  assert.equal(status.at(-1), true);
  assert.equal(disk.get("page").value, 45);
  queue.retry();
  await tick();
  page(46);
  page(47);
  await tick();
  assert.equal(disk.get("page").value, 47);
  release();
  await tick();
  assert.deepEqual(sent, [45, 45, 47]);
  assert.equal(disk.size, 0);
  assert.equal(status.at(-1), false);
});

test("a remote snapshot cannot undo a failed edit or resurrect a pending deletion", async () => {
  const { queue, disk } = setup(async () => { throw Error("offline"); });
  queue.add({ key: "a", value: { id: "a", color: "red" } });
  queue.add({ key: "b", value: null });
  await tick();
  assert.deepEqual(overlay([{ id: "a" }, { id: "b" }, { id: "c" }], disk.values()),
    [{ id: "a", color: "red" }, { id: "c" }]);
});

const book = { id: crypto.randomUUID(), title: "Demo", pageCount: 20 };
const hash = await fingerprint(new Uint8Array([1, 2, 3]));
const marks = Object.entries({
  bookmark: { label: "Map" }, note: { x: .1, y: .2, text: "Check" },
  pen: { points: [[.1,.1],[.2,.2]], width: .01 }, pencil: { points: [[0,0]] },
  underline: { rects: [[0,.1,.3,.1]] }, highlight: { rects: [[.2,.2,.2,.2]], quote: "Hi" },
}).map(([type, data]) => ({ type, data, color: "#bb1122", page: 3, id: crypto.randomUUID(), createdAt: new Date().toISOString() }));
const copy = backup(book, hash, 12, marks);

test("round-trip every mark type, reimport after rename and preserve conflicts", async () => {
  const raw = JSON.stringify(copy);
  assert.deepEqual(await restore(raw, book, hash, []), { additions: marks, page: 12, conflicts: 0 });
  const other = { ...book, id: crypto.randomUUID(), title: "Renamed" };
  const { additions } = await restore(raw, other, hash, []);
  assert.notEqual(additions[0].id, marks[0].id);
  additions[0].color = "#000000";
  assert.deepEqual(await restore(raw, other, hash, additions), { additions: [], page: 12, conflicts: 1 });
});

test("reject mismatched books, corrupt geometry, unsupported versions and duplicate IDs", async () => {
  for (const change of [{ sha256: "wrong" }, { version: 2 }, { page: 0 }, { annotations: [...marks, marks[0]] },
    { annotations: [...marks, { ...marks[2], id: crypto.randomUUID(), data: { points: [[0,9]] } }] }])
    await assert.rejects(restore(JSON.stringify({ ...copy, ...change }), book, hash, []));
});

test("focus follows the chosen column, a raster figure, or the tap on a blank page", () => {
  const words = Array.from({ length: 10 }, (_, i) => [.08, .54].map(x =>
    ({ x, y: .4 + .02 * i, w: .38, h: .018 }))).flat();
  assert.ok(regionAt(words, undefined, .3, .5).x < .35);
  assert.ok(regionAt(words, undefined, .7, .5).x > .65);
  const mask = new Uint8Array(40000);
  for (let y = 50; y < 100; y++) mask.fill(1, y * 200 + 30, y * 200 + 90);
  const figure = regionAt([], mask, .25, .32);
  assert.equal(figure.height, .25);
  assert.equal(figure.x, .3);
  assert.equal(regionAt([], undefined, .23, .7).x, .23);
});
