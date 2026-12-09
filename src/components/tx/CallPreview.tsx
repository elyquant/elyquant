"use client";

import { useState } from "react";
import { formatEth as hype } from "@/lib/txfees";

/*
 * Shows exactly what a write would send, without a wallet: target, function, arguments, HYPE value and the raw calldata.
 * The same bytes go to the wallet when the visitor confirms.
 */
export function CallPreview({ to, fn, args, value, data, note }: { to: string; fn: string; args: Record<string, unknown>; value?: bigint; data: string | null; note?: string }) {
  const [open, setOpen] = useState(false);
  const json = JSON.stringify(args, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2);
  return (
    <div style={{ marginTop: 12 }}>
      <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen((v) => !v)} aria-expanded={open} data-testid="call-preview-toggle">
        {open ? "Hide the call" : "Show the exact call"}
      </button>
      {open ? (
        <div className="panel" style={{ marginTop: 10 }} data-testid="call-preview">
          <dl className="kv">
            <dt>To</dt>
            <dd>{to}</dd>
            <dt>Function</dt>
            <dd>{fn}</dd>
            <dt>Value</dt>
            <dd>{value ? `${hype(value)} HYPE` : "0"}</dd>
          </dl>
          <pre className="code" style={{ marginTop: 12 }}>{json}</pre>
          <p className="hint" style={{ marginTop: 10 }}>Calldata ({data ? (data.length - 2) / 2 : 0} bytes)</p>
          <pre className="code" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{data ?? "fill in the form first"}</pre>
          {note ? <p className="hint" style={{ marginTop: 8 }}>{note}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
