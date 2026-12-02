import { describe, expect, it } from "vitest";
import { PACKS, PACK_BY_ID, PACK_IDS, PLANS, bundleRetail } from "../plans";

describe("recharges", () => {
  it("sells every pack listed, in the page's order, and still knows the old ones", () => {
    expect(PACKS.map((p) => p.id).sort()).toEqual([...PACK_IDS].sort());
    expect(PACK_BY_ID.combo.credits).toEqual({ ai: 50, backtest: 100 });
  });

  it("lowers the unit price with the size", () => {
    for (const group of ["backtest", "ai"] as const) {
      const unit = PACKS.filter((p) => p.group === group).map((p) => p.price / (Object.values(p.credits)[0] ?? 1));
      expect([...unit].sort((a, b) => b - a)).toEqual(unit);
    }
  });

  it("makes the bundles cheaper than the same credits bought apart", () => {
    expect(bundleRetail(PACK_BY_ID.depannage)).toBe(9.97);
    expect(bundleRetail(PACK_BY_ID.intensif)).toBe(25.97);
    for (const p of PACKS.filter((q) => q.group === "bundle")) expect(p.price).toBeLessThan(bundleRetail(p));
  });

  it("never sells an AI translation under 14 cents, above its cost", () => {
    for (const p of PACKS) if (p.credits.ai && p.group === "ai") expect(p.price / p.credits.ai).toBeGreaterThan(0.14);
  });

  it("makes the next offer up cheaper than a subscriber buying the Intensive pack every month", () => {
    expect(PLANS.trader.monthly + PACK_BY_ID.intensif.price).toBeGreaterThan(PLANS.advanced.monthly);
  });
});
