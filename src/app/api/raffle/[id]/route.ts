import { raffleLive } from "@/config/contracts";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { raffleView } from "@/lib/server/views";
import { bad, fail, ok, notDeployed } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* GET /api/raffle/<id>: entrants from the creation event, the draw, and winners recomputed from the beacon round. */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await allowPublic(getStore(), request, "raffle", 30, 600))) return tooMany();
  const { id } = await ctx.params;
  if (!/^[1-9]\d{0,9}$/.test(id)) return bad("Raffle id must be a positive whole number.");
  if (!raffleLive()) return notDeployed("ElyquantRaffle");
  try {
    const p = await raffleView(BigInt(id));
    return ok(p, p.info.state === 1 ? 5 : 3_600);
  } catch (e) {
    if (e instanceof Error && /There is no raffle/.test(e.message)) return bad(e.message);
    return fail(e);
  }
}
