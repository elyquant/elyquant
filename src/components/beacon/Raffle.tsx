"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { encodeFunctionData, formatEther, isAddress, parseEther, type Hex } from "viem";
import { CHAIN, explorerTx, shortAddress } from "@/config/brand";
import { CONTRACTS } from "@/config/contracts";
import { RAFFLE_LIMITS } from "@/config/params";
import { FIRST_TEAM_RAFFLE } from "@/config/team";
import { BEACON_ABI, RAFFLE_ABI } from "@/lib/abi";
import { repeats } from "@/lib/beacon";
import { read } from "@/lib/client";
import { proveRaffle, type RaffleProof } from "@/lib/proof";
import { useJson } from "@/lib/useJson";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { useTx } from "@/components/tx/useTx";
import { TxStatus } from "@/components/tx/TxStatus";
import { CallPreview } from "@/components/tx/CallPreview";
import { browserRpc } from "@/components/beacon/browserRpc";
import { useBeacon, type BeaconSnapshot } from "@/components/beacon/live";

type Row = { id: number; creator: string; prizeHype: string; targetRound: number; drawnRound: number; createdAt: number; entrants: number; winners: number; state: "open" | "drawn" | "refunded" };

export function RaffleList({ initial, live }: { initial: Row[] | null; live: boolean }) {
  const { data } = useJson<{ raffles: Row[] }>(live ? "/api/raffles" : null, 15_000);
  const rows = data?.raffles ?? initial;
  if (!live)
    return (
      <div className="note" data-testid="raffle-not-deployed">
        <p>
          <b>ElyquantRaffle is not deployed yet.</b> No raffle exists. The first one will be a team raffle, drawn from a real final round, and it will appear here with every winner recomputable in your browser.
        </p>
      </div>
    );
  if (!rows) return <div className="shimmer" style={{ height: 120 }} />;
  if (rows.length === 0)
    return (
      <div className="note" data-testid="raffle-empty">
        <p>
          <b>No raffle yet.</b> The first one will be a team raffle. Anyone can also create one below.
        </p>
      </div>
    );
  return (
    <div className="tbl-wrap">
      <table className="tbl" data-testid="raffle-table">
        <thead>
          <tr>
            <th style={{ width: 70 }}>#</th>
            <th>Prize</th>
            <th style={{ width: 110 }}>Entrants</th>
            <th style={{ width: 90 }}>Winners</th>
            <th style={{ width: 120 }}>Round</th>
            <th style={{ width: 100 }}>State</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="mono">
                <Link href={`/raffle/${r.id}`}>#{r.id}</Link>
                {FIRST_TEAM_RAFFLE && r.id === FIRST_TEAM_RAFFLE ? <div className="hint">team</div> : null}
              </td>
              <td className="mono">{r.prizeHype} HYPE</td>
              <td className="mono">{r.entrants.toLocaleString("en-US")}</td>
              <td className="mono">{r.winners}</td>
              <td className="mono">{r.state === "drawn" ? `#${r.drawnRound}` : `≥ #${r.targetRound}`}</td>
              <td>
                <span className={`tag ${r.state === "drawn" ? "good" : r.state === "open" ? "blue" : "warn"}`}>{r.state}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const parseList = (text: string) =>
  text
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

export function CreateRaffle({ initial }: { initial: BeaconSnapshot | null }) {
  const w = useWallet();
  const modal = useWalletModal();
  const { snap } = useBeacon(initial);
  const tx = useTx();
  const [text, setText] = useState("");
  const [winners, setWinners] = useState("1");
  const [title, setTitle] = useState("");
  const [prize, setPrize] = useState("");
  const [target, setTarget] = useState("");

  const items = useMemo(() => parseList(text), [text]);
  const bad = items.filter((a) => !isAddress(a));
  const reps = useMemo(() => repeats(items.filter((a) => isAddress(a)).map((a) => a.toLowerCase() as Hex)), [items]);
  const current = snap?.currentRound ?? null;
  const targetRound = target ? Number(target) : current !== null ? current + 2 : null;
  const prizeWei = (() => {
    try {
      return prize ? parseEther(prize) : null;
    } catch {
      return null;
    }
  })();
  const w16 = Number(winners);
  const problems: string[] = [];
  if (items.length === 0) problems.push("Add at least one entrant address.");
  if (bad.length) problems.push(`${bad.length} line${bad.length === 1 ? " is" : "s are"} not an address (first: ${bad[0].slice(0, 20)}).`);
  if (items.length > RAFFLE_LIMITS.maxEntrants) problems.push(`At most ${RAFFLE_LIMITS.maxEntrants} entrants.`);
  if (!Number.isInteger(w16) || w16 < 1 || w16 > RAFFLE_LIMITS.maxWinners || w16 > items.length) problems.push(`Winners must be 1 to ${Math.min(RAFFLE_LIMITS.maxWinners, Math.max(1, items.length))}.`);
  if (!prizeWei || prizeWei <= 0n) problems.push("Enter the prize in HYPE.");
  if (targetRound === null || (current !== null && targetRound <= current)) problems.push(`The target round must be after the open round${current !== null ? ` (${current})` : ""}.`);
  if (new TextEncoder().encode(title).length > 120) problems.push("Title: at most 120 bytes.");
  const data =
    problems.length === 0 && targetRound !== null
      ? encodeFunctionData({ abi: RAFFLE_ABI, functionName: "create", args: [items as Hex[], w16, BigInt(targetRound), title] })
      : null;

  if (!snap?.live) return null;
  return (
    <div className="card" data-testid="create-raffle">
      <h3>Create a raffle</h3>
      <p>
        The prize is escrowed in ElyquantRaffle until the draw. Repeated addresses are allowed (an address listed twice has two tickets) but flagged here. Name a target round that has not opened; the draw uses the first final round at or after it.
      </p>
      <div className="grid2" style={{ marginTop: 14 }}>
        <div className="field" style={{ gridColumn: "1 / -1" }}>
          <label htmlFor="entrants">Entrants (one address per line, up to {RAFFLE_LIMITS.maxEntrants})</label>
          <textarea id="entrants" className="textarea" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder="0x…" data-testid="entrants-input" />
          <span className="hint">
            {items.length} entrant{items.length === 1 ? "" : "s"}
            {reps.size ? ` · ${reps.size} address${reps.size === 1 ? "" : "es"} listed more than once` : ""}
          </span>
        </div>
        <div className="field">
          <label htmlFor="title">Title</label>
          <input id="title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        </div>
        <div className="field">
          <label htmlFor="prize">Prize (HYPE, split evenly; remainder to the first winner)</label>
          <input id="prize" className="input mono" inputMode="decimal" value={prize} onChange={(e) => setPrize(e.target.value.trim())} data-testid="prize-input" />
        </div>
        <div className="field">
          <label htmlFor="winners">Winners (1–{RAFFLE_LIMITS.maxWinners})</label>
          <input id="winners" className="input mono" inputMode="numeric" value={winners} onChange={(e) => setWinners(e.target.value.trim())} />
        </div>
        <div className="field">
          <label htmlFor="target">Target round (open round: {current ?? "…"})</label>
          <input id="target" className="input mono" inputMode="numeric" placeholder={targetRound ? String(targetRound) : ""} value={target} onChange={(e) => setTarget(e.target.value.trim())} />
        </div>
      </div>
      {problems.length && (text || prize) ? (
        <ul className="hint bad" style={{ marginTop: 12, paddingLeft: 18 }}>
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      ) : null}
      <div className="row" style={{ marginTop: 14 }}>
        {w.address ? (
          <button type="button" className="btn btn-solid" disabled={!data || tx.busy} onClick={() => data && prizeWei && tx.send({ to: CONTRACTS.raffle, data, value: prizeWei })} data-testid="create-btn">
            Escrow {prizeWei ? formatEther(prizeWei) : "?"} HYPE and create
          </button>
        ) : (
          <button type="button" className="btn btn-solid" onClick={modal.open}>
            Connect a wallet
          </button>
        )}
      </div>
      <CallPreview to={CONTRACTS.raffle} fn="create(address[] entrants, uint16 winners, uint64 targetRound, string title)" args={{ entrants: `${items.length} addresses`, winners: w16, targetRound, title }} value={prizeWei ?? undefined} data={data} />
      <TxStatus state={tx.state} doneText="Raffle created." />
    </div>
  );
}

/** One raffle: winners recomputed in the browser, and the draw button once a usable round exists. */
export function RaffleDetail({ id, initial }: { id: number; initial: RaffleProof | null }) {
  const w = useWallet();
  const modal = useWalletModal();
  const tx = useTx();
  const [proof, setProof] = useState<RaffleProof | null>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usable, setUsable] = useState<{ round: number | null; why: string } | null>(null);
  const router = useRouter();

  const recompute = async () => {
    setBusy(true);
    setError(null);
    try {
      setProof(await proveRaffle(browserRpc(), CONTRACTS.raffle, CONTRACTS.beacon, CONTRACTS.block, BigInt(id)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // After a successful draw: recompute the winners here and refresh the server-rendered heading.
  const drawn = tx.state.kind === "done" && tx.state.ok;
  useEffect(() => {
    if (!drawn) return;
    const t = window.setTimeout(() => {
      recompute();
      router.refresh();
    }, 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawn]);

  const findRound = async () => {
    if (!proof) return;
    setUsable({ round: null, why: "Reading round statuses…" });
    const current = Number(await read<bigint>({ to: CONTRACTS.beacon, abi: BEACON_ABI, fn: "currentRound" }));
    const target = Number(proof.info.targetRound);
    for (let r = target; r < target + RAFFLE_LIMITS.maxSkip && r <= current; r++) {
      const s = Number(await read<number>({ to: CONTRACTS.beacon, abi: BEACON_ABI, fn: "roundStatus", args: [BigInt(r)] }));
      if (s === 1) return setUsable({ round: r, why: `Round ${r} is the first final round at or after ${target}.` });
      if (s === 0) return setUsable({ round: null, why: `Round ${r} is still open; the draw is possible once it is finalized.` });
    }
    setUsable({ round: null, why: current < target ? `The target round ${target} has not opened yet (open round: ${current}).` : `No final round between ${target} and ${Math.min(current, target + RAFFLE_LIMITS.maxSkip - 1)}.` });
  };

  if (!proof)
    return (
      <div className="panel">
        <button type="button" className="btn btn-blue" onClick={recompute} disabled={busy}>
          {busy ? "Reading…" : "Read this raffle from the chain"}
        </button>
        {error ? <p className="hint bad">{error}</p> : null}
      </div>
    );
  const i = proof.info;
  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div className="panel">
        <dl className="kv">
          <dt>Title</dt>
          <dd>{proof.title || <span className="dim">none</span>}</dd>
          <dt>Prize</dt>
          <dd className="mono">{formatEther(i.prize)} HYPE</dd>
          <dt>Winners</dt>
          <dd className="mono">{i.winners}</dd>
          <dt>Entrants</dt>
          <dd className="mono">{i.entrantCount.toLocaleString("en-US")}</dd>
          <dt>Target round</dt>
          <dd className="mono">{i.targetRound.toString()}</dd>
          <dt>State</dt>
          <dd>
            <span className={`tag ${i.state === 2 ? "good" : i.state === 1 ? "blue" : "warn"}`}>{i.state === 1 ? "open" : i.state === 2 ? `drawn from round ${i.drawnRound}` : "refunded"}</span>
          </dd>
          <dt>Creator</dt>
          <dd className="mono">{i.creator}</dd>
          {proof.createTx ? (
            <>
              <dt>Created in</dt>
              <dd>
                <a href={explorerTx(proof.createTx)} target="_blank" rel="noreferrer">
                  transaction
                </a>
              </dd>
            </>
          ) : null}
        </dl>
      </div>

      {proof.winners.length ? (
        <div className="tbl-wrap">
          <table className="tbl" data-testid="winners-table">
            <thead>
              <tr>
                <th style={{ width: 70 }}>Place</th>
                <th style={{ width: 110 }}>Entrant #</th>
                <th>Winner</th>
                <th style={{ width: 150 }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {proof.winners.map((x) => (
                <tr key={x.place}>
                  <td className="mono">{x.place + 1}</td>
                  <td className="mono">{x.index}</td>
                  <td className="mono">{shortAddress(x.winner, 10, 8)}</td>
                  <td className="mono">
                    {formatEther(x.amount)} HYPE{x.paid ? "" : <div className="hint warn">held: winner can claim</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="win">
        <div className="win-bar">
          <i />
          <i />
          <i />
          <b>Recompute in this browser</b>
        </div>
        <div className="win-body" style={{ display: "grid", gap: 12 }}>
          <div className="row">
            <button type="button" className="btn btn-blue" onClick={recompute} disabled={busy} data-testid="raffle-recompute">
              {busy ? "Recomputing…" : "Recompute from the chain"}
            </button>
            {proof.drawTx ? (
              <a className="hint" href={explorerTx(proof.drawTx)} target="_blank" rel="noreferrer">
                draw transaction
              </a>
            ) : null}
          </div>
          <ul className="checks">
            {proof.checks.map((c, k) => (
              <li key={k}>
                <span className={c.ok ? "ok" : "no"}>{c.ok ? "✓" : "✗"}</span>
                <span>
                  {c.label}
                  <small>{c.detail}</small>
                </span>
              </li>
            ))}
          </ul>
          {error ? <p className="verdict no">{error}</p> : null}
        </div>
      </div>

      {i.state === 1 ? (
        <div className="card">
          <h3>Draw</h3>
          <p>Anyone can draw once the target round, or the first final round after it, is final. The contract refuses any other round.</p>
          <div className="row" style={{ marginTop: 12 }}>
            <button type="button" className="btn" onClick={findRound}>
              Find the round to use
            </button>
            {w.address ? (
              <button
                type="button"
                className="btn btn-solid"
                disabled={!usable?.round || tx.busy}
                onClick={() => usable?.round && tx.send({ to: CONTRACTS.raffle, data: encodeFunctionData({ abi: RAFFLE_ABI, functionName: "draw", args: [BigInt(id), BigInt(usable.round), proof.entrants] }) })}
                data-testid="draw-btn"
              >
                {usable?.round ? `Draw from round ${usable.round}` : "Draw"}
              </button>
            ) : (
              <button type="button" className="btn btn-solid" onClick={modal.open}>
                Connect a wallet
              </button>
            )}
          </div>
          {usable ? <p className="hint" style={{ marginTop: 10 }}>{usable.why}</p> : null}
          <TxStatus state={tx.state} doneText="Drawn. Recompute to see the winners." />
        </div>
      ) : null}
      <p className="hint">
        Prizes are paid in the draw transaction with a 30,000 gas stipend; a winner whose address refuses the payment can claim it later with claimOwed(). Everything is on {CHAIN.name}.
      </p>
    </div>
  );
}
