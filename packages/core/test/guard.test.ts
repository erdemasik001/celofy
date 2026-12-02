import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { findRepoRoot } from "../src/env.js";

/**
 * Rule: wallet clients are built only in packages/core/src/wallet.ts, so every
 * transaction carries the attribution tag. This test fails if any other source
 * file constructs a viem wallet client or an Altana client.
 */
const root = findRepoRoot();
const ALLOWED = new Set(["packages/core/src/wallet.ts"]);
const FORBIDDEN = [
  /\bcreateWalletClient\s*\(/,
  /import\s*\{[^}]*\bcreateClient\b[^}]*\}\s*from\s*["']@altananetwork\/sdk["']/,
  /import\s*\*\s*as\s+\w+\s+from\s*["']@altananetwork\/sdk["']/,
];
const SKIP_DIRS = new Set(["node_modules", ".git", ".secrets", "out", "cache", "lib", "dist", "test"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return SKIP_DIRS.has(name) ? [] : sourceFiles(path);
    return /\.(ts|tsx|js|mjs)$/.test(name) ? [path] : [];
  });
}

describe("wallet factory guard", () => {
  it("no wallet client is constructed outside packages/core/src/wallet.ts", () => {
    const offenders = ["packages", "scripts", "apps"]
      .flatMap((d) => {
        try {
          return sourceFiles(join(root, d));
        } catch {
          return [];
        }
      })
      .map((p) => relative(root, p))
      .filter((p) => !ALLOWED.has(p))
      .filter((p) => FORBIDDEN.some((re) => re.test(readFileSync(join(root, p), "utf8"))));
    expect(offenders).toEqual([]);
  });
});
