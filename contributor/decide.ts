/*
 * What a contributor does on one pass, as a pure function of what it read from the chain (unit tested in decide.test.ts):
 *   - reveal its next value when it is expected in the open round, has not revealed yet and the window has at least
 *     REVEAL_MARGIN_S seconds left (a reveal that lands after the window would only burn gas);
 *   - finalize the open round once its window has closed, after a stagger of STAGGER_S seconds per position in the member
 *     list, so several contributors do not all send the same finalize;
 *   - otherwise wait.
 */

export const REVEAL_MARGIN_S = 15;
export const STAGGER_S = 20;

export type Me = { member: boolean; activeFrom: bigint; exitRound: bigint; reveals: bigint; lastValue: `0x${string}` };
export type View = {
  now: number;
  round: bigint;
  closesAt: number;
  me: Me;
  /** The value this contributor already revealed in the open round (zero when none). */
  myReveal: `0x${string}`;
  /** Position of this contributor in the sorted member list (0-based), or -1 when not a member. */
  position: number;
};

export type Action =
  | { kind: "reveal"; round: bigint; seq: bigint }
  | { kind: "finalize"; round: bigint }
  | { kind: "wait"; seconds: number; why: string };

const ZERO = /^0x0{64}$/;

export function expected(me: Me, round: bigint) {
  return me.member && me.activeFrom <= round && (me.exitRound === 0n || round < me.exitRound);
}

export function decide(v: View): Action {
  const left = v.closesAt - v.now;
  if (left > 0) {
    if (expected(v.me, v.round) && ZERO.test(v.myReveal)) {
      if (left >= REVEAL_MARGIN_S) return { kind: "reveal", round: v.round, seq: v.me.reveals + 1n };
      return { kind: "wait", seconds: left, why: `only ${left}s left in round ${v.round}: too late to reveal before the window closes` };
    }
    return { kind: "wait", seconds: left, why: expected(v.me, v.round) ? `revealed in round ${v.round}; window closes in ${left}s` : `not expected in round ${v.round}` };
  }
  const delay = Math.max(0, v.position) * STAGGER_S;
  if (-left >= delay) return { kind: "finalize", round: v.round };
  return { kind: "wait", seconds: delay + left, why: `round ${v.round} closed; finalizing after a ${delay}s stagger` };
}
