/**
 * Pre-commit secret scan over the STAGED version of each staged file.
 *
 * Fails when a staged file:
 *   - lives under .secrets/ or is a .env file (other than .env.example),
 *   - contains any actual secret value from .secrets/*.json or .env,
 *   - matches a generic secret pattern (x402 API key, PEM private key,
 *     a 32-byte hex value assigned to something named like a key/secret).
 *
 * Installed as .githooks/pre-commit (git config core.hooksPath .githooks).
 * Prints file names and the rule that matched, never the matched value.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { findRepoRoot } from "@celofy/core";

const root = findRepoRoot();

function git(args: string[]): string {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function knownSecretValues(): string[] {
  const values: string[] = [];
  const dir = resolve(root, ".secrets");
  if (existsSync(dir)) {
    for (const f of readdirSync(dir)) {
      if (!f.endsWith(".json")) continue;
      try {
        const parsed = JSON.parse(readFileSync(resolve(dir, f), "utf8")) as Record<string, unknown>;
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === "string" && /key|secret|token|mnemonic/i.test(k) && v.length >= 16) values.push(v, v.replace(/^0x/, ""));
        }
      } catch {
        /* not a key file */
      }
    }
  }
  const env = resolve(root, ".env");
  if (existsSync(env)) {
    for (const line of readFileSync(env, "utf8").split("\n")) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/.exec(line);
      if (m && /KEY|SECRET|TOKEN|PRIVATE|MNEMONIC/.test(m[1]!) && m[2]!.length >= 16) values.push(m[2]!.replace(/^["']|["']$/g, ""));
    }
  }
  return [...new Set(values)];
}

const PATTERNS: [string, RegExp][] = [
  ["x402 API key", /\bx402_[A-Za-z0-9_-]{16,}/],
  ["PEM private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  [
    "hex private key assigned to a key-like name",
    /(private[_-]?key|secret|mnemonic|api[_-]?key)["']?\s*[:=]\s*["']?(0x)?[0-9a-fA-F]{64}\b/i,
  ],
];

/** Test fixtures that are public by design (anvil's default dev key). */
const ALLOWLIST = new Set(["ac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"]);

function main(): void {
  const staged = git(["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"]).split("\0").filter(Boolean);
  const secrets = knownSecretValues().filter((v) => !ALLOWLIST.has(v.replace(/^0x/, "")));
  const problems: string[] = [];

  for (const path of staged) {
    if (path.startsWith(".secrets/") || (/(^|\/)\.env(\..+)?$/.test(path) && !path.endsWith(".env.example"))) {
      problems.push(`${path}: secret file must never be committed`);
      continue;
    }
    let content: string;
    try {
      content = git(["show", `:${path}`]);
    } catch {
      continue; // binary or unreadable
    }
    if (secrets.some((s) => content.includes(s))) problems.push(`${path}: contains a value from .secrets/ or .env`);
    for (const [label, re] of PATTERNS) {
      const m = re.exec(content);
      if (m && ![...ALLOWLIST].some((a) => m[0].includes(a))) problems.push(`${path}: matches "${label}"`);
    }
  }

  if (problems.length > 0) {
    console.error(`✗ secret scan failed (${staged.length} staged files):\n  ${problems.join("\n  ")}`);
    process.exit(1);
  }
  console.log(`✓ secret scan: ${staged.length} staged files clean (${secrets.length} known secret values checked)`);
}

main();
