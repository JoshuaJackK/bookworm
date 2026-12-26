import { cpSync } from "node:fs";
for (const dir of ["cmaps", "standard_fonts", "wasm", "LICENSE"])
  cpSync("node_modules/pdfjs-dist/" + dir, "public/pdfjs/" + dir, { recursive: true });
cpSync("node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs", "public/pdfjs/pdf.worker.min.mjs");
