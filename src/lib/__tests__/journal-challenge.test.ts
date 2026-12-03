import { describe, expect, it } from "vitest";
import { DEFAULT_CHALLENGE, challengeLimitReached, challengePresets, challengeState, tradingDay, type ChallengeRules, type ChallengeTrade } from "../journal-challenge";

// Times in UTC; the reset is at midnight in Prague (UTC+1 in November).
const at = (day: number, hour: number) => Date.UTC(2026, 10, day, hour - 1);
const rules: ChallengeRules = { ...DEFAULT_CHALLENGE, targetPct: 10, dailyLossPct: 5, totalLossPct: 10, minDays: 4 };
const closed = (day: number, hour: number, amount: number): ChallengeTrade => ({ openedAt: at(day, hour) - 3_600_000, closedAt: at(day, hour), amount });

describe("tradingDay", () => {
  it("reads the day in the reset's time zone, the reset hour taken as midnight", () => {
    expect(tradingDay(Date.UTC(2026, 10, 2, 23, 30), { resetZone: "Europe/Prague", resetTime: "00:00" })).toBe("2026-11-03");
    expect(tradingDay(Date.UTC(2026, 10, 3, 21, 30), { resetZone: "America/New_York", resetTime: "17:00" })).toBe("2026-11-03");
    expect(tradingDay(Date.UTC(2026, 10, 3, 22, 30), { resetZone: "America/New_York", resetTime: "17:00" })).toBe("2026-11-04");
  });
});

describe("challengeState", () => {
  it("works out the day's margin, the total margin, the target and the days counted", () => {
    const s = challengeState(100_000, rules, [closed(2, 10, 3000), closed(3, 10, 2000), closed(4, 10, -1500), closed(4, 15, -1000)], at(4, 18));
    expect(s.balance).toBe(102_500);
    expect(s.profit).toBe(2500);
    expect(s.target).toBe(10_000);
    expect(s.progress).toBe(0.25);
    expect(s.dayResult).toBe(-2500);
    expect(s.dailyLimit).toBe(5000);
    expect(s.dailyUsed).toBe(0.5);
    expect(s.dailyLeft).toBe(2500);
    expect(s.alert).toBe(50);
    expect(s.floor).toBe(90_000);
    expect(s.totalLeft).toBe(12_500);
    expect(s.daysCounted).toBe(3);
    expect(s.breach).toBeNull();
    expect(s.passed).toBe(false);
  });

  it("raises the alert at 80 % and records a daily breach", () => {
    expect(challengeState(100_000, rules, [closed(2, 10, -4200)], at(2, 12)).alert).toBe(80);
    const s = challengeState(100_000, rules, [closed(2, 10, -5000), closed(3, 10, 6000)], at(3, 12));
    expect(s.breach).toEqual({ rule: "daily", day: "2026-11-02" });
    expect(s.passed).toBe(false);
  });

  it("passes once the target and the minimum days are reached", () => {
    const trades = [closed(2, 10, 3000), closed(3, 10, 3000), closed(4, 10, 2000), closed(5, 10, 2500)];
    expect(challengeState(100_000, rules, trades, at(5, 12)).passed).toBe(true);
    expect(challengeState(100_000, { ...rules, minDays: 5 }, trades, at(5, 12)).passed).toBe(false);
  });

  it("lifts a trailing floor with each closed day's best balance, never down, and not with today's", () => {
    const trailing = { ...rules, lossType: "trailing" as const };
    const s = challengeState(100_000, trailing, [closed(2, 10, 4000), closed(3, 10, -2000), closed(4, 10, 3000)], at(4, 12));
    // Best closing balance before today: 104 000 on the 2nd.
    expect(s.floor).toBe(94_000);
    expect(s.totalLeft).toBe(11_000);
    const fail = challengeState(100_000, { ...trailing, dailyLossPct: null }, [closed(2, 10, 6000), closed(3, 10, -4500), closed(4, 10, -6000)], at(4, 12));
    expect(fail.breach).toEqual({ rule: "total", day: "2026-11-04" });
  });

  it("knows a challenge without a daily or total rule", () => {
    const s = challengeState(50_000, { ...rules, dailyLossPct: null, totalLossPct: null }, [closed(2, 10, -9000)], at(2, 12));
    expect(s.dailyLeft).toBeNull();
    expect(s.totalLeft).toBeNull();
    expect(s.alert).toBe(0);
  });
});

describe("challengeLimitReached", () => {
  it("flags a trade opened once the day's limit is spent, not one opened before", () => {
    const others = [closed(2, 10, -5000)];
    expect(challengeLimitReached(100_000, rules, others, at(2, 11))).toBe(true);
    expect(challengeLimitReached(100_000, rules, others, at(2, 9))).toBe(false);
  });
});

describe("challengePresets", () => {
  it("lists one entry per step of each challenge, with its rules", () => {
    const p = challengePresets();
    const ftmo = p.find((x) => x.id === "ftmo-2step:1");
    expect(ftmo?.rules.targetPct).toBe(5);
    expect(ftmo?.rules.dailyLossPct).toBe(5);
    expect(p.length).toBeGreaterThan(5);
  });
});
