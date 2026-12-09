import Link from "next/link";
import { QUANT_LINE, TEAM_TRUST_LINE } from "@/config/trust";
import { formatEther } from "viem";
import { CHAIN, explorerAddress } from "@/config/brand";
import { CONTRACTS, beaconLive, raffleLive } from "@/config/contracts";
import { BEACON_PARAMS, RAFFLE_LIMITS } from "@/config/params";
import { PageHead } from "@/components/site/PageHead";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/docs",
  title: "How it works | Elyquant",
  description: `How ElyquantBeacon and ElyquantRaffle work on ${CHAIN.name}: hash chains, rounds, the output formula, slashing, the last-revealer bias, every power in both contracts, events and invariants.`,
});

const POWERS: [string, string, string][] = [
  ["join(tip)", "anyone, with ≥ minStake HYPE", "Becomes a contributor from the next round, with the chain tip as its stored value. At most 16 contributors."],
  ["topUp()", "a contributor", "Adds HYPE to its own stake."],
  ["reveal(round, value)", "a contributor expected in the open round", "Accepted only inside the window and only if keccak256(value) equals its stored value; the value becomes the new stored value."],
  ["finalize(round)", "anyone, after the window", "Combines the reveals, slashes every expected contributor without a reveal, marks the round final (≥ k reveals) or failed, opens the next round."],
  ["requestExit()", "a contributor", "Stops being expected from the next round on. Still expected (and slashable) in the open round."],
  ["withdraw(to)", "a contributor whose exit took effect", "Sends its remaining stake to `to` and deletes its record (it already left the member list when its exit took effect). Nobody else can move a stake."],
  ["create(entrants, winners, target, title)", "anyone, with the prize in HYPE", "Escrows the prize, stores the hash of the entrant list. Target must be a round that has not opened."],
  ["draw(id, round, entrants)", "anyone", "Only with the first final round at or after the target (within 64 rounds) and the exact entrant list. Pays the winners."],
  ["refund(id)", "the raffle's creator", `Only ${RAFFLE_LIMITS.refundDelayDays} days after creation, and only when no usable round exists (target not opened, or ${RAFFLE_LIMITS.maxSkip} failed rounds).`],
  ["claimOwed(to)", "a winner whose payment failed", "Collects a prize the draw could not push (the address refused it or used more than 30,000 gas)."],
];

const EVENTS: [string, string][] = [
  ["Joined(contributor, tip, stake, activeFrom)", "A contributor and the tip it committed to."],
  ["Revealed(round, contributor, seq, value, prev)", "One accepted reveal; keccak256(value) = prev, and seq counts this contributor's reveals."],
  ["RoundFinalized(round, status, output, reveals, expected, finalizer)", "Status 1 = final with output, 2 = failed with no output."],
  ["Slashed(contributor, round, amount, stakeLeft)", "A silent contributor lost stake in that round's finalize()."],
  ["RoundOpened(round, openedAt, closesAt)", "The next round's window."],
  ["ExitRequested(contributor, exitRound, removedForLowStake)", "An exit, asked for or forced by a stake below the minimum."],
  ["RaffleCreated(id, creator, prize, winners, targetRound, entrantsHash, title, entrants)", "The full entrant list is in the event; the contract stores only its hash."],
  ["RaffleDrawn(id, round, seed) · WinnerDrawn(id, place, entrantIndex, winner, amount, paid)", "The round used, the seed and every winner."],
];

