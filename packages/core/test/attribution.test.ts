import { toDataSuffix } from "@celo/attribution-tags";
import { custom, parseTransaction, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  assertTagged,
  attributionCode,
  checkTags,
  ConfigError,
  createAltanaClient,
  createTaggedWalletClient,
  DEV_ATTRIBUTION_CODE,
  UntaggedTransactionError,
} from "../src/index.js";

// anvil's well-known first dev key; never funded on any real chain we use.
const TEST_KEY: Hex = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const account = privateKeyToAccount(TEST_KEY);

let saved: string | undefined;
beforeEach(() => {
  saved = process.env.LOOPS_ATTRIBUTION_CODE;
});
afterEach(() => {
  if (saved === undefined) delete process.env.LOOPS_ATTRIBUTION_CODE;
  else process.env.LOOPS_ATTRIBUTION_CODE = saved;
});

describe("attributionCode", () => {
  it("refuses mainnet without a Loops code", () => {
    process.env.LOOPS_ATTRIBUTION_CODE = "";
    expect(() => attributionCode("celo")).toThrow(ConfigError);
    expect(() => createTaggedWalletClient("celo", account)).toThrow(ConfigError);
    expect(() => createAltanaClient("celo", { agentIdentity: false })).toThrow(ConfigError);
  });

  it("falls back to the dev code off mainnet", () => {
    process.env.LOOPS_ATTRIBUTION_CODE = "";
    expect(attributionCode("fork")).toBe(DEV_ATTRIBUTION_CODE);
    expect(attributionCode("celo-sepolia")).toBe(DEV_ATTRIBUTION_CODE);
  });

  it("rejects a malformed code", () => {
    process.env.LOOPS_ATTRIBUTION_CODE = "Not-Valid";
    expect(() => attributionCode("celo")).toThrow(ConfigError);
  });

  it("uses the configured code everywhere", () => {
    process.env.LOOPS_ATTRIBUTION_CODE = "celo_test123";
    expect(attributionCode("celo")).toBe("celo_test123");
    expect(attributionCode("fork")).toBe("celo_test123");
  });

  it("does not build an Altana client for a local fork", () => {
    expect(() => createAltanaClient("fork", { agentIdentity: false })).toThrow(ConfigError);
  });
});

/** A transport that answers the reads viem needs and captures the signed transaction. */
function capturingTransport() {
  const sent: Hex[] = [];
  const transport = custom({
    async request({ method, params }: { method: string; params?: unknown }) {
      switch (method) {
        case "eth_chainId":
          return "0xa4ec";
        case "eth_getTransactionCount":
          return "0x0";
        case "eth_estimateGas":
          return "0x7530";
        case "eth_gasPrice":
        case "eth_maxPriorityFeePerGas":
          return "0x3b9aca00";
        case "eth_getBlockByNumber":
          return { number: "0x1", baseFeePerGas: "0x3b9aca00", timestamp: "0x0", transactions: [] };
        case "eth_sendRawTransaction":
          sent.push((params as Hex[])[0]!);
          return `0x${"11".repeat(32)}`;
        default:
          throw new Error(`unexpected RPC ${method}`);
      }
    },
  });
  return { transport, sent };
}

describe("createTaggedWalletClient", () => {
  it("appends the attribution suffix to a plain value transfer", async () => {
    process.env.LOOPS_ATTRIBUTION_CODE = "celo_test123";
    const { transport, sent } = capturingTransport();
    const wallet = createTaggedWalletClient("celo", account, { transport });
    await wallet.sendTransaction({ to: account.address, value: 0n });
    expect(sent).toHaveLength(1);
    const tx = parseTransaction(sent[0]!);
    expect(tx.data).toBe(toDataSuffix("celo_test123"));
  });

  it("appends the suffix after contract call data", async () => {
    process.env.LOOPS_ATTRIBUTION_CODE = "celo_test123";
    const { transport, sent } = capturingTransport();
    const wallet = createTaggedWalletClient("celo", account, { transport });
    await wallet.sendTransaction({ to: account.address, data: "0xdeadbeef" });
    const tx = parseTransaction(sent[0]!);
    expect(tx.data?.startsWith("0xdeadbeef")).toBe(true);
    expect(tx.data?.endsWith(toDataSuffix("celo_test123").slice(2))).toBe(true);
  });
});

describe("checkTags / assertTagged", () => {
  const tagged = `0x${"aa".repeat(32)}` as Hex;
  const untagged = `0x${"bb".repeat(32)}` as Hex;
  const otherCode = `0x${"cc".repeat(32)}` as Hex;
  const inputs: Record<Hex, Hex> = {
    [tagged]: `0xdeadbeef${toDataSuffix("celo_test123").slice(2)}`,
    [untagged]: "0xdeadbeef",
    [otherCode]: `0x${toDataSuffix("someone_else").slice(2)}`,
  };
  const client = {
    async getTransaction({ hash }: { hash: Hex }) {
      return { input: inputs[hash], to: account.address };
    },
    async getTransactionReceipt() {
      return { status: "success", logs: [] };
    },
  };

  it("passes a transaction tagged with our code", async () => {
    const [check] = await checkTags(client, [tagged], "celo_test123");
    expect(check?.ok).toBe(true);
    expect(check?.decoded?.codes).toEqual(["celo_test123"]);
  });

  it("fails untagged and foreign-tagged transactions", async () => {
    await expect(assertTagged(client, [tagged, untagged, otherCode], "celo_test123")).rejects.toThrow(
      UntaggedTransactionError,
    );
    const checks = await checkTags(client, [untagged, otherCode], "celo_test123");
    expect(checks.map((c) => c.ok)).toEqual([false, false]);
  });
});
