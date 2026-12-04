import "server-only";
import { z, ZodError } from "zod";
import { defaultConfig, defaultStrategy, num, operand, StrategySchema, type BacktestConfig, type Strategy } from "../strategy/schema";
import { isCrypto } from "../markets";
import type { Lang } from "../i18n";
import { SITE_URL } from "../site";
import type { SessionUser } from "./auth";
import { getBacktest, UserError, type StoredBacktest } from "./backtests";
import { getJob } from "./jobs";
import { planOf } from "./quotas";
import { limitPerMinute } from "./rate-limit";
import { queueBacktest } from "./queue-backtest";

/**
 * The MCP server (Model Context Protocol, "Streamable HTTP" transport without sessions): an AI connected to
 * an account with OAuth (oauth.ts) runs backtests and reads their results. JSON-RPC 2.0 over POST, one JSON
 * answer per request, no event stream. Two tools for now (step 1 of the plan in the cerveau): run_backtest and
 * get_backtest. Every test goes through queueBacktest, so it counts in the month's quota like a test from the site.
 */

export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER_INFO = { name: "backtestlab", title: "Backtest Lab", version: "1.0.0" };

const INSTRUCTIONS = [
  "Backtest Lab tests trading strategies on past market data with real trading costs.",
  "run_backtest takes a complete strategy object (rules as groups of conditions on indicators) and queues the test; it waits up to about 20 seconds and returns the results, or a job_id to pass to get_backtest.",
  "Each backtest counts in the user's monthly quota (their Backtest Lab plan): don't launch tests the user didn't ask for.",
  "Present results as a simulation on past data, never as investment advice or a promise of gains. Always mention the trade count, the costs and the max drawdown next to the return.",
].join(" ");

/** Costs of the market when the AI gives none: the site's presets "Binance Spot" and "Courtier CFD" (strategy-editor.tsx). */
export function marketCosts(symbol: string): Pick<BacktestConfig, "feePercent" | "spreadPercent" | "slippagePercent" | "fundingPercentPer8h"> {
  return isCrypto(symbol)
    ? { feePercent: 0.1, spreadPercent: 0.01, slippagePercent: 0.01, fundingPercentPer8h: 0 }
    : { feePercent: 0.0035, spreadPercent: 0.01, slippagePercent: 0.005, fundingPercentPer8h: 0 };
}

/** An example in the tool's description: buy when the 14-period RSI crosses above 30, sell when it crosses below 70. */
function exampleStrategy(): Strategy {
  const s = defaultStrategy();
  const rsi = operand("rsi", { period: 14 });
  return {
    ...s,
    name: "RSI 30/70",
    symbol: "BTCUSDT",
    interval: "4h",
    entryLong: [{ conditions: [{ left: rsi, op: "crosses_above", right: num(30) }] }],
    exitLong: [{ conditions: [{ left: rsi, op: "crosses_below", right: num(70) }] }],
    stop: { type: "none", value: null, atrPeriod: null },
    takeProfit: { type: "none", value: null, atrPeriod: null },
  };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const RunArgs = z.object({
  strategy: StrategySchema,
  startDate: z.string().regex(DATE).optional(),
  endDate: z.string().regex(DATE).optional(),
  initialCapital: z.number().positive().max(1e9).optional(),
  costs: z
    .object({ feePercent: z.number().min(0).max(5), spreadPercent: z.number().min(0).max(5), slippagePercent: z.number().min(0).max(5), fundingPercentPer8h: z.number().min(-1).max(1) })
    .partial()
    .optional(),
});

const GetArgs = z.object({ id: z.string().min(1).max(100) });

/** The JSON Schema an AI fills, from the site's own Zod schemas (what the site accepts is what the AI is told). */
function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  const out = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
  delete out.$schema;
  return out;
}

let cachedTools: Tool[] | null = null;

interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: Record<string, boolean>;
}

export function tools(): Tool[] {
  cachedTools ??= [
    {
      name: "run_backtest",
      title: "Run a backtest",
      description: [
        "Backtests a trading strategy on Backtest Lab with real market data and costs, and returns its results (or a job_id while it still runs).",
        "The strategy says when to enter and exit (entryLong/exitLong, entryShort/exitShort: a rule fires when ANY of its groups has ALL its conditions true), the stop, target and sizing.",
        "Markets: Binance spot pairs (BTCUSDT, ETHUSDT…), forex majors (EURUSD…), XAUUSD (gold), NAS100, QQQ. Default period: the last 12 months; default costs: the market's real costs.",
        "Counts as one backtest in the user's monthly quota. Example strategy: " + JSON.stringify(exampleStrategy()),
      ].join(" "),
      inputSchema: jsonSchema(RunArgs),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "get_backtest",
      title: "Get a backtest",
      description: "Reads a backtest of the user's account: its progress while it runs (pass the job_id run_backtest gave), or its results once done (job_id or backtest_id).",
      inputSchema: jsonSchema(GetArgs),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
  ];
  return cachedTools;
}

export interface Context {
  user: SessionUser;
  lang: Lang;
  /** Waits between two looks at a running test; replaced in tests. */
  sleep?: (ms: number) => Promise<void>;
}

const round = (v: number | null, d = 2) => (v === null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);

/** What an AI reads of a finished backtest: the figures that judge it, the costs, the warnings, and where to see it all. */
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

type ToolResult = { content: { type: "text"; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean };

const done = (data: Record<string, unknown>): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data });
const refused = (text: string): ToolResult => ({ content: [{ type: "text", text }], isError: true });

