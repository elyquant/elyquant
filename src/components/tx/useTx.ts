"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useWallet } from "@/components/wallet/WalletProvider";
import { explain, preflight, waitForReceipt, type ReceiptLog } from "@/lib/client";

/*
 * One write to the chain from the connected wallet: preflight (eth_call from the sender, so a refusal is shown in plain words
 * before the wallet opens), explicit gas + EIP-1559 fees and a balance check (WalletProvider → prepareTx), the wallet prompt,
 * then the receipt. After 60 s without a hash the visitor is told the wallet may not have broadcast it.
 */

export type TxState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "signing"; slow: boolean }
  | { kind: "pending"; hash: string }
  | { kind: "done"; hash: string; ok: boolean; logs: ReceiptLog[]; block: number }
  | { kind: "error"; message: string };

export function useTx() {
  const w = useWallet();
  const [state, setState] = useState<TxState>({ kind: "idle" });
  const slowTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (slowTimer.current) window.clearTimeout(slowTimer.current);
  }, []);

  const send = useCallback(
    async (tx: { to: string; data: string; value?: bigint }) => {
      if (!w.address) {
        setState({ kind: "error", message: "Connect a wallet first." });
        return null;
      }
      setState({ kind: "checking" });
      try {
        await preflight(w.address, tx.to, tx.data, tx.value);
      } catch (e) {
        setState({ kind: "error", message: explain(e) });
        return null;
      }
      setState({ kind: "signing", slow: false });
      slowTimer.current = window.setTimeout(() => setState((s) => (s.kind === "signing" ? { kind: "signing", slow: true } : s)), 60_000);
      let hash: string;
      try {
        hash = await w.sendTransaction(tx);
      } catch (e) {
        if (slowTimer.current) window.clearTimeout(slowTimer.current);
        setState({ kind: "error", message: explain(e) });
        return null;
      }
      if (slowTimer.current) window.clearTimeout(slowTimer.current);
      setState({ kind: "pending", hash });
      try {
        const r = await waitForReceipt(hash);
        setState({ kind: "done", hash, ok: r.ok, logs: r.logs, block: r.blockNumber });
        w.refreshBalance();
        return r;
      } catch (e) {
        setState({ kind: "error", message: explain(e) });
        return null;
      }
    },
    [w],
  );

  const reset = useCallback(() => setState({ kind: "idle" }), []);
  return { state, send, reset, busy: state.kind === "checking" || state.kind === "signing" || state.kind === "pending" };
}
