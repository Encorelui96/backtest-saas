import "server-only";
import { Resend } from "resend";
import { deletionEmail } from "../deletion-email";
import type { Lang } from "../i18n";
import { alertAdmins } from "./admin-alert";
import type { SessionUser } from "./auth";
import { query, queryOne, transaction } from "./db";
import { cancelSubscriptionsOf, endSubscriptionBy, restoreSubscription, siteUrl, subscriptionOf, type SubscriptionEnd } from "./stripe";

/**
 * « Supprimer mon compte » schedules the deletion instead of doing it at once (Gabin, 2026-12-05): deleted and created
 * again with the same address, an account got its month's quota back. The account stays open and the deletion can
 * be cancelled from Mon compte until its date: the end of the subscription, or 30 days after the request at most
 * (also for a yearly subscription, ended then without refund). On that date the worker deletes the account and,
 * through ON DELETE CASCADE, all its data; a new account with the address then starts from zero.
 */

export const DELETION_DAYS = 30;
const DAY_MS = 86_400_000;

/** The end of the running subscription if it comes within 30 days, else 30 days from now. */
export function deletionDate(now: Date, periodEnd: Date | null): Date {
  const latest = new Date(now.getTime() + DELETION_DAYS * DAY_MS);
  return periodEnd && periodEnd > now && periodEnd < latest ? periodEnd : latest;
}

/** When the account will be deleted, if a deletion was asked. */
export async function deletionOf(userId: string): Promise<Date | null> {
  const row = await queryOne<{ delete_at: Date }>("SELECT delete_at FROM account_deletions WHERE user_id = $1", [userId]);
  return row ? new Date(row.delete_at) : null;
}

/**
 * Schedules the deletion of the account and stops its subscription from running past that date; a second request
 * keeps the first date. Answers the date. A subscription Stripe refuses to change leaves nothing scheduled.
 */
export async function scheduleDeletion(user: SessionUser, lang: Lang, now = new Date()): Promise<Date> {
  const already = await deletionOf(user.id);
  if (already) return already;
  const sub = await subscriptionOf(user.id);
  const at = deletionDate(now, sub?.periodEnd ? new Date(sub.periodEnd) : null);
  const end = await endSubscriptionBy(user.id, at);
  const row = await queryOne<{ delete_at: Date }>(
    `INSERT INTO account_deletions (user_id, delete_at, subscription_end) VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO NOTHING RETURNING delete_at`,
    [user.id, at, end ? JSON.stringify(end) : null],
  );
  // Another request got there first: its date stands.
  if (!row) return (await deletionOf(user.id)) ?? at;
  await sendDeletionEmail(user.email, at, Boolean(sub), lang).catch((e) => console.error(`[compte] e-mail de suppression non envoyé à ${user.id}`, e));
  return at;
}

/** Takes back a deletion asked: the account stays, its subscription goes back to how it was. False if none was asked. */
export async function cancelDeletion(userId: string): Promise<boolean> {
  const row = await queryOne<{ subscription_end: SubscriptionEnd | null }>("SELECT subscription_end FROM account_deletions WHERE user_id = $1", [userId]);
  if (!row) return false;
  // The subscription first: if Stripe refuses, the deletion stays asked and the person can try again.
  if (row.subscription_end) await restoreSubscription(row.subscription_end);
  await query("DELETE FROM account_deletions WHERE user_id = $1", [userId]);
  return true;
}

async function sendDeletionEmail(to: string, at: Date, subscribed: boolean, lang: Lang) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) return;
  const { error } = await new Resend(key).emails.send({ from, to, ...deletionEmail({ at, subscribed, lang, site: siteUrl() }) });
  if (error) throw new Error(error.message);
}

/**
 * Deletes one account and everything it holds. The sign-in tables are emptied first in case they don't cascade; the
 * app's tables all reference "user" with ON DELETE CASCADE. Stripe keeps the customer and its invoices, as the law asks.
 */
async function deleteAccount(userId: string) {
  // Anything still running at Stripe stops now (the request already set its end by this date).
  await cancelSubscriptionsOf(userId);
  await transaction(async (client) => {
    await client.query(`DELETE FROM session WHERE "userId" = $1`, [userId]);
    await client.query(`DELETE FROM account WHERE "userId" = $1`, [userId]);
    const { rows } = await client.query<{ present: boolean }>(`SELECT to_regclass('"twoFactor"') IS NOT NULL AS present`);
    if (rows[0]?.present) await client.query(`DELETE FROM "twoFactor" WHERE "userId" = $1`, [userId]);
    await client.query(`DELETE FROM "user" WHERE id = $1`, [userId]);
  });
}

/** Deletes the accounts whose date has come; one that fails is retried on the next round. Answers how many went. */
export async function deleteDueAccounts(now = new Date()): Promise<number> {
  const due = await query<{ user_id: string }>("SELECT user_id FROM account_deletions WHERE delete_at <= $1 ORDER BY delete_at LIMIT 50", [now]);
  let done = 0;
  for (const { user_id } of due) {
    try {
      await deleteAccount(user_id);
      done++;
    } catch (e) {
      console.error(`[compte] suppression de ${user_id} reportée`, e);
      alertAdmins("worker", `suppression du compte ${user_id}`, e);
    }
  }
  return done;
}

const TICK_MS = 3_600_000;
let lastTick = 0;

/** From the worker's idle loop: the accounts due are deleted within the hour of their date. */
export async function accountDeletionTick(now = Date.now()) {
  if (now - lastTick < TICK_MS) return;
  lastTick = now;
  const n = await deleteDueAccounts(new Date(now));
  if (n) console.log(`[compte] ${n} compte(s) supprimé(s) à leur date`);
}
