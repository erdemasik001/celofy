/**
 * The ONLY place Celofy builds clients that can send transactions.
 *
 * Every wallet built here carries the Loops ERC-8021 attribution tag:
 * - viem wallet clients via `withAttribution(code)` from @celo/attribution-tags,
 * - Altana clients via the SDK's `appCode`, so `execute` sends `altana,<code>`.
 *
 * packages/core/test/guard.test.ts fails the build if a wallet client or an
 * Altana client is constructed anywhere else.
 */
import { CELO, CELO_SEPOLIA, createClient as createAltanaSdkClient, type AgentIdentityOption } from "@altananetwork/sdk";
import { withAttribution } from "@celo/attribution-tags";
import { createPublicClient, createWalletClient, http, type Account, type Chain, type Transport } from "viem";
import { celo, celoSepolia } from "viem/chains";
import { attributionCode } from "./attribution.js";
import { ConfigError, rpcUrl, type Target } from "./env.js";

export function chainFor(target: Target): Chain {
  return target === "celo-sepolia" ? celoSepolia : celo;
}

export function createCeloPublicClient(target: Target) {
  return createPublicClient({ chain: chainFor(target), transport: http(rpcUrl(target)) });
}

/**
 * A viem wallet client whose every `sendTransaction` / `writeContract` carries
 * our attribution suffix. Throws on mainnet when LOOPS_ATTRIBUTION_CODE is unset.
 *
 * `transport` exists for unit tests only; scripts always use the target's RPC.
 */
export function createTaggedWalletClient(target: Target, account: Account, opts: { transport?: Transport } = {}) {
  const code = attributionCode(target);
  return createWalletClient({
    account,
    chain: chainFor(target),
    transport: opts.transport ?? http(rpcUrl(target)),
  }).extend(withAttribution(code));
}

/**
 * An Altana client for Celo. `execute` calls are tagged `altana,<code>`.
 *
 * Note: as of @altananetwork/sdk 1.2.0 the SDK tags only `execute` (and its
 * quote). `grantSession`, `revokeSession` and `approveSignatureChecker` are
 * sent untagged by the SDK; see docs/friction.md.
 *
 * `agentIdentity` is required on purpose: the SDK registers every new wallet
 * in the ERC-8004 registry by default as "Altana Agent", so callers must
 * choose our own record or `false`.
 */
export function createAltanaClient(target: Target, opts: { agentIdentity: AgentIdentityOption }) {
  if (target === "fork") {
    throw new ConfigError("Altana runs through its hosted relay, which cannot reach a local fork. Use celo-sepolia or celo.");
  }
  return createAltanaSdkClient({
    chains: [target === "celo" ? CELO : CELO_SEPOLIA],
    appCode: attributionCode(target),
    agentIdentity: opts.agentIdentity,
  });
}
