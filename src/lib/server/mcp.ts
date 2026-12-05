import "server-only";
import { z, ZodError } from "zod";
import { defaultConfig, defaultStrategy, num, operand, StrategySchema, type BacktestConfig, type Strategy } from "../strategy/schema";
import { isCrypto } from "../markets";
import { translate, translateText, type Lang } from "../i18n";
import { CONFIRM_PROMPT, LANGUAGE_NAMES, describeTest, guide, languageRule } from "../mcp-guide";
import { SITE_URL } from "../site";
import type { SessionUser } from "./auth";
import { getBacktest, validateBacktest, type StoredBacktest } from "./backtests";
import { UserError } from "./errors";
import { getJob } from "./jobs";
import { claimPlan, createPlan, getPlan, PLAN_HOURS, releasePlan, savePlanTests, type McpPlan } from "./mcp-plans";
import { checkPlanLimits, planOf, QuotaError, usageOf } from "./quotas";
import { limitPerMinute } from "./rate-limit";
import { queueBacktest } from "./queue-backtest";

/**
 * The MCP server (Model Context Protocol, "Streamable HTTP" transport without sessions): an AI connected to
 * an account with OAuth (oauth.ts) prepares backtests, launches them once the user said yes, and reads their
 * results. JSON-RPC 2.0 over POST, one JSON answer per request, no event stream.
 *
 * The path the user follows is the product here (mcp-guide.ts): `start` gives the AI a welcome line and a few
 * questions; the user describes the strategy; `prepare_backtests` checks it and returns its summary without
 * running anything; `launch_backtests` only takes the id of a prepared plan. Nothing can be queued without the
 * step where the user reads what will be tested. Every test goes through queueBacktest, so it counts in the
 * month's quota like a test from the site.
 */

export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER_INFO = { name: "backtestlab", title: "Backtest Lab", version: "1.1.0" };

const INSTRUCTIONS = [
  "Backtest Lab tests trading strategies on past market data with real trading costs.",
  "LANGUAGE",
  "ALWAYS call the `start` tool first, the first time the user mentions Backtest Lab, a backtest or testing a trading strategy in a conversation, even when they only type its name: it is free and returns the welcome line to say, the few questions to ask and what the account can test.",
  "Then follow this order. (1) Say the welcome line and ask the six questions of `start` in its two cards of three, card 1 then card 2, as clickable choices when your app has them, else as short numbered lists; answering them launches nothing. (2) Recap the answers in two or three lines and ask the user to describe the strategy in their own words. (3) Ask only what is missing or unclear, until the strategy matches what they mean as closely as possible; never fill a gap with a silent guess. (4) Call prepare_backtests: it launches nothing and returns what would be tested, in plain words. (5) Show that summary and ask the user to confirm. Call launch_backtests only after a clear yes; any change means prepare_backtests again and a new yes.",
  "Each backtest counts in the user's monthly quota (their Backtest Lab plan): never launch tests the user has not confirmed.",
  "Present results as a simulation on past data, never as investment advice or a promise of gains. Always mention the trade count, the costs and the max drawdown next to the return.",
];

/**
 * The instructions for one connection: in the language set when the user authorized it (mcp-lang.ts), whatever
 * language the AI's app or the user's messages are in. The texts for the user come in it from the tools too.
 */
export function instructionsFor(lang: Lang): string {
  return INSTRUCTIONS.map((line) => (line === "LANGUAGE" ? languageRule(lang) : line)).join(" ");
}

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

const Costs = z
  .object({ feePercent: z.number().min(0).max(5), spreadPercent: z.number().min(0).max(5), slippagePercent: z.number().min(0).max(5), fundingPercentPer8h: z.number().min(-1).max(1) })
  .partial();

/** No language to give: it is the connection's (instructionsFor). An old `language` argument is ignored. */
const StartArgs = z.object({});

const PrepareArgs = z.object({
  strategies: z.array(StrategySchema).min(1).max(50).describe("One complete strategy, or several variants of it to compare."),
  markets: z.array(z.string().min(1).max(20)).max(20).optional().describe("Symbols to test each strategy on, e.g. [\"BTCUSDT\", \"NAS100\"]. Left out: each strategy's own symbol."),
  startDate: z.string().regex(DATE).optional(),
  endDate: z.string().regex(DATE).optional(),
  initialCapital: z.number().positive().max(1e9).optional(),
  costs: Costs.optional(),
});

