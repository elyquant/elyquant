import { BRAND, CHAIN } from "@/config/brand";
import { PageHead } from "@/components/site/PageHead";
import { beaconLive, raffleLive } from "@/config/contracts";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/roadmap", title: "Roadmap | Elyquant", description: `What Elyquant runs on ${CHAIN.name} today, what is deployed and waiting for its first rounds, and what is planned.` });

const STAGES: { tag: string; cls: string; title: string; items: string[] }[] = [
  {
    tag: beaconLive() && raffleLive() ? "Deployed, first rounds pending" : "Built, not deployed yet",
    cls: "blue",
    title: "Stage 1: the beacon and a real consumer",
    items: [
      "ElyquantBeacon: staked contributors, keccak256 hash-chain reveals, rounds that are final or failed, slashing in finalize(), no owner.",
      "ElyquantRaffle: HYPE prizes drawn from the first final round at or after a target round, with refunds when no usable round exists.",
      "The contributor daemon (reveal, finalize, join, exit, withdraw), the in-browser recompute for rounds and raffles, and verify-deployment.",
      "Before calling stage 1 done: at least 100 consecutive final rounds, one real raffle and one real slash of a contributor stopped on purpose, all on chain.",
    ],
  },
  {
    tag: "Planned",
    cls: "warn",
    title: "Stage 2: callbacks for registered consumer contracts",
    items: [
      `Consumer contracts register once and get a callback with the number when the round they asked for is final, instead of polling getRandom().`,
      `A request fee in ${BRAND.symbol}, shared among the contributors who revealed in that round. Not designed in detail yet; nothing is built.`,
    ],
  },
  {
    tag: "Planned",
    cls: "warn",
    title: "Stage 3: consumer SDK and game integrations",
    items: ["A small library for reading rounds, waiting for a target round and recomputing a number off-chain.", "Integrations with games and apps on Elysium that need public dice rolls or draws. None is agreed yet."],
  },
];

export default function RoadmapPage() {
  return (
    <div className="frame">
      <PageHead kicker="Roadmap" title="What exists, what is planned." soft="Planned means not built.">
        Nothing below stage 1 exists in code. Dates are not promised.
      </PageHead>
      <section className="sec tight">
        <div className="wrap" style={{ display: "grid", gap: 20 }}>
          {STAGES.map((s, i) => (
            <div className="card" key={s.title} data-reveal="" style={{ "--delay": `${i * 70}ms` } as React.CSSProperties}>
              <span className={`tag ${s.cls}`}>{s.tag}</span>
              <h3 style={{ marginTop: 12 }}>{s.title}</h3>
              <ul className="muted" style={{ margin: "8px 0 0", paddingLeft: 18, display: "grid", gap: 6, fontSize: 15 }}>
                {s.items.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
