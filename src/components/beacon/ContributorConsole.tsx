"use client";

import { useEffect, useState } from "react";
import { encodeFunctionData, formatEther, parseEther, type Hex } from "viem";
import { CHAIN, explorerAddress, shortAddress } from "@/config/brand";
import { CONTRACTS } from "@/config/contracts";
import { TEAM_CONTRIBUTORS } from "@/config/team";
import { BEACON_ABI } from "@/lib/abi";
import { read } from "@/lib/client";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { useTx } from "@/components/tx/useTx";
import { TxStatus } from "@/components/tx/TxStatus";
import { CallPreview } from "@/components/tx/CallPreview";
import { chainNow, useBeacon, useNow, type BeaconSnapshot } from "@/components/beacon/live";

type Info = { stake: bigint; activeFrom: bigint; exitRound: bigint; lastValue: Hex; reveals: bigint; missed: bigint; joinedAt: bigint; member: boolean };

const HEX32 = /^0x[0-9a-fA-F]{64}$/;

/** The member list, live. */
export function MembersTable({ initial }: { initial: BeaconSnapshot | null }) {
  const { snap } = useBeacon(initial);
  if (!snap) return <div className="shimmer" style={{ height: 160 }} />;
  if (!snap.live)
    return (
      <div className="note" data-testid="members-not-deployed">
        <p>
          <b>ElyquantBeacon is not deployed yet,</b> so nobody has joined. The list fills from the contract once it is on {CHAIN.name}.
        </p>
      </div>
    );
  if (snap.members.length === 0)
    return (
      <div className="note warn" data-testid="members-empty">
        <p>
          <b>No contributors yet.</b> Until at least {snap.params.minReveals} contributors join, every round fails and has no number.
        </p>
      </div>
    );
  return (
    <div className="tbl-wrap">
      <table className="tbl" data-testid="members-table">
        <thead>
          <tr>
            <th style={{ width: 170 }}>Contributor</th>
            <th style={{ width: 130 }}>Run by</th>
            <th style={{ width: 120 }}>Stake</th>
            <th style={{ width: 100 }}>Reveals</th>
            <th style={{ width: 90 }}>Missed</th>
            <th>State</th>
          </tr>
        </thead>
        <tbody>
          {snap.members.map((m) => (
            <tr key={m.address}>
              <td className="mono">
                <a href={explorerAddress(m.address)} target="_blank" rel="noreferrer">
                  {shortAddress(m.address)}
                </a>
              </td>
              <td data-testid="run-by">
                {m.label ? (
                  <span className="tag warn" title="One of the team's own addresses (src/config/team.ts)">
                    team · {m.label}
                  </span>
                ) : (
                  <span className="tag good" title="Not one of the team's listed addresses">
                    independent
                  </span>
                )}
              </td>
              <td className="mono">{m.stakeHype} HYPE</td>
              <td className="mono">{m.reveals}</td>
              <td className={`mono ${m.missed > 0 ? "bad" : ""}`}>{m.missed}</td>
              <td>
                <span className={`tag ${m.state === "active" ? "good" : m.state.startsWith("removed") ? "bad" : "warn"}`}>{m.state}</span>
                {m.state === "waiting for first round" ? <div className="hint">counts from round {m.activeFrom}</div> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Team contributors: listed in src/config/team.ts by the owner once they run; until then the page says so. */
export function TeamStatus({ initial }: { initial: BeaconSnapshot | null }) {
  const { snap } = useBeacon(initial);
  if (TEAM_CONTRIBUTORS.length === 0)
    return (
      <div className="note warn" data-testid="team-not-configured">
        <p>
          <b>Team contributors: not configured yet.</b> The team plans to run three contributors with separate keys on separate machines. None is running yet, and this page will not claim one is until its address reveals on chain.
        </p>
      </div>
    );
  return (
    <div className="note">
      <p>
        Team contributors listed: {TEAM_CONTRIBUTORS.length}. Joined on chain: {snap?.team.joined ?? "…"}. Independent contributors (any address not on the team list): {snap ? snap.members.length - snap.team.joined : "…"}. The &quot;Run by&quot; column above marks each one; anyone else can join on the same terms.
      </p>
    </div>
  );
}

/** Wallet actions on ElyquantBeacon: join, top up, request exit, withdraw, finalize. */
export function ContributorConsole({ initial }: { initial: BeaconSnapshot | null }) {
  const w = useWallet();
  const modal = useWalletModal();
  const { snap } = useBeacon(initial);
  const now = useNow();
  const tx = useTx();
  const [info, setInfo] = useState<Info | null>(null);
  const [tip, setTip] = useState("");
  const [stake, setStake] = useState("");
  const [topUp, setTopUp] = useState("");

  useEffect(() => {
    let dead = false;
    (async () => {
      let next: Info | null = null;
      if (w.address && snap?.live) next = await read<Info>({ to: CONTRACTS.beacon, abi: BEACON_ABI, fn: "contributorInfo", args: [w.address] }).catch(() => null);
      else await Promise.resolve();
      if (!dead) setInfo(next);
    })();
    return () => {
      dead = true;
    };
  }, [w.address, snap?.live, tx.state.kind]);

  if (!snap) return <div className="shimmer" style={{ height: 200 }} />;
  if (!snap.live)
    return (
      <div className="panel">
        <p className="muted" style={{ margin: 0 }}>
          Joining, topping up, exiting and finalizing open here once ElyquantBeacon is deployed. Nothing can be sent before that.
        </p>
      </div>
    );

  const min = snap.params.minStakeHype;
  const stakeWei = (() => {
    try {
      return parseEther(stake || min);
    } catch {
      return null;
    }
  })();
  const topWei = (() => {
    try {
      return topUp ? parseEther(topUp) : null;
    } catch {
      return null;
    }
  })();
  const open = snap.rounds.find((r) => r.status === "open");
  const t = chainNow(snap, now);
  const closed = open && t !== null && t >= open.closesAt;
  const joinData = HEX32.test(tip) ? encodeFunctionData({ abi: BEACON_ABI, functionName: "join", args: [tip as Hex] }) : null;
  const call = (functionName: string, args: unknown[] = [], value?: bigint) => tx.send({ to: CONTRACTS.beacon, data: encodeFunctionData({ abi: BEACON_ABI, functionName, args } as never), value });

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="card">
        <h3>Finalize the open round</h3>
        <p>
          Anyone can call finalize() once the reveal window has closed; it combines the reveals, slashes silent contributors and opens the next round. Contributor daemons usually do it within a minute. Costs gas only.
        </p>
        <div className="row" style={{ marginTop: 14 }}>
          {w.address ? (
            <button type="button" className="btn btn-solid" disabled={!closed || tx.busy} onClick={() => open && call("finalize", [BigInt(open.round)])} data-testid="finalize-btn">
              {open ? (closed ? `Finalize round ${open.round}` : `Round ${open.round} is still open`) : "No open round"}
            </button>
          ) : (
            <button type="button" className="btn btn-solid" onClick={modal.open}>
              Connect a wallet
            </button>
          )}
        </div>
      </div>

      {!w.address ? null : info?.member ? (
        <div className="card" data-testid="my-contributor">
          <h3>Your contributor</h3>
          <dl className="kv" style={{ marginTop: 10 }}>
            <dt>Stake</dt>
            <dd className="mono">{formatEther(info.stake)} HYPE</dd>
            <dt>Reveals · missed</dt>
            <dd className="mono">
              {info.reveals.toString()} · {info.missed.toString()}
            </dd>
            <dt>Counts from round</dt>
            <dd className="mono">{info.activeFrom.toString()}</dd>
            <dt>Exit</dt>
            <dd>{info.exitRound === 0n ? "not requested" : `takes effect at round ${info.exitRound}; withdraw once round ${info.exitRound - 1n} is finalized`}</dd>
            <dt>Last value</dt>
            <dd className="hex">{info.lastValue}</dd>
          </dl>
          <div className="grid2" style={{ marginTop: 16 }}>
            <div className="field">
              <label htmlFor="topup">Top up (HYPE)</label>
              <div className="row" style={{ flexWrap: "nowrap" }}>
                <input id="topup" className="input mono" inputMode="decimal" placeholder="0.01" value={topUp} onChange={(e) => setTopUp(e.target.value.trim())} />
                <button type="button" className="btn" disabled={!topWei || topWei <= 0n || tx.busy || info.exitRound !== 0n} onClick={() => topWei && call("topUp", [], topWei)}>
                  Top up
                </button>
              </div>
            </div>
            <div className="field">
              <label>Leave</label>
              <div className="row">
                <button type="button" className="btn" disabled={info.exitRound !== 0n || tx.busy} onClick={() => call("requestExit")} data-testid="exit-btn">
                  Request exit
                </button>
                <button type="button" className="btn" disabled={info.exitRound === 0n || BigInt(snap.currentRound ?? 0) < info.exitRound || tx.busy} onClick={() => call("withdraw", [w.address])} data-testid="withdraw-btn">
                  Withdraw {formatEther(info.stake)} HYPE
                </button>
              </div>
            </div>
          </div>
          <p className="hint" style={{ marginTop: 12 }}>
            After an exit request you are still expected in the open round: keep the daemon running until it is finalized, or that round slashes you.
          </p>
        </div>
      ) : (
        <div className="card" data-testid="join-form">
          <h3>Join with a chain tip</h3>
          <p>
            Paste the tip printed by <span className="mono">npm run contributor:keygen</span>. Only join from here if the daemon with that seed file is ready to run: from round {(snap.currentRound ?? 0) + 1} on, every round without a reveal from this address costs {snap.params.slashHype} HYPE. A stake at exactly the minimum is removed after one missed round. The daemon can also join by itself (<span className="mono">npm run contributor -- --join 0.1</span>).
          </p>
          <div className="grid2" style={{ marginTop: 14 }}>
            <div className="field">
              <label htmlFor="tip">Chain tip (bytes32)</label>
              <input id="tip" className="input mono" placeholder="0x…" value={tip} onChange={(e) => setTip(e.target.value.trim())} spellCheck={false} data-testid="tip-input" />
            </div>
            <div className="field">
              <label htmlFor="stake">Stake (HYPE, minimum {min})</label>
              <input id="stake" className="input mono" inputMode="decimal" placeholder={min} value={stake} onChange={(e) => setStake(e.target.value.trim())} data-testid="stake-input" />
            </div>
          </div>
          <div className="row" style={{ marginTop: 14 }}>
            <button type="button" className="btn btn-solid" disabled={!joinData || !stakeWei || tx.busy} onClick={() => stakeWei && call("join", [tip as Hex], stakeWei)} data-testid="join-btn">
              Join and stake {stakeWei ? formatEther(stakeWei) : "?"} HYPE
            </button>
          </div>
          {tip && !HEX32.test(tip) ? <p className="hint bad">The tip must be 0x followed by 64 hex characters.</p> : null}
          <CallPreview to={CONTRACTS.beacon} fn="join(bytes32 tip)" args={{ tip }} value={stakeWei ?? undefined} data={joinData} note="The stake can be withdrawn after an exit takes effect, minus any slashes." />
        </div>
      )}
      <TxStatus state={tx.state} />
    </div>
  );
}
