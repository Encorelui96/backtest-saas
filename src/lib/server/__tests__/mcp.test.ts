import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultStrategy } from "../../strategy/schema";

vi.mock("server-only", () => ({}));
vi.mock("../queue-backtest", () => ({ queueBacktest: vi.fn(async () => "job1") }));
vi.mock("../jobs", () => ({ getJob: vi.fn(async () => null) }));
vi.mock("../backtests", () => {
  class UserError extends Error {
    in() {
      return this.message;
    }
  }
  return { getBacktest: vi.fn(async () => null), UserError };
});
vi.mock("../quotas", () => ({ planOf: vi.fn(async () => ({ mcp: true, label: "Trader" })) }));
vi.mock("../rate-limit", () => ({ limitPerMinute: vi.fn(async () => undefined) }));

const { handleMessage, marketCosts, tools } = await import("../mcp");
const { queueBacktest } = await import("../queue-backtest");
const { getJob } = await import("../jobs");
const { getBacktest } = await import("../backtests");
const { planOf } = await import("../quotas");

const ctx = { user: { id: "u1", email: "a@example.fr", name: "A", emailVerified: true }, lang: "fr" as const, sleep: async () => undefined };
const rpc = (method: string, params: Record<string, unknown> = {}) => handleMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const notify = (method: string) => handleMessage({ jsonrpc: "2.0", method }, ctx);

const strategy = { ...defaultStrategy(), entryLong: [{ conditions: [{ left: { indicator: "rsi", period: 14, period2: null, period3: null, multiplier: null, source: null, value: null, offset: 0, timeframe: null, window: null }, op: "crosses_above", right: { indicator: "number", period: null, period2: null, period3: null, multiplier: null, source: null, value: 30, offset: 0, timeframe: null, window: null } }] }] };

const stored = {
  id: "bt1",
  name: "RSI",
  strategyId: null,
  strategy,
  config: { startDate: "2025-01-01", endDate: "2025-12-31", initialCapital: 10000, feePercent: 0.1, spreadPercent: 0.01, slippagePercent: 0.01, fundingPercentPer8h: 0 },
  summary: {},
  report: {
    metrics: { totalReturnPercent: 12.3456, buyAndHoldPercent: 5, cagrPercent: 12.3, maxDrawdownPercent: -8.1, trades: 42, winRate: 45.67, profitFactor: 1.3, expectancyR: 0.2, sharpe: 1.1, tradesPerMonth: 3.5, bestTradePercent: 9, worstTradePercent: -4, longestLosingStreak: 5, totalCosts: 123.456 },
    warnings: [],
  },
  createdAt: 0,
};

afterEach(() => {
  vi.clearAllMocks();
  vi.mocked(getJob).mockReset().mockResolvedValue(null);
  vi.mocked(getBacktest).mockReset().mockResolvedValue(null);
});

describe("MCP: the protocol", () => {
  it("answers initialize with the version the client asked, when known", async () => {
    const r = (await rpc("initialize", { protocolVersion: "2025-06-18" })) as { result: { protocolVersion: string; capabilities: object; serverInfo: { name: string } } };
    expect(r.result.protocolVersion).toBe("2025-06-18");
    expect(r.result.capabilities).toEqual({ tools: { listChanged: false } });
    expect(r.result.serverInfo.name).toBe("backtestlab");
    expect(((await rpc("initialize", { protocolVersion: "1999-01-01" })) as { result: { protocolVersion: string } }).result.protocolVersion).toBe("2025-11-25");
  });

  it("stays silent on notifications and answers unknown methods with an error", async () => {
    expect(await notify("notifications/initialized")).toBeNull();
    expect(await rpc("resources/read")).toMatchObject({ error: { code: -32601 } });
    expect(await handleMessage("nope", ctx)).toMatchObject({ error: { code: -32600 } });
  });

  it("lists the two tools, each with an object input schema", async () => {
    const list = tools();
    expect(list.map((t) => t.name)).toEqual(["run_backtest", "get_backtest"]);
    for (const t of list) expect(t.inputSchema.type).toBe("object");
    expect((list[0].inputSchema as { required: string[] }).required).toContain("strategy");
  });
});

describe("MCP: the tools", () => {
  it("refuses an account below Trader, with the link to the offers", async () => {
    vi.mocked(planOf).mockResolvedValueOnce({ mcp: false, label: "Découverte" } as never);
    const r = (await rpc("tools/call", { name: "get_backtest", arguments: { id: "bt1" } })) as { result: { isError: boolean; content: { text: string }[] } };
    expect(r.result.isError).toBe(true);
    expect(r.result.content[0].text).toMatch(/tarifs/);
  });

  it("queues a test with the market's real costs, and returns its results once done", async () => {
    vi.mocked(getJob).mockResolvedValue({ id: "job1", kind: "backtest", status: "done", resultId: "bt1", progress: 100, ahead: 0 } as never);
    vi.mocked(getBacktest).mockResolvedValue(stored as never);
    const r = (await rpc("tools/call", { name: "run_backtest", arguments: { strategy } })) as { result: { structuredContent: { status: string; results: { totalReturnPercent: number; winRatePercent: number }; report_url: string } } };
    const [, , config] = vi.mocked(queueBacktest).mock.calls[0];
    expect(config).toMatchObject(marketCosts("BTCUSDT"));
    expect(r.result.structuredContent.status).toBe("done");
    expect(r.result.structuredContent.results.totalReturnPercent).toBe(12.35);
    expect(r.result.structuredContent.results.winRatePercent).toBe(45.7);
    expect(r.result.structuredContent.report_url).toMatch(/\/backtests\/bt1$/);
  });

  it("gives the job_id of a test still running", async () => {
    vi.mocked(getJob).mockResolvedValue({ id: "job1", kind: "backtest", status: "running", resultId: null, progress: 40, ahead: 0 } as never);
    const r = (await rpc("tools/call", { name: "run_backtest", arguments: { strategy } })) as { result: { structuredContent: { status: string; job_id: string } } };
    expect(r.result.structuredContent).toMatchObject({ status: "running", job_id: "job1" });
  });

  it("turns a bad strategy into a tool error the AI can fix", async () => {
    const r = (await rpc("tools/call", { name: "run_backtest", arguments: { strategy: { symbol: "BTCUSDT" } } })) as { result: { isError: boolean; content: { text: string }[] } };
    expect(r.result.isError).toBe(true);
    expect(r.result.content[0].text).toMatch(/^Invalid arguments/);
    expect(queueBacktest).not.toHaveBeenCalled();
  });

  it("reads only the account's own tests", async () => {
    const r = (await rpc("tools/call", { name: "get_backtest", arguments: { id: "someone-else" } })) as { result: { isError: boolean } };
    expect(r.result.isError).toBe(true);
    expect(vi.mocked(getBacktest).mock.calls[0]).toEqual(["u1", "someone-else"]);
  });

  it("answers an unknown tool with a protocol error", async () => {
    expect(await rpc("tools/call", { name: "delete_everything" })).toMatchObject({ error: { code: -32602 } });
  });
});
