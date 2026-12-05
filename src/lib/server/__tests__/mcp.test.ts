import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultStrategy } from "../../strategy/schema";

/** What the mocks below read: the tests set it, the server under test changes it like the real account would. */
const state = vi.hoisted(() => ({ active: 0, used: 10, plans: new Map<string, { id: string; userId: string; tests: unknown[]; lang: string; busy: boolean }>(), nextJob: 0 }));

vi.mock("server-only", () => ({}));
vi.mock("../queue-backtest", () => ({
  queueBacktest: vi.fn(async () => {
    state.active++;
    return `job${++state.nextJob}`;
  }),
}));
vi.mock("../jobs", () => ({ getJob: vi.fn(async () => null) }));
vi.mock("../backtests", () => ({
  getBacktest: vi.fn(async () => null),
  validateBacktest: vi.fn((strategy: unknown, config: { startDate: string }) => ({ strategy, problems: [], start: Date.parse(config.startDate), end: 0 })),
}));
vi.mock("../quotas", async () => {
  const { PLANS } = await import("../../plans");
  const { UserError } = await import("../errors");
  class QuotaError extends UserError {}
  return {
    QuotaError,
    planOf: vi.fn(async () => PLANS.trader),
    usageOf: vi.fn(async () => ({ plan: PLANS.trader, backtests: state.used, ai: 0, activeJobs: state.active, resetsAt: "", credits: { ai: 0, backtest: 0, capture: 0 } })),
    checkPlanLimits: vi.fn(),
  };
});
vi.mock("../rate-limit", () => ({ limitPerMinute: vi.fn(async () => undefined) }));
vi.mock("../db", () => ({ query: vi.fn(async () => []), queryOne: vi.fn(async () => null) }));
vi.mock("../batch-notice", () => ({ notifyBatchOver: vi.fn(async () => undefined) }));
vi.mock("../mcp-plans", () => ({
  PLAN_HOURS: 24,
  createPlan: vi.fn(async (userId: string, tests: { strategy: unknown; config: unknown }[], lang: string) => {
    const plan = { id: `plan${state.plans.size + 1}`, userId, lang, busy: false, tests: tests.map((t) => ({ ...t, jobId: null, error: null, result: null })) };
    state.plans.set(plan.id, plan);
    return plan;
  }),
  getPlan: vi.fn(async (userId: string, id: string) => {
    const plan = state.plans.get(id);
    return plan && plan.userId === userId ? plan : null;
  }),
  claimPlan: vi.fn(async (userId: string, id: string) => {
    const plan = state.plans.get(id);
    if (!plan || plan.userId !== userId || plan.busy) return null;
    plan.busy = true;
    return plan;
  }),
  savePlanTests: vi.fn(async () => undefined),
  // The batch ends once: the first call that sees every test over.
  finishBatch: vi.fn(async (id: string) => {
    const plan = state.plans.get(id) as { finished?: boolean } | undefined;
    if (!plan || plan.finished) return false;
    plan.finished = true;
    return true;
  }),
  claimBatch: vi.fn(async () => null),
  openBatches: vi.fn(async () => []),
  releasePlan: vi.fn(async (id: string) => {
    const plan = state.plans.get(id);
    if (plan) plan.busy = false;
  }),
}));

const { handleMessage, marketCosts, tools } = await import("../mcp");
const { queueBacktest } = await import("../queue-backtest");
const { getJob } = await import("../jobs");
const { getBacktest } = await import("../backtests");
const { planOf, checkPlanLimits, QuotaError } = await import("../quotas");
const { createPlan, releasePlan, finishBatch } = await import("../mcp-plans");
const { notifyBatchOver } = await import("../batch-notice");
const { PLANS } = await import("../../plans");

const ctx = { user: { id: "u1", email: "a@example.fr", name: "A", emailVerified: true }, lang: "fr" as "fr" | "en", sleep: async () => undefined };
const rpc = (method: string, params: Record<string, unknown> = {}, lang: "fr" | "en" = "fr") => handleMessage({ jsonrpc: "2.0", id: 1, method, params }, { ...ctx, lang });
const notify = (method: string) => handleMessage({ jsonrpc: "2.0", method }, ctx);

