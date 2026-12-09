import { CHAIN } from "@/config/brand";
import { raffleLive } from "@/config/contracts";
import { RAFFLE_LIMITS } from "@/config/params";
import { PageHead } from "@/components/site/PageHead";
import { CreateRaffle, RaffleList } from "@/components/beacon/Raffle";
import { beaconSnapshot, raffleList } from "@/lib/server/views";
import { pageMeta } from "@/lib/seo";
import { TEAM_TRUST_LINE } from "@/config/trust";

export const dynamic = "force-dynamic";

export const metadata = pageMeta({ path: "/raffle", title: "Raffle | Elyquant", description: `ElyquantRaffle on ${CHAIN.name}: HYPE prizes drawn from the first final Elyquant round at or after a target round, with winners recomputable in your browser.` });

export default async function RafflePage() {
  const [initial, raffles] = await Promise.all([beaconSnapshot().catch(() => null), raffleLive() ? raffleList().catch(() => null) : Promise.resolve([])]);
  return (
    <div className="frame">
      <PageHead kicker="Raffle" title="Winners from a future round." soft="Never from an open or failed one.">
        ElyquantRaffle escrows the prize and stores the entrant list when the raffle is created. The draw reads the first final beacon round at or after the target round; if none exists within {RAFFLE_LIMITS.maxSkip} rounds, the creator can take the prize back after {RAFFLE_LIMITS.refundDelayDays} days.
        <br />
        <br />
        <b data-testid="team-trust">{TEAM_TRUST_LINE}</b>
      </PageHead>
      <section className="sec tight">
        <div className="wrap" style={{ display: "grid", gap: 24 }}>
          <RaffleList initial={raffles} live={raffleLive()} />
          <CreateRaffle initial={initial} />
        </div>
      </section>
    </div>
  );
}
