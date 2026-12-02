/**
 * Minimal ABIs, each taken from a verified source rather than written from docs:
 * - ERC-8004 Identity Registry: Sourcify exact_match of the implementation
 *   0x7274e874ca62410a93bd8bf61c69d8045e399c02 behind 0x8004A169…a432 (Celo mainnet).
 * - Self Agent Registry: the implementation is not source-verified, so every
 *   function below was confirmed by eth_call against the mainnet proxy
 *   0xaC3DF9AB…5944 on 2026-12-02 (see docs/evidence.md).
 */

export const erc8004IdentityAbi = [
  {
    type: "event",
    name: "Registered",
    anonymous: false,
    inputs: [
      { name: "agentId", type: "uint256", indexed: true },
      { name: "agentURI", type: "string", indexed: false },
      { name: "owner", type: "address", indexed: true },
    ],
  },
  {
    type: "event",
    name: "URIUpdated",
    anonymous: false,
    inputs: [
      { name: "agentId", type: "uint256", indexed: true },
      { name: "newURI", type: "string", indexed: false },
      { name: "updatedBy", type: "address", indexed: true },
    ],
  },
  {
    type: "function",
    name: "register",
    stateMutability: "nonpayable",
    inputs: [{ name: "agentURI", type: "string" }],
    outputs: [{ name: "agentId", type: "uint256" }],
  },
  {
    type: "function",
    name: "setAgentURI",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "uint256" },
      { name: "newURI", type: "string" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "ownerOf",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "tokenURI",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [{ name: "", type: "string" }],
  },
  {
    type: "function",
    name: "getAgentWallet",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "uint256" }],
    outputs: [{ name: "", type: "address" }],
  },
] as const;

export const selfAgentRegistryAbi = [
  { type: "function", name: "getAgentId", stateMutability: "view", inputs: [{ name: "agentKey", type: "bytes32" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "isVerifiedAgent", stateMutability: "view", inputs: [{ name: "agentKey", type: "bytes32" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "isProofFresh", stateMutability: "view", inputs: [{ name: "agentId", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "getHumanNullifier", stateMutability: "view", inputs: [{ name: "agentId", type: "uint256" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "getAgentCountForHuman", stateMutability: "view", inputs: [{ name: "nullifier", type: "uint256" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "maxAgentsPerHuman", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "proofExpiresAt", stateMutability: "view", inputs: [{ name: "agentId", type: "uint256" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "getProofProvider", stateMutability: "view", inputs: [{ name: "agentId", type: "uint256" }], outputs: [{ type: "address" }] },
  { type: "function", name: "ownerOf", stateMutability: "view", inputs: [{ name: "tokenId", type: "uint256" }], outputs: [{ type: "address" }] },
] as const;
