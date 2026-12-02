import { existsSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Where a script sends transactions.
 *
 * - `fork`: a local anvil fork of Celo mainnet (`pnpm fork`). The default. No real funds move.
 * - `celo`: Celo mainnet. Real money; only reached with an explicit `--send`.
 * - `celo-sepolia`: testnet, for development only. Nothing there counts for judging.
 */
export type Target = "fork" | "celo" | "celo-sepolia";

let loaded = false;

/** Loads `.env` from the repo root once, if present. Existing process env wins. */
export function loadEnv(root = findRepoRoot()): void {
  if (loaded) return;
  loaded = true;
  const file = resolve(root, ".env");
  if (existsSync(file)) process.loadEnvFile(file);
}

export function findRepoRoot(start = process.cwd()): string {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(resolve(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = resolve(dir, "..");
    if (parent === dir) throw new Error("Could not find the repo root (pnpm-workspace.yaml).");
    dir = parent;
  }
}

export function rpcUrl(target: Target): string {
  loadEnv();
  switch (target) {
    case "celo":
      return process.env.CELO_RPC_URL || "https://forno.celo.org";
    case "fork":
      return process.env.FORK_RPC_URL || "http://127.0.0.1:8545";
    case "celo-sepolia":
      return process.env.CELO_SEPOLIA_RPC_URL || "https://forno.celo-sepolia.celo-testnet.org";
  }
}

/** Reads an env var that must be set. Never prints its value. */
export function requireEnv(name: string): string {
  loadEnv();
  const value = process.env[name]?.trim();
  if (!value) throw new ConfigError(`${name} is not set. Add it to .env (see .env.example).`);
  return value;
}

export class ConfigError extends Error {
  override name = "ConfigError";
}
