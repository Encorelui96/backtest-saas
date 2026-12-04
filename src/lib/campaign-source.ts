/**
 * Where a sign-up came from, read on the site itself: an ad's link carries utm_source (and utm_medium, utm_campaign),
 * the browser keeps that label for 30 days, and the account records it when it is created. Only the campaign's name is
 * kept, never an advertising identifier (gclid, fbclid…): nothing is shared with Google or anyone else.
 */
export interface CampaignSource {
  source: string;
  medium: string | null;
  campaign: string | null;
}

/** How long a visit from a campaign counts for a later sign-up. */
export const SOURCE_TTL_MS = 30 * 24 * 3600 * 1000;

/** An account opened more than this after its first request is not a new sign-up: an old customer clicking an ad. */
export const NEW_ACCOUNT_MS = 24 * 3600 * 1000;

const LABEL = /^[a-z0-9][a-z0-9_.-]{0,39}$/;

/** A label as stored: lower case, letters, digits, "_", "." and "-", at most 40 characters; anything else is dropped. */
export function cleanLabel(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  return LABEL.test(s) ? s : null;
}

/** The campaign of a link (its utm_ parameters), or null when it has no usable utm_source. */
export function sourceOfParams(params: URLSearchParams): CampaignSource | null {
  const source = cleanLabel(params.get("utm_source"));
  if (!source) return null;
  return { source, medium: cleanLabel(params.get("utm_medium")), campaign: cleanLabel(params.get("utm_campaign")) };
}

/** The same check on what the browser sends back when the account is created. */
export function sourceOfBody(body: unknown): CampaignSource | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const source = cleanLabel(b.source);
  if (!source) return null;
  return { source, medium: cleanLabel(b.medium), campaign: cleanLabel(b.campaign) };
}

/** One line of the admin's table: "google / cpc / search_fr", or "Direct ou inconnue" for accounts without a campaign. */
export const sourceKey = (s: CampaignSource | null) => (s ? [s.source, s.medium, s.campaign].filter(Boolean).join(" / ") : null);
