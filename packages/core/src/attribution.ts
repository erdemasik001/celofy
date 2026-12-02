import { toDataSuffix, verifyTx, type DecodedSuffix } from "@celo/attribution-tags";
import type { Address, Hex } from "viem";
import { ConfigError, loadEnv, type Target } from "./env.js";

/** Used only off mainnet (fork, Sepolia) when no Loops code is configured. Never credited by anyone. */
export const DEV_ATTRIBUTION_CODE = "celofy_dev";

/**
 * The ERC-8021 code every Celofy transaction carries.
 *
 * On mainnet the Loops-issued `LOOPS_ATTRIBUTION_CODE` is mandatory: an
 * untagged mainnet transaction can never be credited later, so we refuse to
 * build a mainnet wallet at all without it. Off mainnet a dev code stands in.
 */
export function attributionCode(target: Target): string {
  loadEnv();
  const configured = process.env.LOOPS_ATTRIBUTION_CODE?.trim();
  if (target === "celo" && !configured) {
    throw new ConfigError(
      "LOOPS_ATTRIBUTION_CODE is not set. Refusing to build a Celo mainnet wallet: " +
        "every mainnet transaction must carry the Loops attribution tag.",
    );
  }
  const code = configured || DEV_ATTRIBUTION_CODE;
  try {
    toDataSuffix(code);
  } catch (err) {
    throw new ConfigError(
      `LOOPS_ATTRIBUTION_CODE is not a valid ERC-8021 code (lowercase letters, digits, underscores, max 32 bytes): ${(err as Error).message}`,
    );
  }
  return code;
}

/** The raw suffix for a code, e.g. for gas estimation. Sending always goes through the wallet factory. */
export function attributionSuffix(code: string): Hex {
  return toDataSuffix(code);
}

/** The client shape `verifyTx` needs; viem's PublicClient satisfies it. */
export type TagReader = Parameters<typeof verifyTx>[0]["client"];

export type TagCheck = {
  hash: Hex;
  ok: boolean;
  /** Codes found in the transaction, or null when none were found (or the read failed). */
  decoded: DecodedSuffix | null;
  /** Why the check failed. */
  reason?: string;
};

/**
 * Checks that each transaction carries `code`. For relayed transactions
 * (Altana intents, ERC-4337 bundles) `verifyTx` reads the tag inside the
 * executed intent and reports the account to credit as `sender`; pass
 * `expectSender` to require that it is ours.
 */
export async function checkTags(
  client: TagReader,
  hashes: readonly Hex[],
  code: string,
  opts: { expectSender?: Address } = {},
): Promise<TagCheck[]> {
  return Promise.all(
    hashes.map(async (hash): Promise<TagCheck> => {
      const decoded = await verifyTx({ client, hash });
      if (!decoded) return { hash, ok: false, decoded, reason: "no attribution tag found (or the transaction did not execute)" };
      if (!decoded.codes.includes(code)) {
        return { hash, ok: false, decoded, reason: `tag present but without our code (found: ${decoded.codes.join(",")})` };
      }
      if (opts.expectSender && decoded.sender && decoded.sender.toLowerCase() !== opts.expectSender.toLowerCase()) {
        return { hash, ok: false, decoded, reason: `credited to ${decoded.sender}, expected ${opts.expectSender}` };
      }
      return { hash, ok: true, decoded };
    }),
  );
}

export class UntaggedTransactionError extends Error {
  override name = "UntaggedTransactionError";
  constructor(readonly failures: TagCheck[]) {
    super(`Untagged or mis-tagged transactions:\n${failures.map((f) => `  ${f.hash}: ${f.reason}`).join("\n")}`);
  }
}

/** Every script ends with this: it throws if any transaction it sent is not tagged with our code. */
export async function assertTagged(
  client: TagReader,
  hashes: readonly Hex[],
  code: string,
  opts: { expectSender?: Address } = {},
): Promise<TagCheck[]> {
  const checks = await checkTags(client, hashes, code, opts);
  const failures = checks.filter((c) => !c.ok);
  if (failures.length > 0) throw new UntaggedTransactionError(failures);
  return checks;
}
