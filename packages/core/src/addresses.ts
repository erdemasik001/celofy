import type { Address } from "viem";

/**
 * Celo mainnet (42220) addresses Celofy depends on.
 *
 * Each one was checked on 2026-12-02 by reading code at the address over
 * https://forno.celo.org and, where noted, by calling it. See docs/evidence.md.
 */
export const CELO_MAINNET = {
  chainId: 42220,
  caip2: "eip155:42220",

  /** ERC-8004 Identity Registry (proxy). `register(string agentURI)`, event `Registered(agentId, agentURI, owner)`. */
  erc8004Identity: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
  /** ERC-8004 Reputation Registry (proxy). */
  erc8004Reputation: "0x8004BAa17C55a88189AE136b182e5fdA19dE9b63",

  /** Self Agent ID registry (proxy). View functions verified by eth_call. */
  selfAgentRegistry: "0xaC3DF9ABf80d0F5c020C06B04Cced27763355944",

  /** Altana KeyStore and KeyStoreController. */
  altanaKeyStore: "0x83b30935f36d6ccf9B1ec3b5E47F2866b97cd27c",
  altanaKeyStoreController: "0x47bA5fc2A5b0CcB24BA3fAC9D4B59400eE9fd1D6",

  /** Stablecoins accepted by the Celo x402 facilitator (6 decimals, EIP-3009). */
  usdc: "0xcebA9300f2b948710d2653dD7B07f33A8B32118C",
  usdt: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e",
} as const satisfies Record<string, Address | number | string>;

export const CELO_SEPOLIA = {
  chainId: 11142220,
  caip2: "eip155:11142220",
  selfAgentRegistry: "0x043DaCac8b0771DD5b444bCC88f2f8BBDBEdd379",
} as const;

/** x402 token metadata for the payment `extra` field. `name` is the EIP-712 domain name, not the symbol. */
export const X402_ASSETS = {
  usdc: { address: CELO_MAINNET.usdc, name: "USDC", version: "2", decimals: 6 },
  usdt: { address: CELO_MAINNET.usdt, name: "Tether USD", version: "1", decimals: 6 },
} as const;

export const X402_FACILITATOR_URL = "https://api.x402.celo.org";
export const SELF_AGENT_API = "https://agent-api.self.xyz";
export const CELOSCAN = "https://celoscan.io";

export const celoscanTx = (hash: string) => `${CELOSCAN}/tx/${hash}`;
export const celoscanAddress = (address: string) => `${CELOSCAN}/address/${address}`;
