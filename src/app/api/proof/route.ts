import { BRAND, CHAIN, TOKEN, hasGithub } from "@/config/brand";
import { CONTRACTS, beaconLive, raffleLive } from "@/config/contracts";
import { BEACON_PARAMS } from "@/config/params";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { beaconSnapshot } from "@/lib/server/views";
import { rpcBatch } from "@/lib/feeds/rpc";
import { ok } from "@/lib/server/respond";
import ARTIFACTS from "@/lib/contracts/artifacts.json";
import { BEACON_ABI } from "@/lib/abi";
import { STAKE_RULE, stakeInvariant } from "@/lib/stakeInvariant";
import { encodeFunctionData } from "viem";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * GET /api/proof: what anyone can check about this deployment in one request: chain id answered by the RPC, whether code
 * sits at both addresses, the beacon's parameters and state as the chain reports them, the sha256 of this build's creation
 * code (compare with `npm run verify-deployment`), the money rule balance == totalStake + locked read at one block, the token
 * address, the commit and the source. Memoised 15 s, single flight.
 */
let memo: { at: number; value: unknown } | null = null;
let inflight: Promise<unknown> | null = null;
const ZERO = "0x0000000000000000000000000000000000000000";

async function build() {
  let chainId: number | null = null;
  let latest: number | null = null;
  let codes: [boolean | null, boolean | null] = [null, null];
  try {
    const r = await rpcBatch<string>([
      { method: "eth_chainId", params: [] },
      { method: "eth_blockNumber", params: [] },
      { method: "eth_getCode", params: [beaconLive() ? CONTRACTS.beacon : ZERO, "latest"] },
      { method: "eth_getCode", params: [raffleLive() ? CONTRACTS.raffle : ZERO, "latest"] },
    ]);
    chainId = typeof r[0] === "string" ? Number(BigInt(r[0])) : null;
    latest = typeof r[1] === "string" ? Number(BigInt(r[1])) : null;
    codes = [beaconLive() ? typeof r[2] === "string" && r[2].length > 2 : null, raffleLive() ? typeof r[3] === "string" && r[3].length > 2 : null];
  } catch {
    // reported as null below
  }
  const snap = await beaconSnapshot().catch(() => null);
  let invariant: ReturnType<typeof stakeInvariant> | { rule: string; status: string } = { rule: STAKE_RULE, status: "not deployed yet" };
  if (beaconLive() && latest !== null) {
    const at = `0x${latest.toString(16)}`;
    const call = (fn: "totalStake" | "locked") => ({ method: "eth_call", params: [{ to: CONTRACTS.beacon, data: encodeFunctionData({ abi: BEACON_ABI, functionName: fn }) }, at] });
    try {
      const [bal, stake, locked] = await rpcBatch<string>([{ method: "eth_getBalance", params: [CONTRACTS.beacon, at] }, call("totalStake"), call("locked")]);
      invariant = typeof bal === "string" && typeof stake === "string" && typeof locked === "string"
        ? stakeInvariant(BigInt(bal), BigInt(stake), BigInt(locked), latest)
        : { rule: STAKE_RULE, status: "RPC did not answer" };
    } catch {
      invariant = { rule: STAKE_RULE, status: "RPC did not answer" };
    }
  }
  return {
    site: BRAND.url,
    chain: { name: CHAIN.name, expectedChainId: CHAIN.id, chainIdFromRpc: chainId, latestBlock: latest, explorer: CHAIN.explorer },
    contracts: {
      ElyquantBeacon: beaconLive()
        ? { address: CONTRACTS.beacon, deployBlock: CONTRACTS.block, deployTx: CONTRACTS.beaconTx || null, hasCode: codes[0], events: `${CHAIN.explorer}/address/${CONTRACTS.beacon}?tab=logs` }
        : { address: null, status: "not deployed yet", constructorArgs: { minStakeWei: BEACON_PARAMS.minStake.toString(), slashAmountWei: BEACON_PARAMS.slashAmount.toString(), revealWindowS: BEACON_PARAMS.revealWindow, minReveals: BEACON_PARAMS.minReveals } },
      ElyquantRaffle: raffleLive()
        ? { address: CONTRACTS.raffle, deployTx: CONTRACTS.raffleTx || null, hasCode: codes[1], events: `${CHAIN.explorer}/address/${CONTRACTS.raffle}?tab=logs` }
        : { address: null, status: "not deployed yet" },
    },
    build: {
      creationSha256: { ElyquantBeacon: ARTIFACTS.contracts.ElyquantBeacon.sha256, ElyquantRaffle: ARTIFACTS.contracts.ElyquantRaffle.sha256 },
      compiler: ARTIFACTS.compiler,
    },
    beacon: snap && snap.live ? { params: snap.params, openRound: snap.currentRound, lastFinalRound: snap.lastFinalRound, members: snap.members.length, totalStakeHype: snap.totalStakeHype, lockedHype: snap.lockedHype, raffles: snap.raffleCount } : null,
    stakeInvariant: invariant,
    token: { symbol: BRAND.symbol, address: TOKEN.isLive ? BRAND.ca : null, status: TOKEN.isLive ? "live" : "TBA" },
    source: { repository: hasGithub ? BRAND.github : null },
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.NEXT_PUBLIC_COMMIT ?? null,
    readAt: Date.now(),
  };
}

export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 20, 600))) return tooMany();
  if (!memo || Date.now() - memo.at > 15_000) {
    inflight ??= build()
      .then((value) => {
        memo = { at: Date.now(), value };
        return value;
      })
      .finally(() => {
        inflight = null;
      });
    await inflight;
  }
  return ok(memo!.value, 10);
}
