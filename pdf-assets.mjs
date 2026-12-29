import { cpSync } from "node:fs";
for (const dir of ["cmaps", "standard_fonts", "wasm", "LICENSE"])
  cpSync("node_modules/pdfjs-dist/" + dir, "public/pdfjs/" + dir, { recursive: true });
cpSync("node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs", "public/pdfjs/pdf.worker.min.mjs");

// Keep recognition local, including on installations under a Pages base path.
for (const name of ["worker.min.js", "worker.min.js.LICENSE.txt"])
  cpSync("node_modules/tesseract.js/dist/" + name, "public/ocr/" + name);
for (const variant of ["", "simd-", "relaxedsimd-"]) {
  const file = "tesseract-core-" + variant + "lstm.wasm.js";
  cpSync("node_modules/tesseract.js-core/" + file, "public/ocr/" + file);
}
cpSync("node_modules/tesseract.js-core/LICENSE", "public/ocr/LICENSE");
for (const lang of ["rus", "eng", "spa", "deu", "ita", "fra"])
  cpSync(`node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`,
    `public/ocr/${lang}.traineddata.gz`);
