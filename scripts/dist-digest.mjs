#!/usr/bin/env node
// Compute a deterministic SHA-256 digest for a publish directory,
// or strictly verify a downloaded artifact against an expected digest.
//
// Usage:
//   node scripts/dist-digest.mjs [dir]
//   node scripts/dist-digest.mjs [dir] --expect <64-char-hex>

import { createHash, timingSafeEqual } from "node:crypto";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DEFAULT_DIR = join(ROOT, "dist");
const SHA256_RE = /^[0-9a-f]{64}$/;

function collectFiles(rootDir, currentDir = rootDir, out = []) {
  const entries = readdirSync(currentDir).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const name of entries) {
    const fullPath = join(currentDir, name);
    const stat = lstatSync(fullPath);
    if (stat.isSymbolicLink()) {
      throw new Error(`Artifact must not contain symlinks: ${relative(rootDir, fullPath)}`);
    }
    if (stat.isDirectory()) {
      collectFiles(rootDir, fullPath, out);
    } else if (stat.isFile()) {
      out.push(fullPath);
    } else {
      throw new Error(`Artifact entries must be regular files: ${relative(rootDir, fullPath)}`);
    }
  }
  return out;
}

export function directorySha256(directory) {
  const targetDir = resolve(directory);
  let rootStat;
  try {
    rootStat = lstatSync(targetDir);
  } catch {
    throw new Error(`Target directory does not exist: ${targetDir}`);
  }
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    throw new Error(`Target path is not a regular directory: ${targetDir}`);
  }

  const files = collectFiles(targetDir);
  const relPaths = files
    .map((filePath) => relative(targetDir, filePath).split("\\").join("/"))
    .sort((a, b) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8")));

  if (relPaths.length === 0) {
    throw new Error("Cannot compute digest for an empty directory");
  }

  const digest = createHash("sha256");
  for (const relPath of relPaths) {
    digest.update(Buffer.from(relPath, "utf8"));
    digest.update(Buffer.from([0]));
    const fileDigest = createHash("sha256").update(readFileSync(join(targetDir, relPath))).digest();
    digest.update(fileDigest);
  }
  return digest.digest("hex");
}

export function verifyDirectorySha256(directory, expected) {
  const actual = directorySha256(directory);
  if (expected !== undefined) {
    if (typeof expected !== "string" || !SHA256_RE.test(expected)) {
      throw new Error("Expected SHA-256 is missing or invalid; aborting deploy");
    }
    const actualBuf = Buffer.from(actual, "hex");
    const expectedBuf = Buffer.from(expected, "hex");
    if (!timingSafeEqual(actualBuf, expectedBuf)) {
      throw new Error(`dist SHA-256 mismatch; aborting deploy (expected=${expected}, actual=${actual})`);
    }
  }
  return actual;
}

function parseArgs(argv) {
  let directory = DEFAULT_DIR;
  let expect;
  let dirSet = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--expect") {
      if (i + 1 >= argv.length) {
        throw new Error("--expect requires a SHA-256 value");
      }
      expect = argv[i + 1];
      i += 1;
    } else if (arg.startsWith("--expect=")) {
      expect = arg.slice("--expect=".length);
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown argument: ${arg}`);
    } else if (!dirSet) {
      directory = arg;
      dirSet = true;
    } else {
      throw new Error(`Unexpected positional argument: ${arg}`);
    }
  }
  return { directory, expect };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { directory, expect } = parseArgs(process.argv.slice(2));
    const digest = verifyDirectorySha256(directory, expect);
    console.log(`dist_sha256=${digest}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
