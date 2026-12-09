import { decodeEventLog, decodeFunctionResult, encodeEventTopics, encodeFunctionData, toHex, type Hex } from "viem";
import { BEACON_ABI, RAFFLE_ABI } from "@/lib/abi";
import { linkHolds, packedRound, roundOutput, sortReveals, statusName, winnerIndexes, prizeShares, type Reveal } from "@/lib/beacon";

/*
 * Reads a round (or a raffle) from the chain and recomputes it. The same code runs in the visitor's browser (talking to the
 * public Elysium RPC directly, with the site's relay as fallback), on the server (for the pages) and in the tests (anvil).
 * Nothing here trusts the site: every number comes from the RPC and every check is recomputed with keccak256.
 */

export type Rpc = (method: string, params: unknown[]) => Promise<unknown>;

/** Widest getLogs span used, so the same queries pass the site relay (src/lib/relay.ts MAX_LOG_SPAN). */
export const LOG_SPAN = 100_000;
/** How many rounds back the proof looks for a contributor's previous reveal. */
export const LINK_LOOKBACK_ROUNDS = 12;

export type RoundInfo = { openedAt: number; closesAt: number; status: number; reveals: number; expected: number; output: Hex };

const ZERO = `0x${"0".repeat(64)}` as Hex;

async function call<T>(rpc: Rpc, to: string, abi: typeof BEACON_ABI | typeof RAFFLE_ABI, fn: string, args: unknown[] = []): Promise<T> {
  const data = encodeFunctionData({ abi, functionName: fn, args } as never);
  const raw = (await rpc("eth_call", [{ to, data }, "latest"])) as Hex;
  return decodeFunctionResult({ abi, functionName: fn, data: raw } as never) as T;
}

export async function readRound(rpc: Rpc, beacon: string, round: bigint): Promise<RoundInfo> {
  const r = await call<{ openedAt: bigint; closesAt: bigint; status: number; reveals: number; expected: number; output: Hex }>(rpc, beacon, BEACON_ABI, "roundInfo", [round]);
  return { openedAt: Number(r.openedAt), closesAt: Number(r.closesAt), status: Number(r.status), reveals: Number(r.reveals), expected: Number(r.expected), output: r.output };
}

export const readCurrentRound = (rpc: Rpc, beacon: string) => call<bigint>(rpc, beacon, BEACON_ABI, "currentRound");

type Block = { number: number; timestamp: number };

async function block(rpc: Rpc, n: number | "latest"): Promise<Block> {
  const b = (await rpc("eth_getBlockByNumber", [n === "latest" ? "latest" : toHex(n), false])) as { number: string; timestamp: string } | null;
  if (!b) throw new Error(`block ${n} not found`);
  return { number: Number(BigInt(b.number)), timestamp: Number(BigInt(b.timestamp)) };
}

/**
 * The first block at or after `fromBlock` whose timestamp is >= ts (interpolation search with a bisection step, so it ends in
 * a few dozen reads at most). Returns latest.number + 1 when no block that late exists yet.
 */
export async function blockAtTime(rpc: Rpc, ts: number, fromBlock: number, latest?: Block): Promise<number> {
  let hi = latest ?? (await block(rpc, "latest"));
  if (hi.timestamp < ts) return hi.number + 1;
  let lo = await block(rpc, Math.min(fromBlock, hi.number));
  if (lo.timestamp >= ts) return lo.number;
  // Invariant: lo.timestamp < ts <= hi.timestamp.
  for (let step = 0; hi.number - lo.number > 1 && step < 64; step++) {
    let guess: number;
    if (step % 2 === 0 && hi.timestamp > lo.timestamp) guess = lo.number + Math.floor(((ts - lo.timestamp) * (hi.number - lo.number)) / (hi.timestamp - lo.timestamp));
    else guess = Math.floor((lo.number + hi.number) / 2);
    guess = Math.min(hi.number - 1, Math.max(lo.number + 1, guess));
    const g = await block(rpc, guess);
    if (g.timestamp >= ts) hi = g;
    else lo = g;
  }
  return hi.number;
}

type RawLog = { address: string; topics: Hex[]; data: Hex; blockNumber: string; transactionHash: Hex; logIndex: string };

