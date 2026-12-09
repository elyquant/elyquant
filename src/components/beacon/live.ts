"use client";

import { useEffect, useState } from "react";
import type { BeaconSnapshot } from "@/lib/server/views";
import { useJson } from "@/lib/useJson";

export type { BeaconSnapshot };

/** The live beacon snapshot from /api/chain, refreshed every 10 s while the tab is visible. */
export function useBeacon(initial: BeaconSnapshot | null = null) {
  const { data, error } = useJson<BeaconSnapshot>("/api/chain", 10_000);
  return { snap: data ?? initial, error };
}

/** Seconds since the epoch, ticking once a second (null on the server and the first client render). */
export function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now() / 1000);
    const first = window.setTimeout(tick, 0);
    const t = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, []);
  return now;
}

/**
 * The chain's clock, not the visitor's: the latest block time from the snapshot plus the seconds since it was read. Round
 * windows are block timestamps, so a visitor whose clock is off still sees the right "closes in".
 */
export function chainNow(snap: BeaconSnapshot | null, now: number | null) {
  if (!snap || snap.blockTime === null || now === null) return null;
  return snap.blockTime + Math.max(0, now - snap.readAt / 1000);
}

export const shortHex = (h: string, head = 10, tail = 8) => (h.length > head + tail + 1 ? `${h.slice(0, head)}…${h.slice(-tail)}` : h);
export const ZERO_HASH = `0x${"0".repeat(64)}`;
