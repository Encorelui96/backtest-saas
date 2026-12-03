import { ERROR_LABELS, discipline, localTime, type ErrorCode, type JournalSummary } from "./journal";
import { shiftDay, summaryOf, type StatTrade } from "./journal-stats";

/**
 * Step 6 of the journal: the week's review. On the weekend the journal shows the week that ends, on Monday
 * the week that ended, with its figures and a point to improve the trader picks for the next week; on
 * Monday at 7:00 (Paris) the same review leaves by e-mail with the trades still open. Pure functions.
 */

export interface Week {
  /** Monday and Sunday, "2026-11-30" and "2026-12-06". */
  start: string;
  end: string;
}

/** The week from Monday to Sunday that holds `day`, whose weekday is `weekday` (0 = Monday). */
export function weekOf(day: string, weekday: number): Week {
  const start = shiftDay(day, -weekday);
  return { start, end: shiftDay(start, 6) };
}

/** The week to review at `now`: the current one on Saturday and Sunday, the last one on Monday, none on other days. */
export function reviewWeek(now: number, timeZone: string): Week | null {
  const t = localTime(now, timeZone);
  if (t.weekday === 5 || t.weekday === 6) return weekOf(t.day, t.weekday);
  if (t.weekday === 0) return weekOf(shiftDay(t.day, -7), 0);
  return null;
}

/** The week the trader works on now: the next one from Saturday, the current one until Friday. */
export function focusWeek(now: number, timeZone: string): string {
  const t = localTime(now, timeZone);
  return t.weekday >= 5 ? shiftDay(t.day, 7 - t.weekday) : shiftDay(t.day, -t.weekday);
}

/** The Monday e-mail is due from 7:00 on a Monday, Paris time, for the week that ended the day before. */
export const WEEKLY_ZONE = "Europe/Paris";
export const WEEKLY_HOUR = 7;

export function weeklyDue(now: number): Week | null {
  const t = localTime(now, WEEKLY_ZONE);
  if (t.weekday !== 0 || t.minutes < WEEKLY_HOUR * 60) return null;
  return weekOf(shiftDay(t.day, -7), 0);
}

export interface WeekReview extends Week {
  summary: JournalSummary;
  /** Share of the judged trades in the plan, 0 to 1; null when none was judged. */
  planRate: number | null;
  /** The costliest error of the week (or the most frequent when no cost is known). */
  topError: { code: ErrorCode; count: number; costR: number } | null;
}

/** The figures of the trades closed during the week (their closing day, in their account's time zone). */
export function weekReview(trades: StatTrade[], week: Week): WeekReview {
  const inWeek = trades.filter((t) => t.day >= week.start && t.day <= week.end);
  const d = discipline(inWeek);
  const topError = [...d.register].sort((a, b) => a.costR - b.costR || b.count - a.count)[0] ?? null;
  return { ...week, summary: summaryOf(inWeek), planRate: d.rate, topError };
}

/** Points to improve the review offers: the week's errors first, then the usual ones of the book. */
export const FOCUS_IDEAS = [
  "Attendre le déclencheur prévu, sans anticiper",
  "Respecter la perte max du jour",
  "Ne jamais déplacer le stop initial",
  "Garder la taille prévue par le plan",
  "Laisser courir jusqu'à l'objectif",
  "Noter chaque trade le jour même",
];

export function focusOptions(review: WeekReview | null): string[] {
  const fromErrors = review?.topError ? [`Éviter : ${ERROR_LABELS[review.topError.code]}`] : [];
  return [...fromErrors, ...FOCUS_IDEAS];
}
