import "server-only";
import { z } from "zod";
import { LANGS, type Lang } from "../i18n";
import type { BacktestConfig, Strategy } from "../strategy/schema";
import { strategyKnobs } from "../engine/robustness";
import { WF_FOLDS, WF_MAX_KNOBS, WF_OBJECTIVES, walkForward, type WfResult, type WfSettings } from "../engine/walk-forward";
import type { SessionUser } from "./auth";
import { UserError, loadSeries, validateBacktest } from "./backtests";
import { newId, query, queryOne } from "./db";
import { enqueue, type Job } from "./jobs";
import { QuotaError, checkBacktestAllowed, planOf, spendCredit, withUserLock } from "./quotas";

/**
 * Walk-forward optimization (Pro plan), started from a backtest's Robustness tab. It goes through the job
 * queue like a backtest and counts as one in the month's quota; the worker computes it and stores the
 * result next to the backtest.
 */

export const WfSettingsSchema = z.object({
  knobs: z.array(z.number().int().min(0).max(11)).min(1).max(WF_MAX_KNOBS),
  folds: z.number().int().min(WF_FOLDS.min).max(WF_FOLDS.max),
  objective: z.enum(WF_OBJECTIVES),
});

export const WalkForwardPayload = z.object({
  backtestId: z.string(),
  settings: WfSettingsSchema,
  lang: z.enum(LANGS).optional(),
});
export type WalkForwardPayload = z.infer<typeof WalkForwardPayload>;

export interface StoredWalkForward {
  id: string;
  settings: WfSettings;
  result: WfResult;
  createdAt: number;
}

async function storedTest(userId: string, backtestId: string) {
  return queryOne<{ strategy: Strategy; config: BacktestConfig }>("SELECT strategy, config FROM backtests WHERE id = $1 AND user_id = $2", [backtestId, userId]);
}

/** Queues a walk-forward of the user's backtest; the client follows the job at /api/jobs/:id. */
export async function startWalkForward(user: SessionUser, backtestId: string, settings: WfSettings, lang: Lang): Promise<Job | null> {
  const plan = await planOf(user);
  if (!plan.walkForward) throw new QuotaError("L'optimisation walk-forward est réservée à l'offre Pro.");
  const test = await storedTest(user.id, backtestId);
  if (!test) return null;
  const knobs = strategyKnobs(test.strategy).length;
  const chosen = [...new Set(settings.knobs)];
  if (chosen.length !== settings.knobs.length || chosen.some((k) => k >= knobs)) throw new UserError("Choisis 1 ou 2 réglages de la liste.");
  const { start } = validateBacktest(test.strategy, test.config);
  return withUserLock(user, async (run, client) => {
    const { useCredit } = await checkBacktestAllowed(user, test.strategy, run, start);
    const queued = await enqueue(user.id, "walkforward", { backtestId, settings, lang } satisfies WalkForwardPayload, client);
    // Past the monthly quota it uses a recharge credit, like a backtest; a failure gives it back (failJob).
    if (useCredit) await spendCredit(run, user.id, "backtest", `job:${queued.id}`);
    return queued;
  });
}

/** Runs in the worker: computes the walk-forward and stores it. Returns its id, the job's result. */
export async function runWalkForwardJob(job: Job, onProgress: (share: number, label: string) => Promise<void>): Promise<string> {
  const { backtestId, settings } = WalkForwardPayload.parse(job.payload);
  const test = await storedTest(job.userId, backtestId);
  if (!test) throw new UserError("Ce backtest a été supprimé entre-temps.");
  const { strategy, candles, startIndex, higher } = await loadSeries(test.strategy, test.config, onProgress);
  await onProgress(0.2, "Optimisation des réglages");
  const result = await walkForward(candles, startIndex, strategy, test.config, higher, settings, (d) => onProgress(0.2 + d * 0.78, "Optimisation des réglages"));
  const id = newId();
  await query("INSERT INTO walk_forwards (id, user_id, backtest_id, settings, result) VALUES ($1, $2, $3, $4, $5)", [
    id,
    job.userId,
    backtestId,
    JSON.stringify(settings),
    JSON.stringify(result),
  ]);
  return id;
}

/** The newest walk-forwards of a backtest. */
export async function listWalkForwards(userId: string, backtestId: string, limit = 5): Promise<StoredWalkForward[]> {
  const rows = await query<{ id: string; settings: WfSettings; result: WfResult; created_at: Date }>(
    "SELECT id, settings, result, created_at FROM walk_forwards WHERE user_id = $1 AND backtest_id = $2 ORDER BY created_at DESC LIMIT $3",
    [userId, backtestId, limit],
  );
  return rows.map((r) => ({ id: r.id, settings: r.settings, result: r.result, createdAt: r.created_at.getTime() }));
}
