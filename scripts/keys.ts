/**
 * Project key management. Prints addresses only, never private keys.
 *
 *   pnpm keys new <name>        create .secrets/<name>.json (refuses to overwrite)
 *   pnpm keys list              names, addresses and Celo mainnet balances
 */
import { CELO_MAINNET, createCeloPublicClient, createKey, listKeys } from "@celofy/core";
import { erc20Abi } from "viem";
import { fmtCelo, fmtUsd6, run } from "./lib/cli.js";

async function main(): Promise<void> {
  const [command, name] = process.argv.slice(2);

  if (command === "new") {
    if (!name) throw new Error("Usage: pnpm keys new <name>");
    const info = createKey(name);
    console.log(`created ${info.name}: ${info.address}`);
    return;
  }

  if (command === "list" || command === undefined) {
    const keys = listKeys();
    if (keys.length === 0) {
      console.log("No keys yet. Create one with: pnpm keys new <name>");
      return;
    }
    const client = createCeloPublicClient("celo");
    for (const k of keys) {
      const [celo, usdc, usdt] = await Promise.all([
        client.getBalance({ address: k.address }),
        client.readContract({ address: CELO_MAINNET.usdc, abi: erc20Abi, functionName: "balanceOf", args: [k.address] }),
        client.readContract({ address: CELO_MAINNET.usdt, abi: erc20Abi, functionName: "balanceOf", args: [k.address] }),
      ]);
      console.log(
        `${k.name.padEnd(22)} ${k.address}  ${fmtCelo(celo).padEnd(28)} USDC ${fmtUsd6(usdc).padEnd(10)} USDT ${fmtUsd6(usdt).padEnd(10)} (${k.source})`,
      );
    }
    return;
  }

  throw new Error(`Unknown command "${command}". Use: new <name> | list`);
}

run(main);
