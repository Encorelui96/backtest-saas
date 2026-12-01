import "server-only";
import { createHmac } from "node:crypto";
import { query } from "./db";
import { QuotaError } from "./quotas";

/**
 * Requests per account (or per visitor) and per minute: on the routes that load market data, so a script
 * can't drain the Twelve Data daily quota or run up Databento's bill, and on sign-in (better-auth's limits).
 * Counted in Postgres (table rate_limits), in fixed windows, so the count holds with several web instances.
 * A visitor's address is stored as a keyed hash, never in clear, and rows go a few minutes after their window.
 */

export const WINDOW_SECONDS = 60;

/** Counts one request on `key` and returns its window's count and start (ms): a new window starts at 1 once the last one is over. */
export async function hit(key: string, windowSeconds = WINDOW_SECONDS): Promise<{ count: number; start: number }> {
  const rows = await query<{ count: number; start: string }>(
    `INSERT INTO rate_limits (key, window_start, count) VALUES ($1, now(), 1)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN rate_limits.window_start <= now() - $2::int * interval '1 second' THEN 1 ELSE rate_limits.count + 1 END,
       window_start = CASE WHEN rate_limits.window_start <= now() - $2::int * interval '1 second' THEN now() ELSE rate_limits.window_start END
     RETURNING count, (extract(epoch FROM window_start) * 1000)::bigint AS start`,
    [key, windowSeconds],
  );
  sweep();
  const row = rows[0];
  return { count: Number(row?.count ?? 1), start: Number(row?.start ?? Date.now()) };
}

const SWEEP_EVERY_MS = 60_000;
let lastSweep = 0;

/** Deletes finished windows at most once a minute per process; a failure only delays the next sweep. */
function sweep(now = Date.now()) {
  if (now - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now;
  query("DELETE FROM rate_limits WHERE window_start < now() - interval '5 minutes'").catch(() => undefined);
}

/** A visitor's address (or anything that holds one) as a short keyed hash: the table never stores it in clear. */
export function hashed(value: string): string {
  return createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "rate-limit").update(value).digest("base64url").slice(0, 22);
}

/** `refusal` is the French text shown when the limit is hit (also its translation key). */
export async function limitPerMinute(userId: string, route: string, max: number, refusal = "Trop de demandes de cours d'affilée : attends une minute.") {
  if ((await hit(`${route}:${userId}`)).count > max) throw new QuotaError(refusal);
}

/** The visitor's address: Render's proxies (Cloudflare) put it in these headers, the first one that is set wins. */
export function clientIp(headers: Headers): string {
  for (const name of ["cf-connecting-ip", "true-client-ip", "x-real-ip", "x-forwarded-for"]) {
    const value = headers.get(name)?.split(",")[0].trim();
    if (value) return value;
  }
  return "inconnue";
}

/**
 * The same count per visitor address, for the routes that need no account: a script looping on a
 * shared report or on the symbol search must not keep the site's half CPU for itself.
 */
export async function limitVisitor(headers: Headers, route: string, max: number) {
  if ((await hit(`${route}:ip:${hashed(clientIp(headers))}`)).count > max) throw new QuotaError("Trop de demandes d'affilée : attends une minute.");
}

/**
 * better-auth's sign-in limits (rateLimit.customStorage) in the same table. Its key holds the visitor's
 * address and the path, so it is hashed too. Fixed windows, like the rest: at most `max` requests from the
 * window's first one, then a wait until it ends.
 */
export const authRateLimitStorage = {
  async consume(key: string, rule: { window: number; max: number }): Promise<{ allowed: boolean; retryAfter: number | null }> {
    const { count, start } = await hit(`auth:${hashed(key)}`, rule.window);
    if (count <= rule.max) return { allowed: true, retryAfter: null };
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((start + rule.window * 1000 - Date.now()) / 1000)) };
  },
};
