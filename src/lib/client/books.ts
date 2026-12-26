import { openPdf, readOutline } from "./pdf";
import { translate as tr } from "./i18n";
import { paginate, type Block } from "./flow";

function invalid(): never {
  throw new Error(tr("Не удалось прочитать содержимое книги."));
}

function decode(bytes: Uint8Array) {
  if (bytes[0] === 255 && bytes[1] === 254) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 254 && bytes[1] === 255) return new TextDecoder("utf-16be").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1251").decode(bytes); }
}

function xml(text: string) {
  const doc = new DOMParser().parseFromString(text.replace(/&nbsp;/g, " "), "application/xml");
  if (doc.querySelector("parsererror")) invalid();
  return doc;
}

const elements = (root: Document | Element, tag: string) =>
  Array.from(root.getElementsByTagNameNS("*", tag));
const value = (root: Document | Element, tag: string) =>
  elements(root, tag)[0]?.textContent?.trim() ?? "";
const imageName = /\.(png|jpe?g|webp|gif|avif|bmp)$/i;
const blob = (data: Uint8Array) => new Blob([data.slice().buffer]);

// Only extract text and embedded illustrations. Never mount book markup in the app.
function content(root: Element, picture: (src: string) => Blob | undefined, blocks: Block[]) {
  let buffer = "";
  function flush(heading: boolean) {
    const text = buffer.trim();
    if (text) blocks.push({ text, heading });
    buffer = "";
  }
  function walk(el: Element, heading = false) {
    const tag = el.localName.toLowerCase();
    if (/^(script|style|head|binary|iframe|object|noscript)$/.test(tag)) return;
    const separate = /^(p|div|section|article|br|li|tr|title|subtitle|h[1-6]|v|blockquote|pre|figcaption|empty-line)$/.test(tag);
    if (separate) flush(heading);
    heading ||= /^(title|subtitle|h[1-6])$/.test(tag);
    if (tag === "image" || tag === "img") {
      const src = el.getAttribute("src") || el.getAttributeNS("http://www.w3.org/1999/xlink", "href") || el.getAttribute("href");
      const image = src && picture(src);
      if (image) { flush(heading); blocks.push({ image }); }
      else buffer += el.getAttribute("alt") ?? "";
      return;
    }
    if (tag === "td" || tag === "th") buffer += " ";
    for (const node of el.childNodes) {
      if (node instanceof Element) walk(node, heading);
      else if (node.nodeType === 3 || node.nodeType === 4) buffer += node.textContent;
    }
    if (separate) flush(heading);
  }
  walk(root);
  flush(false);
}

function fb2(text: string, blocks: Block[]) {
  const doc = xml(text);
  const info = elements(doc, "title-info")[0] ?? doc.documentElement;
  const author = elements(info, "author").map(a =>
    ["first-name", "middle-name", "last-name"].map(k => value(a, k)).filter(Boolean).join(" ") || value(a, "nickname")
  ).join(", ");
  const pictures = new Map(elements(doc, "binary").map(el => ["#" + el.getAttribute("id"), el]));
  const picture = (src: string) => {
    const data = pictures.get(src)?.textContent;
    if (data) return blob(Uint8Array.from(atob(data), c => c.charCodeAt(0)));
  };
  for (const el of [...elements(info, "coverpage"), ...elements(doc, "body")]) {
    blocks.push({ break: true });
    content(el, picture, blocks);
  }
  return { title: value(info, "book-title"), author };
}

function relative(path: string, href: string) {
  const url = new URL(href, new URL(path, "https://book.invalid/"));
  return decodeURIComponent(url.pathname.slice(1));
}

async function archive(bytes: Uint8Array, blocks: Block[], expected?: string) {
  const { unzipSync } = await import("fflate");
  let size = 0, count = 0;
  const files = unzipSync(bytes, { filter(entry) {
    if (++count > 12000 || (size += entry.originalSize) > 384 * 1024 * 1024)
      throw new Error(tr("Слишком большой объём данных в архиве."));
    return !entry.name.endsWith("/") && !entry.name.startsWith("__MACOSX/");
  } });
  const container = files["META-INF/container.xml"];
  if (!container) {
    if (expected === "epub") invalid();
    const names = Object.keys(files).filter(name => imageName.test(name))
      .sort(new Intl.Collator("en", { numeric: true }).compare);
    for (const name of names) blocks.push({ image: blob(files[name]) });
    return { title: "", author: "" };
  }
  if (expected === "cbz") invalid();
  const path = elements(xml(decode(container)), "rootfile")[0]?.getAttribute("full-path");
  if (!path || !files[path]) invalid();
  const pkg = xml(decode(files[path]));
  const manifest = new Map(elements(pkg, "item").map(el =>
    [el.getAttribute("id"), relative(path, el.getAttribute("href") ?? "")]));
  const coverId = elements(pkg, "meta").find(el => el.getAttribute("name") === "cover")?.getAttribute("content");
  const coverItem = elements(pkg, "item").find(el => el.getAttribute("properties")?.split(/\s+/).includes("cover-image"));
  const coverPath = manifest.get(coverItem?.getAttribute("id") || coverId || "");
  const cover = coverPath && files[coverPath] ? blob(files[coverPath]) : undefined;
  for (const item of elements(pkg, "itemref")) {
    const file = manifest.get(item.getAttribute("idref"));
    if (!file || !files[file]) invalid();
    blocks.push({ break: true });
    if (imageName.test(file)) {
      blocks.push({ image: blob(files[file]) });
      continue;
    }
    const chapter = xml(decode(files[file]));
    const body = elements(chapter, "body")[0] ?? chapter.documentElement;
    content(body, src => {
      const data = files[relative(file, src)];
      return data ? blob(data) : undefined;
    }, blocks);
  }
  return { cover, title: value(pkg, "title"), author: value(pkg, "creator") };
}

// Storage retains original bytes, including for libraries created before multi-format support.
export async function openBook(bytes: Uint8Array, expected?: string) {
  const head = new TextDecoder().decode(bytes.subarray(0, 1024));
  if (expected === "pdf" || (!expected && head.includes("%PDF-") && !head.startsWith("PK"))) {
    const pdf = await openPdf(bytes);
    const info = ((await pdf.getMetadata().catch(() => null))?.info ?? {}) as { Title?: string; Author?: string };
    return { pdf, title: info.Title?.trim(), author: info.Author, numPages: pdf.numPages };
  }
  const blocks: Block[] = [];
  let meta: { title: string; author: string; cover?: Blob } = { title: "", author: "" };
  if (head.startsWith("PK\u0003\u0004") || expected === "epub" || expected === "cbz") {
    meta = await archive(bytes, blocks, expected);
  } else {
    const text = decode(bytes);
    if (/<(?:\w+:)?FictionBook[\s>]/i.test(text)) meta = fb2(text, blocks);
    else {
      if (expected === "fb2" || text.includes("\0")) invalid();
      for (const line of text.split(/\r\n?|\n/)) if (line.trim()) blocks.push({ text: line });
    }
  }
  const flow = await paginate(blocks);
  const first = blocks.find(b => !("break" in b));
  const cover = meta.cover ?? (first && "image" in first ? first.image : undefined);
  return { flow, ...meta, cover, numPages: flow.numPages };
}

export type BookDocument = Awaited<ReturnType<typeof openBook>>;
export const bookOutline = async (book: BookDocument) => book.pdf ? readOutline(book.pdf) : book.flow.outline;
