import type { Lang } from "./i18n";

/**
 * The language an AI connected through the MCP server speaks with the user, set once, when they click « Autoriser »
 * on /autoriser-ia. The MCP server can't see where the user is: the AI calls it from its own servers. Their browser
 * can, on that page, through its time zone (no IP sent anywhere). Gabin's choice (2026-12-05): French for France
 * (mainland and overseas), Belgium and French-speaking Africa; English everywhere else. The AI keeps it to the end,
 * even if the user writes in the other language.
 *
 * Both the IANA names and the older ones browsers may still report (CLDR) are listed.
 */
export const FRENCH_TIME_ZONES: ReadonlySet<string> = new Set([
  // France and Belgium.
  "Europe/Paris",
  "Europe/Brussels",
  // French overseas.
  "Indian/Reunion",
  "Indian/Mayotte",
  "Indian/Kerguelen",
  "America/Guadeloupe",
  "America/Martinique",
  "America/Cayenne",
  "America/St_Barthelemy",
  "America/Marigot",
  "America/Miquelon",
  "Pacific/Noumea",
  "Pacific/Tahiti",
  "Pacific/Marquesas",
  "Pacific/Gambier",
  "Pacific/Wallis",
  // French-speaking Africa.
  "Africa/Casablanca",
  "Africa/El_Aaiun",
  "Africa/Algiers",
  "Africa/Tunis",
  "Africa/Nouakchott",
  "Africa/Dakar",
  "Africa/Bamako",
  "Africa/Conakry",
  "Africa/Abidjan",
  "Africa/Ouagadougou",
  "Africa/Niamey",
  "Africa/Lome",
  "Africa/Porto-Novo",
  "Africa/Ndjamena",
  "Africa/Douala",
  "Africa/Bangui",
  "Africa/Libreville",
  "Africa/Malabo",
  "Africa/Brazzaville",
  "Africa/Kinshasa",
  "Africa/Lubumbashi",
  "Africa/Kigali",
  "Africa/Bujumbura",
  "Africa/Djibouti",
  "Indian/Antananarivo",
  "Indian/Comoro",
  "Indian/Mahe",
]);

const TIME_ZONE = /^[A-Za-z]+(?:\/[A-Za-z0-9_+-]+){1,2}$/;

/** French or English from the browser's time zone; null when there is none to read, so the caller picks. */
export function langOfTimeZone(timeZone: unknown): Lang | null {
  if (typeof timeZone !== "string" || timeZone.length > 64 || !TIME_ZONE.test(timeZone)) return null;
  return FRENCH_TIME_ZONES.has(timeZone) ? "fr" : "en";
}

/** The browser's own time zone, or undefined if it gives none. */
export function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}
