/*
 * Constructor parameters of ElyquantBeacon on Elysium, fixed at deployment (no function can change them later).
 * These are the values deployed on 9 Dec 2026 (read back from the chain by verify-deployment); scripts/verify-deployment.mjs,
 * /api/proof and the docs read them from here.
 *   minStake      1 HYPE      smallest stake join() accepts (filling all 16 slots costs 16 HYPE)
 *   slashAmount   0.05 HYPE   locked for each round an expected contributor does not reveal in (a stake at the minimum
 *                             is removed after one slash; at 2x the minimum it survives 20 missed rounds)
 *   revealWindow  600 s       a round accepts reveals for 10 minutes after it opens
 *   minReveals    2           reveals a round needs to produce an output (k)
 */
export const BEACON_PARAMS = {
  minStake: 1_000_000_000_000_000_000n,
  slashAmount: 50_000_000_000_000_000n,
  revealWindow: 600,
  minReveals: 2,
} as const;

/** Constants of ElyquantRaffle (in the code, not constructor arguments). */
export const RAFFLE_LIMITS = { maxEntrants: 2000, maxWinners: 50, maxSkip: 64, refundDelayDays: 7 } as const;

/** Stake the contributor tools suggest joining with: twice the minimum, so one slash does not remove the contributor. */
export const suggestedJoinStake = (minStake: bigint = BEACON_PARAMS.minStake) => minStake * 2n;
