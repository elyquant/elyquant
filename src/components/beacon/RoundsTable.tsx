"use client";

import Link from "next/link";
import { CHAIN } from "@/config/brand";
import { chainNow, shortHex, useBeacon, useNow, ZERO_HASH, type BeaconSnapshot } from "@/components/beacon/live";

export function RoundsTable({ initial }: { initial: BeaconSnapshot | null }) {
  const { snap, error } = useBeacon(initial);
  const wall = useNow();
  const now = chainNow(snap, wall);
  if (!snap) return <div className="shimmer" style={{ height: 240 }} />;
  if (!snap.live)
    return (
      <div className="note" data-testid="rounds-not-deployed">
        <p>
          <b>ElyquantBeacon is not deployed yet.</b> There are no rounds on {CHAIN.name} to list. Once it is, this table shows the last 30 rounds live: open, final (with the number) or failed.
        </p>
      </div>
    );
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
        <span className="row" style={{ gap: 8 }}>
          <span className={`live-dot ${error ? "off" : ""}`} />
          <span className="hint">
            Live from ElyquantBeacon · block {snap.block?.toLocaleString("en-US") ?? "…"} · refreshes every 10 s
          </span>
        </span>
        <span className="hint">
          k = {snap.params.minReveals} · window {snap.params.revealWindowS} s
        </span>
      </div>
      <div className="tbl-wrap">
        <table className="tbl" data-testid="rounds-table">
          <thead>
            <tr>
              <th style={{ width: 90 }}>Round</th>
              <th style={{ width: 96 }}>Status</th>
              <th style={{ width: 110 }}>Reveals</th>
              <th>Number (output)</th>
              <th className="hide-sm" style={{ width: 150 }}>
                Window
              </th>
            </tr>
          </thead>
          <tbody>
            {snap.rounds.map((r) => {
              const left = now !== null ? Math.round(r.closesAt - now) : null;
              return (
                <tr key={r.round}>
                  <td className="mono">
                    <Link href={`/round/${r.round}`}>#{r.round}</Link>
                  </td>
                  <td>
                    <span className={`tag ${r.status}`}>{r.status}</span>
                  </td>
                  <td className="mono">
                    {r.reveals} / {r.expected}
                  </td>
                  <td className="hex">{r.status === "final" && r.output !== ZERO_HASH ? <Link href={`/round/${r.round}`}>{shortHex(r.output, 14, 12)}</Link> : <span className="dim">{r.status === "failed" ? "none: failed rounds have no number" : "after finalize()"}</span>}</td>
                  <td className="hide-sm hint">{r.status === "open" ? (left !== null && left > 0 ? `closes in ${left} s` : "closed, awaiting finalize") : new Date(r.closesAt * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
