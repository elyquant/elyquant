import { formatEther } from "viem";
import { CHAIN, explorerTx } from "@/config/brand";
import { FORGE_GAS, RUNNING_COST, TESTS } from "@/config/evidence";
import { PageHead } from "@/components/site/PageHead";
import { evidenceView } from "@/lib/server/views";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata = pageMeta({ path: "/evidence", title: "Evidence | Elyquant", description: `What was tested for Elyquant, the gas each call uses (forge and, once deployed, real ${CHAIN.name} receipts) and what three contributors cost to run.` });

const gwei = (wei: string | null) => (wei === null ? "—" : `${(Number(BigInt(wei)) / 1e9).toLocaleString("en-US", { maximumFractionDigits: 4 })} gwei`);

export default async function EvidencePage() {
  const ev = await evidenceView().catch(() => null);
  const perRoundHype = (RUNNING_COST.gasPerRound * RUNNING_COST.baseFeeGwei) / 1e9;
  const tests = [TESTS.forge, TESTS.fork, TESTS.npm, TESTS.anvil, TESTS.e2e];
  return (
    <div className="frame">
      <PageHead kicker="Evidence" title="What was checked." soft="And what it costs to run.">
        Test results for this build ({TESTS.date}), gas per call, and the running cost of three contributors. Gas from real {CHAIN.name} transactions appears here only once they exist.
      </PageHead>

      <section className="sec tight">
        <div className="wrap" style={{ display: "grid", gap: 16 }}>
          <h2 className="h3">Tests</h2>
          <div className="tbl-wrap">
            <table className="tbl" data-testid="tests-table">
              <thead>
                <tr>
                  <th style={{ width: 110 }}>Passed</th>
                  <th>What</th>
                  <th className="hide-sm" style={{ width: "34%" }}>
                    Command
                  </th>
                </tr>
              </thead>
              <tbody>
                {tests.map((t) => (
                  <tr key={t.command + t.note}>
                    <td className="mono">
                      {t.passed}
                      {t.failed ? <span className="bad"> · {t.failed} failed</span> : null}
                    </td>
                    <td className="muted">{t.note}</td>
                    <td className="hide-sm mono" style={{ fontSize: 12.5 }}>
                      {t.command}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap" style={{ display: "grid", gap: 16 }}>
          <h2 className="h3">Gas on {CHAIN.name}</h2>
          {!ev?.live ? (
            <div className="note" data-testid="evidence-not-deployed">
              <p>
                <b>Not deployed yet.</b> There are no {CHAIN.name} transactions to measure. Once the contracts are live, this table shows the gas used by both deployments and by every transaction of the latest final round, read from their receipts.
              </p>
            </div>
          ) : (
            <div className="tbl-wrap">
              <table className="tbl" data-testid="onchain-gas">
                <thead>
                  <tr>
                    <th>Transaction</th>
                    <th style={{ width: 120 }}>Gas used</th>
                    <th className="hide-sm" style={{ width: 130 }}>
                      Price
                    </th>
                    <th style={{ width: 80 }}>Tx</th>
                  </tr>
                </thead>
                <tbody>
                  {ev.txs.map((t) => (
                    <tr key={t.tx}>
                      <td>{t.label}</td>
                      <td className="mono">{t.gasUsed.toLocaleString("en-US")}</td>
                      <td className="hide-sm mono">{gwei(t.priceWei)}</td>
                      <td>
                        <a href={explorerTx(t.tx)} target="_blank" rel="noreferrer">
                          view
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {ev?.live && ev.roundCostWei ? (
            <p className="hint">
              Round {ev.round} cost {formatEther(BigInt(ev.roundCostWei))} HYPE in gas in total. At that rate, three contributors running every round for 30 days would spend about {formatEther((BigInt(ev.roundCostWei) * BigInt(RUNNING_COST.roundsPerDay) * 30n))} HYPE (at most {RUNNING_COST.roundsPerDay} rounds a day).
            </p>
          ) : null}
        </div>
      </section>

      <section className="sec">
        <div className="wrap" style={{ display: "grid", gap: 16 }}>
          <h2 className="h3">Gas measured in tests</h2>
          <p className="muted" style={{ margin: 0 }}>
            From forge on a local EVM (Paris) and a fork of {CHAIN.name}. These are test measurements, not {CHAIN.name} receipts.
          </p>
          <div className="tbl-wrap">
            <table className="tbl" data-testid="forge-gas">
              <thead>
                <tr>
                  <th>Call</th>
                  <th style={{ width: 130 }}>Gas</th>
                  <th className="hide-sm">Source</th>
                </tr>
              </thead>
              <tbody>
                {FORGE_GAS.map(([c, g, s]) => (
                  <tr key={c}>
                    <td>{c}</td>
                    <td className="mono">{g.toLocaleString("en-US")}</td>
                    <td className="hide-sm muted">{s}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card soft">
            <h3>Running cost estimate (from full transaction gas)</h3>
            <p>
              One round with {RUNNING_COST.contributors} contributors = {RUNNING_COST.contributors} reveal transactions ({RUNNING_COST.revealTxGas.toLocaleString("en-US")} gas each, including the 21,000 intrinsic gas and the calldata) + 1 finalize ({RUNNING_COST.finalizeTxGas.toLocaleString("en-US")} gas) ≈ {RUNNING_COST.gasPerRound.toLocaleString("en-US")} gas, from receipts on a local chain 99901. This is an estimate. At a {RUNNING_COST.baseFeeGwei} gwei base fee (what {CHAIN.name} showed on 9 Dec 2026) that is {perRoundHype.toFixed(6)} HYPE per round; at most {RUNNING_COST.roundsPerDay} rounds a day is about {(perRoundHype * RUNNING_COST.roundsPerDay).toFixed(4)} HYPE a day, {(perRoundHype * RUNNING_COST.roundsPerDay * 30).toFixed(2)} HYPE per 30 days for all three together. The base fee changes; the real figure replaces this one above once rounds run.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
