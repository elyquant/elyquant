import { decodeErrorResult, decodeFunctionResult, encodeFunctionData, type Abi } from "viem";
import { CHAIN } from "@/config/brand";
import { BEACON_ABI, RAFFLE_ABI } from "@/lib/abi";
import { buildTxFees, gasShortfall, type TxFees } from "@/lib/txfees";

const ALL_ERRORS = [...BEACON_ABI, ...RAFFLE_ABI].filter((x) => x.type === "error");

/** Plain words for each refusal of ElyquantBeacon and ElyquantRaffle. */
export const ERROR_WORDS: Record<string, string> = {
  BadParams: "The contract refused these values (empty or too long, zero amounts, too many winners for the entrants, or a prize smaller than one wei per winner).",
  ZeroTip: "The chain tip must not be zero.",
  StakeTooLow: "The stake is below the beacon's minimum.",
  AlreadyMember: "This wallet is already a contributor.",
  Full: "The beacon already has its maximum of 16 contributors.",
  NotMember: "This wallet is not a contributor.",
  Exiting: "This contributor has already asked to exit.",
  WrongRound: "That round is not the open round.",
  RevealClosed: "The reveal window of this round has closed.",
  NotExpected: "This contributor is not expected in this round (it joins from the next round, or its exit already took effect).",
  AlreadyRevealed: "This contributor already revealed in this round.",
  ZeroValue: "The value must not be zero.",
  BadPreimage: "keccak256(value) does not equal this contributor's previous value, so the contract refused it.",
  RoundStillOpen: "The reveal window is still open; finalize works once it closes.",
  ExitPending: "The exit has not taken effect yet: withdraw works once the round it was asked in is finalized.",
  NotFinal: "This round is not final yet.",
  RoundFailed: "This round failed (fewer reveals than required), so it has no number.",
  TransferFailed: "The HYPE transfer failed: the receiving address refused it.",
  Reentrancy: "Refused: a call came back into the contract while it was busy.",
  TargetNotFuture: "The target round must be later than the open round.",
  NotOpen: "This raffle is not open (already drawn or refunded).",
  RoundTooEarly: "That round is before the raffle's target round.",
  RoundNotFinal: "That round is not final.",
  EarlierRoundUsable: "An earlier final round exists; the raffle must use the first final round at or after its target.",
  TooManySkipped: "More than 64 rounds after the target: this raffle can only be refunded.",
  WrongEntrants: "The entrant list does not match the one stored when the raffle was created.",
  NotCreator: "Only the wallet that created this raffle can refund it.",
  TooSoon: "A refund is possible 7 days after creation, and only when no usable round exists.",
  UsableRoundExists: "A usable final round exists, so this raffle must be drawn, not refunded.",
  NothingOwed: "Nothing is owed to this wallet.",
};

/*
 * Browser-side reads. They go through the site relay first (some networks intercept the chain's public
 * RPC host), then the configured RPC, then the public fallback.
 */

// A local test chain (anvil) gets no mainnet fallback, so reads never mix two chains.
const LOCAL = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/.test(CHAIN.rpc);
const ENDPOINTS = (LOCAL ? ["/api/rpc", CHAIN.rpc] : ["/api/rpc", CHAIN.rpc, CHAIN.fallbackRpc]).filter((u, i, all) => all.indexOf(u) === i);
let preferred = 0;

export class ChainError extends Error {
  constructor(
    message: string,
    readonly data: string | null = null,
    readonly final = false,
  ) {
    super(message);
  }
}

type RpcBody = { id?: number; result?: unknown; error?: { message?: string; data?: unknown; code?: number } | string };

function errorData(e: { data?: unknown }) {
  if (typeof e.data === "string") return e.data;
  const inner = e.data as { data?: unknown } | null;
  return inner && typeof inner.data === "string" ? inner.data : null;
}

