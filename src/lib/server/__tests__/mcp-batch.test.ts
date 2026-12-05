import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultConfig, defaultStrategy } from "../../strategy/schema";

/** A launched batch of 3 tests on a Trader account (2 at a time), held in memory like the table would. */
const state = vi.hoisted(() => ({
  plan: null as null | { id: string; userId: string; lang: "fr" | "en"; tests: Record<string, unknown>[]; finishedAt: number | null; busy: boolean },
  active: 0,
  nextJob: 0,
  jobs: new Map<string, "running" | "done" | "failed">(),
}));

vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({
  query: vi.fn(async () => []),
  queryOne: vi.fn(async () => ({ id: "u1", email: "a@example.fr", name: "A", email_verified: true })),
}));
vi.mock("../batch-notice", () => ({ notifyBatchOver: vi.fn(async () => undefined) }));
vi.mock("../rate-limit", () => ({ limitPerMinute: vi.fn(async () => undefined) }));
vi.mock("../queue-backtest", () => ({
  queueBacktest: vi.fn(async () => {
    state.active++;
    const id = `job${++state.nextJob}`;
    state.jobs.set(id, "running");
    return id;
  }),
}));
vi.mock("../jobs", () => ({
  getJob: vi.fn(async (_user: string, id: string) => {
    const status = state.jobs.get(id);
    if (!status) return null;
    return { id, kind: "backtest", status, resultId: status === "done" ? id.replace("job", "bt") : null, error: status === "failed" ? JSON.stringify({ text: "Pas de données sur cette période.", values: [] }) : null, progress: 50, ahead: 0 };
  }),
}));
vi.mock("../backtests", () => ({
  getBacktest: vi.fn(async (_user: string, id: string) => ({
    id,
    name: null,
    strategy: { symbol: "BTCUSDT", interval: "1h", direction: "long" },
    config: { startDate: "2025-01-01", endDate: "2025-12-31", initialCapital: 10000, feePercent: 0.1, spreadPercent: 0.01, slippagePercent: 0.01, fundingPercentPer8h: 0 },
    report: {
      metrics: { totalReturnPercent: 10, buyAndHoldPercent: 5, cagrPercent: 10, maxDrawdownPercent: 5, trades: 40, winRate: 50, profitFactor: Infinity, expectancyR: 0.2, sharpe: 1, tradesPerMonth: 3, bestTradePercent: 3, worstTradePercent: -2, longestLosingStreak: 3, totalCosts: 12 },
      warnings: [],
    },
  })),
}));
vi.mock("../quotas", async () => {
  const { PLANS } = await import("../../plans");
  const { UserError } = await import("../errors");
  class QuotaError extends UserError {}
  return { QuotaError, usageOf: vi.fn(async () => ({ plan: PLANS.trader, activeJobs: state.active })) };
});
vi.mock("../mcp-plans", () => ({
  savePlanTests: vi.fn(async () => undefined),
  releasePlan: vi.fn(async () => {
    if (state.plan) state.plan.busy = false;
  }),
  claimBatch: vi.fn(async (id: string) => {
    const p = state.plan;
    if (!p || p.id !== id || p.busy || p.finishedAt !== null) return null;
    p.busy = true;
    return p;
  }),
  finishBatch: vi.fn(async () => {
    if (!state.plan || state.plan.finishedAt !== null) return false;
    state.plan.finishedAt = Date.now();
    return true;
  }),
  openBatches: vi.fn(async () => (state.plan && state.plan.finishedAt === null ? [state.plan.id] : [])),
}));

const { advanceBatch, pumpBatches, resultOf } = await import("../mcp-batch");
const { queueBacktest } = await import("../queue-backtest");
const { limitPerMinute } = await import("../rate-limit");
const { notifyBatchOver } = await import("../batch-notice");
const { claimBatch } = await import("../mcp-plans");
const { QuotaError } = await import("../quotas");

