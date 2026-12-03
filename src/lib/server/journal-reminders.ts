import "server-only";
import { Resend } from "resend";
import { DEFAULT_LANG, hasLang } from "../i18n";
import { SITE_URL } from "../site";
import { shiftDay, statTrades } from "../journal-stats";
import { weekReview, weeklyDue, type Week } from "../journal-review";
import { weeklyJournalEmail } from "../journal-email";
import { query, queryOne } from "./db";
import { loadJournal } from "./journal";

/**
 * Step 6 of the journal: the Monday e-mail. From 7:00 (Paris) on Monday, each trader who closed a trade during
 * the week that ended, or still has one open, gets the week's review once. Off in Mon compte (« E-mails »).
 * Run by the worker of the alerts (or the single worker), between two tasks; several workers are safe: each
 * account is claimed in the database before its e-mail leaves. Without RESEND_API_KEY and EMAIL_FROM nothing is sent.
 */

const siteUrl = () => (process.env.SITE_HOST ? `https://${process.env.SITE_HOST}` : SITE_URL);

/** How often the worker looks, and how many e-mails at most per look (Resend takes about 2 a second). */
const EVERY_MS = 10 * 60_000;
const PER_TICK = 50;
const GAP_MS = 600;
let last = 0;

interface Candidate {
  id: string;
  email: string;
  lang: string | null;
  focus: string | null;
  focus_week: string | null;
}

/** Errors are logged, never thrown, so the worker's loop goes on. */
export async function journalRemindersTick(now = Date.now()) {
  if (now - last < EVERY_MS) return;
  last = now;
  const week = weeklyDue(now);
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!week || !key || !from) return;
  try {
    const sent = await sendWeekly(week, new Resend(key), from);
    if (sent) console.log(`[journal] ${sent} bilan(s) de la semaine du ${week.start} envoyé(s)`);
  } catch (e) {
    console.error("[journal] bilans du lundi en échec", e);
  }
}

async function sendWeekly(week: Week, resend: Resend, from: string): Promise<number> {
  // A margin of a day each side: the week is cut in each account's own time zone below.
  const since = new Date(`${shiftDay(week.start, -1)}T00:00:00Z`);
  const users = await query<Candidate>(
    `SELECT u.id, u.email, s.journal_focus AS focus, s.journal_focus_week AS focus_week,
            coalesce((SELECT p.lang FROM push_devices p WHERE p.user_id = u.id ORDER BY p.last_seen_at DESC LIMIT 1),
                     (SELECT l.lang FROM telegram_links l WHERE l.user_id = u.id)) AS lang
     FROM "user" u LEFT JOIN user_settings s ON s.user_id = u.id
     WHERE u."emailVerified" AND coalesce(s.journal_emails, true)
       AND s.journal_weekly_sent IS DISTINCT FROM $1
       AND EXISTS (SELECT 1 FROM journal_trades t WHERE t.user_id = u.id AND (t.closed_at IS NULL OR t.closed_at >= $2))
     LIMIT $3`,
    [week.start, since, PER_TICK],
  );
  let sent = 0;
  for (const u of users) {
    // Claimed first: two workers, or the next look, never send the same week twice.
    const claimed = await queryOne<{ user_id: string }>(
      `INSERT INTO user_settings (user_id, journal_weekly_sent) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET journal_weekly_sent = EXCLUDED.journal_weekly_sent
       WHERE user_settings.journal_weekly_sent IS DISTINCT FROM EXCLUDED.journal_weekly_sent AND user_settings.journal_emails
       RETURNING user_id`,
      [u.id, week.start],
    );
    if (!claimed) continue;
    try {
      if (await sendOne(u, week, resend, from)) {
        sent++;
        await new Promise((r) => setTimeout(r, GAP_MS));
      }
    } catch (e) {
      // Released, so the next look tries again.
      await query(`UPDATE user_settings SET journal_weekly_sent = NULL WHERE user_id = $1 AND journal_weekly_sent = $2`, [u.id, week.start]).catch(() => undefined);
      console.error(`[journal] bilan non envoyé pour ${u.id}`, e);
    }
  }
  return sent;
}

async function sendOne(u: Candidate, week: Week, resend: Resend, from: string): Promise<boolean> {
  const journal = await loadJournal(u.id);
  const review = weekReview(statTrades(journal.trades, journal.accounts), week);
  const open = journal.trades.filter((t) => !t.close).map((t) => ({ market: t.market, side: t.side, openedAt: t.openedAt }));
  // Nothing closed and nothing open: no e-mail, the week stays claimed.
  if (!review.summary.closed && !open.length) return false;
  const lang = hasLang(u.lang) ? u.lang : DEFAULT_LANG;
  const focus = u.focus && u.focus_week === shiftDay(week.end, 1) ? u.focus : null;
  const { error } = await resend.emails.send({ from, to: u.email, ...weeklyJournalEmail({ lang, site: siteUrl(), review, focus, open }) });
  if (error) throw new Error(error.message);
  return true;
}
