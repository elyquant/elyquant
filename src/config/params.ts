/*
 * Constructor parameters of ElyquantBeacon on Elysium, fixed at deployment (no function can change them later).
 * The /deploy page, scripts/verify-deployment.mjs and the docs read them from here.
 *   minStake      0.05 HYPE   smallest stake join() accepts
 *   slashAmount   0.005 HYPE  burned for each round an expected contributor does not reveal in
 *   revealWindow  600 s       a round accepts reveals for 10 minutes after it opens
 *   minReveals    2           reveals a round needs to produce an output (k)
 */
export const BEACON_PARAMS = {
  minStake: 50_000_000_000_000_000n,
  slashAmount: 5_000_000_000_000_000n,
  revealWindow: 600,
  minReveals: 2,
} as const;

/** Constants of ElyquantRaffle (in the code, not constructor arguments). */
export const RAFFLE_LIMITS = { maxEntrants: 2000, maxWinners: 50, maxSkip: 64, refundDelayDays: 7 } as const;
