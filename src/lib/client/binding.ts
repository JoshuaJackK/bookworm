import { cloth, hashString, makeCanvas, ornament, rng, wrapText } from "./textures";

let linen: HTMLImageElement | undefined;
let loading: Promise<void> | undefined;

export function loadLinen() {
  if (!loading) {
    const image = new Image();
    image.src = (process.env.NEXT_PUBLIC_BOOKWORM_PATH || "") + "/binding.webp";
    loading = image.decode().then(() => { linen = image; }).catch(() => {});
  }
  return loading;
}

// Keep the foil separate from the dyed yarn when changing the binding colour.
const clothByColor = new Map<string, HTMLCanvasElement>();
function bindingCloth(color: string) {
  if (!linen) return;
  const found = clothByColor.get(color);
  if (found) return found;
  const c = makeCanvas(768, 1088);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(linen, 0, 0, c.width, c.height);
  const pixels = ctx.getImageData(0, 0, c.width, c.height);
  const p = pixels.data;
  const tint = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  for (let i = 0; i < p.length; i += 4) {
    const weight = Math.max(0, Math.min(1, (p[i] - p[i + 1] + 3) / 46));
    const yarn = (p[i + 1] - p[i] * 0.53) / 35;
    for (let j = 0; j < 3; j++)
      p[i + j] = p[i + j] * weight * 1.16 + (1 - weight) * (tint[j] * yarn + (yarn - .95) * 47);
  }
  ctx.putImageData(pixels, 0, 0);
  if (clothByColor.size >= 5) clothByColor.delete(clothByColor.keys().next().value!);
  clothByColor.set(color, c);
  return c;
}

export function giltCover(title: string, author: string, color: string) {
  const base = bindingCloth(color);
  if (!base) return;
  const c = makeCanvas(base.width, base.height);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(base, 0, 0);
  const gold = ctx.createLinearGradient(0, 0, c.width, 100);
  gold.addColorStop(0, "#c48837");
  gold.addColorStop(.28, "#ffebaa");
  gold.addColorStop(.68, "#e7af55");
  gold.addColorStop(1, "#ffe4a1");
  ctx.fillStyle = gold;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowOffsetY = 2;
  ctx.shadowColor = "#100901";
  const display = title.toLocaleUpperCase();
  let size = 80, lines: string[];
  do {
    size -= 2;
    ctx.font = "700 " + size + "px 'Old Standard TT', serif";
    ctx.letterSpacing = size * 0.045 + "px";
    lines = wrapText(ctx, display, 564, 5);
  } while (size > 32 && (lines.length * size > 196 || lines.some(l => ctx.measureText(l).width > 564)));
  const middle = author ? 365 : 395;
  lines.forEach((l, i) => ctx.fillText(l, 393, middle + (i - (lines.length - 1) / 2) * size * 1.12, 564));
  if (author) {
    ctx.font = "italic 38px 'Old Standard TT', serif";
    ctx.letterSpacing = "0.5px";
    ctx.fillText(author, 393, Math.max(457, middle + lines.length * size * .56 + 35), 478);
  }
  return c;
}

export function backCover(color: string) {
  const base = bindingCloth(color);
  const c = makeCanvas(768, 1088);
  const ctx = c.getContext("2d")!;
  // The hinge is on the right when looking at the back of the book.
  ctx.translate(c.width, 0);
  ctx.scale(-1, 1);
  if (base) ctx.drawImage(base, 0, 0);
  else cloth(ctx, c.width, c.height, color, 5);
  ornament(ctx, 394, 370, 70, "#dfad62");
  return c;
}

// Mount the entire publisher's image on cloth, including unusually wide jackets.
export function jacket(image: HTMLCanvasElement, color: string) {
  const c = makeCanvas(768, 1088);
  const ctx = c.getContext("2d")!;
  cloth(ctx, c.width, c.height, color, hashString(color));
  const scale = Math.min(680 / image.width, 1018 / image.height);
  const w = image.width * scale, h = image.height * scale;
  const x = 397 - w / 2, y = 544 - h / 2;
  const foil = ctx.createLinearGradient(0, 0, 768, 480);
  foil.addColorStop(0, "#aa7333");
  foil.addColorStop(.32, "#ffe3a1");
  foil.addColorStop(.62, "#b48648");
  foil.addColorStop(1, "#f2cf87");
  ctx.strokeStyle = foil;
  ctx.lineWidth = 2;
  ctx.strokeRect(45, 22, 704, 1044);
  ctx.lineWidth = 3;
  ctx.strokeRect(x - 5, y - 5, w + 10, h + 10);
  ctx.drawImage(image, x, y, w, h);
  ctx.strokeStyle = "#1e0c0680";
  ctx.strokeRect(x, y, w, h);
  if (y > 62) {
    for (const cy of [(y + 18) / 2, 1088 - (y + 18) / 2]) {
      ctx.save();
      ctx.translate(397, cy);
      ctx.fillStyle = foil;
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-6, -6, 12, 12);
      ctx.restore();
    }
  }
  const hinge = ctx.createLinearGradient(0, 0, 55, 0);
  hinge.addColorStop(0, "#ffffdd38");
  hinge.addColorStop(.45, "#13070094");
  hinge.addColorStop(.7, "#ffffff24");
  hinge.addColorStop(1, "#fff0");
  ctx.fillStyle = hinge;
  ctx.fillRect(0, 0, 55, c.height);
  return c;
}