const LaunchArgs = z.object({
  plan_id: z.string().min(1).max(100).describe("The plan_id prepare_backtests returned."),
  user_confirmed: z.literal(true).describe("true only when the user has read the summary of prepare_backtests and clearly said yes."),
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
      name: "start",
      title: "Start here",
      description: [
        "Call this FIRST, as soon as the user mentions Backtest Lab, a backtest or testing a trading strategy. Free: it launches nothing and counts in no quota.",
        "Returns the language to speak, the welcome line to say, the six multiple-choice questions to ask in two cards of three (markets, indicators, style; then period, direction, how many tests), the order to follow, and what this account can test: its plan, the backtests left this month, the markets, timeframes and indicators.",
      ].join(" "),
      inputSchema: jsonSchema(StartArgs),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "prepare_backtests",
      title: "Prepare backtests (launches nothing)",
      description: [
        "Prepares one or several backtests and launches NOTHING: it checks them against the account's plan and returns a plan_id with each test in plain words, to show the user and have confirmed before launch_backtests.",
        "`strategies`: one complete strategy, or several variants of it. `markets` (optional): each strategy is tested on each of these symbols, so tests = strategies × markets.",
        "A strategy says when to enter and exit (entryLong/exitLong, entryShort/exitShort: a rule fires when ANY of its groups has ALL its conditions true), the stop, target and sizing.",
        "Default period: the last 12 months; default costs: each market's real costs. `start` lists the markets, timeframes and indicators of the account.",
        "Example strategy: " + JSON.stringify(exampleStrategy()),
      ].join(" "),
      inputSchema: jsonSchema(PrepareArgs),
      // It only writes the draft the user is asked to confirm: nothing in the account changes.
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "launch_backtests",
      title: "Launch the prepared backtests",
      description: [
        "Launches the backtests of a plan from prepare_backtests, ONLY after the user has read its summary and clearly said yes. Each test counts as one backtest in the user's monthly quota.",
        "It queues as many tests as the plan runs at the same time, waits up to about 20 seconds and returns where each test stands, with the results of those finished.",
        "While its status is \"running\", call it again with the same plan_id to queue the tests still waiting and read the new results.",
      ].join(" "),
      inputSchema: jsonSchema(LaunchArgs),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "get_backtest",
      title: "Get a backtest",
      description: "Reads one backtest of the user's account: its progress while it runs (job_id), or its results once done (job_id or backtest_id). It launches nothing.",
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
      return { status: job.status, job_id: job.id, progressPercent: job.progress, testsAhead: job.ahead };
    }
    id = job.resultId;
  }
  const b = await getBacktest(ctx.user.id, id);
  return b ? resultOf(b) : null;
}

/** The backtests the account can still run this month, recharge credits included. */
async function accountOf(user: SessionUser) {
  const u = await usageOf(user);
  return { plan: u.plan, backtestsLeft: Math.max(0, u.plan.backtestsPerMonth - u.backtests) + u.credits.backtest, activeJobs: u.activeJobs };
}

async function startTool(args: unknown, ctx: Context): Promise<ToolResult> {
  StartArgs.parse(args);
  return done(guide(await accountOf(ctx.user), ctx.lang));
}

