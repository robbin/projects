import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { build, renderPage, validateData } from "../build.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

function loadLiveData() {
  return JSON.parse(readFileSync(join(ROOT, "projects.json"), "utf8"));
}

test("validates repository projects.json and renders both English and Chinese pages", () => {
  const doc = loadLiveData();
  assert.doesNotThrow(() => validateData(doc));

  const enHtml = renderPage(doc, "en");
  const zhHtml = renderPage(doc, "zh");

  assert.match(enHtml, /<html lang="en">/);
  assert.match(enHtml, /<link rel="canonical" href="https:\/\/projects\.fankai\.me\/">/);
  assert.match(enHtml, /<link rel="alternate" hreflang="zh-CN" href="https:\/\/projects\.fankai\.me\/zh-CN\/">/);
  assert.match(enHtml, /href="assets\/style\.css"/);
  assert.match(enHtml, /href="zh-CN\/" lang="zh-CN" data-lang-switch>中文<\/a>/);
  assert.match(enHtml, /https:\/\/github\.com\/robbin\/wanda\/blob\/main\/docs\/PHILOSOPHY\.md/);

  assert.match(zhHtml, /<html lang="zh-CN">/);
  assert.match(zhHtml, /<link rel="canonical" href="https:\/\/projects\.fankai\.me\/zh-CN\/">/);
  assert.match(zhHtml, /<link rel="alternate" hreflang="en" href="https:\/\/projects\.fankai\.me\/">/);
  assert.match(zhHtml, /href="\.\.\/assets\/style\.css"/);
  assert.match(zhHtml, /href="\.\.\/" lang="en" data-lang-switch>EN<\/a>/);
  assert.match(zhHtml, /https:\/\/github\.com\/robbin\/wanda\/blob\/main\/docs\/PHILOSOPHY\.zh-CN\.md/);
});

test("validateData rejects missing translations and non-https links", () => {
  const missingZh = loadLiveData();
  delete missingZh.sections[0].projects[0].tagline.zh;
  assert.throws(() => validateData(missingZh), /tagline\.zh/);

  const badHref = loadLiveData();
  badHref.sections[0].projects[0].links[0].href = "http://example.com/";
  assert.throws(() => validateData(badHref), /https URL/);

  const emptyHighlights = loadLiveData();
  emptyHighlights.sections[0].projects[0].highlights.en = [];
  assert.throws(() => validateData(emptyHighlights), /highlights\.en/);
});

test("offline build writes both index.html and zh-CN/index.html", async () => {
  const dir = mkdtempSync(join(tmpdir(), "projects-build-"));
  try {
    mkdirSync(join(dir, "assets"), { recursive: true });
    writeFileSync(join(dir, "assets/style.css"), "body{}\n");
    writeFileSync(join(dir, "assets/favicon.png"), "png");
    writeFileSync(join(dir, "projects.json"), readFileSync(join(ROOT, "projects.json")));

    await build({ rootDir: dir, offline: true });

    const enOut = readFileSync(join(dir, "index.html"), "utf8");
    const zhOut = readFileSync(join(dir, "zh-CN/index.html"), "utf8");
    assert.match(enOut, /<html lang="en">/);
    assert.match(zhOut, /<html lang="zh-CN">/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