type Called = { result: { isError?: boolean; content: { text: string }[]; structuredContent: Record<string, unknown> } };
const call = async (name: string, args: Record<string, unknown> = {}, lang: "fr" | "en" = "fr") => ((await rpc("tools/call", { name, arguments: args }, lang)) as Called).result;

const strategy = { ...defaultStrategy(), name: "RSI", entryLong: [{ conditions: [{ left: { indicator: "rsi", period: 14, period2: null, period3: null, multiplier: null, source: null, value: null, offset: 0, timeframe: null, window: null }, op: "crosses_above", right: { indicator: "number", period: null, period2: null, period3: null, multiplier: null, source: null, value: 30, offset: 0, timeframe: null, window: null } }] }] };

const stored = (id: string) => ({
  id,
  name: null,
  strategyId: null,
  strategy,
  config: { startDate: "2025-01-01", endDate: "2025-12-31", initialCapital: 10000, feePercent: 0.1, spreadPercent: 0.01, slippagePercent: 0.01, fundingPercentPer8h: 0 },
  summary: {},
  report: {
    metrics: { totalReturnPercent: 12.3456, buyAndHoldPercent: 5, cagrPercent: 12.3, maxDrawdownPercent: -8.1, trades: 42, winRate: 45.67, profitFactor: 1.3, expectancyR: 0.2, sharpe: 1.1, tradesPerMonth: 3.5, bestTradePercent: 9, worstTradePercent: -4, longestLosingStreak: 5, totalCosts: 123.456 },
    warnings: [],
  },
  createdAt: 0,
});

/** Every queued job is over, its report under the same number: job2 → bt2. */
function jobsDone() {
  vi.mocked(getJob).mockImplementation(async (_user, id) => ({ id, kind: "backtest", status: "done", resultId: id.replace("job", "bt"), progress: 100, ahead: 0 }) as never);
  vi.mocked(getBacktest).mockImplementation(async (_user, id) => stored(id) as never);
}
const jobsRunning = () => vi.mocked(getJob).mockImplementation(async (_user, id) => ({ id, kind: "backtest", status: "running", resultId: null, progress: 40, ahead: 0 }) as never);

afterEach(() => {
  vi.clearAllMocks();
  vi.mocked(getJob).mockReset().mockResolvedValue(null);
  vi.mocked(getBacktest).mockReset().mockResolvedValue(null);
  vi.mocked(checkPlanLimits).mockReset();
  Object.assign(state, { active: 0, used: 10, nextJob: 0 });
  state.plans.clear();
});

describe("MCP: the protocol", () => {
  it("answers initialize with the version the client asked, when known, and tells the AI to start with `start`", async () => {
    const r = (await rpc("initialize", { protocolVersion: "2025-06-18" })) as { result: { protocolVersion: string; capabilities: object; serverInfo: { name: string }; instructions: string } };
    expect(r.result.protocolVersion).toBe("2025-06-18");
    expect(r.result.capabilities).toEqual({ tools: { listChanged: false }, prompts: { listChanged: false } });
    expect(r.result.serverInfo.name).toBe("backtestlab");
    expect(r.result.instructions).toMatch(/call the `start` tool first/);
    expect(r.result.instructions).toMatch(/only after a clear yes/);
    expect(r.result.instructions).toMatch(/two cards of three/);
    // One language for the whole conversation: the connection's.
    expect(r.result.instructions).toMatch(/Speak French only with this user/);
    const en = (await rpc("initialize", { protocolVersion: "2025-06-18" }, "en")) as { result: { instructions: string } };
    expect(en.result.instructions).toMatch(/Speak English only with this user/);
    expect(((await rpc("initialize", { protocolVersion: "1999-01-01" })) as { result: { protocolVersion: string } }).result.protocolVersion).toBe("2025-11-25");
  });

  it("stays silent on notifications and answers unknown methods with an error", async () => {
    expect(await notify("notifications/initialized")).toBeNull();
    expect(await rpc("resources/read")).toMatchObject({ error: { code: -32601 } });
    expect(await handleMessage("nope", ctx)).toMatchObject({ error: { code: -32600 } });
  });

  it("lists the four tools, none of which launches without a prepared plan", async () => {
    const list = tools();
    expect(list.map((t) => t.name)).toEqual(["start", "prepare_backtests", "launch_backtests", "get_backtest"]);
    for (const t of list) expect(t.inputSchema.type).toBe("object");
    expect((list[1].inputSchema as { required: string[] }).required).toContain("strategies");
    expect((list[2].inputSchema as { required: string[] }).required).toEqual(expect.arrayContaining(["plan_id", "user_confirmed"]));
    expect(list.find((t) => t.name === "launch_backtests")!.annotations.readOnlyHint).toBe(false);
  });

  it("offers a ready-made first message", async () => {
    const list = (await rpc("prompts/list")) as { result: { prompts: { name: string; title: string }[] } };
    expect(list.result.prompts).toHaveLength(1);
    const got = (await rpc("prompts/get", { name: list.result.prompts[0].name })) as { result: { messages: { role: string; content: { type: string; text: string } }[] } };
    expect(got.result.messages[0]).toMatchObject({ role: "user", content: { type: "text" } });
    expect(got.result.messages[0].content.text).toMatch(/Backtest Lab/);
    expect(await rpc("prompts/get", { name: "autre" })).toMatchObject({ error: { code: -32602 } });
  });
});