/** Checks the tests and writes their plan. Nothing is queued here: the user reads the summary first. */
async function prepareBacktests(args: unknown, ctx: Context): Promise<ToolResult> {
  const a = PrepareArgs.parse(args);
  const lang = ctx.lang;
  const account = await accountOf(ctx.user);
  const base = defaultConfig();
  const tests: { strategy: Strategy; config: BacktestConfig; summary: Record<string, unknown> }[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const s of a.strategies) {
    const symbols = a.markets?.length ? a.markets : [s.symbol];
    for (const symbol of new Set(symbols.map((m) => m.toUpperCase().replace(/[^A-Z0-9]/g, "")))) {
      const strategy: Strategy = { ...s, symbol };
      const config: BacktestConfig = {
        startDate: a.startDate ?? base.startDate,
        endDate: a.endDate ?? base.endDate,
        initialCapital: a.initialCapital ?? base.initialCapital,
        ...marketCosts(symbol),
        ...a.costs,
      };
      // The same strategy on the same market twice would spend two backtests for one result.
      const key = JSON.stringify(strategy);
      if (seen.has(key)) continue;
      seen.add(key);
      try {
        const checked = validateBacktest(strategy, config);
        checkPlanLimits(account.plan, checked.strategy, checked.start);
        const warnings = checked.problems.map((p) => translateText(lang, p));
        tests.push({ strategy, config, summary: { ...describeTest(checked.strategy, config, lang), ...(warnings.length > 0 && { warnings }) } });
      } catch (e) {
        if (!(e instanceof UserError)) throw e;
        problems.push(`${s.name || "strategy"} (${symbol || "no symbol"}): ${e.in(lang)}`);
      }
    }
  }
  if (problems.length) return refused("Nothing was prepared. Fix this, then call prepare_backtests again:\n- " + problems.join("\n- "));
  if (tests.length > account.plan.mcpBatch) {
    return refused(`Nothing was prepared: this makes ${tests.length} backtests and the ${account.plan.label} plan launches ${account.plan.mcpBatch} at most in one go. Prepare fewer strategies or markets, or split them in several plans.`);
  }
  if (tests.length > account.backtestsLeft) {
    return refused(
      `Nothing was prepared: this makes ${tests.length} backtests and the account has ${account.backtestsLeft} left this month (${account.plan.label} plan). Prepare fewer, or tell the user they can recharge or change plan: ${SITE_URL}/tarifs`,
    );
  }
  const plan = await createPlan(
    ctx.user.id,
    tests.map(({ strategy, config }) => ({ strategy, config })),
    lang,
  );
  return done({
    plan_id: plan.id,
    status: "waiting_for_the_user_to_confirm",
    nothing_is_running: true,
    backtests: tests.length,
    quota: { this_plan_uses: tests.length, left_this_month: account.backtestsLeft, left_after_this_plan: account.backtestsLeft - tests.length },
    tests: tests.map((t, i) => ({ n: i + 1, ...t.summary })),
    ask_the_user: translate(lang, CONFIRM_PROMPT),
    next: `Show the user this summary in ${LANGUAGE_NAMES[lang]}: what is tested, on which markets, the rules, stop, target, size, period and costs, and how many of their backtests it uses. Then ask ask_the_user. Call launch_backtests with this plan_id only after a clear yes. If they change anything, call prepare_backtests again.`,
    expires_in_hours: PLAN_HOURS,
  });
}

/** Reads the jobs of the plan's tests still open: a finished one keeps its results in the plan, a failed one its error. */
async function refreshTests(plan: McpPlan, ctx: Context, live: Map<number, Record<string, unknown>>) {
  let changed = false;
  for (const [i, t] of plan.tests.entries()) {
    if (!t.jobId || t.result || t.error) continue;
    const state = await lookUp(ctx, t.jobId);
    if (!state) {
      t.error = "This test is no longer in the account.";
    } else if (state.status === "done") {
      t.result = state;
    } else if (state.status === "failed") {
      t.error = String(state.error);
    } else {
      live.set(i, state);
      continue;
    }
    live.delete(i);
    changed = true;
  }
  if (changed) await savePlanTests(plan.id, plan.tests);
}

/**
 * Queues the plan's waiting tests, as many as the account has free places. Returns the refusal that stops the
 * rest for now (month's quota spent, too many launches in a minute), or null.
 */
async function queueWaiting(plan: McpPlan, ctx: Context): Promise<string | null> {
  const waiting = plan.tests.filter((t) => !t.jobId && !t.error);
  if (waiting.length === 0) return null;
  const u = await usageOf(ctx.user);
  let free = u.plan.concurrentJobs - u.activeJobs;
  for (const t of waiting) {
    if (free <= 0) break;
    try {
      await limitPerMinute(ctx.user.id, "mcp-run", 60, "Trop de backtests lancés d'affilée : attends une minute.");
      t.jobId = await queueBacktest(ctx.user, t.strategy, t.config, null, plan.lang);
      free--;
    } catch (e) {
      if (e instanceof QuotaError) {
        // A test started from the site took the free place meanwhile: not a refusal, the next look queues this one.
        const now = await usageOf(ctx.user);
        return now.activeJobs >= now.plan.concurrentJobs ? null : e.in(plan.lang);
      }
      if (!(e instanceof UserError)) throw e;
      t.error = e.in(plan.lang);
    }
    // Written after each test: a call cut short must not queue it a second time.
    await savePlanTests(plan.id, plan.tests);
  }
  return null;
}

