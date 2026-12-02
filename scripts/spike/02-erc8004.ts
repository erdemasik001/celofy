/**
 * Spike 2: ERC-8004 registration of an agent, read back from the receipt.
 *
 * Two transactions, because the record must name the id the mint assigns:
 *   1. register(agentURI)               -> agentId from the `Registered` event in the receipt
 *   2. setAgentURI(agentId, finalURI)   -> record now lists its own registration
 * The record is stored on-chain as a base64 data: URI, so it is byte-stable and needs no host.
 *
 *   pnpm spike:erc8004                          dry run on the local fork (key: deployer)
 *   pnpm spike:erc8004 --send --key <name>      Celo mainnet; the key must be a Self-verified agent
 *   options: --record <path>                    registration template (default agents/verifier.template.json)
 *            --name <display name>              overrides the template's name
 *            --skip-finalize                    stop after register()
 *            --allow-unverified                 mainnet: register even if the key has no fresh Self proof
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  assertTagged,
  attributionCode,
  CELO_MAINNET,
  celoscanTx,
  ConfigError,
  createCeloPublicClient,
  createTaggedWalletClient,
  erc8004IdentityAbi,
  findRepoRoot,
  loadAccount,
  readSelfAgent,
} from "@celofy/core";
import { parseEventLogs, type Hex } from "viem";
import { banner, ensureReachable, flag, fmtCelo, fundOnFork, parseTarget, run } from "../lib/cli.js";
import { recordEvidence } from "../lib/evidence.js";

type RegistrationRecord = Record<string, unknown> & { name: string; registrations: unknown[] };

const toDataUri = (record: unknown) =>
  `data:application/json;base64,${Buffer.from(JSON.stringify(record), "utf8").toString("base64")}`;

async function main(): Promise<void> {
  const target = parseTarget();
  const argv = process.argv.slice(2);
  banner("Spike 2: ERC-8004 identity registration", target);
  if (target === "celo-sepolia") throw new ConfigError("Only mainnet and the mainnet fork are wired up for this spike.");

  const code = attributionCode(target);
  const pub = createCeloPublicClient(target);
  await ensureReachable(pub, target);

  const keyName = flag("key") ?? (target === "fork" ? "deployer" : undefined);
  if (!keyName) throw new ConfigError("On mainnet pass --key <name>: the Self-registered agent key (e.g. verifier-erdem).");
  const account = loadAccount(keyName);
  await fundOnFork(pub, target, account.address);

  if (target === "celo") {
    const self = await readSelfAgent(pub, target, account.address);
    console.log(`self       agentId=${self.agentId} verified=${self.verified} fresh=${self.proofFresh}`);
    if (!self.human && !argv.includes("--allow-unverified")) {
      throw new ConfigError(`${account.address} has no fresh Self proof. Register it with Self first (pnpm spike:self --send).`);
    }
  }

  const template = JSON.parse(
    readFileSync(resolve(findRepoRoot(), flag("record") ?? "agents/verifier.template.json"), "utf8"),
  ) as RegistrationRecord;
  const record: RegistrationRecord = { ...template, name: flag("name") ?? template.name, registrations: [] };
  const registry = CELO_MAINNET.erc8004Identity;
  const wallet = createTaggedWalletClient(target, account);
  const hashes: Hex[] = [];

  // 1. register
  const uri = toDataUri(record);
  const gas = await pub.estimateContractGas({ address: registry, abi: erc8004IdentityAbi, functionName: "register", args: [uri], account });
  const { maxFeePerGas } = await pub.estimateFeesPerGas();
  console.log(`owner      ${keyName} ${account.address}`);
  console.log(`estimate   register: ${gas} gas, at most ${fmtCelo(gas * maxFeePerGas)} (setAgentURI costs about the same again)`);

  const registerHash = await wallet.writeContract({ address: registry, abi: erc8004IdentityAbi, functionName: "register", args: [uri] });
  hashes.push(registerHash);
  const receipt = await pub.waitForTransactionReceipt({ hash: registerHash });
  if (receipt.status !== "success") throw new Error(`register reverted: ${registerHash}`);
  const [event] = parseEventLogs({ abi: erc8004IdentityAbi, logs: receipt.logs, eventName: "Registered" }).filter(
    (l) => l.address.toLowerCase() === registry.toLowerCase(),
  );
  if (!event) throw new Error("No Registered event from the identity registry in the receipt.");
  const agentId = event.args.agentId;
  console.log(`register   ${registerHash} -> agentId ${agentId} (from the Registered event)`);

  const owner = await pub.readContract({ address: registry, abi: erc8004IdentityAbi, functionName: "ownerOf", args: [agentId] });
  if (owner.toLowerCase() !== account.address.toLowerCase()) throw new Error(`ownerOf(${agentId}) is ${owner}, expected ${account.address}`);

  // 2. finalize: the record lists its own registration
  let finalUri = uri;
  if (!argv.includes("--skip-finalize")) {
    const finalRecord = {
      ...record,
      registrations: [{ agentId: Number(agentId), agentRegistry: `${CELO_MAINNET.caip2}:${registry}` }],
    };
    finalUri = toDataUri(finalRecord);
    const setHash = await wallet.writeContract({
      address: registry,
      abi: erc8004IdentityAbi,
      functionName: "setAgentURI",
      args: [agentId, finalUri],
    });
    hashes.push(setHash);
    const setReceipt = await pub.waitForTransactionReceipt({ hash: setHash });
    if (setReceipt.status !== "success") throw new Error(`setAgentURI reverted: ${setHash}`);
    console.log(`finalize   ${setHash} (record now lists agentId ${agentId})`);
  }

  const stored = await pub.readContract({ address: registry, abi: erc8004IdentityAbi, functionName: "tokenURI", args: [agentId] });
  if (stored !== finalUri) throw new Error("tokenURI does not match the record we wrote.");
  console.log(`tokenURI   matches the record (${finalUri.length} bytes)  ✓`);

  const checks = await assertTagged(pub, hashes, code);
  console.log(`verifyTx   ${checks.length}/${hashes.length} tagged with ${code}  ✓`);
  if (target === "celo") hashes.forEach((h) => console.log(`celoscan   ${celoscanTx(h)}`));

  recordEvidence(target, {
    step: "P0 spike 2",
    claim: `ERC-8004 agentId ${agentId} registered by ${account.address} (agentId read from the Registered event)`,
    tx: registerHash,
    command: `pnpm spike:erc8004 --send --key ${keyName}`,
  });
}

run(main);