describe("MCP: the guided start", () => {
  it("refuses an account below Trader, with the link to the offers", async () => {
    vi.mocked(planOf).mockResolvedValueOnce(PLANS.free);
    const r = await call("start");
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/tarifs/);
  });

  it("gives the welcome line, six questions at most and what the account has left, and launches nothing", async () => {
    const r = await call("start");
    type Q = { id: string; multiple: boolean; options: string[] };
    const g = r.structuredContent as { say_first: string; question_cards: { card: number; questions: Q[] }[]; account: Record<string, unknown>; steps: string[] };
    expect(g.say_first).toMatch(/Rien ne se lance sans ton accord/);
    // Six questions, in two cards of three (the Claude app shows three clickable questions at once).
    expect(g.question_cards.map((c) => c.questions.map((q) => q.id))).toEqual([
      ["markets", "indicators", "style"],
      ["period", "direction", "tests"],
    ]);
    const questions = g.question_cards.flatMap((c) => c.questions);
    expect(questions.find((q) => q.id === "markets")!.multiple).toBe(true);
    // Trader: 150 a month, 10 used; 20 tests at most in one launch, so no range above 20.
    expect(g.account).toMatchObject({ backtests_left_this_month: 140, most_tests_in_one_launch: 20 });
    expect(questions.find((q) => q.id === "tests")!.options).toEqual(["1 à 5", "5 à 10", "10 à 20"]);
    expect(g.steps.join(" ")).toMatch(/launch_backtests only after a clear yes/);
    expect(queueBacktest).not.toHaveBeenCalled();
    expect(createPlan).not.toHaveBeenCalled();
  });

  it("speaks the connection's language, whatever language the AI asks for", async () => {
    // Connected from France: all in French, even if the AI asks for English (it did, on 2026-12-05).
    const fr = (await call("start", { language: "en" })).structuredContent as { say_first: string; language: string; question_cards: { questions: { question: string }[] }[] };
    expect(fr.say_first).toMatch(/^Backtest Lab est connecté/);
    expect(fr.language).toBe("French");
    expect(fr.question_cards[0].questions[0].question).toBe("Sur quels marchés veux-tu tester ta stratégie ?");
    // Connected from elsewhere: all in English.
    const en = (await call("start", {}, "en")).structuredContent as { say_first: string; language: string; question_cards: { questions: { question: string }[] }[] };
    expect(en.say_first).toMatch(/^Backtest Lab is connected/);
    expect(en.language).toBe("English");
    expect(en.question_cards[0].questions[0].question).not.toBe("Sur quels marchés veux-tu tester ta stratégie ?");
  });
});

