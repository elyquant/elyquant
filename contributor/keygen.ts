/*
 * Creates a new contributor seed file (never overwrites one):
 *   npm run contributor:keygen -- /path/outside/the/repo/contributor-1.seed [chain length, default 100000]
 * The file holds the 32-byte seed (from the OS random source) and the chain length, mode 600. Only the chain TIP is printed:
 * that is the public value to join with. Keep the file and a backup private; whoever holds it can predict this contributor's
 * future values (not anyone else's).
 * The gas key (ELYQUANT_CONTRIBUTOR_GAS_KEY_PATH) is a normal account key: create it in your wallet or with `cast wallet new`,
 * save the private key to a file with chmod 600, and fund the address with HYPE for the stake and gas.
 */
import { randomBytes } from "node:crypto";
import { closeSync, openSync, writeSync } from "node:fs";
import { formatEther, toHex } from "viem";
import { HashChain } from "../src/lib/beacon.ts";
import { BEACON_PARAMS, suggestedJoinStake } from "../src/config/params.ts";

export function writeSeedFile(path: string, length = 100_000) {
  if (!path) throw new Error("usage: npm run contributor:keygen -- <new seed file> [chain length]");
  if (!Number.isInteger(length) || length < 10 || length > 5_000_000) throw new Error("chain length must be 10 to 5,000,000");
  const seed = toHex(randomBytes(32));
  const chain = new HashChain(seed, length);
  // "wx": fail if the file exists, so an existing seed is never replaced.
  const fd = openSync(path, "wx", 0o600);
  try {
    writeSync(fd, `${seed}\n${length}\n`);
  } finally {
    closeSync(fd);
  }
  return { tip: chain.tip, length };
}

/** The join command to print, from the deployed minimum stake (twice the minimum, see params.ts). */
export function joinHint(minStake: bigint = BEACON_PARAMS.minStake) {
  return `join with: npm run contributor -- --join ${formatEther(suggestedJoinStake(minStake))} (minimum stake ${formatEther(minStake)} HYPE)`;
}

if (process.argv[1]?.endsWith("keygen.ts")) {
  const [path, len] = process.argv.slice(2);
  const out = writeSeedFile(path, len ? Number(len) : undefined);
  console.log(JSON.stringify({ written: path, chainLength: out.length, tip: out.tip, next: joinHint() }));
}
