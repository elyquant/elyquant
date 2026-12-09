import Link from "next/link";
import { notFound } from "next/navigation";
import { CHAIN } from "@/config/brand";
import { raffleLive } from "@/config/contracts";
import { PageHead } from "@/components/site/PageHead";
import { RaffleDetail } from "@/components/beacon/Raffle";
import { raffleView } from "@/lib/server/views";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  return pageMeta({ path: `/raffle/${id}`, title: `Raffle ${id} | Elyquant`, description: `Elyquant raffle ${id} on ${CHAIN.name}: prize, entrants, the beacon round used and the winners, recomputable in your browser.` });
}

export default async function RaffleIdPage({ params }: Props) {
  const { id } = await params;
  if (!/^[1-9]\d{0,9}$/.test(id)) notFound();
  if (!raffleLive())
    return (
      <div className="frame">
        <PageHead kicker={`Raffle ${id}`} title="Not deployed yet." soft="There is no raffle to show." />
        <div className="wrap" style={{ paddingBottom: 96 }}>
          <Link href="/raffle" className="btn">
            Back to the raffle page
          </Link>
        </div>
      </div>
    );
  let p = null;
  try {
    p = await raffleView(BigInt(id));
  } catch (e) {
    if (e instanceof Error && /There is no raffle/.test(e.message)) notFound();
  }
  return (
    <div className="frame">
      <PageHead kicker={`Raffle ${id}`} title={p ? (p.info.state === 2 ? "Drawn." : p.info.state === 1 ? "Open." : "Refunded.") : `Raffle ${id}.`} soft={p?.title || undefined} />
      <section className="sec tight">
        <div className="wrap">
          <RaffleDetail id={Number(id)} initial={p} />
        </div>
      </section>
    </div>
  );
}
