/**
 * The site's Content Security Policy. Pages get a fresh nonce on each request (proxy.ts): only the
 * scripts the server stamped with it run, and the scripts they load ('strict-dynamic'), so a script
 * slipped into a page (an XSS) is refused. Next.js reads the nonce from the request's policy header
 * and stamps its own scripts; the root layout stamps the theme script.
 */

/**
 * Where the browser may connect: the site itself, and Binance's public price feeds for the ticker
 * and the Live page. Everything else is refused.
 */
export const CONNECT_SOURCES = [
  "'self'",
  "https://data-api.binance.vision",
  "https://fapi.binance.com",
  "wss://data-stream.binance.vision",
  "wss://fstream.binance.com",
  ...(process.env.NEXT_PUBLIC_BINANCE_WS_URL ? [new URL(process.env.NEXT_PUBLIC_BINANCE_WS_URL).origin.replace(/^http/, "ws")] : []),
];

/** Where the browser sends the reports of what the policy blocked: logged by the server (api/csp-report). */
export const CSP_REPORT_PATH = "/api/csp-report";

/** 16 random bytes in base64: unguessable, new for every page. */
export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

/** The policy of a page. `dev`: `next dev` needs eval for its error overlay. */
export function pageCsp(nonce: string, dev = process.env.NODE_ENV !== "production"): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // No script attributes such as onclick: React never writes them.
    "script-src-attr 'none'",
    // Style attributes (bars, charts, colours) can't carry a nonce. A style can't run code.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${CONNECT_SOURCES.join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    `report-uri ${CSP_REPORT_PATH}`,
  ].join("; ");
}

/** For the API's answers: data only, nothing to show or run. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

/**
 * One line of log, whatever a visitor sent: control characters (line breaks included) become spaces and
 * the text is cut, so a forged report can't write false lines in the server's log.
 */
export const oneLine = (s: string, max: number) => s.replace(/\p{Cc}|\u2028|\u2029/gu, " ").slice(0, max);
