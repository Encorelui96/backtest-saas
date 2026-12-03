import { connection } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { langOf, requestT } from "@/lib/server/lang";
import { WfSettingsSchema, listWalkForwards, startWalkForward } from "@/lib/server/walk-forward";

/** The newest walk-forwards of the user's backtest. */
export async function GET(req: Request, ctx: RouteContext<"/api/backtests/[id]/walkforward">) {
  await connection();
  return handle(async () => {
    const user = await requireUser(req.headers);
    return Response.json(await listWalkForwards(user.id, (await ctx.params).id));
  });
}

/** Queues a walk-forward (Pro plan); the client follows it at /api/jobs/:id. */
export async function POST(req: Request, ctx: RouteContext<"/api/backtests/[id]/walkforward">) {
  return handle(async () => {
    const user = await requireUser(req.headers);
    const settings = WfSettingsSchema.parse(await req.json());
    const job = await startWalkForward(user, (await ctx.params).id, settings, langOf(req));
    if (!job) return Response.json({ error: (await requestT())("Backtest introuvable") }, { status: 404 });
    return Response.json({ jobId: job.id });
  });
}
