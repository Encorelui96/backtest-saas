import { requireUser } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { langOf, requestInApp } from "@/lib/server/lang";
import { UserError } from "@/lib/server/errors";
import { limitPerMinute } from "@/lib/server/rate-limit";
import { createPortal, stripeEnabled } from "@/lib/server/stripe";

/** Stripe's page for the card and the invoices; the offer is changed or cancelled on the site's subscription page. */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req.headers);
    if (await requestInApp()) throw new UserError("La gestion de l'abonnement se fait sur le site backtestlab.fr, pas dans l'app.");
    if (!stripeEnabled()) throw new UserError("Le paiement en ligne n'est pas encore ouvert.");
    await limitPerMinute(user.id, "billing-portal", 10, "Trop de demandes d'affilée : attends une minute.");
    const url = await createPortal(user, langOf(req) === "en" ? "en" : "fr");
    if (!url) throw new UserError("Aucun abonnement ni achat sur ce compte.");
    return Response.json({ url });
  });
}
