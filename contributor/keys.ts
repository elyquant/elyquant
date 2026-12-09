/*
 * A contributor's two secrets live in files on the operator's machine. The code only ever receives their PATHS through the
 * environment and never prints, logs or sends their contents:
 *   ELYQUANT_CONTRIBUTOR_SEED_PATH     two lines: the 32-byte hash-chain seed as 0x + 64 hex, then the chain length (an
 *                                      integer, e.g. 100000). Written by `npm run contributor:keygen -- <new file>`.
 *   ELYQUANT_CONTRIBUTOR_GAS_KEY_PATH  0x + 64 hex: the secp256k1 key of the contributor account (it joins, stakes and pays
 *                                      gas for reveals; the stake is returned to this account when it exits).
 * Both files must be readable by their owner only (chmod 600); the daemon refuses anything looser.
 */
import { readFileSync, statSync } from "node:fs";
import { HashChain } from "../src/lib/beacon.ts";

export type KeyStatus = { ok: true } | { ok: false; reason: string };

export function keyPaths(env: NodeJS.ProcessEnv = process.env) {
  return { seed: env.ELYQUANT_CONTRIBUTOR_SEED_PATH?.trim() || "", gas: env.ELYQUANT_CONTRIBUTOR_GAS_KEY_PATH?.trim() || "" };
}

/** Describes problems with a key file without reading more than its size and mode. */
export function checkFile(path: string, label: string): string | null {
  if (!path) return `${label} is not set`;
  try {
    const st = statSync(path);
    if (!st.isFile()) return `${label} does not point at a file`;
    if ((st.mode & 0o077) !== 0) return `${label} is readable by other users; run chmod 600 on it`;
    return null;
  } catch {
    return `${label} points at a file that does not exist`;
  }
}

export function keysConfigured(env: NodeJS.ProcessEnv = process.env): KeyStatus {
  const p = keyPaths(env);
  const problem = checkFile(p.seed, "ELYQUANT_CONTRIBUTOR_SEED_PATH") ?? checkFile(p.gas, "ELYQUANT_CONTRIBUTOR_GAS_KEY_PATH");
  return problem ? { ok: false, reason: problem } : { ok: true };
}

const HEX64 = /^0x[0-9a-fA-F]{64}$/;

/** Parses a seed file's text (seed line + length line). */
export function parseSeedFile(text: string): { seed: `0x${string}`; length: number } {
  const [seed, len] = text.trim().split(/\r?\n/).map((l) => l.trim());
  if (!seed || !HEX64.test(seed)) throw new Error("ELYQUANT_CONTRIBUTOR_SEED_PATH: the first line must be 0x followed by 64 hex characters.");
  const length = Number(len);
  if (!Number.isInteger(length) || length < 10 || length > 5_000_000) throw new Error("ELYQUANT_CONTRIBUTOR_SEED_PATH: the second line must be the chain length (10 to 5,000,000).");
  return { seed: seed as `0x${string}`, length };
}

/** Loads the hash chain. The seed stays inside the returned object; only the tip and requested positions come out. */
export function loadChain(path: string): HashChain {
  const { seed, length } = parseSeedFile(readFileSync(path, "utf8"));
  return new HashChain(seed, length);
}

export function loadGasKey(path: string): `0x${string}` {
  const raw = readFileSync(path, "utf8").trim();
  if (!HEX64.test(raw)) throw new Error("ELYQUANT_CONTRIBUTOR_GAS_KEY_PATH: the file must hold 0x followed by 64 hex characters.");
  return raw as `0x${string}`;
}
