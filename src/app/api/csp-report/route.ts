import { oneLine } from "@/lib/csp";

/**
 * What the pages' Content Security Policy blocked (src/lib/csp.ts), as the browser reports it: one line
 * in the server's log each, so a script the policy wrongly refuses shows up in Render's logs. At most
 * 30 lines a minute per process; addresses without their query, which can hold a token. Anyone can post
 * here: a report over 10 kB is refused unread, and what is logged is cut and cleared of line breaks, so a
 * forged report can't fill the memory or write false lines in the log.
 */

const MAX_BYTES = 10_000;

const PER_MINUTE = 30;
let windowStart = 0;
let logged = 0;

const bare = (u: unknown) => {
  if (typeof u !== "string" || !u) return "-";
  try {
    const url = new URL(u);
    return oneLine(`${url.origin}${url.pathname}`, 200);
  } catch {
    // "inline", "eval", "self"…
    return oneLine(u, 50);
  }
};

export async function POST(req: Request) {
  // Browsers send a few hundred bytes. The size is read from the header first, so a huge body is never loaded.
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return new Response(null, { status: 413 });
  const now = Date.now();
  if (now - windowStart > 60_000) {
    windowStart = now;
    logged = 0;
  }
  if (logged < PER_MINUTE) {
    logged++;
    try {
      const body = JSON.parse((await req.text()).slice(0, MAX_BYTES)) as Record<string, unknown>;
      // The old format wraps it in "csp-report"; the Reporting API sends a list of { body }.
      const r = (Array.isArray(body) ? (body[0] as { body?: Record<string, unknown> })?.body : (body["csp-report"] as Record<string, unknown>)) ?? body;
      console.warn(
        `[csp] bloqué : ${oneLine(String(r["violated-directive"] ?? r["effective-directive"] ?? r.effectiveDirective ?? "-"), 60)} · ${bare(r["blocked-uri"] ?? r.blockedURL)} · page ${bare(r["document-uri"] ?? r.documentURL)}`,
      );
    } catch {
      console.warn("[csp] rapport illisible");
    }
  }
  return new Response(null, { status: 204 });
}
