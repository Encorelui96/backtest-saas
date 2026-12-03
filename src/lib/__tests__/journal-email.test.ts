import { describe, expect, it } from "vitest";
import { weeklyJournalEmail } from "../journal-email";
import type { WeekReview } from "../journal-review";

const review = (closed: number, totalR: number): WeekReview => ({
  start: "2026-11-30",
  end: "2026-12-06",
  summary: {
    closed,
    wins: closed ? 1 : 0,
    losses: 0,
    winRate: closed ? 0.5 : null,
    expectancy: null,
    profitFactor: null,
    totalR,
    avgWinR: null,
    avgLossR: null,
    bestR: null,
    worstR: null,
    amount: null,
  },
  planRate: closed ? 0.75 : null,
  topError: closed ? { code: "E8", count: 2, costR: -1.5 } : null,
});

const open = Array.from({ length: 7 }, (_, i) => ({ market: `M${i}<b>`, side: "long" as const, openedAt: Date.UTC(2026, 11, 1 + i) }));

describe("weeklyJournalEmail", () => {
  it("gives the week's figures, the error, the focus and the settings link", () => {
    const m = weeklyJournalEmail({ lang: "fr", site: "https://backtestlab.fr", review: review(4, 2.5), focus: "Respecter la perte max du jour", open: [] });
    expect(m.subject).toBe("Ton journal de la semaine : +2,5 R");
    expect(m.text).toContain("Du 30 novembre au 6 décembre");
    expect(m.text).toContain("Dans le plan : 75 %");
    expect(m.text).toContain("Revenge trade (2 fois, −1,5 R)");
    expect(m.text).toContain("Ton point à travailler cette semaine : Respecter la perte max du jour");
    expect(m.html).toContain("https://backtestlab.fr/compte#emails");
  });

  it("lists five open trades, counts the rest, escapes them, and speaks English", () => {
    const m = weeklyJournalEmail({ lang: "en", site: "https://backtestlab.fr", review: review(0, 0), focus: null, open });
    expect(m.subject).toBe("Your journal: 7 trades still open");
    expect(m.text).toContain("and 2 more");
    expect(m.text).not.toContain("M5<b>");
    expect(m.html).toContain("M0&lt;b&gt;");
    expect(m.html).not.toContain("M0<b>");
    expect(m.html).toContain("https://backtestlab.fr/en/compte#emails");
  });
});
