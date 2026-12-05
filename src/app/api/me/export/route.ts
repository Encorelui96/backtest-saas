import { connection } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { query } from "@/lib/server/db";
import { handle } from "@/lib/server/http";

/** Right of access and portability: everything stored about the signed-in user, as a JSON file. */
export async function GET(req: Request) {
  await connection();
  return handle(async () => {
    const user = await requireUser(req.headers);
    const [account, plan, strategies, backtests, usage, sessions, feedback, interest, marketRequests, settings, telegram, alerts, credits, journalAccounts, journalSetups, journalTrades, journalNotes, journalImages, pushDevices, subscriptions, consents, cancellations, retention, walkForwards, deletion] =
      await Promise.all([
        query(`SELECT email, name, "createdAt" AS created_at FROM "user" WHERE id = $1`, [user.id]),
        query("SELECT plan, updated_at FROM plans WHERE user_id = $1", [user.id]),
        query("SELECT name, json AS rules, source_text AS description, created_at, updated_at FROM strategies WHERE user_id = $1 ORDER BY created_at", [user.id]),
        // The full reports can weigh several MB each and are recomputable: the export keeps the settings and the results summary.
        query("SELECT name, strategy, config, summary, created_at FROM backtests WHERE user_id = $1 ORDER BY created_at", [user.id]),
        query("SELECT kind, created_at FROM usage_events WHERE user_id = $1 ORDER BY created_at", [user.id]),
        query(`SELECT "createdAt" AS created_at, "expiresAt" AS expires_at, "ipAddress" AS ip_address, "userAgent" AS user_agent FROM session WHERE "userId" = $1`, [user.id]),
        query("SELECT kind, answer, comment, created_at FROM feedback WHERE user_id = $1", [user.id]),
        query("SELECT plan, billing, created_at FROM plan_interest WHERE user_id = $1", [user.id]),
        query("SELECT market, created_at FROM market_requests WHERE user_id = $1 ORDER BY created_at", [user.id]),
        query("SELECT test_emails, journal_emails, batch_emails, journal_focus, journal_focus_week FROM user_settings WHERE user_id = $1", [user.id]),
        query("SELECT chat_id, username, linked_at FROM telegram_links WHERE user_id = $1", [user.id]),
        query(
          `SELECT s.name AS strategy, a.enabled, a.last_signal_at, a.created_at FROM alerts a JOIN strategies s ON s.id = a.strategy_id
           WHERE a.user_id = $1 ORDER BY a.created_at`,
          [user.id],
        ),
        query("SELECT kind, delta, reason, created_at FROM credit_ledger WHERE user_id = $1 ORDER BY created_at", [user.id]),
        query(`SELECT id, name, kind, currency, capital, risk_pct, max_daily_loss_r, max_trades_day, trading_days, session_start, session_end, time_zone, archived, created_at, challenge
           FROM journal_accounts WHERE user_id = $1 ORDER BY created_at`, [user.id]),
        query("SELECT id, name, description, strategy_id, archived, created_at, compare_backtest_id, compared_at FROM journal_setups WHERE user_id = $1 ORDER BY created_at", [user.id]),
        // Every column but the owner: the trades are the trader's own notes.
        query("SELECT * FROM journal_trades WHERE user_id = $1 ORDER BY opened_at", [user.id]).then((rows) =>
          rows.map((t) => {
            delete t.user_id;
            return t;
          }),
        ),
        query("SELECT to_char(day, 'YYYY-MM-DD') AS day, text, updated_at FROM journal_notes WHERE user_id = $1 ORDER BY day", [user.id]),
        // The chart images themselves stay in the journal, where each one opens: listing them keeps the file light.
        query("SELECT id, trade_id, to_char(note_day, 'YYYY-MM-DD') AS note_day, bytes, created_at FROM journal_images WHERE user_id = $1 ORDER BY created_at", [user.id]),
        query("SELECT platform, lang, created_at, last_seen_at FROM push_devices WHERE user_id = $1 ORDER BY created_at", [user.id]),
        // Card details stay at Stripe: the site only knows the subscription's state.
        query("SELECT plan, billing, status, current_period_end, cancel_at_period_end, livemode, updated_at FROM subscriptions WHERE user_id = $1 ORDER BY updated_at", [user.id]),
        query("SELECT item, terms_version, accepted_at FROM billing_consents WHERE user_id = $1 ORDER BY accepted_at", [user.id]),
        query("SELECT plan, billing, ends_at, reasons, comment, livemode, created_at FROM cancellations WHERE user_id = $1 ORDER BY created_at", [user.id]),
        query("SELECT livemode, accepted_at FROM retention_offers WHERE user_id = $1", [user.id]),
        query("SELECT backtest_id, settings, result, created_at FROM walk_forwards WHERE user_id = $1 ORDER BY created_at", [user.id]),
        query("SELECT requested_at, delete_at FROM account_deletions WHERE user_id = $1", [user.id]),
      ]);
    const data = {
      exportedAt: new Date().toISOString(),
      account: account[0] ?? null,
      plan: plan[0] ?? { plan: "free" },
      strategies,
      backtests,
      walkForwards,
      accountDeletion: deletion[0] ?? null,
      usage,
      sessions,
      feedback,
      planInterest: interest,
      marketRequests,
      settings: settings[0] ?? { test_emails: true, journal_emails: true, batch_emails: true, journal_focus: null, journal_focus_week: null },
      telegram: telegram[0] ?? null,
      alerts,
      credits,
      journal: { accounts: journalAccounts, setups: journalSetups, trades: journalTrades, notes: journalNotes, images: journalImages },
      notificationPhones: pushDevices,
      payment: { subscriptions, acceptedTerms: consents, cancellations, cancellationBonus: retention },
    };
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="backtest-lab-mes-donnees-${new Date().toISOString().slice(0, 10)}.json"`,
        "cache-control": "no-store",
      },
    });
  });
}
