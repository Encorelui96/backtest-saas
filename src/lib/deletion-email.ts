import { BLUE, escapeHtml, GREY, LINE, type BacktestEmail } from "./backtest-email";
import { localePath, translator, type Lang } from "./i18n";

/** The date as the person reads it, in Paris time: « 4 janvier 2027 ». */
export function deletionDay(at: Date, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" }).format(at);
}

/**
 * The receipt of a deletion asked from Mon compte (account-deletion.ts): when it happens, that the account stays open
 * until then, how to cancel it, and, for a subscriber, that the subscription stops by that date without renewing.
 */
export function deletionEmail({ at, subscribed, lang, site }: { at: Date; subscribed: boolean; lang: Lang; site: string }): BacktestEmail {
  const t = translator(lang);
  const day = deletionDay(at, lang);
  const account = `${site}${localePath(lang, "/compte")}#donnees`;
  const title = t("Ton compte sera supprimé le {0}", [day]);
  const lines = [
    t("À cette date, ton compte et toutes ses données (stratégies, backtests, journal, alertes) seront effacés automatiquement."),
    ...(subscribed ? [t("Ton abonnement s'arrête au plus tard à cette date, sans renouvellement.")] : []),
    t("D'ici là, ton compte reste ouvert. Tu as changé d'avis ? Ouvre Mon compte et clique sur « Annuler la suppression »."),
  ];
  const notYou = t("Tu n'as pas demandé cette suppression ? Annule-la et change ton mot de passe.");
  const button = t("Annuler la suppression");

  const html = `<div style="font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#141821;font-size:15px;line-height:1.5;max-width:480px;margin:0 auto;padding:20px 16px">
<div style="font-size:18px;font-weight:700;margin-bottom:18px">Backtest<span style="color:${BLUE}">Lab</span></div>
<div style="font-size:20px;font-weight:700;line-height:1.3;margin-bottom:14px">${escapeHtml(title)}</div>
${lines.map((l) => `<p style="margin:0 0 10px">${escapeHtml(l)}</p>`).join("\n")}
<a href="${escapeHtml(account)}" style="display:block;background:${BLUE};color:#ffffff;text-align:center;text-decoration:none;font-weight:600;padding:12px;border-radius:8px;margin:16px 0 18px">${escapeHtml(button)}</a>
<div style="font-size:12px;color:${GREY};border-top:1px solid ${LINE};padding-top:12px;line-height:1.45">${escapeHtml(notYou)}</div>
</div>`;
  const text = [title, "", ...lines, "", t("{0} : {1}", [button, account]), "", notYou].join("\n");
  return { subject: t("Suppression de ton compte prévue le {0}", [day]), text, html };
}
