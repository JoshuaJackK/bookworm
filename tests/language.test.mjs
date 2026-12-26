import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import english from "../src/lib/client/english.json" with { type: "json" };

test("English messages preserve all placeholders and contain no untranslated text", () => {
  const slots = s => (s.match(/\{\d+\}/g) ?? []).sort();
  for (const [ru, en] of Object.entries(english)) {
    assert.ok(en.trim() && !/[а-яё]/i.test(en), ru);
    assert.deepEqual(slots(ru), slots(en), ru);
  }
});

test("Every Russian UI string has an English translation", () => {
  for (const root of ["src", "site/app"]) {
    for (const filename of readdirSync(root, { recursive: true })) {
      if (!/\.tsx?$/.test(filename) || /(?:fonts|bookMaterials)\.ts$/.test(filename)) continue;
      const file = join(root, filename);
      const ast = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
      function visit(node) {
        if (ts.isStringLiteralLike(node) && node.text !== "Русский" && /[а-яё]/i.test(node.text)) {
          assert.ok(Object.hasOwn(english, node.text), file + " — " + node.text);
        }
        if (ts.isJsxText(node)) assert.doesNotMatch(node.text, /[а-яё]/i, file);
        ts.forEachChild(node, visit);
      }
      visit(ast);
    }
  }
});
