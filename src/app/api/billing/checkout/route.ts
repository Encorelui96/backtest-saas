import { z } from "zod";
import { localePath } from "@/lib/i18n";
import { PACK_IDS } from "@/lib/plans";
import { planOf } from "@/lib/server/quotas";
import { requireUser } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { langOf, requestInApp } from "@/lib/server/lang";
import { UserError } from "@/lib/server/errors";
import { limitPerMinute } from "@/lib/server/rate-limit";
import { billingOpenFor, createCheckout, promoRefusal, subscriptionOf, type Item } from "@/lib/server/stripe";
import { deletionOf } from "@/lib/server/account-deletion";

const Body = z.intersection(
  // The buyer ticked the terms of sale and asked for immediate access: the page refuses to pay otherwise.
  // An optional promotional code, checked below; empty means none.
  z.object({ consent: z.literal(true), promo: z.string().max(40).optional() }),
  z.union([
    z.object({ plan: z.enum(["trader", "advanced", "pro"]), billing: z.enum(["month", "year"]) }),
    z.object({ pack: z.enum(PACK_IDS) }),
  ]),
);

/**
 * Opens Stripe's payment page for an offer or a recharge and answers its address. An account that already
 * subscribes is sent to the site's subscription page instead (/compte/abonnement), where the offer is changed.
 */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req.headers);
    // Nothing is sold inside the phone app (App Store rule 3.1.1): its pages never show this, the server refuses it too.
    if (await requestInApp()) throw new UserError("Le paiement se fait sur le site backtestlab.fr, pas dans l'app.");
    if (!billingOpenFor(user)) throw new UserError("Le paiement en ligne n'est pas encore ouvert.");
    await limitPerMinute(user.id, "checkout", 10, "Trop de demandes d'affilée : attends une minute.");
    const body = Body.parse(await req.json());
    const lang = langOf(req) === "en" ? "en" : "fr";
    const item: Item = "pack" in body ? { kind: "pack", pack: body.pack } : { kind: "plan", plan: body.plan, billing: body.billing };
    // Recharges top up a subscription: the free offer is pointed to the Trader offer instead.
    if (item.kind === "pack" && (await planOf(user)).id === "free") throw new UserError("Les recharges sont réservées aux abonnés : choisis d'abord une offre.");
    // Already subscribed: the offer is changed on the site's subscription page, without paying twice.
    if (item.kind === "plan" && (await subscriptionOf(user.id))) {
      return Response.json({ url: localePath(lang, `/compte/abonnement?offre=${item.plan}&periode=${item.billing}`), subscription: true });
    }
    const code = body.promo?.trim();
    if (code) {
      const refusal = await promoRefusal(user.id, code, item);
      if (refusal) throw new UserError(refusal);
    }
    // An account waiting for its deletion buys nothing: it would pay for an account about to go.
    if (await deletionOf(user.id)) throw new UserError("La suppression de ton compte est prévue : annule-la d'abord dans Mon compte.");
    return Response.json({ url: await createCheckout(user, item, lang, Boolean(code)) });
  });
}
