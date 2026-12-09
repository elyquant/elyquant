"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CHAIN } from "@/config/brand";
import { chainNow, shortHex, useBeacon, useNow, type BeaconSnapshot } from "@/components/beacon/live";

/** Output hex that rolls in character by character when a new round's number arrives. */
export function RollHex({ value, testid }: { value: string; testid?: string }) {
  const [go, setGo] = useState(false);
  const last = useRef(value);
  useEffect(() => {
    if (last.current === value) return;
    last.current = value;
    setGo(false);
    const t = window.setTimeout(() => setGo(true), 20);
    return () => window.clearTimeout(t);
  }, [value]);
  return (
    <span className={`roll hex ${go ? "go" : ""}`} data-testid={testid}>
      {value.split("").map((c, i) => (
        <span key={`${i}-${c}`} style={{ "--i": i } as React.CSSProperties}>
          {c}
        </span>
      ))}
    </span>
  );
}

/** The hero window: the open round with its reveal window filling in real time, and the latest final number. */
export function LiveRound({ initial }: { initial: BeaconSnapshot | null }) {
  const { snap, error } = useBeacon(initial);
  const now = useNow();
  const open = snap?.rounds.find((r) => r.status === "open") ?? null;
  const final = snap?.rounds.find((r) => r.status === "final") ?? null;
  const t = chainNow(snap, now);
  const left = open && t !== null ? Math.max(0, Math.round(open.closesAt - t)) : null;
  const pct = open && t !== null ? Math.min(100, Math.max(0, ((t - open.openedAt) / Math.max(1, open.closesAt - open.openedAt)) * 100)) : 0;

  return (
    <div className="win radar" data-testid="live-round">
      <div className="win-bar">
        <i />
        <i />
        <i />
        <b>ElyquantBeacon</b>
        <span className="r row" style={{ gap: 6 }}>
          <span className={`live-dot ${snap?.live && !error ? "" : "off"}`} /> {snap?.live ? `${CHAIN.name} · block ${snap.block?.toLocaleString("en-US") ?? "…"}` : `${CHAIN.name} · chain ${CHAIN.id}`}
        </span>
      </div>
      <div className="win-body" style={{ display: "grid", gap: 18 }}>
        {!snap ? (
          <div style={{ display: "grid", gap: 10 }}>
            <div className="shimmer" style={{ height: 18, width: "50%" }} />
            <div className="shimmer" style={{ height: 40 }} />
            <div className="shimmer" style={{ height: 18, width: "70%" }} />
          </div>
        ) : !snap.live ? (
          <>
            <div>
              <p className="eyebrow">Status</p>
              <p className="h3" style={{ marginTop: 6 }} data-testid="beacon-not-deployed">
                Not deployed yet.
              </p>
              <p className="muted" style={{ marginTop: 8, fontSize: 15 }}>
                ElyquantBeacon and ElyquantRaffle are built and tested; they are not on {CHAIN.name} yet, so there is no round to show. This window fills with the open round and the latest number as soon as they are.
              </p>
            </div>
            <dl className="kv">
              <dt>Stake to join</dt>
              <dd className="mono">{snap.params.minStakeHype} HYPE</dd>
              <dt>Slash per missed reveal</dt>
              <dd className="mono">{snap.params.slashHype} HYPE</dd>
              <dt>Reveal window</dt>
              <dd className="mono">{snap.params.revealWindowS} s</dd>
              <dt>Reveals needed (k)</dt>
              <dd className="mono">{snap.params.minReveals}</dd>
            </dl>
          </>
        ) : (
          <>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <div>
                <p className="eyebrow">Open round</p>
                <p className="h3 mono" style={{ marginTop: 6 }} data-testid="open-round">
                  #{snap.currentRound?.toLocaleString("en-US")}
                </p>
              </div>
              <div style={{ textAlign: "right" }}>
                <p className="eyebrow">{left === 0 ? "Window closed" : "Window closes in"}</p>
                <p className="h3 mono" style={{ marginTop: 6 }}>
                  {left === null ? "…" : left === 0 ? "finalize" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}
                </p>
              </div>
            </div>
            <div className="clock" aria-hidden="true">
              <span style={{ width: `${pct}%` }} />
            </div>
            <p className="hint">
              {open ? `${open.reveals} of ${open.expected} expected contributors revealed so far. ` : ""}
              {left === 0 ? "Anyone can call finalize() now; a contributor daemon usually does within a minute." : "Each reveal is checked by the contract against the contributor's previous value."}
            </p>
            <div className="panel">
              <p className="eyebrow">Latest number{final ? ` · round ${final.round}` : ""}</p>
              {final ? (
                <>
                  <p style={{ margin: "8px 0 0" }}>
                    <RollHex value={final.output} testid="latest-output" />
                  </p>
                  <p className="hint" style={{ marginTop: 8 }}>
                    {final.reveals} reveals ·{" "}
                    <Link href={`/round/${final.round}`} data-testid="latest-proof-link">
                      recompute it in your browser
                    </Link>
                  </p>
                </>
              ) : (
                <p className="muted" style={{ margin: "8px 0 0", fontSize: 15 }}>
                  No final round yet.
                </p>
              )}
            </div>
            <p className="hint">
              {snap.members.length} contributor{snap.members.length === 1 ? "" : "s"} · {snap.totalStakeHype} HYPE staked · {snap.lockedHype} HYPE slashed and locked
            </p>
          </>
        )}
        {error && snap?.live ? <p className="hint warn">The chain did not answer the last refresh; showing the previous read.</p> : null}
      </div>
    </div>
  );
}

/** Four live figures for the home page; "—" with a reason while the beacon is not deployed. */
export function LiveStats({ initial }: { initial: BeaconSnapshot | null }) {
  const { snap } = useBeacon(initial);
  const live = !!snap?.live;
  const items: [string, string][] = [
    [live ? (snap!.lastFinalRound ? `#${snap!.lastFinalRound.toLocaleString("en-US")}` : "none yet") : "—", "Latest final round"],
    [live ? String(snap!.members.length) : "—", "Contributors staked"],
    [live ? `${snap!.totalStakeHype} HYPE` : "—", "Total stake"],
    [live ? `${snap!.lockedHype} HYPE` : "—", "Slashed and locked for good"],
  ];
  return (
    <div>
      <div className="stats">
        {items.map(([n, l], i) => (
          <div className="stat" key={l} data-reveal="" style={{ "--delay": `${i * 60}ms` } as React.CSSProperties}>
            <div className="n mono">{n}</div>
            <div className="l">{l}</div>
          </div>
        ))}
      </div>
      <p className="hint" style={{ marginTop: 18 }}>
        {live ? `Read from ElyquantBeacon on ${CHAIN.name} at block ${snap!.block?.toLocaleString("en-US") ?? "…"}.` : `Every figure here is read from ElyquantBeacon on ${CHAIN.name}. It is not deployed yet, so there is nothing to read.`}
      </p>
    </div>
  );
}

export { shortHex };
