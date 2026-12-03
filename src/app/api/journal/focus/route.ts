import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { query } from "@/lib/server/db";
import { handle } from "@/lib/server/http";
import { isTimeZone } from "@/lib/journal";
import { focusWeek } from "@/lib/journal-review";

const Body = z.object({
  focus: z.string().trim().min(1).max(120).nullable(),
  timeZone: z.string().refine(isTimeZone),
});

/** The point to improve chosen in the weekly review, for the week the trader works on now (the next one from Saturday). */
export async function PUT(req: Request) {
  return handle(async () => {
    const user = await requireUser(req.headers);
    const { focus, timeZone } = Body.parse(await req.json());
    const week = focus ? focusWeek(Date.now(), timeZone) : null;
    await query(
      `INSERT INTO user_settings (user_id, journal_focus, journal_focus_week) VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE SET journal_focus = EXCLUDED.journal_focus, journal_focus_week = EXCLUDED.journal_focus_week`,
      [user.id, focus, week],
    );
    return Response.json({ focus, week });
  });
}
