/**
 * Spike 5: Altana smart wallet, session key with cap + allowlist + expiry, execute, revoke.
 *
 * Steps (run in order; state is kept in .secrets/altana-<target>.json):
 *   create        counterfactual wallet for the requester-admin key (no on-chain tx); prints the address to fund
 *   fees          tokens the Celo relay accepts for fees
 *   quote         cost of the grant, nothing sent
 *   grant         session: USDC cap 0.05/day, allowlist = [USDC], expiry 1 hour
 *   execute       session pays 0.01 USDC to the deployer key: must succeed, must carry our tag
 *                 (--approve-only: USDC.approve(deployer, 0) instead; needs no USDC balance)
 *   denied        session calls a target outside the allowlist: must be refused
 *   revoke        admin revokes the session
 *   after-revoke  the same execute again: must be refused
 *
 *   pnpm spike:altana <step> --sepolia     Celo Sepolia (Altana testnet relay)
 *   pnpm spike:altana <step> --send        Celo mainnet
 *   options: --session-key <name>         session key (default requester-session). Re-granting
 *                                         an existing key does not widen its permissions.
 *
 * Altana cannot run on the local fork: its relay only serves real chains.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CELO,
  CELO_SEPOLIA,
  type SerializedSession,
  deserializeSession,
  formatQuoteLine,
  serializeSession,
  signerFromPrivateKey,
} from "@altananetwork/sdk";
import {
  attributionCode,
  CELO_MAINNET,
  celoscanTx,
  checkTags,
  ConfigError,
  createAltanaClient,
  createCeloPublicClient,
  loadAccount,
  loadPrivateKey,
  secretsDir,
  type Target,
} from "@celofy/core";
import { encodeFunctionData, erc20Abi, zeroAddress, type Address, type Hex } from "viem";
import { banner, flag, parseTarget, run } from "../lib/cli.js";
import { recordEvidence } from "../lib/evidence.js";

const USDC: Record<Exclude<Target, "fork">, Address> = {
  celo: CELO_MAINNET.usdc,
  "celo-sepolia": "0x01C5C0122039549AD1493B8220cABEdD739BC44E",
};
const CAP = 50_000n; // 0.05 USDC per day
const PAYMENT = 10_000n; // 0.01 USDC

type State = { walletAddress: Address; session?: SerializedSession; grantTx?: Hex; revokeTx?: Hex };

const statePath = (target: Target) => resolve(secretsDir(), `altana-${target}.json`);
const loadState = (target: Target): State => {
  if (!existsSync(statePath(target))) throw new ConfigError(`No Altana state for ${target}. Run the "create" step first.`);
  return JSON.parse(readFileSync(statePath(target), "utf8")) as State;
};
const saveState = (target: Target, state: State) =>
  writeFileSync(statePath(target), JSON.stringify(state, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2), { mode: 0o600 });

async function main(): Promise<void> {
  const target = parseTarget();
  const step = process.argv.slice(2).find((a) => !a.startsWith("--"));
  banner(`Spike 5: Altana (${step ?? "?"})`, target);
  if (target === "fork") throw new ConfigError("Altana needs a real chain: pass --sepolia or --send.");
  if (!step) throw new ConfigError("Pass a step: create | fees | quote | grant | execute | denied | revoke | after-revoke");

  // agentIdentity: false — no automatic "Altana Agent" ERC-8004 record; the requester's identity is decided in Phase 3.
  const client = createAltanaClient(target, { agentIdentity: false });
  const code = attributionCode(target);
  const pub = createCeloPublicClient(target);
  const admin = signerFromPrivateKey(loadPrivateKey("requester-admin"));
  const sessionSigner = signerFromPrivateKey(loadPrivateKey(flag("session-key") ?? "requester-session"));
  const payee = loadAccount("deployer").address;
  const usdc = USDC[target];
  const link = (h: Hex) => (target === "celo" ? celoscanTx(h) : h);

  const permissions = {
    calls: [{ to: usdc }],
    spend: [{ token: usdc, limit: CAP, period: "day" as const }],
  };
  const usdcApprove = { to: usdc, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [payee, 0n] }) };
  const usdcPayment = { to: usdc, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [payee, PAYMENT] }) };

  const reportTags = async (label: string, hash: Hex | undefined, walletAddress: Address) => {
    if (!hash) return console.log(`${label.padEnd(10)} no transaction hash returned`);
    const [check] = await checkTags(pub, [hash], code, { expectSender: walletAddress });
    console.log(`${label.padEnd(10)} ${link(hash)}`);
    console.log(`           tag: ${check!.ok ? `✓ ${check!.decoded!.codes.join(",")} (credited to ${check!.decoded!.sender ?? "tx sender"})` : `✗ ${check!.reason}`}`);
    return check!;
  };

  switch (step) {
    case "create": {
      const wallet = await client.createWallet({ signer: admin });
      saveState(target, { walletAddress: wallet.address });
      console.log(`wallet     ${wallet.address}`);
      console.log(`admin      ${admin.address}`);
      console.log(`Fund the wallet with CELO (relay fees) and a little USDC before "grant".`);
      return;
    }
    case "fees": {
      console.log(JSON.stringify(await client.feeCurrencies(), (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
      return;
    }
    case "quote": {
      const { walletAddress } = loadState(target);
      const quote = await client.quoteGrantSession({
        wallet: { address: walletAddress },
        signer: admin,
        permissions,
        expiry: Math.floor(Date.now() / 1000) + 3600,
        sessionSigner,
        // Relay fees from the session in native CELO, under their own daily cap, not out of the USDC cap.
        feeToken: zeroAddress,
      });
      const network = target === "celo" ? CELO : CELO_SEPOLIA;
      for (const line of quote.lines) console.log(formatQuoteLine(line, network));
      console.log(`complete   ${quote.complete} (false = some legs are priced only later; real cost is higher)`);
      return;
    }
    case "grant": {
      const state = loadState(target);
      const result = await client.grantSession({
        wallet: { address: state.walletAddress },
        signer: admin,
        permissions,
        expiry: Math.floor(Date.now() / 1000) + 3600,
        sessionSigner,
        // Relay fees from the session in native CELO, under their own daily cap, not out of the USDC cap.
        feeToken: zeroAddress,
      });
      console.log(`status     ${result.status}, keyId ${result.keyId}`);
      saveState(target, { ...state, session: serializeSession(result), grantTx: result.transactionHash });
      const check = await reportTags("grant", result.transactionHash, state.walletAddress);
      if (result.status !== "granted") throw new Error("Grant failed.");
      recordEvidence(target, {
        step: "P0 spike 5",
        claim: `Altana session granted (USDC cap 0.05/day, allowlist [USDC], 1h expiry); tag ${check?.ok ? "present" : "absent (SDK does not tag grants)"}`,
        tx: result.transactionHash,
        command: "pnpm spike:altana grant --send",
      });
      return;
    }
    case "execute":
    case "denied":
    case "after-revoke": {
      const state = loadState(target);
      if (!state.session) throw new ConfigError('No session yet. Run "grant" first.');
      const session = deserializeSession(state.session, sessionSigner);
      const call =
        step === "denied"
          ? { to: payee, value: 0n, data: "0x" as Hex }
          : process.argv.includes("--approve-only")
            ? usdcApprove
            : usdcPayment;
      const expectOk = step === "execute";
      try {
        const result = await client.execute({ session, calls: [call], feeToken: zeroAddress });
        console.log(`status     ${result.status}`);
        if (result.status === "CONFIRMED") {
          const check = await reportTags(step, result.transactionHash, state.walletAddress);
          if (!expectOk) throw new Error(`Expected the relay or account to refuse this call, but it executed.`);
          recordEvidence(target, {
            step: "P0 spike 5",
            claim: `Session execute: ${call === usdcApprove ? "USDC.approve(deployer, 0)" : `0.01 USDC to ${payee}`}; tag ${check?.ok ? "present and credited to the Altana wallet" : "MISSING"}`,
            tx: result.transactionHash,
            command: "pnpm spike:altana execute --send",
          });
          if (check && !check.ok) throw new Error("Execute was not tagged with our code.");
          return;
        }
        if (expectOk) throw new Error(`Execute did not confirm (${result.status}).`);
        console.log(`refused    ✓ (${result.status})`);
      } catch (err) {
        if (expectOk) throw err;
        const message = (err as Error).message.split("\n")[0] ?? "";
        // A fee shortfall is refused before the permission check ever runs: it proves nothing.
        if (/relay fee|holds none of the tokens|insufficient|not enough/i.test(message)) {
          throw new Error(`Inconclusive: refused for funds, not permissions. ${message}`);
        }
        console.log(`refused    ✓ ${message}`);
      }
      return;
    }
    case "revoke": {
      const state = loadState(target);
      if (!state.session) throw new ConfigError('No session yet. Run "grant" first.');
      const result = await client.revokeSession({
        wallet: { address: state.walletAddress },
        signer: admin,
        session: deserializeSession(state.session, sessionSigner),
      });
      console.log(`status     ${result.status}`);
      result.legs.forEach((leg) => console.log(`leg        ${JSON.stringify(leg, (_k, v) => (typeof v === "bigint" ? v.toString() : v))}`));
      saveState(target, { ...state, revokeTx: result.transactionHash });
      const check = await reportTags("revoke", result.transactionHash, state.walletAddress);
      if (result.status !== "revoked") throw new Error("Revoke failed.");
      recordEvidence(target, {
        step: "P0 spike 5",
        claim: `Altana session revoked; tag ${check?.ok ? "present" : "absent (SDK does not tag revokes)"}`,
        tx: result.transactionHash,
        command: "pnpm spike:altana revoke --send",
      });
      return;
    }
    default:
      throw new ConfigError(`Unknown step "${step}".`);
  }
}

run(main);
