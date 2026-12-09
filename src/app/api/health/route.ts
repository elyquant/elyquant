import { CHAIN } from "@/config/brand";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { rpcBatch } from "@/lib/feeds/rpc";
import { ok } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

/*
 * GET /api/health: a short liveness answer (chain id from the RPC and the build's commit). Memoised for 10 s with one probe
 * in flight at a time, so a burst of checks never becomes a burst of RPC calls. The full picture is /api/proof.
 */
let memo: { at: number; chainId: number | null } | null = null;
let inflight: Promise<number | null> | null = null;

export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "health", 30, 600))) return tooMany();
  if (!memo || Date.now() - memo.at > 10_000) {
    inflight ??= rpcBatch<string>([{ method: "eth_chainId", params: [] }])
      .then((r) => (typeof r[0] === "string" ? Number(BigInt(r[0])) : null))
      .catch(() => null)
      .finally(() => {
        inflight = null;
      });
    memo = { at: Date.now(), chainId: await inflight };
  }
  return ok(
    {
      ok: memo.chainId === CHAIN.id,
      chainId: memo.chainId,
      expectedChainId: CHAIN.id,
      commit: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.NEXT_PUBLIC_COMMIT ?? null,
      proof: "/api/proof",
    },
    10,
  );
}
