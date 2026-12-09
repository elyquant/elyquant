import { formatEther } from "viem";
import { CHAIN } from "@/config/brand";
import { BEACON_PARAMS } from "@/config/params";
import { PageHead } from "@/components/site/PageHead";
import { ContributorConsole, MembersTable, TeamStatus } from "@/components/beacon/ContributorConsole";
import { beaconSnapshot } from "@/lib/server/views";
import { pageMeta } from "@/lib/seo";
import { TEAM_TRUST_LINE } from "@/config/trust";

export const dynamic = "force-dynamic";

export const metadata = pageMeta({ path: "/contributors", title: "Contributors | Elyquant", description: `Who stakes and reveals in Elyquant on ${CHAIN.name}, live from the contract, and how to run a contributor yourself with the daemon.` });

export default async function ContributorsPage() {
  const initial = await beaconSnapshot().catch(() => null);
  return (
    <div className="frame">
      <PageHead kicker="Contributors" title="Who reveals." soft="Anyone can join with a stake and a chain tip.">
        Up to 16 contributors. Each one stakes at least {formatEther(BEACON_PARAMS.minStake)} HYPE, counts from the round after it joins, and loses {formatEther(BEACON_PARAMS.slashAmount)} HYPE every round it is expected and stays silent. There is no admin who can add, remove or pause anyone.
        <br />
        <br />
        <b data-testid="team-trust">{TEAM_TRUST_LINE}</b>
      </PageHead>
      <section className="sec tight">
        <div className="wrap" style={{ display: "grid", gap: 20 }}>
          <MembersTable initial={initial} />
          <TeamStatus initial={initial} />
        </div>
      </section>
      <section className="sec">
        <div className="wrap">
          <div className="sec-head" data-reveal="">
            <span className="pill">Run one</span>
            <h2 className="h2">
              The contributor daemon. <span className="soft">Your seed and key stay on your machine.</span>
            </h2>
          </div>
          <div className="grid2">
            <div className="win" data-reveal="">
              <div className="win-bar">
                <i />
                <i />
                <i />
                <b>terminal</b>
              </div>
              <div className="win-body">
                <pre className="code">{`# 1. a new seed file (never overwrites; prints only the tip)
npm run contributor:keygen -- ~/elyquant/c1.seed

# 2. a gas key file: an account key you made, chmod 600
#    fund that address with the stake + some HYPE for gas

# 3. point the daemon at both files (paths only)
export ELYQUANT_CONTRIBUTOR_SEED_PATH=~/elyquant/c1.seed
export ELYQUANT_CONTRIBUTOR_GAS_KEY_PATH=~/elyquant/c1.key

npm run contributor -- --join ${formatEther(BEACON_PARAMS.minStake * 2n)}
npm run contributor            # reveal + finalize, every round`}</pre>
              </div>
            </div>
            <div className="card soft" data-reveal="" style={{ "--delay": "80ms" } as React.CSSProperties}>
              <h3>What the daemon does</h3>
              <p>Each pass it reads the open round. If this contributor is expected and has not revealed, it sends the next value down its chain, after checking locally that the value hashes to what the contract stored. Once the window closes it calls finalize(), staggered by position so contributors do not all pay for the same call.</p>
              <p>It refuses key files other users can read, never prints the seed or the key, checks every call with eth_estimateGas first and sends explicit EIP-1559 fees. One JSON line per action: round, action, transaction, gas used.</p>
              <p>Stake more than the minimum: a contributor whose stake drops below it after a slash is removed, so joining with exactly the minimum means one missed round ends its membership.</p>
              <p>A seed file of 100,000 values lasts about 694 days at one round every 10 minutes. Back it up: losing it means you can no longer reveal, and every missed round is slashed until you exit.</p>
            </div>
          </div>
        </div>
      </section>
      <section className="sec">
        <div className="wrap">
          <div className="sec-head" data-reveal="">
            <span className="pill">From the browser</span>
            <h2 className="h2">
              Join, top up, exit, finalize. <span className="soft">The same calls, through your wallet.</span>
            </h2>
          </div>
          <ContributorConsole initial={initial} />
        </div>
      </section>
    </div>
  );
}
