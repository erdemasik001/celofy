import { pad, type Address, type PublicClient } from "viem";
import { selfAgentRegistryAbi } from "./abi.js";
import { CELO_MAINNET, CELO_SEPOLIA } from "./addresses.js";
import type { Target } from "./env.js";

export function selfRegistryAddress(target: Target): Address {
  return target === "celo-sepolia" ? CELO_SEPOLIA.selfAgentRegistry : CELO_MAINNET.selfAgentRegistry;
}

/** Self's agent key for an EVM agent: the address left-padded to bytes32. */
export function agentKeyOf(address: Address) {
  return pad(address, { size: 32 });
}

export type SelfAgentStatus = {
  address: Address;
  agentId: bigint;
  registered: boolean;
  /** isVerifiedAgent alone stays true after the proof expires; `human` also requires isProofFresh. */
  verified: boolean;
  proofFresh: boolean;
  /** Registered, verified AND fresh. The only condition Celofy treats as "a human stands behind this agent". */
  human: boolean;
  nullifier: bigint;
  proofExpiresAt: bigint;
};

/** Reads an agent's Self status directly from the registry. Throws on RPC failure (callers fail closed). */
export async function readSelfAgent(client: PublicClient, target: Target, address: Address): Promise<SelfAgentStatus> {
  const registry = selfRegistryAddress(target);
  const key = agentKeyOf(address);
  const agentId = await client.readContract({ address: registry, abi: selfAgentRegistryAbi, functionName: "getAgentId", args: [key] });
  if (agentId === 0n) {
    return { address, agentId, registered: false, verified: false, proofFresh: false, human: false, nullifier: 0n, proofExpiresAt: 0n };
  }
  const [verified, proofFresh, nullifier, proofExpiresAt] = await Promise.all([
    client.readContract({ address: registry, abi: selfAgentRegistryAbi, functionName: "isVerifiedAgent", args: [key] }),
    client.readContract({ address: registry, abi: selfAgentRegistryAbi, functionName: "isProofFresh", args: [agentId] }),
    client.readContract({ address: registry, abi: selfAgentRegistryAbi, functionName: "getHumanNullifier", args: [agentId] }),
    client.readContract({ address: registry, abi: selfAgentRegistryAbi, functionName: "proofExpiresAt", args: [agentId] }),
  ]);
  return { address, agentId, registered: true, verified, proofFresh, human: verified && proofFresh, nullifier, proofExpiresAt };
}
