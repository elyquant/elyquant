import Link from "next/link";
import { BRAND, CHAIN } from "@/config/brand";
import { BEACON_PARAMS, RAFFLE_LIMITS } from "@/config/params";
import { formatEther } from "viem";
import { QUANT_LINE, TEAM_TRUST_LINE } from "@/config/trust";
import { JsonLd } from "@/components/JsonLd";
import { LiveRound, LiveStats } from "@/components/beacon/LiveRound";
import { RoundTabs } from "@/components/beacon/RoundTabs";
import { beaconSnapshot } from "@/lib/server/views";
import { HOME_DESCRIPTION, HOME_TITLE, appLd, faqLd, pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });

const FAQ = [
  {
    q: "What is a public random number for?",
    a: "Anything where people must trust a draw they did not run: raffles, game rolls, picking a committee, ordering a queue. Every Elyquant round gives one 32-byte number that anyone can recompute from the chain, and contracts can read it with getRandom(round).",
  },
  {
    q: "Can a contributor bias the number?",
    a: "A little, and only by staying silent. The last contributor to reveal in a round can compute the output both with and without its value and choose to withhold. That is one bit of choice per round, and it costs a slash every time. With several independent contributors it needs collusion to do more. Consumers that move real value should read a later round than the one open when they commit.",
  },
  {
    q: "Why hash chains instead of signatures?",
    a: "The usual beacons use elliptic-curve signatures (BLS, VRFs). A large quantum computer running Shor's algorithm would break those. Elyquant uses only keccak256: the best known quantum attack on a hash pre-image (Grover) roughly halves its security, leaving about 128 bits for keccak256. It is designed to resist attacks from large quantum computers; it is not a proof that no attack exists.",
  },
  {
    q: "Do I need the token?",
    a: `No. Rounds, proofs, contributors and raffles work with ${CHAIN.nativeSymbol} for gas and stakes only. ${BRAND.symbol} has no role in the contracts today; its features are a Concept on the token page.`,
  },
  {
    q: "Who runs the contributors?",
    a: `Anyone who stakes. The team plans to run three contributors with separate keys; joining is open to anyone with the stake and the contributor daemon in the repository. There is no admin who can add, remove or pause contributors. ${TEAM_TRUST_LINE}`,
  },
  {
    q: "What happens when a round fails?",
    a: "If fewer than k contributors reveal before the window closes, the round is marked failed and has no number. getRandom() refuses it. A raffle aimed at that round moves to the next final round, never to an older one.",
  },
];

