import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { raffleList } from "@/lib/server/views";
import { fail, ok } from "@/lib/server/respond";

export const dynamic = "force-dynamic";

/* GET /api/raffles: the 30 newest raffles as stored in ElyquantRaffle (empty until the first one is created). */
let memo: { at: number; value: unknown } | null = null;
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "raffles", 30, 600))) return tooMany();
  try {
    if (!memo || Date.now() - memo.at > 10_000) memo = { at: Date.now(), value: await raffleList() };
    return ok({ raffles: memo.value }, 10);
  } catch (e) {
    return fail(e);
  }
}
