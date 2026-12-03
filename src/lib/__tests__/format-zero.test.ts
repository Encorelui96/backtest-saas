import { describe, expect, it } from "vitest";
import { num, pct, r, setFormatLocale } from "../client/format";

describe("figures that round to zero", () => {
  it("show 0, without a minus or a plus sign", () => {
    setFormatLocale("en-US");
    expect(pct(-0.004, 0, false)).toBe("0%");
    expect(pct(0.04, 1)).toBe("0.0%");
    expect(pct(-0.04, 1)).toBe("0.0%");
    expect(num(-0.001, 2)).toBe("0.00");
    expect(r(-0.001, 2)).toBe("0.00 R");
  });

  it("leave the other values as before", () => {
    setFormatLocale("en-US");
    expect(pct(-0.6, 0, false)).toBe("-1%");
    expect(pct(12.34, 1)).toBe("+12.3%");
    expect(r(1.5, 1)).toBe("+1.5 R");
    expect(num(-2.25, 1)).toBe(Number(-2.25).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  });
});
