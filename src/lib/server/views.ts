import "server-only";
import { formatEther, type Hex } from "viem";
import { CHAIN } from "@/config/brand";
import { CONTRACTS, beaconLive, raffleLive } from "@/config/contracts";
import { BEACON_PARAMS } from "@/config/params";
import { TEAM_CONTRIBUTORS } from "@/config/team";
import { rpc } from "@/lib/feeds/rpc";
import { proveRaffle, proveRound, readRaffle, readRound, type Rpc } from "@/lib/proof";
import { BEACON_ABI } from "@/lib/abi";
import { statusName } from "@/lib/beacon";
import { decodeFunctionResult, encodeFunctionData } from "viem";

/*
 * Server-side reads for the pages and the JSON routes. Every value comes from Elysium through the RPC; answers are cached
 * briefly in memory with one refresh in flight at a time, so a burst of visitors is a handful of RPC calls. Rounds that are
 * final or failed never change, so their proofs are cached for good (bounded).
 */

const serverRpc: Rpc = (method, params) => rpc<unknown>(method, params);

function memo<T>(ttlMs: number, load: () => Promise<T>) {
  let at = 0;
  let value: T | null = null;
  let inflight: Promise<T> | null = null;
  return async (): Promise<T> => {
    if (value !== null && Date.now() - at < ttlMs) return value;
    inflight ??= load()
      .then((v) => {
        value = v;
        at = Date.now();
        return v;
      })
      .finally(() => {
        inflight = null;
      });
    try {
      return await inflight;
    } catch (e) {
      if (value !== null) return value;
      throw e;
    }
  };
}

async function beaconCall<T>(fn: string, args: unknown[] = []): Promise<T> {
  const data = encodeFunctionData({ abi: BEACON_ABI, functionName: fn, args } as never);
  const raw = (await rpc<Hex>("eth_call", [{ to: CONTRACTS.beacon, data }, "latest"])) as Hex;
  return decodeFunctionResult({ abi: BEACON_ABI, functionName: fn, data: raw } as never) as T;
}

export type MemberView = {
  address: string;
  label: string | null;
  stakeHype: string;
  activeFrom: number;
  exitRound: number;
  reveals: number;
  missed: number;
  joinedAt: number;
  state: "waiting for first round" | "active" | "exiting" | "removed: stake below minimum" | "exited, can withdraw";
};

export type RoundRow = { round: number; status: "open" | "final" | "failed"; openedAt: number; closesAt: number; reveals: number; expected: number; output: string };

export type BeaconSnapshot = {
  live: boolean;
  chainId: number | null;
  block: number | null;
  blockTime: number | null;
  baseFeeWei: string | null;
  beacon: string;
  raffle: string;
  deployBlock: number;
  params: { minStakeHype: string; slashHype: string; revealWindowS: number; minReveals: number; source: "chain" | "deployment config" };
  currentRound: number | null;
  lastFinalRound: number | null;
  lockedHype: string | null;
  totalStakeHype: string | null;
  members: MemberView[];
  rounds: RoundRow[];
  raffleCount: number | null;
  team: { configured: number; joined: number };
  readAt: number;
};

const ROUND_ROWS = 30;

