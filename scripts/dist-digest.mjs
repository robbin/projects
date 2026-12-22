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
      throw new Error(`产物不得包含符号链接: ${relative(rootDir, fullPath)}`);
    }
    if (stat.isDirectory()) {
      collectFiles(rootDir, fullPath, out);
    } else if (stat.isFile()) {
      out.push(fullPath);
    } else {
      throw new Error(`产物必须为普通文件: ${relative(rootDir, fullPath)}`);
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
    throw new Error(`目标目录不存在: ${targetDir}`);
  }
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    throw new Error(`目标目录不存在或为符号链接: ${targetDir}`);
  }

  const files = collectFiles(targetDir);
  const relPaths = files
    .map((filePath) => relative(targetDir, filePath).split("\\").join("/"))
    .sort((a, b) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8")));

  if (relPaths.length === 0) {
    throw new Error("空目录不能生成产物摘要");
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
      throw new Error("预期 SHA-256 缺失或格式无效，禁止部署");
    }
    const actualBuf = Buffer.from(actual, "hex");
    const expectedBuf = Buffer.from(expected, "hex");
    if (!timingSafeEqual(actualBuf, expectedBuf)) {
      throw new Error(`dist SHA-256 不一致，禁止部署 (expected=${expected}, actual=${actual})`);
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
        throw new Error("--expect 缺少 SHA-256 参数");
      }
      expect = argv[i + 1];
      i += 1;
    } else if (arg.startsWith("--expect=")) {
      expect = arg.slice("--expect=".length);
    } else if (arg.startsWith("-")) {
      throw new Error(`未知参数: ${arg}`);
    } else if (!dirSet) {
      directory = arg;
      dirSet = true;
    } else {
      throw new Error(`多余的位置参数: ${arg}`);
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
