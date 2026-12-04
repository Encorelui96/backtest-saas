import { describe, expect, it } from "vitest";
import { claudeLink } from "../mcp-links";

const url = "https://backtestlab.fr/api/mcp";

describe("one-click MCP links", () => {
  it("prefills Claude's custom connector dialog with the name and the address", () => {
    const link = new URL(claudeLink(url));
    expect(link.origin + link.pathname).toBe("https://claude.ai/customize/connectors");
    expect(link.searchParams.get("modal")).toBe("add-custom-connector");
    expect(link.searchParams.get("connectorName")).toBe("Backtest Lab");
    expect(link.searchParams.get("connectorUrl")).toBe(url);
  });
});
