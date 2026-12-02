import { describe, expect, it } from "vitest";
import { LEAVE_REASONS, LEAVE_REASON_LABELS, RETENTION, changeWhen, retentionCouponId, retentionOpen, retentionPrice } from "../billing-rules";
import { cancellationEmail, longDate } from "../billing-email";

describe("subscription changes", () => {
  it("moves up at once and down at the end of the period", () => {
    expect(changeWhen({ plan: "trader", billing: "month" }, { plan: "advanced", billing: "month" })).toBe("now");
    expect(changeWhen({ plan: "trader", billing: "year" }, { plan: "pro", billing: "month" })).toBe("now");
    expect(changeWhen({ plan: "pro", billing: "month" }, { plan: "trader", billing: "month" })).toBe("end");
    expect(changeWhen({ plan: "advanced", billing: "month" }, { plan: "trader", billing: "year" })).toBe("end");
  });

  it("moves to yearly billing at once and back to monthly at the end", () => {
    expect(changeWhen({ plan: "trader", billing: "month" }, { plan: "trader", billing: "year" })).toBe("now");
    expect(changeWhen({ plan: "trader", billing: "year" }, { plan: "trader", billing: "month" })).toBe("end");
    expect(changeWhen({ plan: "pro", billing: "year" }, { plan: "pro", billing: "year" })).toBeNull();
  });
});

describe("cancellation bonus", () => {
  const base = { billing: "month" as const, status: "active", cancelAtPeriodEnd: false, pending: false, used: false };

  it("is offered once, to a paid-up monthly subscription with nothing waiting", () => {
    expect(retentionOpen(base)).toBe(true);
    expect(retentionOpen({ ...base, used: true })).toBe(false);
    expect(retentionOpen({ ...base, billing: "year" })).toBe(false);
    expect(retentionOpen({ ...base, status: "past_due" })).toBe(false);
    expect(retentionOpen({ ...base, cancelAtPeriodEnd: true })).toBe(false);
    expect(retentionOpen({ ...base, pending: true })).toBe(false);
  });

  it("halves the monthly price for two months", () => {
    expect(RETENTION).toEqual({ percentOff: 50, months: 2 });
    expect(retentionPrice("trader")).toBe(7.45);
    expect(retentionPrice("advanced")).toBe(14.5);
    expect(retentionPrice("pro")).toBe(24.5);
    expect(retentionCouponId()).toBe("bl_reste_m50_2m");
  });

  it("labels every reason to leave", () => {
    for (const r of LEAVE_REASONS) expect(LEAVE_REASON_LABELS[r]).toBeTruthy();
  });
});

describe("cancellation e-mail", () => {
  it("acknowledges the notice with the offer, the reference and the end date", () => {
    const mail = cancellationEmail({ lang: "fr", site: "https://backtestlab.fr", plan: "trader", billing: "month", endsAt: "2026-12-30T10:00:00Z", reference: "sub_123" });
    expect(mail.subject).toBe("Ta résiliation est enregistrée");
    expect(mail.text).toContain("Trader au mois");
    expect(mail.text).toContain("sub_123");
    expect(mail.text).toContain(longDate("2026-12-30T10:00:00Z", "fr"));
    expect(mail.text).toContain("https://backtestlab.fr/compte/abonnement");
    expect(mail.html).not.toContain("undefined");
  });

  it("speaks English on English pages", () => {
    const mail = cancellationEmail({ lang: "en", site: "https://backtestlab.fr", plan: "advanced", billing: "year", endsAt: null, reference: "sub_9" });
    expect(mail.text).toContain("https://backtestlab.fr/en/compte/abonnement");
    expect(mail.subject).not.toBe("Ta résiliation est enregistrée");
  });
});
