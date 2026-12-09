import { PageHead } from "@/components/site/PageHead";
import { RoundsTable } from "@/components/beacon/RoundsTable";
import { beaconSnapshot } from "@/lib/server/views";
import { pageMeta } from "@/lib/seo";
import { CHAIN } from "@/config/brand";

export const dynamic = "force-dynamic";

export const metadata = pageMeta({ path: "/rounds", title: "Rounds | Elyquant", description: `Every Elyquant round on ${CHAIN.name}, live: open, final with its number, or failed. Open any round to recompute it in your browser.` });

export default async function RoundsPage() {
  const initial = await beaconSnapshot().catch(() => null);
  return (
    <div className="frame">
      <PageHead kicker="Rounds · live" title="Every round." soft="Open, final or failed, straight from the contract.">
        A round is final when at least k contributors revealed before its window closed; its number is keccak256 of the round and the sorted reveals. A failed round has no number and is never filled in from another round.
      </PageHead>
      <section className="sec tight">
        <div className="wrap">
          <RoundsTable initial={initial} />
        </div>
      </section>
    </div>
  );
}
