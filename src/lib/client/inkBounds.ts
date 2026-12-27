import type { Word } from "./pdf";
import type { Annotation, AnnotationData } from "../types";

export function inkAt(marks: Annotation[], page: number, x: number, y: number, aspect: number, tolerance: number) {
  let closest: Annotation | undefined;
  for (const a of marks) {
    if (a.page !== page || a.type === "bookmark") continue;
    const distance = inkDistance(a, x, y, aspect);
    if (distance <= tolerance) { tolerance = distance; closest = a; }
  }
  return closest;
}

export function strokeData(tool: string, points: [number, number][], width: number): AnnotationData {
  if (tool === "underline") {
    const a = points[0], b = points[points.length - 1];
    return { rects: [[Math.min(a[0], b[0]), a[1] - 0.0134, Math.abs(b[0] - a[0]), 0.012]] };
  }
  return { points, width: tool === "highlight" ? 0.028 : width };
}

/** Расстояние до фактического штриха, в долях ширины листа. */
export function inkDistance(a: Annotation, x: number, y: number, aspect: number) {
  const data = a.data;
  let best = Infinity;
  for (const [l, t, w, h] of data.rects ?? []) {
    const dx = Math.max(0, l - x, x - l - w);
    const dy = a.type === "underline"
      ? Math.abs(y - (t + h + 0.0014)) - 0.0011
      : Math.max(t - y, y - t - h);
    best = Math.min(best, Math.hypot(dx, Math.max(dy, 0) * aspect));
  }
  const pts = data.points;
  if (pts?.length) {
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[Math.max(0, i - 1)];
      const dx = pts[i][0] - ax, dy = (pts[i][1] - ay) * aspect;
      const px = x - ax, py = (y - ay) * aspect;
      const t = Math.min(1, Math.max(0, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.max(0, Math.hypot(px - t * dx, py - t * dy) - (data.width ?? 0.004) / 2));
    }
  }
  if (a.type === "note" && data.x != null && data.y != null) {
    const cx = Math.min(0.976, Math.max(0.024, data.x));
    const cy = Math.min(aspect - 0.024, Math.max(0.024, data.y * aspect));
    return Math.hypot(Math.max(0, Math.abs(x - cx) - 0.021), Math.max(0, Math.abs(y * aspect - cy) - 0.021));
  }
  return best;
}

/** Совмещаем пробелы текстового слоя с просветами в реальном оттиске PDF.
 * Если текст лежит поверх картинки или пробел сомнителен, сохраняем метрики PDF. */
export function alignInk(words: Word[], page: HTMLCanvasElement) {
  if (!words.length) return;
  const { width: W, height: H } = page;
  const pixels = page.getContext("2d")!.getImageData(0, 0, W, H).data;
  const occupied = new Uint8Array(W);
  for (let i = 0; i < words.length;) {
    const first = words[i];
    let end = i + 1;
    while (end < words.length && words[end].line === first.line) end++;
    const row = words.slice(i, end).sort((a, b) => a.x - b.x);
    i = end;
    const em = first.h * H;
    if (em < 6 || row.length < 2 || row.some(w => Math.abs(w.y - first.y) * H > em * 0.24)) continue;
    const top = Math.max(0, Math.floor(first.y * H + 0.08 * em));
    const bottom = Math.min(H, Math.ceil(first.y * H + 0.93 * em));
    const left = Math.max(0, Math.floor(row[0].x * W));
    const right = Math.min(W, Math.ceil((row.at(-1)!.x + row.at(-1)!.w) * W));
    if (bottom <= top || left >= right) continue;
    occupied.fill(0, left, right);
    for (let y = top; y < bottom; y++) {
      for (let x = left, p = 4 * (y * W + x); x < right; x++, p += 4) {
        if (pixels[p] + pixels[p + 1] + pixels[p + 2] < 642) occupied[x] = 1;
      }
    }
    const gaps: [number, number][] = [];
    for (let x = left; x < right;) {
      if (occupied[x]) { x++; continue; }
      const start = x++;
      while (x < right && !occupied[x]) x++;
      if (start > left && x < right && x - start > em * 0.12) gaps.push([start, x]);
    }
    let offset = 0;
    for (let j = 1; j < row.length; j++) {
      const a = row[j - 1], b = row[j];
      const space = (b.x - a.x - a.w) * W;
      if (space > em || space < -0.1 * em) { offset = 0; continue; }
      const mid = b.x * W - space / 2;
      let best = -Infinity, cut: [number, number] | undefined;
      for (const gap of gaps) {
        const [l, r] = gap;
        const delta = Math.abs((l + r) / 2 - mid - offset);
        if (delta > em * 0.65 || r - l > em || l < a.x * W + 0.1 * em || r > (b.x + b.w) * W - 0.1 * em) continue;
        const score = Math.min(r - l, space + em * 0.13) - delta * 0.39;
        if (score > best) { best = score; cut = gap; }
      }
      if (!cut || best < em * 0.09) { offset = 0; continue; }
      const [l, r] = cut;
      const inset = Math.min(0.055 * em, (r - l) / 4);
      offset = (l + r) / 2 - mid;
      a.w = (l + inset) / W - a.x;
      b.w += b.x - (r - inset) / W;
      b.x = (r - inset) / W;
    }
  }
}
