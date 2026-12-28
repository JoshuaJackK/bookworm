import test from "node:test";
import assert from "node:assert/strict";
import { wordAt, paragraphs, quoteForRange, rectsForRange, selectionData } from "../src/lib/client/pdf.ts";
import { inkAt, inkDistance, alignInk, strokeData } from "../src/lib/client/inkBounds.ts";
import { markBounds, markQuote } from "../src/lib/client/markLabels.ts";

test("show the marked title for old strokes without including the neighbouring lines", () => {
  const page = [
    { t: "Заголовок", x: .1, y: .175, w: .2, h: .02, line: 0 },
    { t: "Задача", x: .1, y: .2, w: .09, h: .02, line: 1 },
    { t: "№", x: .2, y: .2, w: .02, h: .02, line: 1 },
    { t: "7", x: .23, y: .2, w: .01, h: .02, line: 1 },
    { t: "Ответ", x: .25, y: .2, w: .08, h: .02, line: 1 },
    { t: "Условие", x: .1, y: .224, w: .18, h: .02, line: 2 },
  ];
  for (const mark of [
    {type: "highlight", data: {points: [[.24,.21],[.08,.212]]}},
    {type: "highlight", data: {rects: [[.1,.2,.14,.02]]}},
    {type: "highlight", data: {wordRange: [1,3]}},
    {type: "underline", data: strokeData("underline", [[.1,.225],[.24,.225]], .004)},
    {type: "pencil", data: {points: [[.1,.222],[.24,.223]]}},
  ]) assert.equal(markQuote(mark, page), "Задача № 7");
  const drawing = {type: "pen", data: {points: [[.25,.25],[.125,.125]]}};
  assert.equal(markQuote(drawing, page), "");
  assert.deepEqual(markBounds(drawing), [.125,.125,.125,.125]);
  assert.equal(markQuote({type: "highlight", data: {quote: "Сохранено", wordRange: [1,3]}}, page), "Сохранено");
});

const words = [
  { t: "я", x: 0.15, y: 0.2, w: 0.015, h: 0.02, line: 0 },
  { t: "читаю", x: 0.17, y: 0.2, w: 0.09, h: 0.02, line: 0 },
  { t: "я", x: 0.15, y: 0.222, w: 0.015, h: 0.02, line: 1 },
];

test("точное попадание приоритетнее соседнего слова и строки", () => {
  for (const zoom of [1, 2, 4]) {
    const hit = (x, y) => wordAt(words, x, y, 0.008 / zoom, 0.006 / zoom);
    assert.equal(hit(0.164, 0.21), 0);
    assert.equal(hit(0.171, 0.21), 1);
    assert.equal(hit(0.164, 0.2222), 2);
    assert.equal(hit(0.16, 0.275), null);
  }
});

test("пробел и широкие поля при увеличении не захватывают соседнее слово", () => {
  assert.equal(wordAt(words, 0.1675, 0.21, 0.001, 0.001), null);
  assert.equal(wordAt(words, 0.28, 0.21, 0.002, 0.002), null);
});

test("обратное выделение, несколько строк и повторяющиеся слова", () => {
  assert.deepEqual(selectionData(words, 2, 0), selectionData(words, 0, 2));
  assert.deepEqual(selectionData(words, 2, 0).wordRange, [0, 2]);
  assert.equal(quoteForRange(words, 2, 0), "я читаю я");
  assert.equal(rectsForRange(words, 2, 0).length, 2);
  assert.deepEqual(paragraphs(words).flatMap(p => p.spans.map(s => [s.index, p.text.slice(s.start, s.end)])), [[0,"я"],[1,"читаю"],[2,"я"]]);
});

test("shared strokes and hit testing respect the page, mark order and annotation type", () => {
  const points = [[.6, .2], [.1, .2]];
  const line = {page: 2, type: "underline", data: strokeData("underline", points, .004)};
  const pen = {page: 2, type: "pen", data: strokeData("pen", points, .004)};
  const note = {page: 2, type: "note", data: { x: .3, y: .2 }};
  const list = [line, pen, note, {...note, page: 3}, {...pen, type: "bookmark"}];
  assert.equal(inkAt(list, 2, .3, .2, 1.4, .01), note);
  assert.equal(inkAt(list, 2, .5, .2, 1.4, .01), pen);
  assert.equal(inkAt([line], 2, .5, .2, 1.4, .01), line);
  assert.equal(inkAt(list, 1, .3, .2, 1.4, .01), undefined);
});

test("пробелы на оттиске уточняют ширину слова", () => {
  const data = new Uint8Array(1000 * 1000 * 4).fill(255);
  for(let y=204; y<218; y++) {
    for(const [l,r] of [[150,168],[174,260]]) data.fill(0,4*(1000*y+l),4*(1000*y+r));
  }
  const row = structuredClone(words.slice(0,2));
  alignInk(row, {width:1000,height:1000,getContext:()=>({getImageData:()=>({data})})});
  assert.equal(wordAt(row,0.167,0.21,0.0005,0.0005),0);
  assert.equal(wordAt(row,0.171,0.21,0.0005,0.0005),null);
});

test("ластик попадает между точками пера и различает подчёркивание и текст", () => {
  const data = { points:[[0.1,0.2],[0.6,0.2]], width:0.004 };
  assert.equal(inkDistance({type:"pen",data},0.35,0.2,1.4),0);
  const line = {type:"underline",data:{rects:[[0.1,0.2,0.5,0.02]]}};
  assert.ok(inkDistance(line,0.3,0.21,1.4)>0.01);
  assert.equal(inkDistance(line,0.3,0.2214,1.4),0);
});