/** eth_getLogs over [from, to] in spans the relay accepts. */
export async function getLogs(rpc: Rpc, filter: { address: string; topics: (Hex | Hex[] | null)[] }, from: number, to: number): Promise<RawLog[]> {
  const out: RawLog[] = [];
  for (let a = from; a <= to; a += LOG_SPAN + 1) {
    const b = Math.min(to, a + LOG_SPAN);
    const logs = (await rpc("eth_getLogs", [{ address: filter.address, topics: filter.topics, fromBlock: toHex(a), toBlock: toHex(b) }])) as RawLog[];
    out.push(...logs);
  }
  return out;
}

const topic0 = (name: string) => encodeEventTopics({ abi: BEACON_ABI, eventName: name } as never)[0] as Hex;
const raffleTopic0 = (name: string) => encodeEventTopics({ abi: RAFFLE_ABI, eventName: name } as never)[0] as Hex;
const word = (v: bigint) => toHex(v, { size: 32 });
const addrTopic = (a: string) => `0x${a.toLowerCase().replace(/^0x/, "").padStart(64, "0")}` as Hex;

function decode<T>(abi: typeof BEACON_ABI | typeof RAFFLE_ABI, log: RawLog): { name: string; args: T; block: number; tx: Hex } {
  const d = decodeEventLog({ abi, data: log.data, topics: log.topics as [Hex, ...Hex[]] } as never) as unknown as { eventName: string; args: T };
  return { name: d.eventName, args: d.args, block: Number(BigInt(log.blockNumber)), tx: log.transactionHash };
}

export type RevealRow = Reveal & { seq: number; prev: Hex; tx: Hex; block: number; linkOk: boolean; chain: "previous-reveal" | "join-tip" | "not-searched"; chainOk: boolean | null; chainNote: string; onchainValue: Hex | null };

export type RoundProof = {
  round: bigint;
  status: "open" | "final" | "failed";
  info: RoundInfo;
  window: { fromBlock: number; toBlock: number };
  reveals: RevealRow[];
  slashes: { contributor: Hex; amount: bigint; stakeLeft: bigint; tx: Hex }[];
  finalized: { tx: Hex; block: number; output: Hex; reveals: number; expected: number; status: number; finalizer: Hex } | null;
  packed: Hex | null;
  recomputed: Hex | null;
  onchainRandom: Hex | null;
  checks: { label: string; ok: boolean; detail: string }[];
  ok: boolean;
};

/**
 * Proves one round from the chain: finds its block window from the round timestamps, reads its events, checks every reveal
 * against its previous value, links that value to the contributor's earlier reveal (or join tip), recomputes the output
 * from the sorted reveals and compares it with the RoundFinalized event and getRandom().
 */
