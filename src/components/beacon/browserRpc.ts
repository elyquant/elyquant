"use client";

import { CHAIN } from "@/config/brand";
import type { Rpc } from "@/lib/proof";

/*
 * The RPC the in-browser proofs use: the chain's public RPC first (it answers CORS), so the check does not depend on this
 * site at all; the site's relay (/api/rpc) only when the public host cannot be reached from this network. The endpoint that
 * answered is reported to the visitor.
 */
const LOCAL = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/.test(CHAIN.rpc);
const ENDPOINTS = (LOCAL ? [CHAIN.rpc] : [CHAIN.rpc, CHAIN.publicRpc, "/api/rpc"]).filter((u, i, all) => all.indexOf(u) === i);

export function browserRpc(onEndpoint?: (url: string) => void): Rpc {
  let preferred = 0;
  return async (method, params) => {
    let last: unknown = null;
    for (let n = 0; n < ENDPOINTS.length; n++) {
      const i = (preferred + n) % ENDPOINTS.length;
      try {
        const res = await fetch(ENDPOINTS[i], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), cache: "no-store" });
        const body = (await res.json().catch(() => null)) as { result?: unknown; error?: { message?: string; code?: number } | string } | null;
        if (!body) throw new Error(`RPC ${res.status}`);
        if (body.error) {
          const msg = typeof body.error === "string" ? body.error : body.error.message ?? "RPC error";
          // A revert is the chain's answer, not a transport failure: do not ask another endpoint.
          if (typeof body.error !== "string" && (body.error.code === 3 || /revert/i.test(msg))) throw Object.assign(new Error(msg), { final: true });
          throw new Error(msg);
        }
        if (preferred !== i || n === 0) onEndpoint?.(ENDPOINTS[i]);
        preferred = i;
        return body.result;
      } catch (e) {
        if ((e as { final?: boolean }).final) throw e;
        last = e;
      }
    }
    throw last instanceof Error ? last : new Error("No RPC endpoint answered.");
  };
}
