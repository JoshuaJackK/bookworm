import type { Settings } from "./settings";

export type ScanOptions = Pick<Settings, "scanContrast" | "scanColors" | "scanBackground">;

// Estimate the paper from bright pixels, ignoring the white margins added when fitting a page.
export function adjustScan(data: Uint8ClampedArray, width: number, options: ScanOptions, paper: string) {
  const histogram = new Uint32Array(256);
  let count = 0;
  const cols = Math.ceil(width / 16);
  const rows = Math.ceil(data.length / (4 * width * 16));
  const tiles = new Uint16Array(cols * rows);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i+1], b = data[i+2];
    const gray = (r * 77 + g * 150 + b * 29) >> 8;
    const chroma = Math.max(r,g,b) - Math.min(r,g,b);
    if (chroma > 42 && options.scanColors) {
      const p = i / 4;
      tiles[Math.floor(p / (width * 16)) * cols + Math.floor(p % width / 16)]++;
    } else if (gray >= 150 && gray < 254 && chroma <= 42) {
      histogram[gray]++;
      count++;
    }
  }
  let white = 255;
  if (count > data.length / 80) {
    let remaining = count * .15;
    while (white > 185 && remaining > 0) remaining -= histogram[--white];
  }
  const bg = parseInt((options.scanBackground || paper).slice(1), 16);
  const red = bg >> 16, green = (bg >> 8) & 255, blue = bg & 255;
  const ink = red * .299 + green * .587 + blue * .114 < 128 ? 243 : 12;
  const tone = new Float32Array(256);
  for (let gray = 0; gray < 256; gray++) {
    tone[gray] = Math.min(1, Math.max(0, 1 - (1 - gray / white) * options.scanContrast));
  }
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i+1], b = data[i+2];
    const value = tone[(r * 77 + g * 150 + b * 29) >> 8];
    let keep = 0;
    if (options.scanColors) {
      // Protect neutral details within colorful photographs as well as saturated strokes.
      const p = i / 4;
      const tx = Math.max(0, (p % width) / 16 - .5), ty = Math.max(0, Math.floor(p / width) / 16 - .5);
      const x = Math.floor(tx), y = Math.floor(ty);
      const x2 = Math.min(cols - 1, x + 1), y2 = Math.min(rows - 1, y + 1);
      const top = tiles[y * cols + x] * (1 - tx + x) + tiles[y * cols + x2] * (tx - x);
      const bottom = tiles[y2 * cols + x] * (1 - tx + x) + tiles[y2 * cols + x2] * (tx - x);
      const colored = top + (bottom - top) * (ty - y);
      const chroma = Math.max(r,g,b) - Math.min(r,g,b);
      keep = Math.min(1, Math.max(0, (chroma - 28) / 20, (colored - 20) / 60));
      if (keep === 1) continue;
    }
    const base = ink * (1 - value);
    data[i] = keep * r + (1 - keep) * (base + red * value);
    data[i+1] = keep * g + (1 - keep) * (base + green * value);
    data[i+2] = keep * b + (1 - keep) * (base + blue * value);
  }
}

export function scanCanvas(raw: HTMLCanvasElement, options: ScanOptions, paper: string) {
  const canvas = document.createElement("canvas");
  canvas.width = raw.width;
  canvas.height = raw.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(raw, 0, 0);
  const pixels = ctx.getImageData(0, 0, raw.width, raw.height);
  adjustScan(pixels.data, raw.width, options, paper);
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}
