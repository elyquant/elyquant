import Link from "next/link";
import { notFound } from "next/navigation";
import { formatEther } from "viem";
import { CHAIN, explorerAddress, explorerTx, shortAddress } from "@/config/brand";
import { CONTRACTS, beaconLive } from "@/config/contracts";
import { PageHead } from "@/components/site/PageHead";
import { RecomputePanel } from "@/components/beacon/RecomputePanel";
import { roundView } from "@/lib/server/views";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ n: string }> };

export async function generateMetadata({ params }: Props) {
  const { n } = await params;
  return pageMeta({ path: `/round/${n}`, title: `Round ${n} | Elyquant`, description: `Elyquant round ${n} on ${CHAIN.name}: each contributor's reveal with its transaction, the number, any slash, and a button to recompute it all in your browser.` });
}

export default async function RoundPage({ params }: Props) {
  const { n } = await params;
  if (!/^[1-9]\d{0,9}$/.test(n)) notFound();
  if (!beaconLive())
    return (
      <div className="frame">
        <PageHead kicker={`Round ${n}`} title="Not deployed yet." soft="There are no rounds to show.">
          ElyquantBeacon is not on {CHAIN.name} yet. Once it is, this page lists every reveal of round {n} with its transaction and lets you recompute the round in your browser.
        </PageHead>
        <div className="wrap" style={{ paddingBottom: 96 }}>
          <Link href="/rounds" className="btn">
            Back to rounds
          </Link>
        </div>
      </div>
    );

  let p: Awaited<ReturnType<typeof roundView>> | null = null;
  let problem: string | null = null;
  try {
    p = await roundView(BigInt(n));
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (/does not exist yet/.test(m)) notFound();
    problem = "The chain could not be read just now. The recompute button below reads it from your browser instead.";
  }

  return (
    <div className="frame">
      <PageHead kicker={`Round ${n}`} title={p ? (p.status === "final" ? "Final." : p.status === "failed" ? "Failed." : "Open.") : `Round ${n}.`} soft={p ? (p.status === "final" ? "This round has a number." : p.status === "failed" ? "Too few reveals, so no number." : "Reveals are still coming in.") : undefined}>
        {p ? (
          <>
            {p.info.reveals} of {p.info.expected} expected contributors revealed. Window {new Date(p.info.openedAt * 1000).toISOString().slice(11, 19)}–{new Date(p.info.closesAt * 1000).toISOString().slice(11, 19)} UTC on {new Date(p.info.openedAt * 1000).toISOString().slice(0, 10)}.
          </>
        ) : (
          problem
        )}
      </PageHead>

      {p ? (
        <section className="sec tight">
          <div className="wrap" style={{ display: "grid", gap: 28 }}>
            {p.status === "final" ? (
              <div className="panel" data-testid="round-output">
                <p className="eyebrow">Number for round {n}</p>
                <p className="hex" style={{ margin: "8px 0 0", fontSize: 15 }}>
                  {p.info.output}
                </p>
                <p className="hint" style={{ marginTop: 8 }}>
                  keccak256 of uint256({n}) followed by each (address, value) pair below, in address order.
                  {p.finalized ? (
                    <>
                      {" "}
                      Finalized by {shortAddress(p.finalized.finalizer)} in{" "}
                      <a href={explorerTx(p.finalized.tx)} target="_blank" rel="noreferrer">
                        this transaction
                      </a>
                      .
                    </>
                  ) : null}
                </p>
              </div>
            ) : null}

            <div>
              <h2 className="h3" style={{ marginBottom: 12 }}>
                Where the number comes from
              </h2>
              {p.reveals.length === 0 ? (
                <p className="muted">No reveals in this round.</p>
              ) : (
                <div className="tbl-wrap">
                  <table className="tbl" data-testid="reveals-table">
                    <thead>
                      <tr>
                        <th style={{ width: 150 }}>Contributor</th>
                        <th style={{ width: 70 }}>#</th>
                        <th>Value revealed → previous value</th>
                        <th style={{ width: 110 }}>Transaction</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.reveals.map((r) => (
                        <tr key={r.contributor}>
                          <td className="mono">
                            <a href={explorerAddress(r.contributor)} target="_blank" rel="noreferrer">
                              {shortAddress(r.contributor)}
                            </a>
                          </td>
                          <td className="mono">{r.seq}</td>
                          <td className="hex">
                            {r.value}
                            <br />
                            <span className="dim">→ {r.prev}</span>
                            <br />
                            <span className={r.linkOk ? "good" : "bad"}>{r.linkOk ? "keccak256(value) = previous ✓" : "link does not hold ✗"}</span>
                          </td>
                          <td>
                            <a href={explorerTx(r.tx)} target="_blank" rel="noreferrer">
                              view
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {p.slashes.length ? (
              <div>
                <h2 className="h3" style={{ marginBottom: 12 }}>
                  Slashed for staying silent
                </h2>
                <div className="tbl-wrap">
                  <table className="tbl" data-testid="slashes-table">
                    <thead>
                      <tr>
                        <th>Contributor</th>
                        <th style={{ width: 130 }}>Slashed</th>
                        <th style={{ width: 130 }}>Stake left</th>
                        <th style={{ width: 110 }}>Transaction</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.slashes.map((s) => (
                        <tr key={s.contributor}>
                          <td className="mono">{shortAddress(s.contributor)}</td>
                          <td className="mono">{formatEther(s.amount)} HYPE</td>
                          <td className="mono">{formatEther(s.stakeLeft)} HYPE</td>
                          <td>
                            <a href={explorerTx(s.tx)} target="_blank" rel="noreferrer">
                              view
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            <RecomputePanel round={Number(n)} />

            <p className="hint">
              Events read from blocks {p.window.fromBlock.toLocaleString("en-US")}–{p.window.toBlock.toLocaleString("en-US")} of{" "}
              <a href={`${explorerAddress(CONTRACTS.beacon)}?tab=logs`} target="_blank" rel="noreferrer">
                ElyquantBeacon
              </a>
              . <Link href={`/round/${Number(n) - 1 || 1}`}>← round {Number(n) - 1 || 1}</Link> · <Link href={`/round/${Number(n) + 1}`}>round {Number(n) + 1} →</Link>
            </p>
          </div>
        </section>
      ) : (
        <section className="sec tight">
          <div className="wrap">
            <RecomputePanel round={Number(n)} />
          </div>
        </section>
      )}
    </div>
  );
}
