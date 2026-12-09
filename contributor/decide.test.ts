import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, expected, REVEAL_MARGIN_S, STAGGER_S, type Me, type View } from "./decide.ts";

const ZERO = `0x${"0".repeat(64)}` as const;
const me = (over: Partial<Me> = {}): Me => ({ member: true, activeFrom: 2n, exitRound: 0n, reveals: 4n, lastValue: `0x${"1".repeat(64)}`, ...over });
const view = (over: Partial<View> = {}): View => ({ now: 1000, round: 5n, closesAt: 1300, me: me(), myReveal: ZERO, position: 0, ...over });

test("expected follows activeFrom and exitRound", () => {
  assert.equal(expected(me(), 5n), true);
  assert.equal(expected(me({ activeFrom: 6n }), 5n), false);
  assert.equal(expected(me({ exitRound: 5n }), 5n), false);
  assert.equal(expected(me({ exitRound: 6n }), 5n), true);
  assert.equal(expected(me({ member: false }), 5n), false);
});

test("reveals the next value while the window is open", () => {
  assert.deepEqual(decide(view()), { kind: "reveal", round: 5n, seq: 5n });
});

test("does not reveal twice, nor when not expected", () => {
  assert.equal(decide(view({ myReveal: `0x${"2".repeat(64)}` })).kind, "wait");
  assert.equal(decide(view({ me: me({ activeFrom: 6n }) })).kind, "wait");
});

test("does not reveal in the last seconds of a window", () => {
  const a = decide(view({ now: 1300 - REVEAL_MARGIN_S + 1 }));
  assert.equal(a.kind, "wait");
});

test("finalizes after the window with a stagger per member position", () => {
  assert.deepEqual(decide(view({ now: 1300 })), { kind: "finalize", round: 5n });
  assert.equal(decide(view({ now: 1300, position: 2 })).kind, "wait");
  assert.deepEqual(decide(view({ now: 1300 + 2 * STAGGER_S, position: 2 })), { kind: "finalize", round: 5n });
  // A non-member (position -1) finalizes without a stagger.
  assert.deepEqual(decide(view({ now: 1301, position: -1, me: me({ member: false }) })), { kind: "finalize", round: 5n });
});
