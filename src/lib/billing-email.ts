import type { BacktestEmail } from "./backtest-email";
import { localePath, localeTag, translator, type Lang } from "./i18n";
import { PLANS, type Billing } from "./plans";
import type { PaidPlan } from "./billing-rules";

/**
 * The acknowledgement of a cancellation notified on the site: the law asks the seller to confirm it received the
 * notice and to say when the contract ends and what that changes (Code de la consommation, art. L. 215-1-1).
 */

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const BLUE = "#2f6fed";
const GREY = "#5b6472";
const LINE = "#e3e6ea";

/** "30 décembre 2026": the end date with its year, in Paris time. */
export const longDate = (iso: string, lang: Lang) =>
  new Date(iso).toLocaleDateString(localeTag(lang), { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });

export function cancellationEmail(o: { lang: Lang; site: string; plan: PaidPlan; billing: Billing; endsAt: string | null; reference: string }): BacktestEmail {
  const t = translator(o.lang);
  const offer = `${t(PLANS[o.plan].label)} ${o.billing === "year" ? t("à l'année") : t("au mois")}`;
  const title = t("Ta résiliation est enregistrée");
  const received = t("Nous avons bien reçu ta demande de résiliation de l'offre {0} (référence {1}).", [offer, o.reference]);
  const end = o.endsAt
    ? t("Ton offre reste ouverte jusqu'au {0}, la fin de la période déjà payée. Aucun autre paiement ne sera prélevé.", [longDate(o.endsAt, o.lang)])
    : t("Ton offre reste ouverte jusqu'à la fin de la période déjà payée. Aucun autre paiement ne sera prélevé.");
  const after = t("Ensuite, ton compte repasse en Découverte (gratuit) : tes stratégies, tes backtests et ton journal sont gardés.");
  const changed = t("Tu as changé d'avis ? Tu peux reprendre ton abonnement jusqu'à cette date, en un clic :");
  const button = t("Reprendre mon abonnement");
  const url = `${o.site}${localePath(o.lang, "/compte/abonnement")}`;
  const why = t("Tu reçois cet e-mail parce que tu viens de résilier ton abonnement depuis Mon compte.");

  const text = [title, "", received, "", end, after, "", changed, url, "", why].join("\n");
  const html = `<div style="font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#141821;font-size:15px;line-height:1.5;max-width:480px;margin:0 auto;padding:20px 16px">
<div style="font-size:18px;font-weight:700;margin-bottom:18px">Backtest<span style="color:${BLUE}">Lab</span></div>
<div style="font-size:20px;font-weight:700;line-height:1.3;margin-bottom:10px">${escapeHtml(title)}</div>
<p style="margin:0 0 12px">${escapeHtml(received)}</p>
<p style="margin:0 0 12px">${escapeHtml(end)} ${escapeHtml(after)}</p>
<p style="margin:0 0 12px">${escapeHtml(changed)}</p>
<a href="${escapeHtml(url)}" style="display:block;background:${BLUE};color:#ffffff;text-align:center;text-decoration:none;font-weight:600;padding:12px;border-radius:8px;margin-bottom:18px">${escapeHtml(button)}</a>
<div style="font-size:12px;color:${GREY};border-top:1px solid ${LINE};padding-top:12px;line-height:1.45">${escapeHtml(why)}</div>
</div>`;
  return { subject: title, text, html };
}