export default function DocsPage() {
  return (
    <div className="frame">
      <PageHead kicker="How it works" title="Hash chains, rounds, slashing." soft="And the one thing a contributor can still do.">
        Two contracts on {CHAIN.name} ({CHAIN.id}): ElyquantBeacon{" "}
        {beaconLive() ? (
          <a href={explorerAddress(CONTRACTS.beacon)} target="_blank" rel="noreferrer">
            {CONTRACTS.beacon}
          </a>
        ) : (
          "(not deployed yet)"
        )}{" "}
        and ElyquantRaffle{" "}
        {raffleLive() ? (
          <a href={explorerAddress(CONTRACTS.raffle)} target="_blank" rel="noreferrer">
            {CONTRACTS.raffle}
          </a>
        ) : (
          "(not deployed yet)"
        )}
        . Solidity 0.8.28 compiled for the Paris EVM, which is what {CHAIN.name} runs. {QUANT_LINE}
      </PageHead>

      <section className="sec tight">
        <div className="wrap" style={{ display: "grid", gap: 20 }}>
          <div className="card">
            <h3>1. Hash chains</h3>
            <p>
              A contributor picks a random 32-byte seed and hashes it forward N times: v[N] = seed, v[i−1] = keccak256(v[i]). It publishes only v[0], the tip, in join(). Its k-th reveal must be v[k], because keccak256(v[k]) = v[k−1] is the only check the contract makes. Since keccak256 cannot be run backwards, nobody can derive v[k] from what is public, and the contributor itself has exactly one valid value per step.
            </p>
          </div>
          <div className="card">
            <h3>2. Rounds</h3>
            <p>
              A round opens when the previous one is finalized and accepts reveals for {BEACON_PARAMS.revealWindow} seconds (block timestamps; Elysium makes a block about every 0.11 s). The contributors expected in a round are the members whose activeFrom is at or before it and whose exit has not taken effect. A contributor joining in round r counts from r + 1, so it cannot join knowing the reveals of the round it lands in.
            </p>
            <p>
              After the window anyone calls finalize(round). With at least k = {BEACON_PARAMS.minReveals} reveals the round is final and its number is:
            </p>
            <pre className="code" style={{ marginTop: 12 }}>{`output = keccak256(abi.encodePacked(
  uint256(round),
  address_1, bytes32 value_1,
  address_2, bytes32 value_2,   … sorted by address, ascending
))`}</pre>
            <p style={{ marginTop: 12 }}>With fewer reveals it is failed: output zero, getRandom(round) reverts, and nothing is copied from another round. The next round opens either way.</p>
          </div>
          <div className="card">
            <h3>3. Slashing</h3>
            <p>
              In finalize(), every expected contributor without a reveal loses {formatEther(BEACON_PARAMS.slashAmount)} HYPE (or what is left of its stake). Slashed HYPE is counted in locked() and stays in the contract with no function that can move it: paying it to the finalizer would reward someone for others failing. A contributor whose stake falls below {formatEther(BEACON_PARAMS.minStake)} HYPE is removed from the next round on and can withdraw the rest. A contributor leaves the member list in the finalize() after which it is no longer expected (a requested exit, or a stake below the minimum), so its slot is free for a new contributor at once; its remaining stake stays withdrawable.
            </p>
          </div>
          <div className="card" id="bias">
            <h3>4. The last-revealer bias</h3>
            <p>
              Reveals arrive one transaction at a time, and every revealed value is public as soon as it lands. The last contributor to reveal can therefore compute the round&apos;s number with and without its own value, and withhold if it prefers the second outcome. That is one bit of influence per round, it costs a slash every time, and if withholding drops the round below k, the round fails instead of producing a number. Colluding contributors who all wait for the end get one choice each. The contributor cannot pick any other value: its chain fixes it.
            </p>
            <p>
              What this means for consumers: commit to a future round before anyone can know its number, read the first final round at or after it (ElyquantRaffle does this), and do not use one round alone where a single bit of bias would matter. The number is public once the round is final; it is never a secret.
            </p>
            <p data-testid="team-trust">
              <b>{TEAM_TRUST_LINE}</b>
            </p>
          </div>
          <div className="card">
            <h3>5. Why only keccak256</h3>
            <p>
              Signature-based beacons (BLS, ECDSA VRFs) rest on elliptic-curve discrete logs, which Shor&apos;s algorithm would solve on a large quantum computer. A hash chain rests only on pre-image resistance; the best known quantum attack (Grover) roughly halves the bit security, to about 128 bits for keccak256. Elyquant is designed to resist attacks from large quantum computers; that is a statement about known attacks, not a proof. Standards that rely on hash functions in the same way:{" "}
              <a href="https://csrc.nist.gov/pubs/fips/205/final" target="_blank" rel="noreferrer">
                NIST FIPS 205 (SLH-DSA)
              </a>
              , and the overview at{" "}
              <a href="https://www.nist.gov/pqc" target="_blank" rel="noreferrer">
                nist.gov/pqc
              </a>
              . Elyquant does not implement those standards and NIST has no part in it.
            </p>
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <div className="sec-head">
            <span className="pill">Powers</span>
            <h2 className="h2">
              Who can call what. <span className="soft">No owner, admin, pause, fee or upgrade in either contract.</span>
            </h2>
          </div>
          <div className="tbl-wrap">
            <table className="tbl" data-testid="powers-table">
              <thead>
                <tr>
                  <th style={{ width: "28%" }}>Function</th>
                  <th style={{ width: "24%" }}>Who</th>
                  <th>What it can do</th>
                </tr>
              </thead>
              <tbody>
                {POWERS.map(([f, who, what]) => (
                  <tr key={f}>
                    <td className="mono">{f}</td>
                    <td>{who}</td>
                    <td className="muted">{what}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint" style={{ marginTop: 12 }}>
            Both contracts guard every function that moves HYPE against reentrancy and update their state before sending. Neither has a receive() function: HYPE only enters through join, topUp and create.
          </p>
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <div className="sec-head">
            <span className="pill">Events</span>
            <h2 className="h2">
              Everything the proofs read. <span className="soft">Indexed by round and contributor.</span>
            </h2>
          </div>
          <div className="tbl-wrap">
            <table className="tbl">
              <tbody>
                {EVENTS.map(([e, d]) => (
                  <tr key={e}>
                    <td className="mono" style={{ width: "48%" }}>
                      {e}
                    </td>
                    <td className="muted">{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <div className="sec-head">
            <span className="pill">Invariants and limits</span>
            <h2 className="h2">What the tests hold the contracts to.</h2>
          </div>
          <div className="grid2">
            <div className="card">
              <h3>Invariants (fuzzed)</h3>
              <ul className="muted" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6, fontSize: 15 }}>
                <li>Beacon balance = sum of stakes + locked (read live on /api/proof as stakeInvariant).</li>
                <li>A slot is held only while its contributor can still be expected; whoever left the list can still withdraw.</li>
                <li>Raffle balance = escrowed prizes + owed payments.</li>
                <li>No reveal is ever accepted whose hash is not the stored value.</li>
                <li>The member list stays sorted, unique and at most 16 long.</li>
                <li>Every closed round is final with a non-zero output and ≥ k reveals, or failed with a zero output.</li>
              </ul>
            </div>
            <div className="card">
              <h3>Limits</h3>
              <ul className="muted" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6, fontSize: 15 }}>
                <li>16 contributors at most, so finalize() has a bounded cost.</li>
                <li>
                  Raffles: up to {RAFFLE_LIMITS.maxEntrants.toLocaleString("en-US")} entrants and {RAFFLE_LIMITS.maxWinners} winners; prizes split evenly, remainder to the first winner.
                </li>
                <li>A round that nobody finalizes stays open; any one call moves it on.</li>
                <li>A contributor that loses its seed cannot reveal again and is slashed until it exits.</li>
              </ul>
            </div>
          </div>
          <p className="hint" style={{ marginTop: 16 }}>
            Check a deployment against this build: <Link href="/api/proof">/api/proof</Link> · <Link href="/evidence">Evidence</Link> · <Link href="/llms.txt">llms.txt</Link>
          </p>
        </div>
      </section>
    </div>
  );
}