export default async function Home() {
  const initial = await beaconSnapshot().catch(() => null);
  return (
    <>
      <JsonLd data={[appLd, faqLd(FAQ)]} />
      <div className="frame">
        {/* hero */}
        <section className="hero">
          <div className="wrap hero-grid">
            <div data-reveal="">
              <span className="pill">Public random numbers on {CHAIN.name}</span>
              <h1 className="h1" style={{ marginTop: 20 }}>
                A public random number every round.
                <span className="soft"> Built only from keccak256 hash chains.</span>
              </h1>
              <p className="lead">
                Contributors stake HYPE, commit the tip of a hash chain and reveal one value per round. ElyquantBeacon checks every value, combines them into the round&apos;s number and slashes anyone who stays silent. Any round can be recomputed in your browser from the chain&apos;s own events.
              </p>
              <p className="hint" style={{ marginTop: 12 }} data-testid="quant-line">
                {QUANT_LINE}
              </p>
              <div className="row" style={{ marginTop: 28 }}>
                <Link href="/rounds" className="btn btn-solid" data-testid="cta-rounds">
                  See the rounds
                </Link>
                <Link href="/docs" className="btn">
                  How it works
                </Link>
              </div>
              <div className="chainstrip" aria-label="A hash chain: each value hashes to the one before it">
                {["value 3", "value 2", "value 1", "tip"].map((v, i, all) => (
                  <span key={v} style={{ display: "contents" }}>
                    <span className={`node ${i === all.length - 1 ? "tip" : ""}`}>{v}</span>
                    {i < all.length - 1 ? (
                      <span className="link" style={{ "--d": `${i * 1.5}s` } as React.CSSProperties}>
                        <span>keccak256</span>
                      </span>
                    ) : null}
                  </span>
                ))}
              </div>
            </div>
            <div data-reveal="" style={{ "--delay": "120ms" } as React.CSSProperties}>
              <LiveRound initial={initial} />
            </div>
          </div>
        </section>

        <div className="stripes" aria-hidden="true" />

        {/* stats */}
        <section className="sec tight">
          <div className="wrap">
            <LiveStats initial={initial} />
          </div>
        </section>

        {/* what */}
        <section className="sec">
          <div className="wrap">
            <div className="sec-head" data-reveal="">
              <span className="pill">What it is</span>
              <h2 className="h2">
                One number per round. <span className="soft">Checked by a contract, recomputable by anyone.</span>
              </h2>
            </div>
            <div className="grid3">
              {[
                ["Staked contributors", `Anyone can join with ${formatEther(BEACON_PARAMS.minStake)} HYPE and a chain tip. Up to 16 contributors; each counts from the round after it joins.`],
                ["One value each, every round", "A contributor's only valid value is the next one down its chain. The contract checks it with one keccak256 call; there is nothing to choose."],
                ["Silence costs stake", `Every expected contributor that does not reveal loses ${formatEther(BEACON_PARAMS.slashAmount)} HYPE in finalize(). Below the minimum stake it is removed.`],
              ].map(([h, p], i) => (
                <div className="card" key={h} data-reveal="" style={{ "--delay": `${i * 70}ms` } as React.CSSProperties}>
                  <h3>{h}</h3>
                  <p>{p}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* how */}
        <section className="sec">
          <div className="wrap">
            <div className="sec-head" data-reveal="">
              <span className="pill">How a round works</span>
              <h2 className="h2">
                Commit, reveal, combine, slash. <span className="soft">Four steps, all on chain.</span>
              </h2>
            </div>
            <div data-reveal="">
              <RoundTabs />
            </div>
          </div>
        </section>

        {/* bias, dark */}
        <section className="sec dark" id="bias">
          <div className="wrap">
            <div className="sec-head" data-reveal="">
              <span className="pill dark">The limit, stated plainly</span>
              <h2 className="h2">
                The last revealer can withhold. <span className="soft">That is one bit of choice, and it costs a slash.</span>
              </h2>
            </div>
            <div className="grid2">
              <div className="card" data-reveal="">
                <h3>What a contributor can do</h3>
                <p>
                  Values are revealed one transaction at a time, so the last contributor to reveal sees everyone else&apos;s values first. It can compute the round&apos;s number with its value and without it, and stay silent if it prefers the second. It cannot pick a third number: its value is fixed by its chain.
                </p>
                <p>
                  So one contributor gets at most a choice between two outputs per round, paid for with {formatEther(BEACON_PARAMS.slashAmount)} HYPE each time, and a round that falls below k reveals fails instead of producing a number. Several colluding contributors get more choices. Nothing here makes the number unpredictable to someone who controls enough contributors.
                </p>
                <p data-testid="team-trust">
                  <b>{TEAM_TRUST_LINE}</b>
                </p>
              </div>
              <div className="card" data-reveal="" style={{ "--delay": "80ms" } as React.CSSProperties}>
                <h3>What a consumer should do</h3>
                <p>
                  Commit to a round that is still in the future: decide the inputs (entrants, bets, options) first, then read the first final round at or after the one you named. ElyquantRaffle does exactly this, and refuses to skip a final round for a later one.
                </p>
                <p>
                  Do not use a single round alone for high stakes. The beacon is a public coin anyone can check, not a secret: once a round is final, everyone knows its number.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* why hash chains */}
        <section className="sec">
          <div className="wrap">
            <div className="sec-head" data-reveal="">
              <span className="pill">Why hash chains</span>
              <h2 className="h2">
                No curves, no signatures. <span className="soft">Designed to resist attacks from large quantum computers.</span>
              </h2>
            </div>
            <div className="grid2">
              <div className="card soft" data-reveal="">
                <h3>What other beacons rely on</h3>
                <p>
                  Most on-chain randomness comes from signatures over elliptic curves (BLS threshold signatures, ECDSA-based VRFs). Shor&apos;s algorithm on a large enough quantum computer solves the discrete-log problem those depend on.
                </p>
              </div>
              <div className="card soft" data-reveal="" style={{ "--delay": "80ms" } as React.CSSProperties}>
                <h3>What Elyquant relies on</h3>
                <p>
                  Only that keccak256 cannot be run backwards. The best known quantum attack on a pre-image (Grover&apos;s algorithm) roughly halves the bit security, leaving about 2^128 work for a 256-bit hash. NIST&apos;s hash-based signature standard{" "}
                  <a href="https://csrc.nist.gov/pubs/fips/205/final" target="_blank" rel="noreferrer">
                    FIPS 205
                  </a>{" "}
                  rests on the same kind of assumption. Elyquant cites it as a standard, not as an endorsement.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* consumer */}
        <section className="sec">
          <div className="wrap">
            <div className="grid2" style={{ alignItems: "center" }}>
              <div data-reveal="">
                <span className="pill">A real consumer</span>
                <h2 className="h2" style={{ marginTop: 16 }}>
                  ElyquantRaffle. <span className="soft">Prizes in HYPE, winners from a future round.</span>
                </h2>
                <p className="lead" style={{ marginTop: 16 }}>
                  The creator escrows the prize, stores the entrant list (up to {RAFFLE_LIMITS.maxEntrants.toLocaleString("en-US")}) and names a target round that has not opened yet. Anyone can draw once that round, or the first final round after it, is final. A failed or open round is never used. If no usable round exists within {RAFFLE_LIMITS.maxSkip} rounds, the creator gets a refund after {RAFFLE_LIMITS.refundDelayDays} days.
                </p>
                <div className="row" style={{ marginTop: 24 }}>
                  <Link href="/raffle" className="btn btn-solid">
                    Open the raffle page
                  </Link>
                </div>
              </div>
              <div className="win lift" data-reveal="" style={{ "--delay": "80ms" } as React.CSSProperties}>
                <div className="win-bar">
                  <i />
                  <i />
                  <i />
                  <b>Picking winners</b>
                </div>
                <div className="win-body">
                  <pre className="code">{`seed = beacon.getRandom(round)
for k in 0 … winners-1:
  j = k + keccak256(seed, raffleId, k) mod (n - k)
  swap(entrants[k], entrants[j])
  winner k = entrants[k]`}</pre>
                  <p className="hint" style={{ marginTop: 12 }}>
                    The raffle page recomputes the same steps in your browser and compares them with the draw events.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* check */}
        <section className="sec">
          <div className="wrap">
            <div className="sec-head" data-reveal="">
              <span className="pill">Check it yourself</span>
              <h2 className="h2">
                Nothing here asks to be trusted. <span className="soft">Every claim has a way to check it.</span>
              </h2>
            </div>
            <div className="grid3">
              {[
                ["Recompute a round", "Open any round and press the button: your browser reads the events from the public Elysium RPC, checks every hash link and recomputes the number. No wallet, no server answer taken on faith.", "/rounds", "Rounds"],
                ["Read the powers", "Neither contract has an owner, admin, pause, fee or upgrade. Who can call what is listed function by function, with the invariants the tests check.", "/docs", "How it works"],
                ["Compare the bytecode", "npm run verify-deployment compares the code at both addresses with this build, constructor values included. /api/proof reports the same facts as JSON.", "/evidence", "Evidence"],
              ].map(([h, p, href, cta], i) => (
                <div className="card" key={h} data-reveal="" style={{ "--delay": `${i * 70}ms` } as React.CSSProperties}>
                  <h3>{h}</h3>
                  <p>{p}</p>
                  <p style={{ marginTop: 14 }}>
                    <Link href={href}>{cta} →</Link>
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* faq */}
        <section className="sec">
          <div className="wrap">
            <div className="sec-head" data-reveal="">
              <span className="pill">Questions</span>
              <h2 className="h2">Straight answers.</h2>
            </div>
            <div className="grid2">
              {FAQ.map((f, i) => (
                <div className="card" key={f.q} data-reveal="" style={{ "--delay": `${(i % 2) * 70}ms` } as React.CSSProperties}>
                  <h3>{f.q}</h3>
                  <p>{f.a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* cta */}
        <section className="sec">
          <div className="wrap">
            <div className="dark cta" data-reveal="">
              <h2 className="h2">
                Run a contributor. <span className="soft">The more independent contributors, the harder the number is to steer.</span>
              </h2>
              <p className="lead" style={{ marginTop: 16 }}>
                The daemon in the repository makes a seed file, joins with its tip and reveals every round. You need more than {formatEther(BEACON_PARAMS.minStake)} HYPE for the stake (a stake that falls below it after a slash is removed) and a little HYPE for gas.
              </p>
              <div className="row" style={{ marginTop: 24 }}>
                <Link href="/contributors" className="btn btn-blue">
                  Become a contributor
                </Link>
                <Link href="/evidence" className="btn" style={{ background: "transparent", color: "#fff", borderColor: "rgb(255 255 255 / 0.25)" }}>
                  See the running cost
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
