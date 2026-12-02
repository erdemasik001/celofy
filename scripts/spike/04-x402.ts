/**
 * Spike 4: Self gate in front of an x402 paywall, on one local Express server.
 *
 * Order on the route: Self auth (who is asking?) -> x402 paywall (pay) -> handler.
 * An agent with no fresh Self proof is turned away before a payment is even requested.
 *
 *   pnpm spike:x402                          rejection cases only; no funds, no API key.
 *                                            The Self verifier reads the real mainnet registry.
 *   pnpm spike:x402 --send --buyer <key>     adds the paid cases on mainnet: 0.01 USDC through
 *                                            api.x402.celo.org. Needs X402_API_KEY and a
 *                                            Self-verified buyer key holding USDC.
 *   options: --pay-to <key name>             receiver of the payment (default deployer)
 *
 * Cases:
 *   A  no Self headers                       -> 401
 *   B  signed by an unregistered key         -> 401 (registry says: not an agent)
 *   C1 verified agent, headers signed once   -> 401 replay on the paid retry, nothing settles
 *   C2 verified agent, re-signed per attempt -> 200 + settlement tx
 */
import type { AddressInfo } from "node:net";
import {
  CELO_MAINNET,
  celoscanTx,
  ConfigError,
  createCeloPublicClient,
  loadAccount,
  loadPrivateKey,
  readSelfAgent,
  requireEnv,
  X402_ASSETS,
  X402_FACILITATOR_URL,
} from "@celofy/core";
import { SelfAgent, SelfAgentVerifier } from "@selfxyz/agent-sdk";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactEvmScheme as ExactEvmClientScheme } from "@x402/evm/exact/client";
import { ExactEvmScheme as ExactEvmServerScheme } from "@x402/evm/exact/server";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { decodePaymentResponseHeader, wrapFetchWithPayment, x402Client } from "@x402/fetch";
import express from "express";
import { erc20Abi, parseEventLogs, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { banner, flag, fmtUsd6, parseTarget, run } from "../lib/cli.js";
import { recordEvidence } from "../lib/evidence.js";
import { selfSignedFetch } from "../lib/self-fetch.js";

const PRICE = 10_000n; // 0.01 USDC (6 decimals)
const ROUTE = "/spike/verify";

type Outcome = { name: string; expected: number; status: number; note: string };

async function main(): Promise<void> {
  const target = parseTarget();
  banner("Spike 4: Self gate + x402 paywall", target);
  if (target === "celo-sepolia") throw new ConfigError("This spike targets mainnet (the Self verifier reads the mainnet registry).");
  const paid = target === "celo";

  const payTo = loadAccount(flag("pay-to") ?? "deployer").address;
  const apiKey = paid ? requireEnv("X402_API_KEY") : undefined;

  // ---- seller ----
  const verifier = SelfAgentVerifier.create().network("mainnet").sybilLimit(0).build();
  const facilitator = new HTTPFacilitatorClient({
    url: X402_FACILITATOR_URL,
    createAuthHeaders: async () => {
      const h: Record<string, string> = apiKey ? { "X-API-Key": apiKey } : {};
      return { verify: h, settle: h, supported: h };
    },
  });
  const resourceServer = new x402ResourceServer(facilitator);
  resourceServer.register("eip155:*", new ExactEvmServerScheme());

  const app = express();
  // Self signs the exact body bytes: keep them.
  app.use(express.json({ verify: (req, _res, buf) => ((req as { rawBody?: Buffer }).rawBody = buf) }));
  app.use(ROUTE, verifier.auth());
  app.use(
    paymentMiddleware(
      {
        [`POST ${ROUTE}`]: {
          accepts: [
            {
              scheme: "exact",
              network: CELO_MAINNET.caip2,
              payTo,
              price: {
                amount: PRICE.toString(),
                asset: X402_ASSETS.usdc.address,
                extra: { name: X402_ASSETS.usdc.name, version: X402_ASSETS.usdc.version },
              },
            },
          ],
          description: "Celofy spike: one verification",
        },
      },
      resourceServer,
    ),
  );
  app.post(ROUTE, (req, res) => {
    res.json({ ok: true, agentId: String(req.agent?.agentId ?? "") });
  });

  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", () => r()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}${ROUTE}`;
  const body = JSON.stringify({ chainId: 42220, address: CELO_MAINNET.erc8004Identity });
  const post = { method: "POST", headers: { "content-type": "application/json" }, body } as const;
  const outcomes: Outcome[] = [];
  const note = async (res: Response) => (await res.text()).slice(0, 120).replace(/\s+/g, " ");

  try {
    // A: no Self headers
    const a = await fetch(url, post);
    outcomes.push({ name: "A no Self headers", expected: 401, status: a.status, note: await note(a) });

    // B: a real signature from a key that is not a Self agent
    const stranger = new SelfAgent({ privateKey: generatePrivateKey(), network: "mainnet" });
    const b = await selfSignedFetch(stranger)(url, post);
    outcomes.push({ name: "B unregistered agent", expected: 401, status: b.status, note: await note(b) });

    if (paid) {
      const buyerName = flag("buyer");
      if (!buyerName) throw new ConfigError("--send needs --buyer <key name> (a Self-verified agent key holding USDC).");
      const buyerKey = loadPrivateKey(buyerName);
      const buyerAccount = privateKeyToAccount(buyerKey);
      const pub = createCeloPublicClient("celo");
      const self = await readSelfAgent(pub, "celo", buyerAccount.address);
      if (!self.human) throw new ConfigError(`${buyerName} (${buyerAccount.address}) has no fresh Self proof.`);
      const usdc = await pub.readContract({ address: CELO_MAINNET.usdc, abi: erc20Abi, functionName: "balanceOf", args: [buyerAccount.address] });
      console.log(`buyer      ${buyerName} ${buyerAccount.address} (Self agentId ${self.agentId}), USDC ${fmtUsd6(usdc)}`);
      console.log(`payTo      ${payTo}, price ${fmtUsd6(PRICE)} USDC per call (C2 pays once)`);
      if (usdc < PRICE) throw new Error("Buyer has less than 0.01 USDC.");

      const buyer = new SelfAgent({ privateKey: buyerKey, network: "mainnet" });
      const payer = new x402Client();
      payer.setSpendControls({
        allowedAssets: [{ network: CELO_MAINNET.caip2, asset: CELO_MAINNET.usdc, maxAmountPerPayment: PRICE.toString() }],
      });
      payer.register("eip155:*", new ExactEvmClientScheme(buyerAccount, { rpcUrl: "https://forno.celo.org" }));

      // C1: Self headers signed once and reused by the x402 retry
      const signedOnce = await buyer.signRequest("POST", url, body);
      const c1 = await wrapFetchWithPayment(fetch, payer)(url, { ...post, headers: { ...post.headers, ...signedOnce } });
      outcomes.push({ name: "C1 signed once (naive)", expected: 401, status: c1.status, note: await note(c1) });

      // C2: re-signed per attempt
      const c2 = await wrapFetchWithPayment(selfSignedFetch(buyer), payer)(url, post);
      const header = c2.headers.get("PAYMENT-RESPONSE") ?? c2.headers.get("X-PAYMENT-RESPONSE");
      outcomes.push({ name: "C2 re-signed per attempt", expected: 200, status: c2.status, note: await note(c2) });
      if (c2.status === 200 && header) {
        const settlement = decodePaymentResponseHeader(header);
        const tx = settlement.transaction as Hex;
        const receipt = await pub.waitForTransactionReceipt({ hash: tx });
        const transfers = parseEventLogs({ abi: erc20Abi, logs: receipt.logs, eventName: "Transfer" }).filter(
          (l) => l.address.toLowerCase() === CELO_MAINNET.usdc.toLowerCase() && l.args.to.toLowerCase() === payTo.toLowerCase(),
        );
        console.log(`settlement ${tx} ${celoscanTx(tx)}`);
        console.log(`           USDC to payTo: ${transfers.map((t) => fmtUsd6(t.args.value)).join(", ") || "none found"}`);
        recordEvidence(target, {
          step: "P0 spike 4",
          claim: `x402 payment of 0.01 USDC from Self-verified agent ${self.agentId} to ${payTo} via api.x402.celo.org (settlement is untagged by design; payTo goes in the Loops form)`,
          tx,
          command: `pnpm spike:x402 --send --buyer ${buyerName}`,
        });
      }
    }
  } finally {
    server.close();
  }

  console.log("");
  for (const o of outcomes) {
    const ok = o.status === o.expected;
    console.log(`${ok ? "✓" : "✗"} ${o.name.padEnd(28)} ${o.status} (expected ${o.expected})  ${o.note}`);
  }
  if (outcomes.some((o) => o.status === 402 && o.name.startsWith("A"))) throw new Error("Paywall ran before the Self gate.");
  if (outcomes.some((o) => o.status !== o.expected)) throw new Error("Some cases did not behave as expected.");
}

run(main);