export function librarySpine(title: string, author: string, color: string, w: number, h = 1088) {
  const base = bindingCloth(color);
  const c = makeCanvas(w, h);
  const ctx = c.getContext("2d")!;
  const seed = hashString(title);
  const random = rng(seed);
  if (base) {
    // Sample a plain patch of the same linen as the board, between the moon and the forest.
    for (let y = 0; y < h; y += 180)
      ctx.drawImage(base, 196, 209, w, 180, 0, y, w, 180);
  } else cloth(ctx, w, h, color, seed);

  const glint = ctx.createLinearGradient(0, 0, w, 0);
  glint.addColorStop(0, "#805239");
  glint.addColorStop(.24, "#ffe8a9");
  glint.addColorStop(.75, "#e7a54c");
  glint.addColorStop(1, "#694318");
  ctx.fillStyle = glint;
  ctx.shadowColor = "#0e0805";
  ctx.shadowOffsetY = 2;
  for (const end of [0, 1]) {
    ctx.save();
    if (end) { ctx.translate(0, h); ctx.scale(1, -1); }
    for (const y of [32, 40, 86, 94]) ctx.fillRect(0, y, w, y === 40 ? 6 : 2.5);
    if (seed % 3 !== 0) {
      for (let x = w / 2 - 18 * 8; x < w; x += 18) {
        ctx.beginPath();
        ctx.ellipse(x, 65, 6, 3.8, Math.PI / 4, 0, 7);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  ctx.save();
  ctx.translate(w / 2, h * .405);
  ctx.rotate(Math.PI / 2);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const letters = ctx.createLinearGradient(-290, 0, 290, 0);
  letters.addColorStop(0, "#efb75f");
  letters.addColorStop(.38, "#ffebaa");
  letters.addColorStop(.7, "#f1b559");
  letters.addColorStop(1, "#ffe6a5");
  ctx.fillStyle = letters;
  const size = Math.min(59, w * .435);
  ctx.font = "700 " + size + "px 'Old Standard TT', serif";
  const label = wrapText(ctx, title, 792, 1)[0] ?? "";
  ctx.fillText(label, 0, author && w > 125 ? -18 : 2, 604);
  if (author && w > 125) {
    ctx.font = "italic 33px 'Old Standard TT', serif";
    ctx.fillText(author, 0, 29, 590);
  }
  ctx.restore();
  ctx.fillRect(0, h * .74, w, 2);
  ctx.fillRect(0, h * .746, w, 5);
  ornament(ctx, w / 2, h * .834, Math.min(64, w * .32), "#efbe70");

  // Broken foil and worn edges pick up the grazing light.
  ctx.shadowColor = "transparent";
  for (let i = 0; i < w * 9; i++) {
    ctx.fillStyle = random() < .55 ? "#10050057" : "#ffdda044";
    const x = random() * w, y = i < w ? random() * 12 + (i % 2 ? h - 12 : 0) : random() * h;
    ctx.fillRect(x, y, 1 + random() * 4, 1 + random() * 2);
  }
  const edge = ctx.createLinearGradient(0, 0, w, 0);
  edge.addColorStop(0, "#0a0301c7");
  edge.addColorStop(.14, "#1a060030");
  edge.addColorStop(.29, "#fff1ab09");
  edge.addColorStop(.6, "#2a130525");
  edge.addColorStop(.92, "#190b0370");
  edge.addColorStop(1, "#090300de");
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, w, h);
  const wear = ctx.createLinearGradient(0, 0, 0, h);
  wear.addColorStop(0, "#ffe6ae40");
  wear.addColorStop(.007, "#11030052");
  wear.addColorStop(.04, "#0000");
  wear.addColorStop(.9, "#0000");
  wear.addColorStop(1, "#0a0201ae");
  ctx.fillStyle = wear;
  ctx.fillRect(0, 0, w, h);
  return c;
}
