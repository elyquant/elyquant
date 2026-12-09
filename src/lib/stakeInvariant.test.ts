import { test } from "node:test";
import assert from "node:assert/strict";
import { stakeInvariant } from "./stakeInvariant.ts";

test("the beacon money rule holds only when balance equals stakes plus locked", () => {
  const e = 10n ** 18n;
  const okRead = stakeInvariant(3n * e + 5n * 10n ** 16n, 3n * e, 5n * 10n ** 16n, 100);
  assert.deepEqual(okRead, { rule: "balance == totalStake + locked", block: 100, balanceHype: "3.05", totalStakeHype: "3", lockedHype: "0.05", holds: true });
  assert.equal(stakeInvariant(3n * e + 1n, 3n * e, 0n, 100).holds, false);
  assert.equal(stakeInvariant(3n * e, 3n * e, 1n, 100).holds, false);
});
