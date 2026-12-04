/**
 * One-click links that add Backtest Lab's MCP server to an AI app, from the official formats:
 *   - Claude: the "Add custom connector" dialog with name and address prefilled (claude.com/docs/connectors/building/directory-vs-custom);
 *   - Cursor: its install deeplink, the server's config in base64 (cursor.com/docs/mcp/install-links);
 *   - VS Code: its mcp/install handler, the config as JSON.
 * ChatGPT has no such link: its connectors page opens, with the address copied first.
 * The user still confirms in the app, then answers "Autoriser" on the site.
 */

export const MCP_NAME = "Backtest Lab";
const MCP_ID = "backtestlab";

export const claudeLink = (url: string) =>
  `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent(MCP_NAME)}&connectorUrl=${encodeURIComponent(url)}`;

export const cursorLink = (url: string) => `cursor://anysphere.cursor-deeplink/mcp/install?name=${MCP_ID}&config=${encodeURIComponent(btoa(JSON.stringify({ url })))}`;

export const vscodeLink = (url: string) => `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: MCP_ID, type: "http", url }))}`;

export const CHATGPT_CONNECTORS = "https://chatgpt.com/#settings/Connectors";