export async function proveRound(rpc: Rpc, beacon: string, deployBlock: number, round: bigint, onStep?: (s: string) => void): Promise<RoundProof> {
  const step = (s: string) => onStep?.(s);
  step(`Reading round ${round} from ElyquantBeacon (roundInfo)…`);
  const current = await readCurrentRound(rpc, beacon);
  if (round < 1n || round > current) throw new Error(`Round ${round} does not exist yet (the open round is ${current}).`);
  const info = await readRound(rpc, beacon, round);
  const nextOpened = round < current ? (await readRound(rpc, beacon, round + 1n)).openedAt : null;

  step("Finding the round's blocks from its timestamps…");
  const latest = await block(rpc, "latest");
  const fromBlock = Math.max(deployBlock, (await blockAtTime(rpc, info.openedAt, deployBlock, latest)) - 2);
  const toBlock = nextOpened === null ? latest.number : Math.min(latest.number, await blockAtTime(rpc, nextOpened + 1, fromBlock, latest));

  step(`Reading the round's events (blocks ${fromBlock.toLocaleString("en-US")}–${toBlock.toLocaleString("en-US")})…`);
  const logs = await getLogs(rpc, { address: beacon, topics: [[topic0("Revealed"), topic0("RoundFinalized")], word(round)] }, fromBlock, toBlock);
  const slashLogs = await getLogs(rpc, { address: beacon, topics: [topic0("Slashed"), null, word(round)] }, fromBlock, toBlock);

  const reveals: RevealRow[] = [];
  let finalized: RoundProof["finalized"] = null;
  for (const l of logs) {
    const d = decode<{ round: bigint; contributor: Hex; seq: bigint; value: Hex; prev: Hex; status: number; output: Hex; reveals: number; expected: number; finalizer: Hex }>(BEACON_ABI, l);
    if (d.name === "Revealed") {
      reveals.push({ contributor: d.args.contributor, value: d.args.value, seq: Number(d.args.seq), prev: d.args.prev, tx: d.tx, block: d.block, linkOk: linkHolds(d.args.value, d.args.prev), chain: "not-searched", chainOk: null, chainNote: "", onchainValue: null });
    } else if (d.name === "RoundFinalized") {
      finalized = { tx: d.tx, block: d.block, output: d.args.output, reveals: Number(d.args.reveals), expected: Number(d.args.expected), status: Number(d.args.status), finalizer: d.args.finalizer };
    }
  }
  const slashes = slashLogs.map((l) => {
    const d = decode<{ contributor: Hex; amount: bigint; stakeLeft: bigint }>(BEACON_ABI, l);
    return { contributor: d.args.contributor, amount: d.args.amount, stakeLeft: d.args.stakeLeft, tx: d.tx };
  });

  // Each reveal's value as the contract stores it (revealOf), so events and state are compared too.
  step("Comparing each event with the contract's stored value (revealOf)…");
  for (const r of reveals) r.onchainValue = await call<Hex>(rpc, beacon, BEACON_ABI, "revealOf", [round, r.contributor]).catch(() => null);

  // Link each reveal to the contributor's previous value: its join tip (seq 1) or its reveal number seq - 1.
  step("Linking every value to the same contributor's previous value…");
  const lookFrom = round > BigInt(LINK_LOOKBACK_ROUNDS) ? round - BigInt(LINK_LOOKBACK_ROUNDS) : 1n;
  const backBlock = Math.max(deployBlock, (await blockAtTime(rpc, (await readRound(rpc, beacon, lookFrom)).openedAt, deployBlock, latest)) - 2);
  for (const r of reveals) {
    if (r.seq === 1) {
      const joined = await getLogs(rpc, { address: beacon, topics: [topic0("Joined"), addrTopic(r.contributor)] }, Math.max(deployBlock, backBlock - LOG_SPAN * 3), r.block);
      const last = joined.map((l) => decode<{ tip: Hex }>(BEACON_ABI, l)).filter((d) => d.block <= r.block).pop();
      if (last) {
        r.chain = "join-tip";
        r.chainOk = last.args.tip.toLowerCase() === r.prev.toLowerCase();
        r.chainNote = `first reveal: previous value is the tip committed in join() (block ${last.block.toLocaleString("en-US")})`;
      } else {
        r.chainNote = "first reveal; the join() event is older than the blocks searched (the contract checked it when it accepted this reveal)";
      }
      continue;
    }
    const earlier = await getLogs(rpc, { address: beacon, topics: [topic0("Revealed"), null, addrTopic(r.contributor)] }, backBlock, r.block);
    const hit = earlier.map((l) => decode<{ round: bigint; seq: bigint; value: Hex }>(BEACON_ABI, l)).find((d) => Number(d.args.seq) === r.seq - 1);
    if (hit) {
      r.chain = "previous-reveal";
      r.chainOk = hit.args.value.toLowerCase() === r.prev.toLowerCase();
      r.chainNote = `previous value = this contributor's reveal #${r.seq - 1} in round ${hit.args.round}`;
    } else {
      r.chainNote = `reveal #${r.seq - 1} is older than the ${LINK_LOOKBACK_ROUNDS} rounds searched (the contract checked it when it accepted this reveal)`;
    }
  }

  const checks: RoundProof["checks"] = [];
  const status = statusName(info.status);
  for (const r of reveals) {
    checks.push({ label: `keccak256(value) = previous value · ${r.contributor}`, ok: r.linkOk, detail: `${r.value} → ${r.prev}` });
    if (r.chainOk !== null) checks.push({ label: `previous value is on this contributor's chain · ${r.contributor}`, ok: r.chainOk, detail: r.chainNote });
    if (r.onchainValue) checks.push({ label: `event value = stored value (revealOf) · ${r.contributor}`, ok: r.onchainValue.toLowerCase() === r.value.toLowerCase(), detail: r.onchainValue });
  }
  checks.push({ label: "reveal count in events = count stored for the round", ok: reveals.length === info.reveals, detail: `${reveals.length} events, ${info.reveals} stored` });

  let packed: Hex | null = null;
  let recomputed: Hex | null = null;
  let onchainRandom: Hex | null = null;
  if (status === "final") {
    step("Recomputing the output: keccak256(round, sorted (address, value) pairs)…");
    packed = packedRound(round, reveals);
    recomputed = roundOutput(round, reveals);
    onchainRandom = await call<Hex>(rpc, beacon, BEACON_ABI, "getRandom", [round]).catch(() => null);
    checks.push({ label: "recomputed output = RoundFinalized output", ok: !!finalized && finalized.output.toLowerCase() === recomputed.toLowerCase(), detail: recomputed });
    checks.push({ label: "recomputed output = getRandom(round)", ok: !!onchainRandom && onchainRandom.toLowerCase() === recomputed.toLowerCase(), detail: onchainRandom ?? "unreadable" });
    const k = Number(await call<number>(rpc, beacon, BEACON_ABI, "minReveals"));
    checks.push({ label: "reveals reach k (minReveals)", ok: info.reveals >= k, detail: `${info.reveals} revealed, k = ${k}, ${info.expected} expected` });
  } else if (status === "failed") {
    checks.push({ label: "failed round has no output", ok: info.output.toLowerCase() === ZERO, detail: "getRandom() refuses this round; nothing is filled in from an older round" });
    if (finalized) checks.push({ label: "RoundFinalized says failed", ok: finalized.status === 2, detail: `status ${finalized.status}` });
  }
  if (status !== "open") checks.push({ label: "slashes = expected contributors who did not reveal", ok: slashes.length === info.expected - info.reveals, detail: `${slashes.length} slashed, ${info.expected - info.reveals} missing` });

  step("Done.");
  return {
    round,
    status,
    info,
    window: { fromBlock, toBlock },
    reveals: sortReveals(reveals) as RevealRow[],
    slashes,
    finalized,
    packed,
    recomputed,
    onchainRandom,
    checks,
    ok: checks.every((c) => c.ok),
  };
}

