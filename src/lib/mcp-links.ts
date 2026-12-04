/**
 * Adding Backtest Lab's MCP server to an AI app in one click. Claude: the "Add custom connector" dialog with name and
 * address prefilled, the official format (claude.com/docs/connectors/building/directory-vs-custom). ChatGPT has no
 * such link: the address is copied and the panel shows the steps, with a link to its Plugins page.
 * The user still confirms in the app, then answers "Autoriser" on the site.
 */

export const MCP_NAME = "Backtest Lab";

export const claudeLink = (url: string) =>
  `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent(MCP_NAME)}&connectorUrl=${encodeURIComponent(url)}`;

/** Where ChatGPT adds a custom MCP server, on the web only: "+", then "Add custom MCP server" (help.openai.com, developers.openai.com). */
export const CHATGPT_PLUGINS = "https://chatgpt.com/plugins";
