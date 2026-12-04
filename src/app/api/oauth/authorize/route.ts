import { connection, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { checkAuthorizeRequest, issueCode, withParams } from "@/lib/server/oauth";
import { planOf } from "@/lib/server/quotas";

/**
 * Behind the "Autoriser" page (/autoriser-ia), for the signed-in user. GET says who asks and whether the plan
 * allows it; POST records the answer and gives the address to go back to the app. The page navigates there
 * itself: a form can't redirect to another site under the policy form-action 'self'.
 */
export async function GET(req: NextRequest) {
  await connection();
  return handle(async () => {
    const user = await requireUser(req.headers);
    const checked = await checkAuthorizeRequest(Object.fromEntries(req.nextUrl.searchParams));
    if ("problem" in checked) return Response.json(checked);
    const plan = await planOf(user);
    return Response.json({
      client: checked.request.client.name,
      redirectHost: new URL(checked.request.redirectUri).host,
      allowed: plan.mcp,
      plan: plan.label,
      backtestsPerMonth: plan.backtestsPerMonth,
      email: user.email,
    });
  });
}

const Body = z.object({ params: z.record(z.string(), z.string()), approve: z.boolean() });

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req.headers);
    const body = Body.parse(await req.json());
    const checked = await checkAuthorizeRequest(body.params);
    if ("problem" in checked) return Response.json(checked);
    const r = checked.request;
    const plan = await planOf(user);
    if (!body.approve || !plan.mcp) {
      return Response.json({ redirect: withParams(r.redirectUri, { error: "access_denied", error_description: "The user didn't authorize the connection.", state: r.state }) });
    }
    return Response.json({ redirect: await issueCode(user.id, r) });
  });
}