/** Where a job or a backtest of the account stands, or null if the account has neither with this id. */
async function lookUp(ctx: Context, id: string): Promise<Record<string, unknown> | null> {
  const job = await getJob(ctx.user.id, id);
  if (job && job.kind === "backtest") {
    if (job.status === "failed") return { status: "failed", job_id: job.id, error: job.error ?? "The backtest failed." };
    if (job.status !== "done" || !job.resultId) {
      return { status: job.status, job_id: job.id, progressPercent: job.progress, testsAhead: job.ahead, hint: "Still running: call get_backtest again with this job_id in a few seconds." };
    }
    id = job.resultId;
  }
  const b = await getBacktest(ctx.user.id, id);
  return b ? resultOf(b) : null;
}

async function runBacktest(args: unknown, ctx: Context): Promise<ToolResult> {
  const a = RunArgs.parse(args);
  await limitPerMinute(ctx.user.id, "mcp-run", 20, "Trop de backtests lancés d'affilée : attends une minute.");
  const base = defaultConfig();
  const config: BacktestConfig = {
    startDate: a.startDate ?? base.startDate,
    endDate: a.endDate ?? base.endDate,
    initialCapital: a.initialCapital ?? base.initialCapital,
    ...marketCosts(a.strategy.symbol),
    ...a.costs,
  };
  const jobId = await queueBacktest(ctx.user, a.strategy, config, null, ctx.lang);
  // Short tests are over in a few seconds: the answer comes in the same call. Longer ones give their job_id.
  const sleep = ctx.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let state: Record<string, unknown> | null = null;
  for (let waited = 0; waited < 20_000; waited += 1_500) {
    await sleep(1_500);
    state = await lookUp(ctx, jobId);
    if (state && (state.status === "done" || state.status === "failed")) break;
  }
  return state?.status === "failed" ? refused(String(state.error)) : done(state ?? { status: "queued", job_id: jobId });
}

async function getBacktestTool(args: unknown, ctx: Context): Promise<ToolResult> {
  const { id } = GetArgs.parse(args);
  const state = await lookUp(ctx, id);
  return state ? (state.status === "failed" ? refused(String(state.error)) : done(state)) : refused("No backtest or job with this id on this account.");
}

const HANDLERS: Record<string, (args: unknown, ctx: Context) => Promise<ToolResult>> = {
  run_backtest: runBacktest,
  get_backtest: getBacktestTool,
};

/** A tool call: the account's plan first, then the tool. A refusal the user should read (quota, plan, bad strategy) is a tool error, not a protocol one. */
export async function callTool(name: string, args: unknown, ctx: Context): Promise<ToolResult> {
  const handler = HANDLERS[name];
  if (!handler) throw new RpcError(-32602, `Unknown tool: ${name}`);
  const plan = await planOf(ctx.user);
  if (!plan.mcp) {
    return refused(`Connecting an AI to Backtest Lab (MCP) needs the Trader, Advanced or Pro plan; this account is on ${plan.label}. Plans: ${SITE_URL}/tarifs`);
  }
  try {
    return await handler(args, ctx);
  } catch (e) {
    if (e instanceof UserError) return refused(e.in(ctx.lang));
    if (e instanceof ZodError) return refused("Invalid arguments: " + e.issues.slice(0, 10).map((i) => `${i.path.join(".") || "(root)"} ${i.message}`).join("; "));
    throw e;
  }
}

export class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

type Id = string | number | null;
const idOf = (msg: unknown): Id => {
  const id = (msg as { id?: unknown } | null)?.id;
  return typeof id === "string" || typeof id === "number" ? id : null;
};

/** One JSON-RPC message in, its answer out (null for notifications and for responses the client sends back). */
export async function handleMessage(msg: unknown, ctx: Context): Promise<Record<string, unknown> | null> {
  if (!msg || typeof msg !== "object") return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } };
  const m = msg as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };
  if (typeof m.method !== "string") return "result" in m || "error" in m ? null : { jsonrpc: "2.0", id: idOf(m), error: { code: -32600, message: "Invalid Request" } };
  if (!("id" in m)) return null;
  const id = idOf(m);
  const params = (m.params && typeof m.params === "object" ? m.params : {}) as Record<string, unknown>;
  try {
    return { jsonrpc: "2.0", id, result: await dispatch(m.method, params, ctx) };
  } catch (e) {
    if (e instanceof RpcError) return { jsonrpc: "2.0", id, error: { code: e.code, message: e.message } };
    const ref = crypto.randomUUID().slice(0, 8);
    console.error(`[mcp] [${ref}]`, e);
    return { jsonrpc: "2.0", id, error: { code: -32603, message: `Internal error (ref. ${ref}).` } };
  }
}

async function dispatch(method: string, params: Record<string, unknown>, ctx: Context): Promise<unknown> {
  switch (method) {
    case "initialize": {
      const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      return {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      };
    }
    case "ping":
      return {};
    case "tools/list":
      return { tools: tools() };
    case "tools/call":
      if (typeof params.name !== "string") throw new RpcError(-32602, "params.name is required.");
      return callTool(params.name, params.arguments ?? {}, ctx);
    default:
      throw new RpcError(-32601, `Method not found: ${method}`);
  }
}
