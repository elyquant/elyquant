import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";

export default function NotFound() {
  return (
    <>
      <PageHead kicker="404" title="Nothing here." soft="Rounds and raffles live at their own numbers." />
      <div className="wrap" style={{ paddingBottom: 96 }}>
        <div className="row">
          <Link href="/rounds" className="btn btn-solid">
            See the rounds
          </Link>
          <Link href="/" className="btn">
            Home
          </Link>
        </div>
      </div>
    </>
  );
}
