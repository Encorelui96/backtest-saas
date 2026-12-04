import { describe, expect, it } from "vitest";
import { cleanLabel, sourceKey, sourceOfBody, sourceOfParams } from "../campaign-source";
import { bySource } from "../admin-metrics";

describe("campaign source", () => {
  it("reads the utm_ labels of a link, in lower case", () => {
    expect(sourceOfParams(new URLSearchParams("utm_source=Google&utm_medium=cpc&utm_campaign=search_fr&gclid=abc"))).toEqual({ source: "google", medium: "cpc", campaign: "search_fr" });
    expect(sourceOfParams(new URLSearchParams("utm_source=google"))).toEqual({ source: "google", medium: null, campaign: null });
  });

  it("ignores a link without a usable utm_source", () => {
    expect(sourceOfParams(new URLSearchParams("gclid=abc"))).toBeNull();
    expect(sourceOfParams(new URLSearchParams("utm_source=<script>"))).toBeNull();
    expect(sourceOfParams(new URLSearchParams(`utm_source=${"a".repeat(41)}`))).toBeNull();
  });

  it("drops a label that isn't plain text, but keeps the rest", () => {
    expect(cleanLabel(" Search_FR ")).toBe("search_fr");
    expect(cleanLabel("a b")).toBeNull();
    expect(cleanLabel(12)).toBeNull();
    expect(sourceOfBody({ source: "google", medium: "c p c", campaign: "noel-2026" })).toEqual({ source: "google", medium: null, campaign: "noel-2026" });
    expect(sourceOfBody({ medium: "cpc" })).toBeNull();
    expect(sourceOfBody(null)).toBeNull();
  });

  it("names a campaign by its labels", () => {
    expect(sourceKey({ source: "google", medium: "cpc", campaign: "search_fr" })).toBe("google / cpc / search_fr");
    expect(sourceKey({ source: "tiktok", medium: null, campaign: null })).toBe("tiktok");
    expect(sourceKey(null)).toBeNull();
  });

  it("counts sign-ups, first tests and paying customers per campaign, direct ones last", () => {
    const lines = bySource([
      { source: null, backtests: 0, paid: false },
      { source: null, backtests: 3, paid: false },
      { source: null, backtests: 1, paid: false },
      { source: "google / cpc", backtests: 2, paid: true },
      { source: "google / cpc", backtests: 0, paid: false },
      { source: "tiktok", backtests: 1, paid: false },
    ]);
    expect(lines).toEqual([
      { source: "google / cpc", signups: 2, activated: 1, paid: 1 },
      { source: "tiktok", signups: 1, activated: 1, paid: 0 },
      { source: null, signups: 3, activated: 2, paid: 0 },
    ]);
  });
});
