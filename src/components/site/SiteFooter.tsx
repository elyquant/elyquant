import Link from "next/link";
import { BRAND, CHAIN, explorerAddress, hasGithub } from "@/config/brand";
import { CONTRACTS, beaconLive, raffleLive } from "@/config/contracts";
import { Mark } from "@/components/site/Mark";

export function SiteFooter() {
  return (
    <footer className="ftr">
      <div className="wrap">
        <div className="ftr-grid">
          <div>
            <Link href="/" className="brand" aria-label={`${BRAND.name} home`}>
              <Mark size={20} />
              <span className="wordmark">{BRAND.name}</span>
            </Link>
            <p className="muted" style={{ marginTop: 14, maxWidth: 360, fontSize: 14.5 }}>
              Public random numbers on {CHAIN.name}, built only from keccak256 hash chains. Rounds, proofs and raffles work without the token; gas is {CHAIN.nativeSymbol}. Not financial advice.
            </p>
          </div>
          <div>
            <h5>Beacon</h5>
            <ul>
              <li>
                <Link href="/rounds">Rounds</Link>
              </li>
              <li>
                <Link href="/contributors">Contributors</Link>
              </li>
              <li>
                <Link href="/raffle">Raffle</Link>
              </li>
              <li>
                <Link href="/evidence">Evidence</Link>
              </li>
            </ul>
          </div>
          <div>
            <h5>Check it</h5>
            <ul>
              <li>
                <Link href="/docs">How it works</Link>
              </li>
              <li>
                <a href="/api/proof">/api/proof</a>
              </li>
              <li>
                <a href="/api/health">/api/health</a>
              </li>
              <li>
                <a href="/llms.txt">llms.txt</a>
              </li>
              {hasGithub ? (
                <li>
                  <a href={BRAND.github} target="_blank" rel="noreferrer">
                    Source
                  </a>
                </li>
              ) : null}
            </ul>
          </div>
          <div>
            <h5>Network</h5>
            <ul>
              <li className="muted">
                {CHAIN.name} · chain {CHAIN.id}
              </li>
              <li>
                {beaconLive() ? (
                  <a href={explorerAddress(CONTRACTS.beacon)} target="_blank" rel="noreferrer">
                    ElyquantBeacon
                  </a>
                ) : (
                  <span className="muted">ElyquantBeacon: not deployed yet</span>
                )}
              </li>
              <li>
                {raffleLive() ? (
                  <a href={explorerAddress(CONTRACTS.raffle)} target="_blank" rel="noreferrer">
                    ElyquantRaffle
                  </a>
                ) : (
                  <span className="muted">ElyquantRaffle: not deployed yet</span>
                )}
              </li>
              <li>
                <Link href="/roadmap">Roadmap</Link>
              </li>
              <li>
                <Link href="/token">{BRAND.symbol}</Link>
              </li>
              {BRAND.hasX ? (
                <li>
                  <a href={BRAND.x} target="_blank" rel="noreferrer">
                    X {BRAND.xHandle}
                  </a>
                </li>
              ) : null}
            </ul>
          </div>
        </div>
        <div className="ftr-bottom">
          <span>© 2026 {BRAND.name} · MIT licensed</span>
          <span>Security reports: {BRAND.securityEmail}</span>
        </div>
      </div>
    </footer>
  );
}
