import { connection, type NextRequest } from "next/server";
import { listBacktests } from "@/lib/server/backtests";
import { BacktestPayload } from "@/lib/server/jobs";
import { queueBacktest } from "@/lib/server/queue-backtest";
import { getStrategy } from "@/lib/server/strategies";
import { requireUser } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { langOf } from "@/lib/server/lang";

export async function GET(req: NextRequest) {
  await connection();
  return handle(async () => {
    const user = await requireUser(req.headers);
    const params = req.nextUrl.searchParams;
    return Response.json(await listBacktests(user.id, { strategyId: params.get("strategyId") ?? undefined, search: params.get("q") ?? undefined }));
  });
}

/** Queues a backtest; the worker computes it. The client follows it at /api/jobs/:id. */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req.headers);
    const body = BacktestPayload.extend({ strategyId: BacktestPayload.shape.strategyId.optional() }).parse(await req.json());
    // Only link the result to a strategy the user owns.
    const strategyId = body.strategyId && (await getStrategy(user.id, body.strategyId)) ? body.strategyId : null;
    const jobId = await queueBacktest(user, body.strategy, body.config, strategyId, langOf(req));
    return Response.json({ jobId });
  });
}
