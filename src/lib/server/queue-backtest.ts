import "server-only";
import type { Lang } from "../i18n";
import type { BacktestConfig, Strategy } from "../strategy/schema";
import type { SessionUser } from "./auth";
import { validateBacktest } from "./backtests";
import { enqueue } from "./jobs";
import { checkBacktestAllowed, spendCredit, withUserLock } from "./quotas";

/**
 * Queues a backtest for the worker, with the checks of a test started on the site: the plan's timeframes,
 * indicators and history, the tests already running, the monthly quota, then a recharge credit. The page's
 * "Lancer" and the MCP server both come through here, so a test from an AI counts like any other.
 */
export async function queueBacktest(
  user: SessionUser,
  input: Strategy,
  config: BacktestConfig,
  strategyId: string | null,
  lang: Lang,
  /** The AI's batch the test belongs to (mcp-batch.ts): no e-mail of its own, one for the whole batch. */
  batch?: string,
): Promise<string> {
  const { strategy, start } = validateBacktest(input, config);
  const job = await withUserLock(user, async (run, client) => {
    const { useCredit } = await checkBacktestAllowed(user, strategy, run, start);
    const queued = await enqueue(user.id, "backtest", { strategy: input, config, strategyId, lang, ...(batch && { batch }) }, client);
    // Past the monthly quota, the backtest uses a recharge credit; a failure gives it back (failJob).
    if (useCredit) await spendCredit(run, user.id, "backtest", `job:${queued.id}`);
    return queued;
  });
  return job.id;
}
