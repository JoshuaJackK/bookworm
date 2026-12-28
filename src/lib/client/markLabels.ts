import type { Annotation } from "../types";
import type { Rect, Word } from "./pdf";

export const KIND: Record<Annotation["type"], string> = {
  highlight: "Выделение",
  underline: "Подчёркивание",
  pen: "Рисунок пером",
  pencil: "Карандаш",
  note: "Заметка",
  bookmark: "Закладка",
};

type Mark = Pick<Annotation, "type" | "data">;

export function markBounds({ data }: Mark): Rect | undefined {
  let left = 1, top = 1, right = 0, bottom = 0;
  function include(x: number, y: number) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  for (const [x, y] of data.points ?? []) include(x, y);
  for (const [x, y, w, h] of data.rects ?? []) {
    include(x, y);
    include(x + w, y + h);
  }
  if (right >= left && bottom >= top) return [left, top, right - left, bottom - top];
}

// Older annotations and strokes started in the margin may only have geometry.
export function markQuote(mark: Mark, words: Word[]) {
  const { data, type } = mark;
  if (data.quote?.trim()) return data.quote.trim();
  if (data.wordRange) {
    const [from, to] = data.wordRange;
    if (words[from] && words[to] && from <= to)
      return words.slice(from, to + 1).map(w => w.t).join(" ");
  }
  if (!words.length || type === "note" || type === "bookmark") return "";
  const bounds = markBounds(mark);
  if (!bounds) return "";
  const selected = new Set<Word>();
  for (const [x, y, width, height] of data.rects?.length ? data.rects : [bounds]) {
    const under = type !== "highlight";
    const target = type === "underline" ? y + height + .0014 : y + height / 2;
    let best = Infinity;
    let line: number | undefined;
    const candidates: Word[] = [];
    for (const word of words) {
      const overlap = Math.min(x + width, word.x + word.w) - Math.max(x, word.x);
      if (overlap <= 0 || overlap < word.w * .2) continue;
      // For drawings and multi-line scribbles show the actual image instead of guessing.
      if (data.points && (height > word.h || width < height * 2)) continue;
      const distance = Math.abs(target - word.y - word.h * (under ? 1 : .5)) / word.h;
      if (distance > (under ? .55 : .65)) continue;
      candidates.push(word);
      if (distance < best) { best = distance; line = word.line; }
    }
    for (const word of candidates) if (word.line === line) selected.add(word);
  }
  return words.filter(w => selected.has(w)).map(w => w.t).join(" ");
}
