/**
 * What the pages' Content Security Policy blocked (src/lib/csp.ts), as the browser reports it: one line
 * in the server's log each, so a script the policy wrongly refuses shows up in Render's logs. At most
 * 30 lines a minute per process; addresses without their query, which can hold a token.
 */

const PER_MINUTE = 30;
let windowStart = 0;
let logged = 0;

const bare = (u: unknown) => {
  if (typeof u !== "string" || !u) return "-";
  try {
    const url = new URL(u);
    return `${url.origin}${url.pathname}`.slice(0, 200);
  } catch {
    // "inline", "eval", "self"…
    return u.slice(0, 50);
  }
};

export async function POST(req: Request) {
  const now = Date.now();
  if (now - windowStart > 60_000) {
    windowStart = now;
    logged = 0;
  }
  if (logged < PER_MINUTE) {
    logged++;
    try {
      const body = JSON.parse((await req.text()).slice(0, 10_000)) as Record<string, unknown>;
      // The old format wraps it in "csp-report"; the Reporting API sends a list of { body }.
      const r = (Array.isArray(body) ? (body[0] as { body?: Record<string, unknown> })?.body : (body["csp-report"] as Record<string, unknown>)) ?? body;
      console.warn(
        `[csp] bloqué : ${String(r["violated-directive"] ?? r["effective-directive"] ?? r.effectiveDirective ?? "-").slice(0, 60)} · ${bare(r["blocked-uri"] ?? r.blockedURL)} · page ${bare(r["document-uri"] ?? r.documentURL)}`,
      );
    } catch {
      console.warn("[csp] rapport illisible");
    }
  }
  return new Response(null, { status: 204 });
}
