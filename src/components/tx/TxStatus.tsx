"use client";

import { explorerTx } from "@/config/brand";
import type { TxState } from "@/components/tx/useTx";

/** Status line under a write button: checking, waiting for the wallet, pending, confirmed or refused, with the tx link. */
export function TxStatus({ state, doneText = "Confirmed." }: { state: TxState; doneText?: string }) {
  if (state.kind === "idle") return null;
  if (state.kind === "checking")
    return (
      <p className="hint" role="status">
        <span className="spin-braille" /> Checking with the chain before the wallet opens…
      </p>
    );
  if (state.kind === "signing")
    return (
      <p className="hint" role="status">
        <span className="spin-braille" /> Waiting for your wallet…
        {state.slow ? " Still nothing after 60 s: the wallet may not have broadcast it. Check the wallet's activity, or set the Elysium RPC in the wallet to https://rpc.elysium.kinetiq.xyz and try again." : ""}
      </p>
    );
  if (state.kind === "pending")
    return (
      <p className="hint" role="status">
        <span className="spin-braille" /> Sent, waiting for the block.{" "}
        <a href={explorerTx(state.hash)} target="_blank" rel="noreferrer">
          View transaction
        </a>
      </p>
    );
  if (state.kind === "done")
    return (
      <p className={state.ok ? "hint good" : "hint bad"} role="status" data-testid="tx-done">
        {state.ok ? doneText : "The transaction failed on chain."} Block {state.block.toLocaleString("en-US")}.{" "}
        <a href={explorerTx(state.hash)} target="_blank" rel="noreferrer">
          View transaction
        </a>
      </p>
    );
  return (
    <p className="hint bad" role="alert" data-testid="tx-error">
      {state.message}
    </p>
  );
}
