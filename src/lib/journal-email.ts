import { localePath, localeTag, translateText, translator, type Lang } from "./i18n";
import { ERROR_LABELS } from "./journal";
import type { WeekReview } from "./journal-review";

/** The journal's Monday e-mail (step 6): the week's review, the point chosen for the new week, and the trades still open. */

export interface JournalEmail {
  subject: string;
  text: string;
  html: string;
}

export interface OpenTradeLine {
  market: string;
  side: "long" | "short";
  openedAt: number;
}

export interface WeeklyInput {
  lang: Lang;
  /** The site's address, without a final slash. */
  site: string;
  review: WeekReview;
  /** The point to improve chosen for the week that starts, if any. */
  focus: string | null;
  open: OpenTradeLine[];
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const BLUE = "#2f6fed";
const RED = "#d13b3b";
const GREEN = "#16a34a";
const GREY = "#5b6472";
const LINE = "#e3e6ea";
const INK = "#141821";

/** Open trades listed in the e-mail; the rest are counted. */
export const OPEN_SHOWN = 5;

function signedR(x: number | null, lang: Lang) {
  if (x === null || !Number.isFinite(x)) return "—";
  const s = Math.abs(x).toLocaleString(localeTag(lang), { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  return `${x > 0 ? "+" : x < 0 ? "−" : ""}${s} R`;
}

function share(x: number | null, lang: Lang) {
  if (x === null) return "—";
  const s = Math.round(x * 100).toLocaleString(localeTag(lang));
  return lang === "en" ? `${s}%` : `${s} %`;
}

export function weeklyJournalEmail(input: WeeklyInput): JournalEmail {
  const { lang, site, review, focus, open } = input;
  const t = translator(lang);
  const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(localeTag(lang), { day: "numeric", month: "long", timeZone: "UTC" });
  const when = (ms: number) => new Date(ms).toLocaleDateString(localeTag(lang), { day: "numeric", month: "short", timeZone: "Europe/Paris" });
  const journalUrl = `${site}${localePath(lang, "/journal")}`;
  const settingsUrl = `${site}${localePath(lang, "/compte")}#emails`;
  const s = review.summary;
  const title = t("Ta semaine de trading");
  const period = t("Du {0} au {1}", [day(review.start), day(review.end)]);

  const stats = [
    { label: t("Trades clôturés"), value: String(s.closed), color: INK },
    { label: t("Résultat"), value: signedR(s.totalR, lang), color: s.totalR < 0 ? RED : s.totalR > 0 ? GREEN : INK },
    { label: t("Gagnants"), value: share(s.winRate, lang), color: INK },
    { label: t("Dans le plan"), value: share(review.planRate, lang), color: INK },
  ];
  const lines: { text: string; html: string }[] = [];
  if (!s.closed) lines.push({ text: t("Aucun trade clôturé cette semaine."), html: escapeHtml(t("Aucun trade clôturé cette semaine.")) });
  if (review.topError) {
    const e = t("Ton erreur la plus coûteuse : {0} ({1} fois, {2}).", [t(ERROR_LABELS[review.topError.code]), review.topError.count, signedR(review.topError.costR, lang)]);
    lines.push({ text: e, html: escapeHtml(e) });
  }
  if (focus) {
    const f = t("Ton point à travailler cette semaine : {0}", [translateText(lang, focus)]);
    lines.push({ text: f, html: `<b>${escapeHtml(f)}</b>` });
  }
  const openLine = (o: OpenTradeLine) => t("{0} · {1} · ouvert le {2}", [o.market, o.side === "long" ? t("Achat") : t("Vente"), when(o.openedAt)]);
  const openTitle = open.length === 1 ? t("1 trade encore ouvert") : t("{0} trades encore ouverts", [open.length]);
  const openMore = open.length > OPEN_SHOWN ? t("et {0} autres", [open.length - OPEN_SHOWN]) : null;
  const openHint = t("Si tu en es sorti, clôture-le dans le journal : ses chiffres comptent dès qu'il est clôturé.");

  const cells = stats
    .map(
      (x, i) =>
        `<td width="25%" style="padding:10px 4px;text-align:center;font-size:11px;color:${GREY}${i ? `;border-left:1px solid ${LINE}` : ""}"><div style="font-size:16px;font-weight:700;color:${x.color};white-space:nowrap">${escapeHtml(x.value)}</div>${escapeHtml(x.label)}</td>`,
    )
    .join("");
  const table = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid ${LINE};border-radius:10px;border-collapse:separate;margin-bottom:14px"><tr>${cells}</tr></table>`;
  const notes = lines.map((l) => `<p style="margin:0 0 10px">${l.html}</p>`).join("");
  const openBlock = open.length
    ? `<div style="margin:6px 0 16px;padding:10px 12px;border:1px solid ${LINE};border-radius:10px"><div style="font-weight:600;margin-bottom:4px">${escapeHtml(openTitle)}</div>${open
        .slice(0, OPEN_SHOWN)
        .map((o) => `<div style="font-size:13px;color:${GREY}">${escapeHtml(openLine(o))}</div>`)
        .join("")}${openMore ? `<div style="font-size:13px;color:${GREY}">${escapeHtml(openMore)}</div>` : ""}<div style="font-size:12px;color:${GREY};margin-top:6px">${escapeHtml(openHint)}</div></div>`
    : "";
  const why = t("Tu reçois ce bilan le lundi car tu tiens ton journal de trading sur Backtest Lab.");
  const off = t("Désactiver ces e-mails");

  return {
    subject: open.length && !s.closed ? t("Ton journal : {0}", [openTitle]) : t("Ton journal de la semaine : {0}", [signedR(s.totalR, lang)]),
    text: [
      title,
      period,
      "",
      ...stats.map((x) => t("{0} : {1}", [x.label, x.value])),
      ...(lines.length ? ["", ...lines.map((l) => l.text)] : []),
      ...(open.length ? ["", openTitle, ...open.slice(0, OPEN_SHOWN).map(openLine), ...(openMore ? [openMore] : []), openHint] : []),
      "",
      t("{0} : {1}", [t("Ouvrir mon journal"), journalUrl]),
      "",
      `${why} ${t("{0} : {1}", [off, settingsUrl])}`,
    ].join("\n"),
    html: `<div style="font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:${INK};font-size:15px;line-height:1.5;max-width:480px;margin:0 auto;padding:20px 16px">
<div style="font-size:18px;font-weight:700;margin-bottom:18px">Backtest<span style="color:${BLUE}">Lab</span></div>
<div style="font-size:20px;font-weight:700;line-height:1.3;margin-bottom:6px">${escapeHtml(title)}</div>
<div style="color:${GREY};font-size:13px;margin-bottom:16px">${escapeHtml(period)}</div>
${table}${notes}${openBlock}
<a href="${escapeHtml(journalUrl)}" style="display:block;background:${BLUE};color:#ffffff;text-align:center;text-decoration:none;font-weight:600;padding:12px;border-radius:8px;margin:8px 0 18px">${escapeHtml(t("Ouvrir mon journal"))}</a>
<div style="font-size:12px;color:${GREY};border-top:1px solid ${LINE};padding-top:12px;line-height:1.45">${escapeHtml(why)} <a href="${escapeHtml(settingsUrl)}" style="color:${BLUE}">${escapeHtml(off)}</a></div>
</div>`,
  };
}
