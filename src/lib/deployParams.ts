import { formatEther, parseEther } from "viem";

/*
 * Constructor values typed on /deploy, checked with the same rules as the ElyquantBeacon constructor
 * (minStake > 0, 0 < slash <= minStake, 30 s <= window <= 1 day, 1 <= k <= 16) so a bad value is refused before the wallet
 * prompt instead of reverting on chain.
 */
export type BeaconArgs = { minStake: bigint; slashAmount: bigint; revealWindow: number; minReveals: number };
export type DeployFields = { minStake: string; slashAmount: string; revealWindow: string; minReveals: string };

const MAX_UINT128 = (1n << 128n) - 1n;

export const fieldsFrom = (p: BeaconArgs): DeployFields => ({
  minStake: formatEther(p.minStake),
  slashAmount: formatEther(p.slashAmount),
  revealWindow: String(p.revealWindow),
  minReveals: String(p.minReveals),
});

const hype = (v: string): bigint | null => {
  if (!/^\d+(\.\d{1,18})?$/.test(v.trim())) return null;
  return parseEther(v.trim());
};

export function parseDeployFields(f: DeployFields): { ok: true; args: BeaconArgs } | { ok: false; error: string } {
  const minStake = hype(f.minStake);
  const slashAmount = hype(f.slashAmount);
  if (minStake === null || minStake === 0n || minStake > MAX_UINT128) return { ok: false, error: "minStake must be a HYPE amount above 0." };
  if (slashAmount === null || slashAmount === 0n) return { ok: false, error: "slash must be a HYPE amount above 0." };
  if (slashAmount > minStake) return { ok: false, error: "slash cannot be larger than minStake." };
  if (!/^\d+$/.test(f.revealWindow.trim())) return { ok: false, error: "window must be whole seconds." };
  const revealWindow = Number(f.revealWindow.trim());
  if (revealWindow < 30 || revealWindow > 86_400) return { ok: false, error: "window must be 30 to 86,400 seconds." };
  if (!/^\d+$/.test(f.minReveals.trim())) return { ok: false, error: "k must be a whole number." };
  const minReveals = Number(f.minReveals.trim());
  if (minReveals < 1 || minReveals > 16) return { ok: false, error: "k must be 1 to 16." };
  return { ok: true, args: { minStake, slashAmount, revealWindow, minReveals } };
}

export const sameArgs = (a: BeaconArgs, b: BeaconArgs) =>
  a.minStake === b.minStake && a.slashAmount === b.slashAmount && a.revealWindow === b.revealWindow && a.minReveals === b.minReveals;
