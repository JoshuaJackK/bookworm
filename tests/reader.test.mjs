import { resolveWrite, revise, versionOf } from "../src/lib/client/conflicts.ts";
import { textAnchor } from "../src/lib/client/pdf.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { Outbox, overlay } from "../src/lib/client/outbox.ts";
import { backup, restore, fingerprint } from "../src/lib/client/backup.ts";
import { regionAt } from "../src/lib/client/smartZoom.ts";
import { mapBlock } from "../src/lib/client/bookMap.ts";
import { sanitize, SOUND_CHANNELS, soundLevel } from "../src/lib/client/settings.ts";

test("master and group switches preserve individual levels and mute both effects and ambience", () => {
  const s = sanitize({ volume: 0.5, ambience: "rain", mix: {
    flip: { level: 0.3, muted: true }, highlight: { level: 0.8 }, rain: { level: 0.4 },
  } });
  assert.equal(soundLevel(s, "flip"), 0);
  assert.equal(soundLevel(s, "open"), 0.5);
  assert.equal(soundLevel(s, "rain"), 0.2);
  assert.equal(soundLevel(s, "fire"), 0);
  assert.equal(soundLevel(s, "underline"), 0.5);
  assert.equal(soundLevel(s, "highlight"), 0.4);
  assert.equal(soundLevel({ ...s, toolSound: false }, "highlight"), 0);
  for (const channel of SOUND_CHANNELS) {
    assert.equal(soundLevel({ ...s, audioEnabled: false }, channel), 0);
    assert.equal(soundLevel({ ...s, volume: 0 }, channel), 0);
  }
  const saved = sanitize(JSON.parse(JSON.stringify(s)));
  saved.mix.flip.muted = false;
  assert.equal(soundLevel(saved, "flip"), 0.15);
});

test("legacy settings and malformed levels are safe", () => {
  assert.equal(soundLevel(sanitize({ sound: false }), "pen"), 0);
  const s = sanitize({ sound: false, toolSound: true, volume: 3, mix: {
    pen: { level: -1 }, pencil: { level: NaN },
  } });
  assert.equal(soundLevel(s, "open"), 0);
  assert.equal(soundLevel(s, "pen"), 0);
  assert.equal(soundLevel(s, "pencil"), 1);
});

test("book map preserves facing pages and covers every sheet once, including partial spreads", () => {
  for (const count of [1, 2, 15, 16, 17, 32, 99, 10000]) {
    const seen = [];
    for (let page = 1; page <= count;) {
      const { first, last, spreads } = mapBlock(page, count);
      assert.equal(first, page);
      assert.ok(spreads.length <= 8);
      assert.equal(mapBlock(last, count).first, first);
      for (const pair of spreads) {
        if (pair.length === 2) assert.equal(pair[0] % 2, 0);
        else assert.ok(pair[0] === 1 || pair[0] === count);
        seen.push(...pair);
      }
      page = last + 1;
    }
    assert.deepEqual(seen, Array.from({ length: count }, (_, i) => i + 1));
  }
});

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
const copy = await backup(book, hash, 12, marks);

test("round-trip every mark type, reimport after rename and preserve conflicts", async () => {
  const raw = JSON.stringify(copy);
  assert.deepEqual(await restore(raw, book, hash, []), { additions: copy.annotations, page: 12, conflicts: 0 });
  const other = { ...book, id: crypto.randomUUID(), title: "Renamed" };
  const { additions } = await restore(raw, other, hash, []);
  assert.equal(additions[0].id, marks[0].id);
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

test("a second device cannot erase a concurrent edit or overwrite it on retry", () => {
  const base = copy.annotations[1];
  const a = { ...base, updatedAt: "2030-01-01T00:00:01Z", data: { ...base.data, text: "A" } };
  const b = { ...a, data: { ...base.data, text: "B" } };
  const remove = { ...base, deletedAt: "2030-01-01T00:00:02Z", updatedAt: "2030-01-01T00:00:02Z" };
  assert.equal(resolveWrite(base, a, [base.updatedAt]), "write");
  assert.equal(resolveWrite(a, b, [base.updatedAt]), "copy");
  assert.equal(resolveWrite(a, remove, [base.updatedAt]), "rejected");
  assert.equal(resolveWrite(remove, b, [base.updatedAt]), "draft");
  assert.equal(resolveWrite(a, a, [base.updatedAt]), "skip");
  assert.equal(resolveWrite(a, remove, [a.updatedAt]), "write");
});

test("checksum catches valid-looking edits, legacy files still load, tombstones never delete on import", async () => {
  await assert.rejects(restore(JSON.stringify({ ...copy, page: 11 }), book, hash, []));
  const legacy = { format: "bookworm", version: 1, title: book.title, bookId: book.id,
    pageCount: 20, page: 12, sha256: hash, annotations: marks };
  assert.deepEqual((await restore(JSON.stringify(legacy), book, hash, [])).additions, copy.annotations);
  const deleted = { ...marks[0], deletedAt: new Date().toISOString() };
  const raw = JSON.stringify(await backup(book, hash, 2, [deleted]));
  assert.deepEqual(await restore(raw, book, hash, marks), { additions: [], page: 2, conflicts: 1 });
  assert.equal((await restore(raw, book, hash, [])).additions[0].deletedAt, deleted.deletedAt);
  for (const invalid of [[marks[0], marks[0]], [{ ...marks[1], data: { x: 9, y: 1, text: "x" } }]]) {
    await assert.rejects(restore(JSON.stringify(await backup(book, hash, 1, invalid)), book, hash, []));
  }
});

test("reverse selections preserve surrounding text", () => {
  assert.deepEqual(textAnchor("before a b after".split(" ").map(t => ({ t })), 2, 1),
    { prefix: "before", quote: "a b", suffix: "after" });
});

test("editor retains opening revision despite a remote snapshot and equal device clocks", () => {
  const opened = copy.annotations[1];
  const remote = revise(opened, { ...opened, data: { ...opened.data, text: "remote" } });
  const mine = { ...revise(opened, opened), updatedAt: remote.updatedAt };
  assert.notEqual(versionOf(remote), versionOf(mine));
  assert.equal(resolveWrite(remote, mine, [versionOf(opened)]), "copy");
  assert.equal(resolveWrite(remote, revise(opened, null), [versionOf(opened)]), "rejected");
  const removed = revise(remote, null);
  assert.equal(resolveWrite(removed, mine, [versionOf(opened)]), "draft");
  assert.equal(resolveWrite(removed, mine, [versionOf(removed)]), "draft");
  assert.equal(resolveWrite(removed, mine, [versionOf(removed)], true), "write");
  assert.equal(resolveWrite(removed, mine, [versionOf(opened)], true), "rejected");
});

test("a rejected queued deletion schedules reconciliation after overlay removal", async () => {
  const { queue } = setup(async () => "rejected");
  const results = [];
  queue.onSettled = (edit, result) => results.push([queue.pending.has(edit.key), result]);
  queue.add({ key: marks[1].id, value: revise(marks[1], null), bases: [marks[1].createdAt] });
  await tick();
  assert.deepEqual(results, [[false, "rejected"]]);
});
