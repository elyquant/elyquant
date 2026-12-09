"use client";

import { useState } from "react";
import { CONTRACTS } from "@/config/contracts";
import { proveRound, type RoundProof } from "@/lib/proof";
import { browserRpc } from "@/components/beacon/browserRpc";

/** "Recompute in the browser": runs src/lib/proof.ts proveRound() here, against the chain's RPC, and lists every check. */
export function RecomputePanel({ round }: { round: number }) {
  const [steps, setSteps] = useState<string[]>([]);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [result, setResult] = useState<RoundProof | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    setSteps([]);
    setResult(null);
    setError(null);
    const started = performance.now();
    try {
      const p = await proveRound(browserRpc(setEndpoint), CONTRACTS.beacon, CONTRACTS.block, BigInt(round), (s) => setSteps((all) => [...all, s]));
      setResult(p);
      setSteps((all) => [...all, `Finished in ${((performance.now() - started) / 1000).toFixed(1)} s.`]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="win" data-testid="recompute">
      <div className="win-bar">
        <i />
        <i />
        <i />
        <b>Recompute round {round} in this browser</b>
      </div>
      <div className="win-body" style={{ display: "grid", gap: 14 }}>
        <p className="muted" style={{ margin: 0, fontSize: 15 }}>
          No wallet needed. Your browser reads the round from the chain&apos;s RPC, checks every reveal against its previous value with keccak256, links each value to the same contributor&apos;s earlier reveal or join tip, and recomputes the number from the sorted reveals. Nothing the site&apos;s server says is used.
        </p>
        <div className="row">
          <button type="button" className="btn btn-blue" onClick={run} disabled={busy} data-testid="recompute-btn">
            {busy ? "Recomputing…" : result ? "Run it again" : "Recompute in the browser"}
          </button>
          {endpoint ? <span className="hint">Reading from {endpoint.startsWith("/") ? "this site's relay (the public RPC did not answer)" : endpoint}</span> : null}
        </div>
        {steps.length ? (
          <ol className="checks" aria-live="polite">
            {steps.map((s, i) => (
              <li key={i}>
                <span className={i === steps.length - 1 && busy ? "spin-braille" : "ok"}>{i === steps.length - 1 && busy ? "" : "·"}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
        ) : null}
        {busy ? <div className="shimmer" style={{ height: 14 }} /> : null}
        {error ? (
          <p className="verdict no" role="alert">
            {error}
          </p>
        ) : null}
        {result ? (
          <>
            <ul className="checks" data-testid="recompute-checks">
              {result.checks.map((c, i) => (
                <li key={i} style={{ animationDelay: `${i * 40}ms` }}>
                  <span className={c.ok ? "ok" : "no"}>{c.ok ? "✓" : "✗"}</span>
                  <span>
                    {c.label}
                    <small>{c.detail}</small>
                  </span>
                </li>
              ))}
            </ul>
            {result.packed ? (
              <details>
                <summary className="hint" style={{ cursor: "pointer" }}>
                  The exact bytes hashed ({(result.packed.length - 2) / 2} bytes)
                </summary>
                <pre className="code" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", marginTop: 8 }}>{result.packed}</pre>
              </details>
            ) : null}
            <p className={`verdict ${result.ok ? "ok" : "no"}`} data-testid="recompute-verdict">
              {result.status === "open"
                ? `Round ${round} is still open: every reveal so far checks out${result.ok ? "" : " except the ones marked ✗"}; the number exists once it is finalized.`
                : result.ok
                  ? result.status === "final"
                    ? `Every check passed. Round ${round}'s number, recomputed here: ${result.recomputed}`
                    : `Every check passed. Round ${round} failed on chain and has no number.`
                  : "At least one check failed. The details above say which."}
            </p>
          </>
        ) : null}
      </div>
    </div>
  );
}
