import { beaconLive } from "@/config/contracts";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { roundView } from "@/lib/server/views";
import { bad, fail, ok, notDeployed } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* GET /api/round/<n>: the server's proof of one round (events, link checks, recomputed output). Final and failed rounds never
 * change and are cached for a day at the CDN; the open round for 5 s. */
export async function GET(request: Request, ctx: { params: Promise<{ n: string }> }) {
  if (!(await allowPublic(getStore(), request, "round", 30, 600))) return tooMany();
  const { n } = await ctx.params;
  if (!/^[1-9]\d{0,9}$/.test(n)) return bad("Round must be a positive whole number.");
  if (!beaconLive()) return notDeployed("ElyquantBeacon");
  try {
    const p = await roundView(BigInt(n));
    return ok(p, p.status === "open" ? 5 : 86_400);
  } catch (e) {
    if (e instanceof Error && /does not exist yet/.test(e.message)) return bad(e.message);
    return fail(e);
  }
}