describe("MCP: prepare, then launch", () => {
  it("prepares a strategy on each market with that market's costs, and queues nothing", async () => {
    const r = await call("prepare_backtests", { strategies: [strategy], markets: ["btcusdt", "NAS100", "BTCUSDT"] });
    const p = r.structuredContent as { plan_id: string; nothing_is_running: boolean; backtests: number; quota: Record<string, number>; tests: { n: number; market: string; rules: { buys_when: string } }[]; ask_the_user: string };
    expect(p.nothing_is_running).toBe(true);
    // The same market asked twice is one test.
    expect(p.backtests).toBe(2);
    expect(p.quota).toEqual({ this_plan_uses: 2, left_this_month: 140, left_after_this_plan: 138 });
    expect(p.tests.map((t) => t.market)).toEqual(["BTCUSDT", expect.stringMatching(/^NAS100 /)]);
    expect(p.tests[0].rules.buys_when).toBe("RSI(14) croise au-dessus de 30");
    expect(p.ask_the_user).toMatch(/C'est bien ça/);
    const [, tests] = vi.mocked(createPlan).mock.calls[0];
    expect(tests[0].config).toMatchObject(marketCosts("BTCUSDT"));
    expect(tests[1].config).toMatchObject(marketCosts("NAS100"));
    expect(queueBacktest).not.toHaveBeenCalled();
  });

  it("prepares nothing beyond what the plan launches in one go, or beyond the month's quota", async () => {
    const variants = [1, 2, 3].map((n) => ({ ...strategy, name: `V${n}` }));
    const tooMany = await call("prepare_backtests", { strategies: variants, markets: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "ADAUSDT", "EURUSD"] });
    expect(tooMany.isError).toBe(true);
    expect(tooMany.content[0].text).toMatch(/21 backtests .* 20 at most/);
    state.used = 149;
    const noQuota = await call("prepare_backtests", { strategies: [strategy], markets: ["BTCUSDT", "ETHUSDT"] });
    expect(noQuota.isError).toBe(true);
    expect(noQuota.content[0].text).toMatch(/has 1 left this month/);
    expect(createPlan).not.toHaveBeenCalled();
  });

  it("turns a bad strategy, or one the plan can't test, into an error the AI can fix", async () => {
    const bad = await call("prepare_backtests", { strategies: [{ symbol: "BTCUSDT" }] });
    expect(bad.isError).toBe(true);
    expect(bad.content[0].text).toMatch(/^Invalid arguments/);
    vi.mocked(checkPlanLimits).mockImplementationOnce(() => {
      throw new QuotaError("L'indicateur {0:t} est réservé aux offres Avancé et Pro.", ["Fair Value Gap (nouveau)"]);
    });
    const locked = await call("prepare_backtests", { strategies: [strategy] });
    expect(locked.isError).toBe(true);
    expect(locked.content[0].text).toMatch(/^Nothing was prepared[\s\S]*RSI \(BTCUSDT\): L'indicateur/);
    expect(createPlan).not.toHaveBeenCalled();
  });

  it("launches nothing without the user's yes or without a prepared plan", async () => {
    const { plan_id } = (await call("prepare_backtests", { strategies: [strategy] })).structuredContent as { plan_id: string };
    for (const args of [{ plan_id }, { plan_id, user_confirmed: false }]) {
      const r = await call("launch_backtests", args);
      expect(r.isError).toBe(true);
      expect(r.content[0].text).toMatch(/^Invalid arguments: user_confirmed/);
    }
    const unknown = await call("launch_backtests", { plan_id: "nope", user_confirmed: true });
    expect(unknown.isError).toBe(true);
    expect(unknown.content[0].text).toMatch(/prepare_backtests/);
    expect(queueBacktest).not.toHaveBeenCalled();
  });

  it("queues as many tests as the plan runs at once, then the rest on the next calls, until all are done", async () => {
    const { plan_id } = (await call("prepare_backtests", { strategies: [strategy], markets: ["BTCUSDT", "ETHUSDT", "XAUUSD"] })).structuredContent as { plan_id: string };
    jobsRunning();
    const first = (await call("launch_backtests", { plan_id, user_confirmed: true })).structuredContent as { status: string; progress: Record<string, number>; tests: { status: string }[] };
    // Trader runs two tests at the same time: the third waits.
    expect(queueBacktest).toHaveBeenCalledTimes(2);
    expect(first.status).toBe("running");
    expect(first.progress).toEqual({ total: 3, done: 0, failed: 0, not_launched: 0, running: 2, waiting: 1 });
    expect(first.tests.map((t) => t.status)).toEqual(["running", "running", "waiting"]);
    expect(releasePlan).toHaveBeenCalledWith(plan_id);
    // Not over yet: no e-mail.
    expect(notifyBatchOver).not.toHaveBeenCalled();

    state.active = 0;
    jobsDone();
    const second = (await call("launch_backtests", { plan_id, user_confirmed: true })).structuredContent as { status: string; progress: Record<string, number>; tests: { name: string; market: string; results: { totalReturnPercent: number }; report_url: string }[] };
    expect(queueBacktest).toHaveBeenCalledTimes(3);
    expect(second.status).toBe("done");
    expect(second.progress).toMatchObject({ done: 3, waiting: 0 });
    expect(second.tests.map((t) => t.market)).toEqual(["BTCUSDT", "ETHUSDT", "XAUUSD"]);
    expect(second.tests[2]).toMatchObject({ name: "RSI", results: { totalReturnPercent: 12.35, winRatePercent: 45.7 } });
    expect(second.tests[2].report_url).toMatch(/\/backtests\/bt3$/);

    // Over: its one e-mail leaves, and the AI gets the batch's page.
    expect(notifyBatchOver).toHaveBeenCalledTimes(1);
    expect((second as unknown as { batch_page: string }).batch_page).toMatch(new RegExp(`/lots/${plan_id}$`));

    // Launching a finished plan again queues nothing more, and sends no second e-mail.
    await call("launch_backtests", { plan_id, user_confirmed: true });
    expect(queueBacktest).toHaveBeenCalledTimes(3);
    expect(notifyBatchOver).toHaveBeenCalledTimes(1);
    expect(finishBatch).toHaveBeenCalled();
  });

  it("ends the batch at once when the rest can't start (month's quota spent), and says why", async () => {
    const { plan_id } = (await call("prepare_backtests", { strategies: [strategy] })).structuredContent as { plan_id: string };
    vi.mocked(queueBacktest).mockRejectedValueOnce(new QuotaError("Tu as utilisé tes {0} backtests du mois.", [150]));
    const r = (await call("launch_backtests", { plan_id, user_confirmed: true })).structuredContent as {
      status: string;
      not_launched_because: string;
      progress: Record<string, number>;
      tests: { status: string; error: string }[];
    };
    expect(r.status).toBe("done");
    expect(r.not_launched_because).toBe("Tu as utilisé tes 150 backtests du mois.");
    expect(r.progress).toMatchObject({ not_launched: 1, failed: 0, waiting: 0, running: 0 });
    expect(r.tests[0].error).toBe("Non lancé : Tu as utilisé tes 150 backtests du mois.");
    // The batch is over: its e-mail says what didn't run.
    expect(notifyBatchOver).toHaveBeenCalledTimes(1);
  });

  it("keeps a test another call is launching for that call", async () => {
    const { plan_id } = (await call("prepare_backtests", { strategies: [strategy] })).structuredContent as { plan_id: string };
    state.plans.get(plan_id)!.busy = true;
    const r = await call("launch_backtests", { plan_id, user_confirmed: true });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/again in a few seconds/);
    expect(queueBacktest).not.toHaveBeenCalled();
  });
});

describe("MCP: reading a test", () => {
  it("returns the results of a finished test, and the progress of one still running", async () => {
    jobsDone();
    const done = (await call("get_backtest", { id: "job7" })).structuredContent as { status: string; report_url: string };
    expect(done.status).toBe("done");
    expect(done.report_url).toMatch(/\/backtests\/bt7$/);
    jobsRunning();
    expect((await call("get_backtest", { id: "job7" })).structuredContent).toMatchObject({ status: "running", job_id: "job7", progressPercent: 40 });
  });

  it("reads only the account's own tests", async () => {
    const r = await call("get_backtest", { id: "someone-else" });
    expect(r.isError).toBe(true);
    expect(vi.mocked(getBacktest).mock.calls[0]).toEqual(["u1", "someone-else"]);
  });

  it("answers an unknown tool with a protocol error", async () => {
    expect(await rpc("tools/call", { name: "run_backtest" })).toMatchObject({ error: { code: -32602 } });
  });
});
