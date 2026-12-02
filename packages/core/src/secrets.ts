/**
 * Project keys live in .secrets/<name>.json (gitignored, mode 0600).
 *
 * Nothing in this module ever prints or returns a private key in a form meant
 * for output: callers get a viem account or the public address only.
 */
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Address, Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { findRepoRoot } from "./env.js";

export type KeySource = "generated" | "self-export" | "imported";

type KeyFile = {
  name: string;
  address: Address;
  privateKey: Hex;
  source: KeySource;
  createdAt: string;
};

export type KeyInfo = Omit<KeyFile, "privateKey">;

const NAME_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;

export function secretsDir(): string {
  return resolve(findRepoRoot(), ".secrets");
}

function keyPath(name: string): string {
  if (!NAME_RE.test(name)) throw new Error(`Invalid key name "${name}": use lowercase letters, digits and dashes.`);
  return resolve(secretsDir(), `${name}.json`);
}

function ensureDir(): void {
  const dir = secretsDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
}

export function hasKey(name: string): boolean {
  return existsSync(keyPath(name));
}

/** Creates a key. Refuses to overwrite an existing one. Returns the public info only. */
export function createKey(name: string, opts: { privateKey?: Hex; source?: KeySource } = {}): KeyInfo {
  const path = keyPath(name);
  if (existsSync(path)) throw new Error(`Key "${name}" already exists; refusing to overwrite it.`);
  ensureDir();
  const privateKey = opts.privateKey ?? generatePrivateKey();
  const file: KeyFile = {
    name,
    address: privateKeyToAccount(privateKey).address,
    privateKey,
    source: opts.source ?? (opts.privateKey ? "imported" : "generated"),
    createdAt: new Date().toISOString(),
  };
  writeFileSync(path, JSON.stringify(file, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  const { privateKey: _omit, ...info } = file;
  return info;
}

function readKeyFile(name: string): KeyFile {
  const path = keyPath(name);
  if (!existsSync(path)) throw new Error(`Key "${name}" not found. Create it with: pnpm keys new ${name}`);
  return JSON.parse(readFileSync(path, "utf8")) as KeyFile;
}

export function loadAccount(name: string): PrivateKeyAccount {
  return privateKeyToAccount(readKeyFile(name).privateKey);
}

/**
 * The raw key, for SDKs that take one (Self's SelfAgent, Altana's signerFromPrivateKey).
 * Never log the return value.
 */
export function loadPrivateKey(name: string): Hex {
  return readKeyFile(name).privateKey;
}

export function listKeys(): KeyInfo[] {
  const dir = secretsDir();
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const { privateKey: _omit, ...info } = JSON.parse(readFileSync(resolve(dir, f), "utf8")) as KeyFile;
      return info;
    })
    .filter((k) => typeof k.address === "string" && typeof k.name === "string");
}