/** One JSON-RPC call with endpoint fallback. A revert is final (not retried elsewhere). */
export async function rpcCall<T>(method: string, params: unknown[]): Promise<T> {
  let last: unknown = null;
  for (let n = 0; n < ENDPOINTS.length; n++) {
    const index = (preferred + n) % ENDPOINTS.length;
    try {
      const res = await fetch(ENDPOINTS[index], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), cache: "no-store" });
      const body = (await res.json().catch(() => null)) as RpcBody | null;
      if (!body) throw new Error(`RPC ${res.status}`);
      if (typeof body.error === "string") throw new Error(body.error);
      if (body.error) {
        const final = body.error.code === 3 || /revert/i.test(body.error.message ?? "");
        const err = new ChainError(body.error.message ?? "RPC error", errorData(body.error), final);
        if (final) throw err;
        throw err;
      }
      preferred = index;
      return body.result as T;
    } catch (error) {
      if (error instanceof ChainError && error.final) throw error;
      last = error;
    }
  }
  throw last instanceof Error ? last : new Error("The chain could not be reached.");
}

/** A batch where each entry may fail on its own (null), with endpoint fallback for the whole batch. */
export async function rpcBatchLoose(calls: { method: string; params: unknown[] }[]): Promise<(unknown | null)[]> {
  if (calls.length === 0) return [];
  let last: unknown = null;
  for (let n = 0; n < ENDPOINTS.length; n++) {
    const index = (preferred + n) % ENDPOINTS.length;
    try {
      const res = await fetch(ENDPOINTS[index], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(calls.map((c, id) => ({ jsonrpc: "2.0", id, ...c }))), cache: "no-store" });
      const body = (await res.json().catch(() => null)) as RpcBody[] | RpcBody | null;
      if (!Array.isArray(body)) throw new Error(typeof body?.error === "string" ? body.error : `RPC ${res.status}`);
      const out: (unknown | null)[] = calls.map(() => null);
      for (const e of body) if (typeof e.id === "number" && !e.error && e.result !== undefined) out[e.id] = e.result;
      preferred = index;
      return out;
    } catch (error) {
      last = error;
    }
  }
  throw last instanceof Error ? last : new Error("The chain could not be reached.");
}

/**
 * Runs a contract call as eth_call from the sender before the wallet opens, so a refusal reaches the visitor in plain words
 * (the contract's custom error) instead of a wallet's generic gas message. Only a revert is thrown; an unreachable node is not
 * a reason to stop the visitor, so it passes.
 */
export async function preflight(from: string, to: string, data: string, value?: bigint): Promise<void> {
  try {
    await rpcCall<string>("eth_call", [value ? { from, to, data, value: `0x${value.toString(16)}` } : { from, to, data }, "latest"]);
  } catch (e) {
    if (e instanceof ChainError && e.final) throw e;
  }
}

/**
 * Gas and EIP-1559 fees for a write, from the site's own read path (relay first): eth_estimateGas from the sender, then the
 * latest base fee. A refusal by the contract or the node (revert, not enough HYPE for gas) is thrown as a final ChainError, so
 * its reasons are shown and the wallet never opens; when no endpoint answers, nothing is sent either. A sender holding less HYPE
 * than the gas can cost (eth_getBalance) is stopped here too, with both amounts in the message.
 */
export async function prepareTx(tx: { from: string; to?: string; data: string; value?: string }): Promise<TxFees> {
  const value = tx.value ? BigInt(tx.value) : 0n;
  const call = { from: tx.from, ...(tx.to ? { to: tx.to } : {}), data: tx.data, ...(tx.value ? { value: tx.value } : {}) };
  let estimate: string;
  let baseFee: string | undefined;
  try {
    estimate = await rpcCall<string>("eth_estimateGas", [call, "latest"]);
    const block = await rpcCall<{ baseFeePerGas?: string } | null>("eth_getBlockByNumber", ["latest", false]);
    baseFee = block?.baseFeePerGas ?? (await rpcCall<string>("eth_gasPrice", []));
  } catch (e) {
    if (e instanceof ChainError && e.final) throw e;
    if (e instanceof ChainError) throw new ChainError(`The chain refused the gas estimate, so nothing was sent: ${e.message}`, e.data, true);
    throw new Error("Could not estimate gas from the chain right now, so nothing was sent. Try again in a moment.");
  }
  const fees = buildTxFees(estimate, baseFee);
  // Balance check before the wallet opens: a wallet with less HYPE than value + gas limit × max fee would refuse or fail. If the
  // balance cannot be read, the wallet decides.
  const balance = await rpcCall<string>("eth_getBalance", [tx.from, "latest"]).catch(() => null);
  if (typeof balance === "string") {
    const short = gasShortfall(balance, fees, CHAIN.name, CHAIN.nativeSymbol, value);
    if (short) throw new ChainError(short, null, true);
  }
  return fees;
}

