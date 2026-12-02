# Friction log

Where documentation, SDKs and reality disagreed, and what we did about it.

## Altana SDK 1.2.0 tags only `execute`

`createClient({ appCode })` passes the attribution tag to `execute` and `quoteExecute` only
(`dist/client.js`). `grantSession`, `revokeSession` and `approveSignatureChecker` are sent through
the relay without our ERC-8021 code. Every agent action (`execute`) is tagged `altana,<code>`, and
`@celo/attribution-tags`' `verifyTx` reads it from inside the relayed intent and credits the
Altana wallet (`sender`), not the relay.

Confirmed on Celo Sepolia (2026-12-02): grant tx `0x759d9e9a…d357a9`, sent by the relay to the
Orchestrator `0xcb5CEf3C…862B9`; `verifyTx` decodes the intent and finds no tag.

**Impact:** session grant and revoke transactions cannot be credited to Celofy.
**Plan:** spike 5 checks every Altana transaction with `verifyTx` and records the result. If the
revoke must be tagged, try sending the KeyStore revoke call ourselves through an admin `execute`.

## Altana wallet = the admin EOA; first grant costs about 0.64 CELO

`createWallet` with a private-key signer returns the signer's own address: the EOA is upgraded in
place (EIP-7702), no new contract address. The first `grantSession` on Celo Sepolia quoted
0.64 S-CELO relay fee plus 0.38 S-CELO KeyStore registration value, and took 0.64 S-CELO from
the wallet (1.00 → 0.36). It needs native CELO even when the session itself pays in USDC.

## Session `execute` needs an explicit `feeToken`

On Celo Sepolia a session `execute` without `feeToken` was dropped by the relay before broadcast
("FAILED (status code 300) … counter 0 on lane …"), three times, with a fresh session key too. The
message points at nonces; the cause was the fee token. With `feeToken: zeroAddress` (native CELO,
which the session is allowed to spend) the same call confirmed. Spike 5 now always passes it.

The relay's refusal for a call outside the allowlist says permissions "cannot be widened" and
asks for a new session key; we use a new key whenever permissions change rather than re-granting.

## A session pays relay fees only in tokens it may spend

A session granted with `spend: [{ token: USDC, … }]` and no `feeToken` can pay the relay only in
USDC, and that fee counts against the same cap. With no USDC in the wallet every session call is
refused for fees, before the allowlist is even checked; a fee refusal must not be read as a
permission refusal (spike 5 now treats it as inconclusive). For mainnet: pass `feeToken` at grant
time so fees get their own daily cap (`feeSpendLimit`), and size the USDC cap for payments only.
For x402 from a session, `x402Tokens` at grant time makes the two approvals in the same intent.

## Self replay protection vs. the x402 retry

`SelfAgentVerifier` rejects a signature it has already seen (default on). An x402 client pays by
re-sending the same request with a payment header. If the Self headers are signed once, the paid
retry is a replay: 401, and the payment is never settled.

**Fix:** `scripts/lib/self-fetch.ts` signs every attempt. `wrapFetchWithPayment(selfSignedFetch(agent), client)`.
Spike 4 runs both variants on mainnet (C1 naive → 401, C2 re-signed → 200).

## `@x402/fetch` and `SelfAgent.fetch` do not compose directly

`@x402/fetch` calls its inner fetch with a single `Request` object; `SelfAgent.fetch(url: string, init)`
expects a string URL. The same adapter (`selfSignedFetch`) bridges this.

## Self status codes

`SelfAgentVerifier.auth()` answers 401 (not 403) for missing or invalid agent authentication, 429
when rate limited, 503 when the registry read fails. We keep its codes; the response body says why.

## Self CLI modes

The `self-agent` CLI registers in `linked` and `wallet-free` modes only. `smartwallet` (and `privy`,
`ed25519*`) are available through the SDK's `requestRegistration`. The CLI defaults to testnet, the
SDK classes to mainnet: always pass the network explicitly.

## Altana registers an ERC-8004 identity by default

After a new wallet's first admin action, the SDK sends its own `register` transaction naming the
wallet "Altana Agent". Our factory makes `agentIdentity` a required argument so this is always a
deliberate choice.

## ERC-8004 record cost

Storing the registration record on-chain as a base64 `data:` URI (769 bytes) cost 615,691 gas for
`register` and 200,335 gas for the follow-up `setAgentURI` on a mainnet fork. A hosted URL would be
cheaper but depends on the host staying up.

## Tooling

pnpm 12 refuses packages younger than its minimum release age; `@x402/*` 2.33.0 was published the
day before. We pinned 2.32.0 instead of adding an exclusion.
