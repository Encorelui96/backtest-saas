import "server-only";
import { summarizeBatch, type BatchLine } from "../batch-email";
import { fewTrades, rankTests } from "../batch-ranking";
import type { McpPlan } from "./mcp-plans";

/** What the batch's page shows: every finished test ranked like in the e-mail, then those still running or that failed. */
export interface BatchView {
  id: string;
  launchedAt: number;
  over: boolean;
  total: number;
  ranked: (BatchLine & { rank: number; fewTrades: boolean })[];
  running: { n: number; name: string; market: string; timeframe: string; started: boolean }[];
  failed: { n: number; name: string; market: string; timeframe: string; error: string }[];
  notLaunched: number;
  notLaunchedReason: string | null;
}

export function batchView(batch: McpPlan & { confirmedAt: number }): BatchView {
  const summary = summarizeBatch(batch.tests);
  const running = batch.tests.flatMap((t, i) =>
    t.result || t.error ? [] : [{ n: i + 1, name: t.strategy.name, market: t.strategy.symbol, timeframe: t.strategy.interval, started: Boolean(t.jobId) }],
  );
  return {
    id: batch.id,
    launchedAt: batch.confirmedAt,
    over: batch.finishedAt !== null,
    total: summary.total,
    ranked: rankTests(summary.done).map((l, i) => ({ ...l, rank: i + 1, fewTrades: fewTrades(l) })),
    running,
    failed: summary.failed,
    notLaunched: summary.notLaunched,
    notLaunchedReason: summary.notLaunchedReason,
  };
}
