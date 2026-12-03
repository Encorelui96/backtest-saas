import { connection } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { query } from "@/lib/server/db";
import { handle } from "@/lib/server/http";
import { loadJournal } from "@/lib/server/journal";
import { imageUsage } from "@/lib/server/journal-media";
import { captureUsage, planOf } from "@/lib/server/quotas";

/** The whole journal of the signed-in user, with what the plan allows. */
export async function GET(req: Request) {
  await connection();
  return handle(async () => {
    const user = await requireUser(req.headers);
    const [plan, journal, captures, images, settings] = await Promise.all([
      planOf(user),
      loadJournal(user.id),
      captureUsage(user),
      imageUsage(user),
      query<{ focus: string | null; week: string | null }>("SELECT journal_focus AS focus, journal_focus_week AS week FROM user_settings WHERE user_id = $1", [user.id]),
    ]);
    const focus = settings[0]?.focus && settings[0].week ? { text: settings[0].focus, week: settings[0].week } : null;
    return Response.json({ ...journal, focus, plan: { id: plan.id, label: plan.label, accounts: plan.journalAccounts, dashboard: plan.journalDashboard, captures, images } });
  });
}