const launch = (n: number) => {
  state.plan = {
    id: "plan1",
    userId: "u1",
    lang: "fr",
    finishedAt: null,
    busy: false,
    tests: Array.from({ length: n }, (_, i) => ({ strategy: { ...defaultStrategy(), name: `S${i + 1}` }, config: defaultConfig(), jobId: null, error: null, result: null })),
  };
};
const finishAll = () => {
  for (const id of state.jobs.keys()) state.jobs.set(id, "done");
  state.active = 0;
};

afterEach(() => {
  vi.clearAllMocks();
  Object.assign(state, { plan: null, active: 0, nextJob: 0, jobs: new Map() });
});

describe("a batch on the server, without the AI", () => {
  it("queues as places free up and, once the last test ends, sends one e-mail", async () => {
    launch(3);
    await advanceBatch("plan1");
    // Trader runs two at a time; the worker queues without the AI's rate limit.
    expect(queueBacktest).toHaveBeenCalledTimes(2);
    expect(vi.mocked(queueBacktest).mock.calls[0][5]).toBe("plan1");
    expect(limitPerMinute).not.toHaveBeenCalled();
    expect(notifyBatchOver).not.toHaveBeenCalled();

    finishAll();
    await advanceBatch("plan1");
    expect(queueBacktest).toHaveBeenCalledTimes(3);
    expect(state.plan!.tests.filter((t) => t.result)).toHaveLength(2);
    expect(notifyBatchOver).not.toHaveBeenCalled();

    finishAll();
    await advanceBatch("plan1");
    expect(state.plan!.tests.every((t) => t.result)).toBe(true);
    expect(notifyBatchOver).toHaveBeenCalledTimes(1);

    // Over: nothing more, no second e-mail.
    await advanceBatch("plan1");
    expect(notifyBatchOver).toHaveBeenCalledTimes(1);
  });

  it("leaves a batch alone while a call holds it", async () => {
    launch(2);
    state.plan!.busy = true;
    await advanceBatch("plan1");
    expect(queueBacktest).not.toHaveBeenCalled();
  });

  it("ends the batch at once when the month's quota is spent, the rest marked not launched", async () => {
    launch(3);
    vi.mocked(queueBacktest).mockRejectedValueOnce(new QuotaError("Tu as utilisé tes {0} backtests du mois.", [150]));
    await advanceBatch("plan1");
    expect(state.plan!.tests.map((t) => t.skipped ?? null)).toEqual(Array(3).fill("Tu as utilisé tes 150 backtests du mois."));
    expect(state.plan!.tests[0].error).toBe("Non lancé : Tu as utilisé tes 150 backtests du mois.");
    expect(notifyBatchOver).toHaveBeenCalledTimes(1);
  });

  it("keeps a failed test's reason in the batch's language", async () => {
    launch(1);
    await advanceBatch("plan1");
    state.jobs.set("job1", "failed");
    state.active = 0;
    await advanceBatch("plan1");
    expect(state.plan!.tests[0].error).toBe("Pas de données sur cette période.");
    expect(notifyBatchOver).toHaveBeenCalledTimes(1);
  });

  it("looks at the open batches every 30 seconds at most", async () => {
    launch(1);
    const t0 = 1_000_000_000_000;
    await pumpBatches(t0);
    expect(claimBatch).toHaveBeenCalledTimes(1);
    await pumpBatches(t0 + 10_000);
    expect(claimBatch).toHaveBeenCalledTimes(1);
    await pumpBatches(t0 + 31_000);
    expect(claimBatch).toHaveBeenCalledTimes(2);
  });

  it("reads an infinite figure (no losing trade) as null, not as a number", async () => {
    const r = resultOf((await (await import("../backtests")).getBacktest("u1", "bt1"))!);
    expect(r.results.profitFactor).toBeNull();
    expect(r.results.totalReturnPercent).toBe(10);
  });
});