async function loadSnapshot(): Promise<BeaconSnapshot> {
  const head = await rpc<{ number: string; timestamp: string; baseFeePerGas?: string } | null>("eth_getBlockByNumber", ["latest", false]).catch(() => null);
  const chainId = await rpc<string>("eth_chainId", []).then((h) => Number(BigInt(h))).catch(() => null);
  const base: BeaconSnapshot = {
    live: beaconLive(),
    chainId,
    block: head ? Number(BigInt(head.number)) : null,
    blockTime: head ? Number(BigInt(head.timestamp)) : null,
    baseFeeWei: head?.baseFeePerGas ? BigInt(head.baseFeePerGas).toString() : null,
    beacon: CONTRACTS.beacon,
    raffle: CONTRACTS.raffle,
    deployBlock: CONTRACTS.block,
    params: { minStakeHype: formatEther(BEACON_PARAMS.minStake), slashHype: formatEther(BEACON_PARAMS.slashAmount), revealWindowS: BEACON_PARAMS.revealWindow, minReveals: BEACON_PARAMS.minReveals, source: "deployment config" },
    currentRound: null,
    lastFinalRound: null,
    lockedHype: null,
    totalStakeHype: null,
    members: [],
    rounds: [],
    raffleCount: null,
    team: { configured: TEAM_CONTRIBUTORS.length, joined: 0 },
    readAt: Date.now(),
  };
  if (!beaconLive()) return base;

  const [current, lastFinal, locked, totalStake, minStake, slash, window, k, members] = await Promise.all([
    beaconCall<bigint>("currentRound"),
    beaconCall<bigint>("lastFinalRound"),
    beaconCall<bigint>("locked"),
    beaconCall<bigint>("totalStake"),
    beaconCall<bigint>("minStake"),
    beaconCall<bigint>("slashAmount"),
    beaconCall<bigint>("revealWindow"),
    beaconCall<number>("minReveals"),
    beaconCall<readonly Hex[]>("members"),
  ]);
  base.currentRound = Number(current);
  base.lastFinalRound = Number(lastFinal);
  base.lockedHype = formatEther(locked);
  base.totalStakeHype = formatEther(totalStake);
  base.params = { minStakeHype: formatEther(minStake), slashHype: formatEther(slash), revealWindowS: Number(window), minReveals: Number(k), source: "chain" };

  const infos = await Promise.all(members.map((m) => beaconCall<{ stake: bigint; activeFrom: bigint; exitRound: bigint; reveals: bigint; missed: bigint; joinedAt: bigint }>("contributorInfo", [m])));
  const teamSet = new Map(TEAM_CONTRIBUTORS.map((t) => [t.address.toLowerCase(), t.label]));
  base.members = members.map((m, i) => {
    const c = infos[i];
    const exitRound = Number(c.exitRound);
    let state: MemberView["state"] = "active";
    if (Number(c.activeFrom) > base.currentRound!) state = "waiting for first round";
    if (exitRound !== 0) state = exitRound <= base.currentRound! ? "exited, can withdraw" : c.stake < minStake ? "removed: stake below minimum" : "exiting";
    if (exitRound !== 0 && c.stake < minStake && exitRound <= base.currentRound!) state = "removed: stake below minimum";
    return { address: m, label: teamSet.get(m.toLowerCase()) ?? null, stakeHype: formatEther(c.stake), activeFrom: Number(c.activeFrom), exitRound, reveals: Number(c.reveals), missed: Number(c.missed), joinedAt: Number(c.joinedAt), state };
  });
  base.team.joined = base.members.filter((m) => m.label).length;

  const from = Math.max(1, base.currentRound - ROUND_ROWS + 1);
  const ids = Array.from({ length: base.currentRound - from + 1 }, (_, i) => BigInt(base.currentRound! - i));
  const rows = await Promise.all(ids.map((r) => readRound(serverRpc, CONTRACTS.beacon, r)));
  base.rounds = rows.map((r, i) => ({ round: Number(ids[i]), status: statusName(r.status), openedAt: r.openedAt, closesAt: r.closesAt, reveals: r.reveals, expected: r.expected, output: r.output }));

  if (raffleLive()) {
    const { RAFFLE_ABI } = await import("@/lib/abi");
    const raw = await rpc<Hex>("eth_call", [{ to: CONTRACTS.raffle, data: encodeFunctionData({ abi: RAFFLE_ABI, functionName: "raffleCount" }) }, "latest"]);
    base.raffleCount = Number(decodeFunctionResult({ abi: RAFFLE_ABI, functionName: "raffleCount", data: raw }));
  }
  return base;
}

export const beaconSnapshot = memo(8_000, loadSnapshot);

// ------------------------------------------------------------------ rounds

const settled = new Map<string, Awaited<ReturnType<typeof proveRound>>>();
const SETTLED_MAX = 500;

/** Server-side proof of a round (the page shows it; the browser re-runs the same proof itself on request). */
export async function roundView(n: bigint) {
  const key = n.toString();
  const hit = settled.get(key);
  if (hit) return hit;
  const p = await proveRound(serverRpc, CONTRACTS.beacon, CONTRACTS.block, n);
  if (p.status !== "open") {
    if (settled.size >= SETTLED_MAX) settled.delete(settled.keys().next().value as string);
    settled.set(key, p);
  }
  return p;
}

