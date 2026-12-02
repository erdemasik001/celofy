# Evidence

Every claim Celofy makes links to a Celo mainnet transaction or to a command anyone can run.
Rows under **Mainnet log** are appended by the scripts themselves when run with `--send`.

## Read-only checks (2026-12-02)

| Claim | Command |
|---|---|
| ERC-8004 Identity Registry has code on Celo mainnet; its implementation is Sourcify `exact_match` | `cast code 0x8004A169FB4a3325136EB29fA0ceB6D2e539a432 --rpc-url https://forno.celo.org` |
| Self Agent Registry answers `getAgentId`, `isVerifiedAgent`, `isProofFresh`, `getHumanNullifier`, `getAgentCountForHuman`, `maxAgentsPerHuman` (= 10), `proofExpiresAt`, `getProofProvider` | `pnpm spike:self` (compares registry reads with agent-api.self.xyz for agent 1) |
| The Celo x402 facilitator settles USDC (`0xcebA…118C`, EIP-3009, `name "USDC"`, `version "2"`) and USD₮ (`0x4806…3D5e`, `"Tether USD"`, `"1"`) | `curl https://api.x402.celo.org/supported` |
| Celo USDC is `FiatTokenCeloV2_2` (ERC-1271-aware `transferWithAuthorization`, so smart-wallet payers work) | Sourcify lookup of the implementation behind `0xcebA…118C` |
| Sourcify supports Celo mainnet (42220) and Celo Sepolia (11142220) | `curl https://sourcify.dev/server/chains` |
| Altana relay is up | `curl https://relay.altana.network/health` |

## Dry runs on a local fork of Celo mainnet (2026-12-02)

Same code path as mainnet, against `anvil --fork-url https://forno.celo.org`. No real funds.

| Step | Result | Command |
|---|---|---|
| Spike 1 | Tagged 0-value self-transfer; `verifyTx` returns the code. 22,090 gas (≈0.004 CELO) | `pnpm fork` then `pnpm spike:tag` |
| Spike 2 | `register` → agentId read from the `Registered` event; `setAgentURI` adds the registration; `tokenURI` matches; both txs tagged. Measured 615,691 + 200,335 gas (≈0.095 + 0.027 CELO) for a 769-byte data: URI record | `pnpm spike:erc8004` |
| Spike 3 | Registry reads agree with agent-api.self.xyz | `pnpm spike:self` |
| Spike 4 | No Self headers → 401; valid signature from an unregistered key → 401; neither reaches the x402 paywall | `pnpm spike:x402` |
| Unit tests | A signed transaction from the factory ends with the ERC-8021 suffix; mainnet without a Loops code is refused; no wallet client is built outside `packages/core/src/wallet.ts` | `pnpm test` |

## Mainnet log

| Time (UTC) | Step | Claim | Proof | Command |
|---|---|---|---|---|
