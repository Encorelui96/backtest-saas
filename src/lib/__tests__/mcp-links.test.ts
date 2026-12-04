import { describe, expect, it } from "vitest";
import { claudeLink, cursorLink, vscodeLink } from "../mcp-links";

const url = "https://backtestlab.fr/api/mcp";

describe("one-click MCP links", () => {
  it("prefills Claude's custom connector dialog with the name and the address", () => {
    const link = new URL(claudeLink(url));
    expect(link.origin + link.pathname).toBe("https://claude.ai/customize/connectors");
    expect(link.searchParams.get("modal")).toBe("add-custom-connector");
    expect(link.searchParams.get("connectorName")).toBe("Backtest Lab");
    expect(link.searchParams.get("connectorUrl")).toBe(url);
  });

  it("gives Cursor the server's config in base64", () => {
    const link = cursorLink(url);
    expect(link.startsWith("cursor://anysphere.cursor-deeplink/mcp/install?name=backtestlab&config=")).toBe(true);
    const config = decodeURIComponent(link.split("config=")[1]);
    expect(JSON.parse(atob(config))).toEqual({ url });
  });

  it("gives VS Code an http server", () => {
    const link = vscodeLink(url);
    expect(link.startsWith("vscode:mcp/install?")).toBe(true);
    expect(JSON.parse(decodeURIComponent(link.slice("vscode:mcp/install?".length)))).toEqual({ name: "backtestlab", type: "http", url });
  });
});
