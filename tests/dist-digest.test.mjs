import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { directorySha256, verifyDirectorySha256 } from "../scripts/dist-digest.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SCRIPT = join(ROOT, "scripts/dist-digest.mjs");

function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), "projects-dist-digest-"));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("computes deterministic sha256 and detects content or path changes", () => {
  withTempDir((dir) => {
    const a = join(dir, "a");
    const b = join(dir, "b");
    mkdirSync(join(a, "assets"), { recursive: true });
    mkdirSync(join(b, "assets"), { recursive: true });

    writeFileSync(join(a, "index.html"), "<h1>hello</h1>\n");
    writeFileSync(join(a, "assets/style.css"), "body{}\n");
    writeFileSync(join(b, "assets/style.css"), "body{}\n");
    writeFileSync(join(b, "index.html"), "<h1>hello</h1>\n");

    const digestA = directorySha256(a);
    const digestB = directorySha256(b);
    assert.match(digestA, /^[0-9a-f]{64}$/);
    assert.equal(digestA, digestB);
    assert.equal(verifyDirectorySha256(a, digestA), digestA);

    writeFileSync(join(b, "index.html"), "<h1>changed</h1>\n");
    assert.notEqual(directorySha256(b), digestA);
    assert.throws(() => verifyDirectorySha256(b, digestA), /mismatch/);
  });
});

test("rejects empty directory, missing directory, and symlinks", () => {
  withTempDir((dir) => {
    const emptyDir = join(dir, "empty");
    mkdirSync(emptyDir);
    assert.throws(() => directorySha256(emptyDir), /empty directory/);
    assert.throws(() => directorySha256(join(dir, "missing")), /does not exist/);

    const withLink = join(dir, "with-link");
    mkdirSync(withLink);
    writeFileSync(join(withLink, "index.html"), "ok");
    symlinkSync(join(withLink, "index.html"), join(withLink, "link.html"));
    assert.throws(() => directorySha256(withLink), /symlinks/);

    const dirLink = join(dir, "dir-link");
    symlinkSync(withLink, dirLink);
    assert.throws(() => directorySha256(dirLink), /not a regular directory/);
  });
});

test("rejects empty or invalid expected digest", () => {
  withTempDir((dir) => {
    writeFileSync(join(dir, "index.html"), "ok");
    assert.throws(() => verifyDirectorySha256(dir, ""), /missing or invalid/);
    assert.throws(() => verifyDirectorySha256(dir, "not-a-sha256"), /missing or invalid/);
  });
});

test("CLI outputs dist_sha256 and enforces --expect", () => {
  withTempDir((dir) => {
    writeFileSync(join(dir, "index.html"), "hello");
    const out = execFileSync(process.execPath, [SCRIPT, dir], { encoding: "utf8" }).trim();
    assert.match(out, /^dist_sha256=[0-9a-f]{64}$/);
    const expected = out.slice("dist_sha256=".length);

    const verified = execFileSync(process.execPath, [SCRIPT, dir, "--expect", expected], {
      encoding: "utf8",
    }).trim();
    assert.equal(verified, out);

    assert.throws(
      () =>
        execFileSync(process.execPath, [SCRIPT, dir, "--expect", "0".repeat(64)], {
          encoding: "utf8",
          stdio: "pipe",
        }),
    );
  });
});
