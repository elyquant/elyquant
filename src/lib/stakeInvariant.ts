import { formatEther } from "viem";

/*
 * The beacon's money rule, read live on /api/proof: every wei the beacon holds is a contributor's stake (still listed or
 * waiting to be withdrawn) or HYPE locked by a slash. All three values are read at the same block.
 */
export const STAKE_RULE = "balance == totalStake + locked";

export function stakeInvariant(balance: bigint, totalStake: bigint, locked: bigint, block: number) {
  return {
    rule: STAKE_RULE,
    block,
    balanceHype: formatEther(balance),
    totalStakeHype: formatEther(totalStake),
    lockedHype: formatEther(locked),
    holds: balance === totalStake + locked,
  };
}
