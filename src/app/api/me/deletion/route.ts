import { z } from "zod";
import { cancelDeletion, scheduleDeletion } from "@/lib/server/account-deletion";
import { hasPassword, passwordMatches, requireUser, sessionIsFresh } from "@/lib/server/auth";
import { UserError } from "@/lib/server/errors";
import { handle } from "@/lib/server/http";
import { langOf } from "@/lib/server/lang";
import { limitPerMinute } from "@/lib/server/rate-limit";
import { StripeError } from "@/lib/server/stripe";

const Body = z.object({ password: z.string().max(200).optional() });

/**
 * « Supprimer mon compte »: schedules the deletion (account-deletion.ts) and answers its date. The same checks as
 * the old immediate deletion: the password, or for an account without one a session opened in the last day.
 */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req.headers);
    await limitPerMinute(user.id, "account-delete", 5, "Trop d'essais : réessaie dans une minute.");
    const { password } = Body.parse(await req.json().catch(() => ({})));
    if (await hasPassword(req.headers)) {
      if (!password || !(await passwordMatches(req.headers, password))) throw new UserError("Mot de passe incorrect.");
    } else if (!(await sessionIsFresh(req.headers))) {
      throw new UserError("Par sécurité, déconnecte-toi puis reconnecte-toi avant de supprimer ton compte.");
    }
    try {
      const at = await scheduleDeletion(user, langOf(req));
      return Response.json({ deleteAt: at.toISOString() });
    } catch (e) {
      if (!(e instanceof StripeError)) throw e;
      console.error(`[stripe] fin d'abonnement non programmée pour la suppression du compte ${user.id} :`, e);
      throw new UserError("Ton abonnement n'a pas pu être arrêté, ta demande de suppression n'est donc pas enregistrée. Réessaie dans un moment.");
    }
  });
}

/** « Annuler la suppression »: the account stays, its subscription goes back to how it was. */
export async function DELETE(req: Request) {
  return handle(async () => {
    const user = await requireUser(req.headers);
    try {
      await cancelDeletion(user.id);
    } catch (e) {
      if (!(e instanceof StripeError)) throw e;
      console.error(`[stripe] abonnement non rétabli à l'annulation de la suppression du compte ${user.id} :`, e);
      throw new UserError("Ton abonnement n'a pas pu être rétabli, la suppression reste donc prévue. Réessaie dans un moment.");
    }
    return Response.json({ ok: true });
  });
}
