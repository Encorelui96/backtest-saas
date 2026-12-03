import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { limitJournal, setComparison } from "@/lib/server/journal";
import { requestT } from "@/lib/server/lang";
import { planOf } from "@/lib/server/quotas";
import { UserError } from "@/lib/server/errors";

const Body = z.object({ backtestId: z.string().min(1).max(64) });

/**
 * Keeps the backtest the page just ran as the setup's comparison (step 4 of the journal). The backtest
 * itself went through /api/backtests and its quota; this only links it, for the paid plans.
 */
export async function PUT(req: Request, ctx: RouteContext<"/api/journal/setups/[id]/compare">) {
  return handle(async () => {
    const user = await requireUser(req.headers);
    await limitJournal(user.id);
    if (!(await planOf(user)).journalDashboard) throw new UserError("La comparaison au backtest fait partie des offres payantes.");
    const s = await setComparison(user.id, (await ctx.params).id, Body.parse(await req.json()).backtestId);
    return s ? Response.json(s) : Response.json({ error: (await requestT())("Configuration introuvable") }, { status: 404 });
  });
}
