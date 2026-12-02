import { describe, expect, it } from "vitest";
import { PLANS, isPromoCode, promoActive, promoBest, promoPercent, promoPrice } from "../plans";

describe("promotional code", () => {
  it("halves the first month", () => {
    expect(promoPrice(PLANS.trader, "month")).toBe(7.45);
    expect(promoPrice(PLANS.advanced, "month")).toBe(14.5);
    expect(promoPrice(PLANS.pro, "month")).toBe(24.5);
  });

  it("takes more off the first year, a little less on Pro", () => {
    expect(promoPrice(PLANS.trader, "year")).toBe(59.6);
    expect(promoPrice(PLANS.advanced, "year")).toBe(116);
    expect(promoPrice(PLANS.pro, "year")).toBe(245);
    expect(promoPercent("free", "year")).toBe(0);
    expect(promoBest()).toBe(60);
  });

  it("reads the code in any case and stops at the end date", () => {
    expect(isPromoCode("noel")).toBe(true);
    expect(isPromoCode("Noël ")).toBe(true);
    expect(isPromoCode("NOEL50")).toBe(false);
    expect(isPromoCode(null)).toBe(false);
    expect(promoActive(Date.parse("2027-01-04T23:59:59+01:00"))).toBe(true);
    expect(promoActive(Date.parse("2027-01-05T00:00:00+01:00"))).toBe(false);
  });
});
