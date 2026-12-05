import { connection } from "next/server";
import { currentUser, emailLinksEnabled, googleEnabled, hasPassword } from "@/lib/server/auth";
import { query } from "@/lib/server/db";
import { isAdmin, usageOf } from "@/lib/server/quotas";
import { handle } from "@/lib/server/http";
import { billingOpenFor, liveMode, stripeEnabled, subscriptionOf } from "@/lib/server/stripe";
import { deletionOf } from "@/lib/server/account-deletion";

export async function GET(req: Request) {
  await connection();
  return handle(async () => {
    const user = await currentUser(req.headers);
    const [surveyed, interests, settings] = user
      ? await Promise.all([
          query<{ n: string }>("SELECT count(*) AS n FROM feedback WHERE user_id = $1 AND kind = 'pmf'", [user.id]),
          query<{ plan: string }>("SELECT plan FROM plan_interest WHERE user_id = $1", [user.id]),
          query<{ test_emails: boolean; journal_emails: boolean; batch_emails: boolean }>(
            "SELECT test_emails, journal_emails, batch_emails FROM user_settings WHERE user_id = $1",
            [user.id],
          ),
        ])
      : [[], [], []];
    return Response.json({
      user,
      usage: user ? await usageOf(user) : null,
      hasPassword: user ? await hasPassword(req.headers) : false,
      isAdmin: user ? isAdmin(user) : false,
      twoFactor: user?.twoFactorEnabled ?? false,
      surveyAnswered: Number(surveyed[0]?.n ?? 0) > 0,
      interests: interests.map((i) => i.plan),
      testEmails: settings[0]?.test_emails ?? true,
      journalEmails: settings[0]?.journal_emails ?? true,
      batchEmails: settings[0]?.batch_emails ?? true,
      // « Supprimer mon compte » asked: the date the account goes (account-deletion.ts).
      deletionAt: user ? ((await deletionOf(user.id))?.toISOString() ?? null) : null,
      googleEnabled,
      emailLinksEnabled,
      // Online payment: whether this account can pay, in test mode (administrators only), whether it is open to everyone
      // (a visitor can pay once signed in), and the account's subscription.
      billing: user
        ? { open: billingOpenFor(user), test: stripeEnabled() && !liveMode(), live: liveMode(), subscription: stripeEnabled() ? await subscriptionOf(user.id) : null }
        : { open: false, test: false, live: liveMode(), subscription: null },
    });
  });
}
