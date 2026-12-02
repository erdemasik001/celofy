/**
 * Spike 1: a tagged 0-value self-transfer, then `verifyTx` must return our code.
 *
 *   pnpm spike:tag                 dry run on the local fork (pnpm fork)
 *   pnpm spike:tag --send          Celo mainnet (needs LOOPS_ATTRIBUTION_CODE and a funded key)
 *   options: --key <name>          project key to send from (default: deployer)
 */
import {
  assertTagged,
  attributionCode,
  attributionSuffix,
  celoscanTx,
  createCeloPublicClient,
  createTaggedWalletClient,
  loadAccount,
} from "@celofy/core";
import { banner, ensureReachable, flag, fmtCelo, fundOnFork, parseTarget, run } from "../lib/cli.js";
import { recordEvidence } from "../lib/evidence.js";

async function main(): Promise<void> {
  const target = parseTarget();
  banner("Spike 1: tagged 0-value self-transfer", target);

  const code = attributionCode(target);
  const pub = createCeloPublicClient(target);
  await ensureReachable(pub, target);

  const keyName = flag("key") ?? "deployer";
  const account = loadAccount(keyName);
  await fundOnFork(pub, target, account.address);

  const gas = await pub.estimateGas({ account: account.address, to: account.address, value: 0n, data: attributionSuffix(code) });
  const { maxFeePerGas } = await pub.estimateFeesPerGas();
  const balance = await pub.getBalance({ address: account.address });
  console.log(`from       ${keyName} ${account.address}`);
  console.log(`code       ${code}`);
  console.log(`estimate   ${gas} gas, at most ${fmtCelo(gas * maxFeePerGas)} (balance ${fmtCelo(balance)})`);
  if (balance < gas * maxFeePerGas) throw new Error(`Not enough CELO on ${account.address} to pay gas.`);

  const wallet = createTaggedWalletClient(target, account);
  const hash = await wallet.sendTransaction({ to: account.address, value: 0n });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`Transaction ${hash} reverted.`);
  console.log(`tx         ${hash}`);
  console.log(`receipt    block ${receipt.blockNumber}, paid ${fmtCelo(receipt.gasUsed * receipt.effectiveGasPrice)}`);

  const [check] = await assertTagged(pub, [hash], code);
  console.log(`verifyTx   codes=[${check!.decoded!.codes.join(", ")}] schema=${check!.decoded!.schemaId}  ✓`);
  if (target === "celo") console.log(`celoscan   ${celoscanTx(hash)}`);

  recordEvidence(target, {
    step: "P0 spike 1",
    claim: `Tagged 0-value self-transfer; verifyTx returns \`${code}\``,
    tx: hash,
    command: "pnpm spike:tag --send",
  });
}

run(main);
