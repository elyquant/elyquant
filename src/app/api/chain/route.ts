import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { beaconSnapshot } from "@/lib/server/views";
import { fail, ok } from "@/lib/server/respond";

export const dynamic = "force-dynamic";

/* Live beacon state for the whole site: head block, base fee, the open round, members, the last 30 rounds and the raffle
 * count. Memoised 8 s with one refresh in flight (src/lib/server/views.ts); the CDN may serve it for 10 s. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "chain", 60, 1200))) return tooMany();
  try {
    return ok(await beaconSnapshot(), 10);
  } catch (e) {
    return fail(e);
  }
}
