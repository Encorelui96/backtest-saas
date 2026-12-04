/**
 * Adding Backtest Lab's MCP server to an AI app in one click. Claude: the "Add custom connector" dialog with name and
 * address prefilled, the official format (claude.com/docs/connectors/building/directory-vs-custom). ChatGPT has no
 * such link: its connectors page opens, with the address copied first.
 * The user still confirms in the app, then answers "Autoriser" on the site.
 */

export const MCP_NAME = "Backtest Lab";

export const claudeLink = (url: string) =>
  `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent(MCP_NAME)}&connectorUrl=${encodeURIComponent(url)}`;

export const CHATGPT_CONNECTORS = "https://chatgpt.com/#settings/Connectors";
