import "server-only";
import type { Lang } from "../i18n";
import type { BacktestConfig, Strategy } from "../strategy/schema";
import { newId, query, queryOne } from "./db";

/**
 * The batches of tests an AI prepared for an account through the MCP server (table mcp_plans, migration 009).
 * prepare_backtests writes a plan and launches nothing; launch_backtests only takes a plan's id. So a test can't
 * be queued without the summary the user is asked to confirm first.
 */

export interface PlannedTest {
  strategy: Strategy;
  config: BacktestConfig;
  /** The job once queued. */
  jobId: string | null;
  /** Why this test could not run (refused at launch, or failed in the worker). */
  error: string | null;
  /** What the AI reads of the finished test (mcp.ts resultOf), kept so a later call doesn't load the report again. */
  result: Record<string, unknown> | null;
}

export interface McpPlan {
  id: string;
  userId: string;
  tests: PlannedTest[];
  lang: Lang;
  createdAt: number;
  expiresAt: number;
}

interface Row {
  id: string;
  user_id: string;
  tests: PlannedTest[];
  lang: string;
  created_at: Date;
  expires_at: Date;
}

const fromRow = (r: Row): McpPlan => ({
  id: r.id,
  userId: r.user_id,
  tests: r.tests,
  lang: r.lang === "en" ? "en" : "fr",
  createdAt: r.created_at.getTime(),
  expiresAt: r.expires_at.getTime(),
});

/** How long a plan can be launched and read. */
export const PLAN_HOURS = 24;
/** The longest one launch_backtests call holds a plan; past it, a call that crashed no longer blocks the next. */
const BUSY_SECONDS = 45;

export async function createPlan(userId: string, tests: Pick<PlannedTest, "strategy" | "config">[], lang: Lang): Promise<McpPlan> {
  // The account's expired plans go when it prepares a new one: no other cleaning is needed.
  await query("DELETE FROM mcp_plans WHERE user_id = $1 AND expires_at < now()", [userId]);
  const planned: PlannedTest[] = tests.map((t) => ({ strategy: t.strategy, config: t.config, jobId: null, error: null, result: null }));
  const row = await queryOne<Row>(
    `INSERT INTO mcp_plans (id, user_id, tests, lang, expires_at) VALUES ($1, $2, $3, $4, now() + make_interval(hours => $5)) RETURNING *`,
    [newId(), userId, JSON.stringify(planned), lang, PLAN_HOURS],
  );
  return fromRow(row!);
}

/** A plan of the account that can still be launched or read, or null. */
export async function getPlan(userId: string, id: string): Promise<McpPlan | null> {
  const row = await queryOne<Row>("SELECT * FROM mcp_plans WHERE id = $1 AND user_id = $2 AND expires_at > now()", [id, userId]);
  return row ? fromRow(row) : null;
}

/**
 * Takes the plan for one launch_backtests call, and records the user's yes the first time. Null when the plan
 * doesn't exist (or expired), or when another call holds it: getPlan tells which.
 */
export async function claimPlan(userId: string, id: string): Promise<McpPlan | null> {
  const row = await queryOne<Row>(
    `UPDATE mcp_plans SET busy_until = now() + make_interval(secs => $3), confirmed_at = coalesce(confirmed_at, now())
     WHERE id = $1 AND user_id = $2 AND expires_at > now() AND (busy_until IS NULL OR busy_until < now())
     RETURNING *`,
    [id, userId, BUSY_SECONDS],
  );
  return row ? fromRow(row) : null;
}

export async function savePlanTests(id: string, tests: PlannedTest[]) {
  await query("UPDATE mcp_plans SET tests = $2 WHERE id = $1", [id, JSON.stringify(tests)]);
}

export async function releasePlan(id: string) {
  await query("UPDATE mcp_plans SET busy_until = NULL WHERE id = $1", [id]);
}
