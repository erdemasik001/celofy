# Celofy

**Don't trust a contract's "verified" badge unless the people who verified it are provably real and provably different.**

Celofy verifies that a contract deployed on Celo was compiled from its claimed source. Several
independent verifier agents recompile and compare, and each attests on-chain. Every verifier is
backed by a [Self Agent ID](https://docs.self.xyz/docs/agent-id/) human proof, and the attestation
contract counts one vote per human (by Self's human nullifier), so one person with ten agents is
still one vote. Requesters must be Self-verified agents too, and pay per verification with
[x402](https://x402.celo.org) on Celo. A requester running on an [Altana](https://altana.network)
smart wallet can be restricted by session key to contracts Celofy reports as verified.

Built for Loops House × Celo, *Agents Open for Business*. Celo mainnet only.

> Status: Phase 0 (spikes). See [docs/architecture.md](docs/architecture.md) and [docs/evidence.md](docs/evidence.md).

## Layout

```
packages/core     wallet factory (every tx tagged), attribution checks, Self registry reads
scripts/spike     Phase 0 spikes: attribution, ERC-8004, Self, Self+x402, Altana sessions
agents/           ERC-8004 registration records
docs/             architecture, evidence (every claim → tx or command), friction log, users
```

## Development

Node ≥ 22, pnpm, Foundry.

```bash
pnpm install
git config core.hooksPath .githooks   # pre-commit secret scan
cp .env.example .env
pnpm typecheck && pnpm test
```

Scripts default to a local fork of Celo mainnet and only touch mainnet with `--send`:

```bash
pnpm fork                 # terminal 1: anvil fork of Celo mainnet
pnpm keys new deployer    # project key in .secrets/ (gitignored); prints the address only
pnpm spike:tag            # dry run on the fork
pnpm spike:tag --send     # Celo mainnet
```

## Third-party libraries

viem · @celo/attribution-tags · @selfxyz/agent-sdk · @x402/core, @x402/evm, @x402/express, @x402/fetch · @altananetwork/sdk · express
