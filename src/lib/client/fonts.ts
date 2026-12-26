/** Canvas-текстуры рисуются сразу, поэтому шрифты нужно загрузить заранее. */
export function ensureFonts() {
  const sample = "Абвгд Abcde 123";
  const faces = [
    "400 20px 'Old Standard TT'",
    "700 20px 'Old Standard TT'",
    "italic 400 20px 'Old Standard TT'",
    "400 20px 'PT Serif'",
    "700 20px 'PT Serif'",
  ];
  return Promise.race([
    Promise.all(faces.map((f) => document.fonts.load(f, sample))).catch(() => []),
    new Promise((r) => setTimeout(r, 2500)),
  ]);
}