// ------------------------------------------------------------------ raffles

export type RaffleInfo = { creator: Hex; prize: bigint; targetRound: bigint; drawnRound: bigint; createdAt: number; entrantCount: number; winners: number; state: number; entrantsHash: Hex };

export async function readRaffle(rpc: Rpc, raffle: string, id: bigint): Promise<RaffleInfo> {
  const r = await call<{ creator: Hex; prize: bigint; targetRound: bigint; drawnRound: bigint; createdAt: bigint; entrantCount: number; winners: number; state: number; entrantsHash: Hex }>(rpc, raffle, RAFFLE_ABI, "raffleInfo", [id]);
  return { ...r, createdAt: Number(r.createdAt), entrantCount: Number(r.entrantCount), winners: Number(r.winners), state: Number(r.state) };
}

export type RaffleProof = {
  id: bigint;
  info: RaffleInfo;
  title: string;
  entrants: Hex[];
  createTx: Hex | null;
  drawTx: Hex | null;
  seed: Hex | null;
  winners: { place: number; index: number; winner: Hex; amount: bigint; paid: boolean }[];
  recomputed: { place: number; index: number; winner: Hex; amount: bigint }[] | null;
  checks: { label: string; ok: boolean; detail: string }[];
  ok: boolean;
};

/** Reads a raffle's entrant list from its creation event and, once drawn, recomputes the winners from the beacon round. */
export async function proveRaffle(rpc: Rpc, raffle: string, beacon: string, deployBlock: number, id: bigint): Promise<RaffleProof> {
  const info = await readRaffle(rpc, raffle, id);
  if (info.state === 0) throw new Error(`There is no raffle #${id}.`);
  const latest = await block(rpc, "latest");
  const from = Math.max(deployBlock, (await blockAtTime(rpc, info.createdAt, deployBlock, latest)) - 2);
  const to = Math.min(latest.number, from + LOG_SPAN);
  const created = await getLogs(rpc, { address: raffle, topics: [raffleTopic0("RaffleCreated"), word(id)] }, from, to);
  const c = created.map((l) => decode<{ title: string; entrants: Hex[]; entrantsHash: Hex }>(RAFFLE_ABI, l))[0];
  const entrants = c?.args.entrants ?? [];
  const checks: RaffleProof["checks"] = [];
  const { keccak256, encodePacked } = await import("viem");
  // abi.encodePacked(address[]) pads every item to 32 bytes; viem's "address[]" packing does the same.
  const listHash = entrants.length ? keccak256(encodePacked(["address[]"], [entrants])) : null;
  checks.push({ label: "entrant list in the creation event hashes to the stored entrantsHash", ok: !!listHash && listHash.toLowerCase() === info.entrantsHash.toLowerCase(), detail: `${entrants.length} entrants` });

  let seed: Hex | null = null;
  let drawTx: Hex | null = null;
  const winners: RaffleProof["winners"] = [];
  let recomputed: RaffleProof["recomputed"] = null;
  if (info.state === 2) {
    const target = info.drawnRound;
    const r = await readRound(rpc, beacon, target);
    const next = await readRound(rpc, beacon, target + 1n).catch(() => null);
    const dFrom = Math.max(deployBlock, (await blockAtTime(rpc, r.closesAt, deployBlock, latest)) - 2);
    // The draw happens any time after the round is final; search forward in spans until it is found.
    for (let a = Math.max(dFrom, next ? (await blockAtTime(rpc, next.openedAt, dFrom, latest)) - 2 : dFrom); a <= latest.number && !drawTx; a += LOG_SPAN + 1) {
      const logs = await getLogs(rpc, { address: raffle, topics: [[raffleTopic0("RaffleDrawn"), raffleTopic0("WinnerDrawn")], word(id)] }, a, Math.min(latest.number, a + LOG_SPAN));
      for (const l of logs) {
        const d = decode<{ seed: Hex; place: number; entrantIndex: number; winner: Hex; amount: bigint; paid: boolean }>(RAFFLE_ABI, l);
        if (d.name === "RaffleDrawn") {
          seed = d.args.seed;
          drawTx = d.tx;
        } else winners.push({ place: Number(d.args.place), index: Number(d.args.entrantIndex), winner: d.args.winner, amount: d.args.amount, paid: d.args.paid });
      }
    }
    const onchain = await call<Hex>(rpc, beacon, BEACON_ABI, "getRandom", [target]).catch(() => null);
    checks.push({ label: `seed = getRandom(${target}) on the beacon`, ok: !!seed && !!onchain && seed.toLowerCase() === onchain.toLowerCase(), detail: onchain ?? "unreadable" });
    // Every round between the target and the round used must be failed.
    let skipsOk = true;
    for (let k = info.targetRound; k < target; k++) if ((await readRound(rpc, beacon, k)).status !== 2) skipsOk = false;
    checks.push({ label: "the round used is the first final round at or after the target", ok: skipsOk && r.status === 1, detail: `target ${info.targetRound}, used ${target}` });
    if (seed && entrants.length) {
      const idx = winnerIndexes(seed, id, entrants.length, info.winners);
      const shares = prizeShares(info.prize, info.winners);
      recomputed = idx.map((index, place) => ({ place, index, winner: entrants[index], amount: shares[place] }));
      const same = recomputed.length === winners.length && recomputed.every((w, k) => winners[k] && winners[k].index === w.index && winners[k].winner.toLowerCase() === w.winner.toLowerCase() && winners[k].amount === w.amount);
      checks.push({ label: "winners recomputed in this browser = winners in the draw events", ok: same, detail: recomputed.map((w) => `#${w.index}`).join(", ") });
    }
  }
  return { id, info, title: c?.args.title ?? "", entrants, createTx: created[0]?.transactionHash ?? null, drawTx, seed, winners: winners.sort((a, b) => a.place - b.place), recomputed, checks, ok: checks.every((x) => x.ok) };
}
