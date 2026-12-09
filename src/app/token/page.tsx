import Link from "next/link";
import { BRAND, CHAIN, TOKEN, buyUrl, chartUrl } from "@/config/brand";
import { PageHead } from "@/components/site/PageHead";
import { CaBox } from "@/components/site/CaCopy";
import { pageMeta } from "@/lib/seo";
import { TILE_SRC } from "@/config/brandAssets";

export const metadata = pageMeta({
  path: "/token",
  title: `${BRAND.symbol} | Elyquant`,
  description: `${BRAND.symbol}, the Elyquant token on ${CHAIN.name}: contract address, launch status and Token features (Concept). The beacon, its proofs and raffles work without it.`,
});

export default function TokenPage() {
  const chart = chartUrl(BRAND.ca);
  const buy = buyUrl();
  return (
    <div className="frame">
      <PageHead kicker="Token" title={`${BRAND.symbol}.`} soft="The Elyquant token.">
        Elyquant works without it: joining, revealing, finalizing, recomputing and raffles need only HYPE. Nothing in ElyquantBeacon or ElyquantRaffle reads the token.
      </PageHead>
      <section className="sec tight">
        <div className="wrap" style={{ display: "grid", gap: 20 }}>
          <div className="card">
            <div className="row" style={{ gap: 14 }}>
              <img src={TILE_SRC} alt={`${BRAND.symbol} token logo`} width={56} height={56} style={{ flex: "none", borderRadius: 12 }} data-testid="token-logo" />
              <h2 className="h3">Contract address</h2>
            </div>
            <p className="muted" style={{ fontSize: 15, margin: "12px 0" }}>
              The only address this site will ever show. {TOKEN.isLive ? "" : "Not launched yet; the launchpad is TBA. Any token using the name before this page shows an address is not ours."} {BRAND.hasX ? `The address is also posted by ${BRAND.xHandle} on X; the team never sends direct messages first.` : ""}
            </p>
            <CaBox testid="ca-token" />
            <div className="row" style={{ marginTop: 14 }}>
              {buy ? (
                <a className="btn btn-solid btn-sm" href={buy} target="_blank" rel="noreferrer">
                  Open on the launchpad
                </a>
              ) : (
                <span className="btn btn-sm" aria-disabled="true">
                  At launch
                </span>
              )}
              {BRAND.hasX ? (
                <a className="btn btn-sm" href={BRAND.x} target="_blank" rel="noreferrer" data-testid="token-x">
                  X {BRAND.xHandle}
                </a>
              ) : null}
              {chart ? (
                <a className="btn btn-sm" href={chart} target="_blank" rel="noreferrer">
                  Chart on DEXTools
                </a>
              ) : null}
            </div>
          </div>
          <div className="card">
            <div className="row">
              <h2 className="h3">Token features</h2>
              <span className="tag warn">Concept</span>
            </div>
            <ul className="muted" style={{ marginTop: 12, paddingLeft: 18, fontSize: 15, display: "grid", gap: 8 }}>
              <li>
                Request fees: contracts that register for a callback (see <Link href="/roadmap">Roadmap</Link>, stage 2) would pay a fee in {BRAND.symbol}, shared among the contributors who revealed in that round. Not built; no contract has a {BRAND.symbol} code path today.
              </li>
              <li>Until then contributors are paid nothing by the protocol: they stake HYPE, pay their own gas and can only lose stake by staying silent.</li>
            </ul>
            <p className="hint" style={{ marginTop: 12 }}>
              No price, return or listing is promised. Not financial advice. Not affiliated with any exchange or launchpad.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