function planReport(plan: McpPlan, live: Map<number, Record<string, unknown>>, blocked: string | null) {
  const tests: Record<string, unknown>[] = plan.tests.map((t, i) => {
    const head = { n: i + 1, name: t.strategy.name, market: t.strategy.symbol, timeframe: t.strategy.interval };
    // The test's own name and market last: a report without a name must not blank them.
    if (t.result) return { ...t.result, ...head };
    if (t.error) return { ...head, status: "failed", error: t.error };
    if (!t.jobId) return { ...head, status: "waiting" };
    return { ...head, ...(live.get(i) ?? { status: "queued", job_id: t.jobId }) };
  });
  const count = (status: string) => tests.filter((t) => t.status === status).length;
  const finished = count("done") + count("failed");
  const waiting = count("waiting");
  const over = finished === tests.length;
  return {
    plan_id: plan.id,
    status: over ? "done" : blocked ? "blocked" : "running",
    progress: { total: tests.length, done: count("done"), failed: count("failed"), running: tests.length - finished - waiting, waiting },
    ...(blocked && !over && { blocked }),
    tests,
    next: over
      ? "All the tests are finished. Compare them in one table (return, max drawdown, trades, costs, report link), say which hold up and which don't, and remind the user it is a simulation on past data."
      : blocked
        ? "The tests still waiting can't be queued for now: tell the user why (blocked). Call launch_backtests again with the same plan_id once it is settled."
        : "Tell the user where things stand, then call launch_backtests again with the same plan_id in a few seconds: it queues the tests still waiting and returns the new results.",
  };
}

const STEP_MS = 1_500;
const WAIT_MS = 20_000;

/** Queues the tests of a confirmed plan as places free up, for about 20 seconds; the AI calls again until all are done. */
async function launchBacktests(args: unknown, ctx: Context): Promise<ToolResult> {
  const { plan_id } = LaunchArgs.parse(args);
  const plan = await claimPlan(ctx.user.id, plan_id);
  if (!plan) {
    return refused(
      (await getPlan(ctx.user.id, plan_id))
        ? "Another call is launching this plan right now: call launch_backtests again in a few seconds."
        : "No plan with this id on this account (a plan is kept 24 hours): call prepare_backtests, show its summary to the user, then launch.",
    );
  }
  try {
    const sleep = ctx.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    const live = new Map<number, Record<string, unknown>>();
    let blocked: string | null = null;
    for (let waited = 0; ; waited += STEP_MS) {
      await refreshTests(plan, ctx, live);
      blocked ??= await queueWaiting(plan, ctx);
      const open = plan.tests.filter((t) => !t.result && !t.error);
      // Over; or nothing left to wait for; or the 20 seconds are spent: the AI calls again for the rest.
      if (open.length === 0 || (blocked && !open.some((t) => t.jobId)) || waited >= WAIT_MS) break;
      await sleep(STEP_MS);
    }
    return done(planReport(plan, live, blocked));
  } finally {
    await releasePlan(plan.id);
  }
}

async function getBacktestTool(args: unknown, ctx: Context): Promise<ToolResult> {
  const { id } = GetArgs.parse(args);
  const state = await lookUp(ctx, id);
  if (!state) return refused("No backtest or job with this id on this account.");
  if (state.status === "failed") return refused(String(state.error));
  return done(state.status === "done" ? state : { ...state, hint: "Still running: call get_backtest again with this job_id in a few seconds." });
}

const HANDLERS: Record<string, (args: unknown, ctx: Context) => Promise<ToolResult>> = {
  start: startTool,
  prepare_backtests: prepareBacktests,
  launch_backtests: launchBacktests,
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

/**
 * A ready-made first message, for the apps that list a connector's prompts (a menu, a slash command): one click
 * starts the guided path, without knowing what to type.
 */
const PROMPT = {
  name: "tester-ma-strategie",
  title: "Tester ma stratégie",
  description: "Backtest Lab te guide : quelques questions, ta stratégie, puis les tests une fois que tu as dit oui.",
  text: "Je veux tester une stratégie de trading avec Backtest Lab.",
};

async function dispatch(method: string, params: Record<string, unknown>, ctx: Context): Promise<unknown> {
  switch (method) {
    case "initialize": {
      const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      return {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: instructionsFor(ctx.lang),
      };
    }
    case "ping":
      return {};
    case "tools/list":
      return { tools: tools() };
    case "tools/call":
      if (typeof params.name !== "string") throw new RpcError(-32602, "params.name is required.");
      return callTool(params.name, params.arguments ?? {}, ctx);
    case "prompts/list":
      return { prompts: [{ name: PROMPT.name, title: translate(ctx.lang, PROMPT.title), description: translate(ctx.lang, PROMPT.description), arguments: [] }] };
    case "prompts/get":
      if (params.name !== PROMPT.name) throw new RpcError(-32602, `Unknown prompt: ${String(params.name)}`);
      return { description: translate(ctx.lang, PROMPT.description), messages: [{ role: "user", content: { type: "text", text: translate(ctx.lang, PROMPT.text) } }] };
    default:
      throw new RpcError(-32601, `Method not found: ${method}`);
  }
}
