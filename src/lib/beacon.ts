import { encodeAbiParameters, encodePacked, keccak256, type Hex } from "viem";

/*
 * The beacon's arithmetic, written once and used by the browser proof, the server views, the contributor daemon and the
 * tests. Every function here is pure and matches ElyquantBeacon / ElyquantRaffle byte for byte:
 *   link:    keccak256(value) == previous value (the committed tip for a contributor's first reveal)
 *   output:  keccak256(abi.encodePacked(uint256 round, address_1, bytes32 value_1, address_2, bytes32 value_2, ...))
 *            over the contributors who revealed, sorted by address ascending
 *   winners: partial Fisher-Yates over entrant indexes, j = k + uint256(keccak256(abi.encode(output, raffleId, k))) % (n - k)
 */

export const STATUS = { open: 0, final: 1, failed: 2 } as const;
export type StatusName = "open" | "final" | "failed";
export const statusName = (s: number): StatusName => (s === 1 ? "final" : s === 2 ? "failed" : "open");

export type Reveal = { contributor: Hex; value: Hex };

/** keccak256 of a single bytes32, as the contract hashes a revealed value. */
export const hashValue = (value: Hex): Hex => keccak256(value);

/** True when `value` is the preimage of `prev`. */
export const linkHolds = (value: Hex, prev: Hex) => hashValue(value).toLowerCase() === prev.toLowerCase();

/** Reveals sorted the way the contract iterates its members: by address, ascending (numerically = lowercase hex order). */
export function sortReveals(reveals: Reveal[]): Reveal[] {
  return [...reveals].sort((a, b) => {
    const x = BigInt(a.contributor);
    const y = BigInt(b.contributor);
    return x < y ? -1 : x > y ? 1 : 0;
  });
}

/** The exact bytes the contract hashes for a round. */
export function packedRound(round: bigint, reveals: Reveal[]): Hex {
  const sorted = sortReveals(reveals);
  const types: ("uint256" | "address" | "bytes32")[] = ["uint256"];
  const values: (bigint | Hex)[] = [round];
  for (const r of sorted) {
    types.push("address", "bytes32");
    values.push(r.contributor, r.value);
  }
  return encodePacked(types, values);
}

export const roundOutput = (round: bigint, reveals: Reveal[]): Hex => keccak256(packedRound(round, reveals));

/** Winner indexes for a raffle (same as ElyquantRaffle.previewWinners). */
export function winnerIndexes(seed: Hex, raffleId: bigint, n: number, winners: number): number[] {
  if (winners < 1 || winners > n) throw new Error("winners must be between 1 and the number of entrants");
  const slot = new Map<number, number>();
  const at = (i: number) => slot.get(i) ?? i;
  const picks: number[] = [];
  for (let k = 0; k < winners; k++) {
    const h = BigInt(keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }, { type: "uint256" }], [seed, raffleId, BigInt(k)])));
    const j = k + Number(h % BigInt(n - k));
    const atK = at(k);
    const atJ = at(j);
    slot.set(j, atK);
    slot.set(k, atJ);
    picks.push(atJ);
  }
  return picks;
}

/** Prize split of a draw: equal shares, the division remainder to winner 0. */
export function prizeShares(prize: bigint, winners: number): bigint[] {
  const share = prize / BigInt(winners);
  const rest = prize - share * BigInt(winners);
  return Array.from({ length: winners }, (_, k) => (k === 0 ? share + rest : share));
}

/** The first usable round for a raffle given the statuses from targetRound on (null while undecided or when none is usable). */
export function usableRound(target: bigint, statuses: number[], maxSkip = 64): { round: bigint | null; reason: string } {
  for (let i = 0; i < Math.min(statuses.length, maxSkip); i++) {
    if (statuses[i] === STATUS.final) return { round: target + BigInt(i), reason: "first final round at or after the target" };
    if (statuses[i] === STATUS.open) return { round: null, reason: `round ${target + BigInt(i)} is not finalized yet` };
  }
  if (statuses.length >= maxSkip) return { round: null, reason: `${maxSkip} rounds from the target all failed` };
  return { round: null, reason: "the beacon has not reached the target round yet" };
}

/** Repeated entrants (allowed by the contract, flagged by the site): address -> how many times it appears. */
export function repeats(entrants: Hex[]): Map<string, number> {
  const seen = new Map<string, number>();
  for (const e of entrants) seen.set(e.toLowerCase(), (seen.get(e.toLowerCase()) ?? 0) + 1);
  return new Map([...seen].filter(([, n]) => n > 1));
}

// ------------------------------------------------------------------ hash chains (contributor side)

/** x0 = seed, x(i+1) = keccak256(x(i)); returns x(steps). */
export function hashForward(seed: Hex, steps: number): Hex {
  let x = seed;
  for (let i = 0; i < steps; i++) x = keccak256(x);
  return x;
}

/**
 * A hash chain kept as checkpoints, so any position is a short walk from the nearest checkpoint below it.
 * position(0) = seed, position(length) = tip. The contributor's k-th reveal (k = 1, 2, ...) is position(length - k).
 */
export class HashChain {
  readonly tip: Hex;
  private readonly marks: Hex[] = [];
  constructor(
    seed: Hex,
    readonly length: number,
    readonly every = 1000,
  ) {
    if (!/^0x[0-9a-fA-F]{64}$/.test(seed)) throw new Error("the seed must be 32 bytes of hex");
    if (!Number.isInteger(length) || length < 2) throw new Error("the chain length must be at least 2");
    let x = seed;
    for (let i = 0; i <= length; i++) {
      if (i % every === 0) this.marks.push(x);
      if (i === length) break;
      x = keccak256(x);
    }
    this.tip = x;
  }
  position(i: number): Hex {
    if (!Number.isInteger(i) || i < 0 || i > this.length) throw new Error("position outside the chain");
    const m = Math.floor(i / this.every);
    let x = this.marks[m];
    for (let s = m * this.every; s < i; s++) x = keccak256(x);
    return x;
  }
  /** The value of the k-th reveal (k >= 1). */
  reveal(k: number): Hex {
    if (k < 1 || k >= this.length) throw new Error(`reveal ${k} is outside this chain (length ${this.length}); exit and join with a new seed`);
    return this.position(this.length - k);
  }
}