// ------------------------------------------------------------------ raffles

export async function raffleList() {
  if (!raffleLive()) return [];
  const { RAFFLE_ABI } = await import("@/lib/abi");
  const raw = await rpc<Hex>("eth_call", [{ to: CONTRACTS.raffle, data: encodeFunctionData({ abi: RAFFLE_ABI, functionName: "raffleCount" }) }, "latest"]);
  const count = Number(decodeFunctionResult({ abi: RAFFLE_ABI, functionName: "raffleCount", data: raw }));
  const ids = Array.from({ length: Math.min(count, 30) }, (_, i) => BigInt(count - i));
  const infos = await Promise.all(ids.map((id) => readRaffle(serverRpc, CONTRACTS.raffle, id)));
  return infos.map((r, i) => ({ id: Number(ids[i]), creator: r.creator, prizeHype: formatEther(r.prize), targetRound: Number(r.targetRound), drawnRound: Number(r.drawnRound), createdAt: r.createdAt, entrants: r.entrantCount, winners: r.winners, state: (r.state === 1 ? "open" : r.state === 2 ? "drawn" : "refunded") as "open" | "drawn" | "refunded" }));
}

const drawnRaffles = new Map<string, Awaited<ReturnType<typeof proveRaffle>>>();

export async function raffleView(id: bigint) {
  const hit = drawnRaffles.get(id.toString());
  if (hit) return hit;
  const p = await proveRaffle(serverRpc, CONTRACTS.raffle, CONTRACTS.beacon, CONTRACTS.block, id);
  if (p.info.state !== 1 && drawnRaffles.size < 200) drawnRaffles.set(id.toString(), p);
  return p;
}

export const chainName = CHAIN.name;

// ------------------------------------------------------------------ evidence

type Receipt = { gasUsed: string; effectiveGasPrice?: string; status: string };

export type MeasuredTx = { label: string; tx: string; gasUsed: number; priceWei: string | null; ok: boolean };

/** Gas used by real Elysium transactions: both deployments and every transaction of the latest final round. */
async function loadEvidence(): Promise<{ live: boolean; txs: MeasuredTx[]; round: number | null; roundCostWei: string | null }> {
  if (!beaconLive()) return { live: false, txs: [], round: null, roundCostWei: null };
  const out: MeasuredTx[] = [];
  const receipt = async (label: string, tx: string) => {
    if (!/^0x[0-9a-fA-F]{64}$/.test(tx)) return null;
    const r = await rpc<Receipt | null>("eth_getTransactionReceipt", [tx]).catch(() => null);
    if (!r) return null;
    const m = { label, tx, gasUsed: Number(BigInt(r.gasUsed)), priceWei: r.effectiveGasPrice ? BigInt(r.effectiveGasPrice).toString() : null, ok: r.status === "0x1" };
    out.push(m);
    return m;
  };
  await receipt("ElyquantBeacon deployment", CONTRACTS.beaconTx);
  await receipt("ElyquantRaffle deployment", CONTRACTS.raffleTx);
  const snap = await beaconSnapshot();
  let round: number | null = null;
  let cost = 0n;
  if (snap.lastFinalRound) {
    round = snap.lastFinalRound;
    const p = await roundView(BigInt(round));
    const seen = new Set<string>();
    for (const r of p.reveals) {
      if (seen.has(r.tx)) continue;
      seen.add(r.tx);
      const m = await receipt(`reveal · round ${round} · ${r.contributor.slice(0, 8)}…`, r.tx);
      if (m?.priceWei) cost += BigInt(m.gasUsed) * BigInt(m.priceWei);
    }
    if (p.finalized) {
      const m = await receipt(`finalize · round ${round}${p.slashes.length ? ` (${p.slashes.length} slashed)` : ""}`, p.finalized.tx);
      if (m?.priceWei) cost += BigInt(m.gasUsed) * BigInt(m.priceWei);
    }
  }
  return { live: true, txs: out, round, roundCostWei: round ? cost.toString() : null };
}

export const evidenceView = memo(60_000, loadEvidence);
