import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { DeployPanel } from "@/components/deploy/DeployPanel";
import { PageHead } from "@/components/site/PageHead";

export const metadata = { title: "Deploy | Elyquant", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

// Owner tool, local only: on any public host this route is a 404.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export default async function DeployPage() {
  const host = (await headers()).get("host") ?? "";
  if (!LOCAL_HOST.test(host)) notFound();
  return (
    <div className="frame">
      <PageHead kicker="Owner tool · localhost only" title="Deploy Elyquant." soft="ElyquantBeacon first, then ElyquantRaffle." />
      <div className="wrap" style={{ paddingBottom: 96 }}>
        <DeployPanel />
      </div>
    </div>
  );
}
