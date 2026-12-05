import "server-only";
import { translate } from "../i18n";
import { SITE_URL } from "../site";
import type { SessionUser } from "./auth";
import { notifyBatchOver } from "./batch-notice";
import { getBacktest, type StoredBacktest } from "./backtests";
import { queryOne } from "./db";
import { UserError } from "./errors";
import { getJob } from "./jobs";
import { claimBatch, finishBatch, openBatches, releasePlan, savePlanTests, type McpPlan } from "./mcp-plans";
import { QuotaError, usageOf } from "./quotas";
import { limitPerMinute } from "./rate-limit";
import { queueBacktest } from "./queue-backtest";

/**
 * A batch launched by an AI (a confirmed plan of mcp-plans.ts) runs to its end on the server. The AI's
 * launch_backtests and the worker both move it on with the same steps: read the jobs of the tests that run, queue
 * the waiting ones as places free up, and once every test is over, mark the batch finished and send its one
 * e-mail (batch-notice.ts). Before this, the batch only moved while the AI kept calling.
 */

/** Rounded for reading; an infinite or missing figure (a profit factor without losses) stays null. */
const round = (v: number | null, d = 2) => (v === null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);

/** What the AI, the e-mail and the batch's page read of a finished test. */
export function resultOf(b: StoredBacktest) {
  const m = b.report.metrics;
  return {
    status: "done",
    backtest_id: b.id,
    name: b.name,
    market: b.strategy.symbol,
    timeframe: b.strategy.interval,
    direction: b.strategy.direction,
    period: { from: b.config.startDate, to: b.config.endDate },
    costs: {
      feePercent: b.config.feePercent,
      spreadPercent: b.config.spreadPercent,
      slippagePercent: b.config.slippagePercent,
      fundingPercentPer8h: b.config.fundingPercentPer8h,
      totalCosts: round(m.totalCosts),
    },
    results: {
      totalReturnPercent: round(m.totalReturnPercent),
      buyAndHoldPercent: round(m.buyAndHoldPercent),
      cagrPercent: round(m.cagrPercent),
      maxDrawdownPercent: round(m.maxDrawdownPercent),
      trades: m.trades,
      winRatePercent: round(m.winRate, 1),
      profitFactor: round(m.profitFactor),
      expectancyR: round(m.expectancyR),
      sharpe: round(m.sharpe),
      tradesPerMonth: round(m.tradesPerMonth),
      bestTradePercent: round(m.bestTradePercent),
      worstTradePercent: round(m.worstTradePercent),
      longestLosingStreak: m.longestLosingStreak,
    },
    initialCapital: b.config.initialCapital,
    warnings: b.report.warnings,
    report_url: `${SITE_URL}/backtests/${b.id}`,
    notice: "Simulation on past data, not investment advice.",
  };
}

/** Where a job or a backtest of the account stands, or null if the account has neither with this id. */
export async function lookUp(userId: string, id: string): Promise<Record<string, unknown> | null> {
  const job = await getJob(userId, id);
  if (job && job.kind === "backtest") {
    if (job.status === "failed") return { status: "failed", job_id: job.id, error: job.error ?? "The backtest failed." };
    if (job.status !== "done" || !job.resultId) {
      return { status: job.status, job_id: job.id, progressPercent: job.progress, testsAhead: job.ahead };
    }
    id = job.resultId;
  }
  const b = await getBacktest(userId, id);
  return b ? resultOf(b) : null;
}

/** Reads the jobs of the plan's tests still open: a finished one keeps its results in the plan, a failed one its error. */
export async function refreshTests(plan: McpPlan, userId: string, live = new Map<number, Record<string, unknown>>()) {
  let changed = false;
  for (const [i, t] of plan.tests.entries()) {
    if (!t.jobId || t.result || t.error) continue;
    const state = await lookUp(userId, t.jobId);
    if (!state) {
      t.error = translate(plan.lang, "Ce test n'est plus dans le compte.");
    } else if (state.status === "done") {
      t.result = state;
    } else if (state.status === "failed") {
      t.error = errorText(plan, state.error);
    } else {
      live.set(i, state);
      continue;
    }
    live.delete(i);
    changed = true;
  }
  if (changed) await savePlanTests(plan.id, plan.tests);
  return live;
}

