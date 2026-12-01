import { requireUser } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { pushEnabled, pushToUser } from "@/lib/server/push";
import { limitPerMinute } from "@/lib/server/rate-limit";
import { translate } from "@/lib/i18n";
import { UserError } from "@/lib/server/errors";

/** "Send a test notification": to each of the account's phones, right away. */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req.headers);
    await limitPerMinute(user.id, "push-test", 3, "Attends une minute avant un nouvel essai.");
    if (!pushEnabled()) throw new UserError("L'envoi des notifications n'est pas encore configuré sur le serveur.");
    const sent = await pushToUser(user.id, (lang) => ({
      title: "Backtest Lab",
      body: translate(lang, "Les notifications marchent sur ce téléphone. Tu en recevras à la fin d'un backtest long et à chaque signal de tes alertes."),
      url: lang === "en" ? "/en/compte" : "/compte",
    }));
    if (sent === 0) throw new UserError("Aucun téléphone n'a reçu la notification. Désactive puis réactive les notifications, et réessaie.");
    return Response.json({ sent });
  });
}
