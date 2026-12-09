import { test } from "node:test";
import assert from "node:assert/strict";
import { keccak256, type Hex } from "viem";
import { repeats, HashChain, hashForward, linkHolds, packedRound, prizeShares, roundOutput, sortReveals, usableRound, winnerIndexes } from "./beacon";

const A = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as Hex;
const V = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as Hex;

test("hash chain positions and checkpoints agree with plain hashing", () => {
  const seed = V(7);
  const c = new HashChain(seed, 2500, 1000);
  assert.equal(c.tip, hashForward(seed, 2500));
  assert.equal(c.position(1234), hashForward(seed, 1234));
  assert.equal(keccak256(c.reveal(1)), c.tip);
  for (let k = 2; k < 6; k++) assert.equal(linkHolds(c.reveal(k), c.reveal(k - 1)), true);
  assert.equal(linkHolds(c.reveal(3), c.reveal(1)), false);
});

test("output packs uint256 round then (address, value) pairs sorted by address", () => {
  const reveals = [
    { contributor: A(0x30), value: V(3) },
    { contributor: A(0x10), value: V(1) },
    { contributor: A(0x20), value: V(2) },
  ];
  assert.deepEqual(sortReveals(reveals).map((r) => r.contributor), [A(0x10), A(0x20), A(0x30)]);
  const packed = packedRound(9n, reveals);
  assert.equal(packed.length, 2 + 64 + 3 * (40 + 64));
  assert.equal(packed.slice(2, 66), V(9).slice(2));
  assert.equal(packed.slice(66, 106), A(0x10).slice(2));
  assert.equal(roundOutput(9n, reveals), keccak256(packed));
  // Order of input does not matter; the round number does.
  assert.equal(roundOutput(9n, [...reveals].reverse()), roundOutput(9n, reveals));
  assert.notEqual(roundOutput(10n, reveals), roundOutput(9n, reveals));
});

test("winner indexes are distinct and stable", () => {
  const seed = V(0xabc);
  const w = winnerIndexes(seed, 1n, 500, 3);
  assert.equal(new Set(w).size, 3);
  assert.deepEqual(winnerIndexes(seed, 1n, 500, 3), w);
  assert.notDeepEqual(winnerIndexes(seed, 2n, 500, 3), w);
  const all = winnerIndexes(seed, 1n, 25, 25);
  assert.deepEqual([...all].sort((a, b) => a - b), Array.from({ length: 25 }, (_, i) => i));
});

test("prize shares add up, remainder to winner 0", () => {
  assert.deepEqual(prizeShares(10n, 3), [4n, 3n, 3n]);
  assert.equal(prizeShares(1_000_000_000_000_000_001n, 7).reduce((a, b) => a + b, 0n), 1_000_000_000_000_000_001n);
});

test("usable round: first final at or after the target, never an open or failed one", () => {
  assert.equal(usableRound(10n, [2, 2, 1, 1]).round, 12n);
  assert.equal(usableRound(10n, [2, 0]).round, null);
  assert.equal(usableRound(10n, []).round, null);
  assert.equal(usableRound(10n, Array(64).fill(2)).round, null);
});

test("repeats are flagged", () => {
  const d = repeats([A(1), A(2), A(1)]);
  assert.equal(d.get(A(1)), 2);
  assert.equal(d.size, 1);
});
