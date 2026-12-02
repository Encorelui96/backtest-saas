import { describe, expect, it } from "vitest";
import { PLANS, isPromoCode, promoActive, promoPrice } from "../plans";

describe("promotional code", () => {
  it("halves the monthly prices, to the cent", () => {
    expect(promoPrice(PLANS.trader)).toBe(7.45);
    expect(promoPrice(PLANS.advanced)).toBe(14.5);
    expect(promoPrice(PLANS.pro)).toBe(24.5);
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