export type Read = { to: string; abi: Abi; fn: string; args?: readonly unknown[] };

export const encodeRead = (r: Read) => encodeFunctionData({ abi: r.abi, functionName: r.fn, args: r.args ?? [] } as never);

export async function read<T>(r: Read): Promise<T> {
  const raw = await rpcCall<`0x${string}`>("eth_call", [{ to: r.to, data: encodeRead(r) }, "latest"]);
  return decodeFunctionResult({ abi: r.abi, functionName: r.fn, data: raw } as never) as T;
}

/** Many reads in batches of 20; a read that fails or does not decode is null. */
export async function readMany(reads: Read[]): Promise<unknown[]> {
  const out: unknown[] = [];
  for (let i = 0; i < reads.length; i += 20) {
    const chunk = reads.slice(i, i + 20);
    const raw = await rpcBatchLoose(chunk.map((r) => ({ method: "eth_call", params: [{ to: r.to, data: encodeRead(r) }, "latest"] })));
    chunk.forEach((r, k) => {
      try {
        out.push(typeof raw[k] === "string" && (raw[k] as string).length > 2 ? decodeFunctionResult({ abi: r.abi, functionName: r.fn, data: raw[k] as `0x${string}` } as never) : null);
      } catch {
        out.push(null);
      }
    });
  }
  return out;
}

/** Waits for a transaction receipt; resolves its status. */
export type ReceiptLog = { address: string; topics: string[]; data: string };

export async function waitForReceipt(hash: string, timeoutMs = 120_000): Promise<{ ok: boolean; blockNumber: number; contractAddress: string | null; logs: ReceiptLog[] }> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const r = await rpcCall<{ status: string; blockNumber: string; contractAddress: string | null; logs?: ReceiptLog[] } | null>("eth_getTransactionReceipt", [hash]).catch(() => null);
    if (r) return { ok: r.status === "0x1", blockNumber: Number(BigInt(r.blockNumber)), contractAddress: r.contractAddress, logs: r.logs ?? [] };
    await new Promise((res) => setTimeout(res, 1200));
  }
  throw new Error("No receipt yet. The transaction may still land; check the explorer.");
}

/** Plain words for a revert from ElyquantBeacon or ElyquantRaffle, or the wallet's own message. */
export function explain(cause: unknown): string {
  const e = cause as { code?: number; message?: string; data?: unknown; cause?: unknown } | null;
  if (e?.code === 4001) return "The request was declined in the wallet.";
  const data = e instanceof ChainError ? e.data : typeof e?.data === "string" ? e.data : errorData((e ?? {}) as { data?: unknown });
  if (data && data.length >= 10) {
    try {
      const d = decodeErrorResult({ abi: ALL_ERRORS as Abi, data: data as `0x${string}` });
      if (d.errorName === "EarlierRoundUsable" || d.errorName === "UsableRoundExists") return `${ERROR_WORDS[d.errorName]} (round ${String(d.args?.[0])})`;
      return ERROR_WORDS[d.errorName] ?? d.errorName;
    } catch {
      // not one of ours
    }
  }
  const msg = e?.message ?? "Something went wrong.";
  return msg.length > 220 ? `${msg.slice(0, 220)}…` : msg;
}
