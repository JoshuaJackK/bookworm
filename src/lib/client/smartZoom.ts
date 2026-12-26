import type { Word } from "./pdf";

const N = 200;
type Region = { x: number; y: number; width: number; height?: number };

// A small luminance mask keeps the analysis independent of PDF and screen resolution.
export function pageMask(page: HTMLCanvasElement) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = N;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(page, 0, 0, N, N);
  const pixels = ctx.getImageData(0, 0, N, N).data;
  return Uint8Array.from({ length: N * N }, (_, i) =>
    Number(pixels[i * 4] + pixels[i * 4 + 1] + pixels[i * 4 + 2] < 660));
}

function extent(profile: number[], at: number, gap: number) {
  let start = at, end = at;
  for (let i = at; i >= 0 && start - i <= gap; i--) if (profile[i]) start = i;
  for (let i = at; i < N && i - end <= gap; i++) if (profile[i]) end = i;
  return [start / N, (end + 1) / N];
}

export function regionAt(words: Word[], mask: Uint8Array | undefined, x: number, y: number): Region {
  const nearby = words.filter(w => Math.abs(w.y + w.h / 2 - y) < 0.17);
  const overText = nearby.some(w => x >= w.x - .012 && x <= w.x + w.w + .012 &&
    y >= w.y - .008 && y <= w.y + w.h + .008);
  const ix = Math.min(N - 1, Math.floor(x * N)), iy = Math.min(N - 1, Math.floor(y * N));
  if (mask && !overText) {
    // Bound a figure by horizontal whitespace, then trim empty side margins.
    const rows = Array(N).fill(0), columns = Array(N).fill(0);
    for (let j = 0; j < N; j++) {
      for (let i = Math.max(0, ix - 18); i <= Math.min(N - 1, ix + 18); i++)
        rows[j] += mask[j * N + i];
    }
    const [top, bottom] = extent(rows, iy, 3);
    for (let j = Math.round(top * N); j < Math.round(bottom * N); j++)
      for (let i = 0; i < N; i++) columns[i] += mask[j * N + i];
    const [left, right] = extent(columns, ix, 4);
    if (bottom - top > .07 && bottom - top < .68 && right - left > .09)
      return { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top };
  }
  const density = Array(N).fill(0);
  if (nearby.length >= 8) {
    for (const w of nearby)
      for (let i = Math.max(0, Math.floor(w.x * N)); i < Math.min(N, (w.x + w.w) * N); i++) density[i]++;
  } else if (mask) {
    for (let j = Math.max(0, iy - 34); j < Math.min(N, iy + 34); j++)
      for (let i = 0; i < N; i++) density[i] += mask[j * N + i];
  }
  // Ignore isolated ink crossing a gutter (for example a heading).
  const threshold = Math.max(1, Math.max(...density) * .14);
  const occupied = density.map(v => v >= threshold ? 1 : 0);
  const [left, right] = extent(occupied, ix, 4);
  if (right - left >= .15) return { x: (left + right) / 2, y, width: right - left };
  return { x, y, width: .55, height: .48 };
}
