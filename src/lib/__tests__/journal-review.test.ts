import { describe, expect, it } from "vitest";
import type { StatTrade } from "../journal-stats";
import { FOCUS_IDEAS, focusOptions, focusWeek, reviewWeek, weekOf, weekReview, weeklyDue } from "../journal-review";

// Wednesday 2 December 2026, noon in Paris (11:00 UTC).
const at = (day: number, hourUtc: number) => Date.UTC(2026, 11, day, hourUtc);

const trade = (day: string, r: number, planFollowed: boolean | null = true, errors: StatTrade["errors"] = []): StatTrade => ({
  id: `${day}-${r}`,
  accountId: "a",
  setupId: null,
  offPlan: false,
  market: "EURUSD",
  side: "long",
  quality: null,
  openedAt: 0,
  closedAt: 0,
  r,
  amount: r * 100,
  currency: "USD",
  planFollowed,
  errors,
  day,
  weekday: 0,
  hour: 10,
});

describe("weeks", () => {
  it("runs a week from Monday to Sunday", () => {
    expect(weekOf("2026-12-02", 2)).toEqual({ start: "2026-11-30", end: "2026-12-06" });
  });

  it("reviews the current week on the weekend, the last one on Monday, none on other days", () => {
    expect(reviewWeek(at(5, 10), "Europe/Paris")).toEqual({ start: "2026-11-30", end: "2026-12-06" });
    expect(reviewWeek(at(6, 20), "Europe/Paris")).toEqual({ start: "2026-11-30", end: "2026-12-06" });
    expect(reviewWeek(at(7, 8), "Europe/Paris")).toEqual({ start: "2026-11-30", end: "2026-12-06" });
    expect(reviewWeek(at(8, 8), "Europe/Paris")).toBeNull();
  });

  it("puts the chosen focus on the coming week from Saturday", () => {
    expect(focusWeek(at(5, 10), "Europe/Paris")).toBe("2026-12-07");
    expect(focusWeek(at(7, 10), "Europe/Paris")).toBe("2026-12-07");
    expect(focusWeek(at(2, 10), "Europe/Paris")).toBe("2026-11-30");
  });

  it("sends the Monday e-mail from 7:00 in Paris, for the week before", () => {
    expect(weeklyDue(at(7, 5))).toBeNull();
    expect(weeklyDue(at(7, 6))).toEqual({ start: "2026-11-30", end: "2026-12-06" });
    expect(weeklyDue(at(8, 6))).toBeNull();
  });
});

describe("weekReview", () => {
  it("counts the week's closed trades, the plan and the costliest error", () => {
    const review = weekReview(
      [
        trade("2026-11-29", 5),
        trade("2026-11-30", 2),
        trade("2026-12-02", -1, false, [{ code: "E2", costR: -1 }]),
        trade("2026-12-04", -2, false, [{ code: "E3", costR: -1 }, { code: "E8", costR: -2 }]),
        trade("2026-12-06", 1),
        trade("2026-12-07", 3),
      ],
      { start: "2026-11-30", end: "2026-12-06" },
    );
    expect(review.summary.closed).toBe(4);
    expect(review.summary.totalR).toBe(0);
    expect(review.planRate).toBe(0.5);
    expect(review.topError).toEqual({ code: "E8", count: 1, costR: -2 });
    expect(focusOptions(review)[0]).toBe("Éviter : Revenge trade");
  });

  it("has no error and offers the usual points on a clean week", () => {
    const review = weekReview([trade("2026-12-01", 1)], { start: "2026-11-30", end: "2026-12-06" });
    expect(review.topError).toBeNull();
    expect(focusOptions(review)).toEqual(FOCUS_IDEAS);
  });
});
