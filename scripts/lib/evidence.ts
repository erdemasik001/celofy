import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { celoscanTx, findRepoRoot, type Target } from "@celofy/core";

/**
 * Mainnet runs append one row per claim to docs/evidence.md (rule: every claim
 * links to a Celoscan transaction or a command). Fork and testnet runs only print.
 */
export function recordEvidence(target: Target, row: { step: string; claim: string; tx?: string; command: string }): void {
  const proof = row.tx ? `[${row.tx.slice(0, 10)}…](${celoscanTx(row.tx)})` : "—";
  const line = `| ${new Date().toISOString().slice(0, 16).replace("T", " ")} | ${row.step} | ${row.claim} | ${proof} | \`${row.command}\` |`;
  if (target !== "celo") {
    console.log(`  (evidence, not recorded on ${target}) ${row.claim}${row.tx ? ` tx ${row.tx}` : ""}`);
    return;
  }
  appendFileSync(resolve(findRepoRoot(), "docs/evidence.md"), `${line}\n`);
  console.log(`  evidence recorded: ${row.claim}`);
}
