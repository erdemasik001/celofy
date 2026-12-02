import { ConfigError, type Target } from "@celofy/core";
import { formatEther, formatUnits, type PublicClient } from "viem";

/**
 * Shared CLI conventions for scripts:
 *   (no flag)      dry run against the local anvil fork of Celo mainnet (`pnpm fork`)
 *   --send         Celo mainnet, real funds
 *   --sepolia      Celo Sepolia testnet
 */
export function parseTarget(argv = process.argv.slice(2)): Target {
  if (argv.includes("--send") && argv.includes("--sepolia")) throw new ConfigError("Pass --send or --sepolia, not both.");
  if (argv.includes("--send")) return "celo";
  if (argv.includes("--sepolia")) return "celo-sepolia";
  return "fork";
}

export function flag(name: string, argv = process.argv.slice(2)): string | undefined {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const value = argv[i + 1];
  if (!value || value.startsWith("--")) throw new ConfigError(`--${name} needs a value.`);
  return value;
}

export function banner(title: string, target: Target): void {
  const where =
    target === "celo"
      ? "CELO MAINNET (real funds)"
      : target === "fork"
        ? "local fork of Celo mainnet (dry run, no real funds)"
        : "Celo Sepolia (testnet)";
  console.log(`\n== ${title} — ${where}\n`);
}

/** Runs a script's main, printing a clean error and exiting non-zero on failure. */
export function run(main: () => Promise<void>): void {
  main().then(
    () => process.exit(0),
    (err: unknown) => {
      const e = err as Error;
      console.error(`\n✗ ${e.name}: ${e.message}`);
      if (process.env.DEBUG) console.error(e.stack);
      process.exit(1);
    },
  );
}

/** Fails early with a clear message when the fork is not running. */
export async function ensureReachable(client: PublicClient, target: Target): Promise<void> {
  try {
    await client.getChainId();
  } catch {
    if (target === "fork") throw new ConfigError("The local fork is not running. Start it in another terminal: pnpm fork");
    throw new ConfigError(`RPC for ${target} is unreachable.`);
  }
}

/** On the fork only: give an address CELO so a dry run can pay gas. */
export async function fundOnFork(client: PublicClient, target: Target, address: `0x${string}`, celo = 10n ** 19n): Promise<void> {
  if (target !== "fork") return;
  await client.request({ method: "anvil_setBalance" as never, params: [address, `0x${celo.toString(16)}`] as never });
}

export function fmtCelo(wei: bigint): string {
  return `${formatEther(wei)} CELO`;
}

export function fmtUsd6(amount: bigint): string {
  return formatUnits(amount, 6);
}