/** A failed job keeps its error as {text, values} (worker): in the batch's language here. */
function errorText(plan: McpPlan, raw: unknown): string {
  try {
    const e = JSON.parse(String(raw)) as { text?: unknown; values?: unknown };
    if (typeof e.text === "string") return translate(plan.lang, e.text, Array.isArray(e.values) ? e.values : []);
  } catch {
    // Plain text.
  }
  return String(raw);
}

/**
 * Queues the plan's waiting tests, as many as the account has free places. When the rest can't start at all (the
 * month's quota is spent), they are over now, marked "not launched" with the reason (Gabin's choice,
 * 2026-12-05), so the batch ends and its e-mail leaves; the reason is returned. Null otherwise.
 * `rateLimit`: the AI's calls only; the worker queues no faster than places free up.
 */
export async function queueWaiting(plan: McpPlan, user: SessionUser, rateLimit: boolean): Promise<string | null> {
  const waiting = plan.tests.filter((t) => !t.jobId && !t.error);
  if (waiting.length === 0) return null;
  const u = await usageOf(user);
  let free = u.plan.concurrentJobs - u.activeJobs;
  for (const t of waiting) {
    if (free <= 0) break;
    try {
      if (rateLimit) await limitPerMinute(user.id, "mcp-run", 60, "Trop de backtests lancés d'affilée : attends une minute.");
      t.jobId = await queueBacktest(user, t.strategy, t.config, null, plan.lang, plan.id);
      free--;
    } catch (e) {
      if (e instanceof QuotaError) {
        // A test started from the site took the free place meanwhile: not a refusal, the next look queues this one.
        const now = await usageOf(user);
        if (now.activeJobs >= now.plan.concurrentJobs) return null;
        const reason = e.in(plan.lang);
        for (const w of plan.tests) {
          if (w.jobId || w.error) continue;
          w.error = translate(plan.lang, "Non lancé : {0}", [reason]);
          w.skipped = reason;
        }
        await savePlanTests(plan.id, plan.tests);
        return reason;
      }
      if (!(e instanceof UserError)) throw e;
      t.error = e.in(plan.lang);
    }
    // Written after each test: a call cut short must not queue it a second time.
    await savePlanTests(plan.id, plan.tests);
  }
  return null;
}

/** Every test is over (results or an error). */
export const isOver = (plan: McpPlan) => plan.tests.every((t) => t.result || t.error);

/** Once every test is over: marks the batch finished and sends its e-mail, once whoever sees it first. */
export async function settle(plan: McpPlan) {
  if (!isOver(plan) || !(await finishBatch(plan.id))) return;
  try {
    await notifyBatchOver(plan);
  } catch (e) {
    // The batch is over either way: an e-mail that can't leave must not change that.
    console.error(`[lots] ${plan.id} : e-mail de fin non envoyé`, e);
  }
}

async function userOf(id: string): Promise<SessionUser | null> {
  const r = await queryOne<{ id: string; email: string; name: string; email_verified: boolean }>(
    `SELECT id, email, name, "emailVerified" AS email_verified FROM "user" WHERE id = $1`,
    [id],
  );
  return r ? { id: r.id, email: r.email, name: r.name, emailVerified: r.email_verified } : null;
}

/** Moves one launched batch on, from the worker. Nothing if a call holds it: that call does the same. */
export async function advanceBatch(id: string) {
  const plan = await claimBatch(id);
  if (!plan) return;
  try {
    const user = await userOf(plan.userId);
    if (!user) return;
    await refreshTests(plan, user.id);
    await queueWaiting(plan, user, false);
    await settle(plan);
  } finally {
    await releasePlan(plan.id);
  }
}

const PUMP_MS = 30_000;
let lastPump = 0;

/**
 * Every 30 seconds, from the worker's loop: moves every launched batch on. A test that ends calls advanceBatch
 * for its own batch at once; this catches the rest (a place freed by a test from the site, a crash).
 */
export async function pumpBatches(now = Date.now()) {
  if (now - lastPump < PUMP_MS) return;
  lastPump = now;
  for (const id of await openBatches()) {
    await advanceBatch(id).catch((e) => console.error(`[lots] ${id} bloqué`, e));
  }
}
