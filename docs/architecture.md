# Architecture

Celofy answers one question about a deployed contract: *was this bytecode compiled from this
source, according to several provably distinct humans?* A "verified" badge is only as strong as
the independence of the people behind it; Self Agent ID makes that independence checkable on-chain.

## Components

| Component | Path | Status |
|---|---|---|
| Wallet factory (the only place transactions are signed; always tagged) | `packages/core/src/wallet.ts` | done |
| Attribution checks (`assertTagged` at the end of every script) | `packages/core/src/attribution.ts` | done |
| Self registry reads (verified **and** fresh = human) | `packages/core/src/self.ts` | done |
| `CelofyAttestations` contract (one human, one vote per code/source pair) | `contracts/` | Phase 1 |
| Engine (recompile + compare, lib-sourcify) | `packages/engine` | Phase 1 |
| Verifier service (Self auth → per-human limit → x402 → engine → attest) | `packages/verifier` | Phase 2 |
| Verdict + CLI | `packages/core`, `packages/cli` | Phase 3 |
| Requester agent (Altana smart wallet) and guardian (grant / revoke) | `packages/requester`, `packages/guardian` | Phase 3 |

## Invariants

1. **Every Celofy transaction carries the Loops ERC-8021 code.** Wallet clients are built only in
   `packages/core/src/wallet.ts`; a test fails the build otherwise. On mainnet the factory refuses
   to build a client without `LOOPS_ATTRIBUTION_CODE`. Every script ends with `assertTagged`.
2. **Fail closed.** If the Self registry, the RPC or the x402 facilitator cannot be reached, the
   request is refused and no verdict is better than `Unverified`.
3. **A human is "verified and fresh".** `isVerifiedAgent` stays true after a proof expires, so it is
   always paired with `isProofFresh`.

## Request path (verifier service)

```
requester agent ──POST /verify + x-self-agent-* headers──▶ SelfAgentVerifier.auth()   401 if not a fresh human
                                                         ▶ per-human rate limit (by nullifier)
                                                         ▶ x402 paywall (Celo facilitator)  402 until paid
                                                         ▶ engine → attest() tx (tagged)
```

The requester must sign Self headers on **every** attempt; see `docs/friction.md`.

## Tag coverage

| Transaction | Sent by | Tagged with our code |
|---|---|---|
| Attestations, ERC-8004 registrations, deployments | viem wallet from the factory | yes (`withAttribution`) |
| Altana `execute` | Altana relay, intent signed by our session | yes (`altana,<code>`), credited to the Altana wallet |
| Altana `grantSession` / `revokeSession` | Altana relay | no, as of SDK 1.2.0 (confirmed on Celo Sepolia) |
| x402 settlement | Celo facilitator | no (facilitator does not emit tags yet); PayTo addresses go in the Loops form |

## Phase 0 decisions

### D1: requester identity

Open. Known so far: an Altana wallet created from a private-key signer *is* that signer's EOA
(EIP-7702), so the Altana wallet address equals the admin key's address. Self's `wallet-free` and
`linked` modes generate a new agent key, so with those modes the Self agent and the Altana wallet
are different addresses. Options:
(a) the Self registration binds directly to the Altana smart wallet (`smartwallet` / `linked` mode,
SDK only); (b) the Self agent is a separate EOA that signs requests while the Altana wallet pays,
linked through ERC-8004 `setAgentWallet` and a service-side "payer == registered agent wallet" check.

### D2: engine

Open. lib-sourcify 3.8.2 exposes `SolidityCompilation` + `SourcifyChain` + `Verification`
(`status.runtimeMatch`), with `@ethereum-sourcify/compilers` for solc downloads, and supports
Node ≥ 22. Criterion: a `full_match` on a known Sourcify-verified Celo contract within an hour.
