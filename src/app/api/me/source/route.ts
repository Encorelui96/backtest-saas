import { requireUser } from "@/lib/server/auth";
import { query } from "@/lib/server/db";
import { handle } from "@/lib/server/http";
import { NEW_ACCOUNT_MS, sourceOfBody } from "@/lib/campaign-source";

/**
 * The campaign a browser arrived by, sent once after sign-in (components/campaign-source). Kept only for an account opened
 * in the last day, and only the first time: an old customer who clicks an ad later is not a sign-up from that ad.
 * Always answers 200 so the browser forgets the label either way.
 */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req.headers);
    const s = sourceOfBody(await req.json().catch(() => null));
    if (!s) return Response.json({ recorded: false });
    const rows = await query<{ id: string }>(
      `INSERT INTO signup_sources (user_id, source, medium, campaign)
       SELECT u.id, $2, $3, $4 FROM "user" u WHERE u.id = $1 AND u."createdAt" > now() - make_interval(secs => $5)
       ON CONFLICT (user_id) DO NOTHING
       RETURNING user_id AS id`,
      [user.id, s.source, s.medium, s.campaign, NEW_ACCOUNT_MS / 1000],
    );
    return Response.json({ recorded: rows.length > 0 });
  });
}
