import { connection } from "next/server";
import { z } from "zod";
import { LEAVE_REASONS } from "@/lib/billing-rules";
import { requireUser } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { langOf, requestInApp } from "@/lib/server/lang";
import { UserError } from "@/lib/server/errors";
import { limitPerMinute } from "@/lib/server/rate-limit";
import { acceptRetention, cancelSubscription, changeOffer, dropPendingChange, resumeSubscription, stripeEnabled, subscriptionPage } from "@/lib/server/stripe";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("change"), plan: z.enum(["trader", "advanced", "pro"]), billing: z.enum(["month", "year"]) }),
  z.object({ action: z.literal("drop-change") }),
  // The reasons are never required: the cancellation goes through without them.
  z.object({ action: z.literal("cancel"), reasons: z.array(z.enum(LEAVE_REASONS)).max(LEAVE_REASONS.length).default([]), comment: z.string().max(1000).optional() }),
  z.object({ action: z.literal("resume") }),
  z.object({ action: z.literal("bonus") }),
]);

/** The signed-in account, on the site only: the phone app sells nothing and manages no subscription (App Store rule 3.1.1). */
async function account(req: Request) {
  const user = await requireUser(req.headers);
  if (await requestInApp()) throw new UserError("La gestion de l'abonnement se fait sur le site backtestlab.fr, pas dans l'app.");
  if (!stripeEnabled()) throw new UserError("Le paiement en ligne n'est pas encore ouvert.");
  return user;
}

/** What the subscription page shows: the offer, its next date, a change waiting, the cancellation bonus. */
export async function GET(req: Request) {
  await connection();
  return handle(async () => {
    const user = await account(req);
    return Response.json({ subscription: await subscriptionPage(user) });
  });
}

/** Changes the offer, drops a change waiting, cancels, takes a cancellation back, or takes the bonus. */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await account(req);
    await limitPerMinute(user.id, "subscription", 10, "Trop de demandes d'affilée : attends une minute.");
    const body = Body.parse(await req.json());
    switch (body.action) {
      case "change":
        return Response.json(await changeOffer(user, { plan: body.plan, billing: body.billing }));
      case "drop-change":
        await dropPendingChange(user);
        return Response.json({ ok: true });
      case "cancel":
        return Response.json(await cancelSubscription(user, { reasons: body.reasons, comment: body.comment }, langOf(req) === "en" ? "en" : "fr"));
      case "resume":
        await resumeSubscription(user);
        return Response.json({ ok: true });
      case "bonus":
        return Response.json(await acceptRetention(user));
      default:
        throw new UserError("Action inconnue.");
    }
  });
}
