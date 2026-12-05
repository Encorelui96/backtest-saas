import { BLUE, escapeHtml, GREY, LINE, percent, RED, type BacktestEmail } from "./backtest-email";
import { fewTrades, FEW_TRADES, rankTests } from "./batch-ranking";
import { localePath, translator, type Lang } from "./i18n";

/**
 * The one e-mail at the end of a batch an AI launched (mcp-batch.ts): never one per test (Gabin, 2026-12-04). The
 * 10 best tests by return ÷ max drawdown, a button to the batch's page, and what didn't run. A service e-mail: no
 * offer or price in it (« Campagnes mail BacktestLab »).
 */

/** A finished test of the batch, as its e-mail and its page show it. */
export interface BatchLine {
  n: number;
  name: string;
  market: string;
  timeframe: string;
  backtestId: string;
  returnPercent: number;
  maxDrawdownPercent: number;
  trades: number;
  totalCosts: number | null;
}

export interface BatchSummary {
  total: number;
  done: BatchLine[];
  failed: { n: number; name: string; market: string; timeframe: string; error: string }[];
  /** Tests that could not start (the month's quota spent), and why. */
  notLaunched: number;
  notLaunchedReason: string | null;
}

/** What a test of the plan holds (mcp-plans.ts PlannedTest), read loosely: results are the AI's JSON. */
interface TestOfPlan {
  strategy: { name: string; symbol: string; interval: string };
  error: string | null;
  skipped?: string | null;
  result: Record<string, unknown> | null;
}

const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);

export function summarizeBatch(tests: readonly TestOfPlan[]): BatchSummary {
  const summary: BatchSummary = { total: tests.length, done: [], failed: [], notLaunched: 0, notLaunchedReason: null };
  tests.forEach((t, i) => {
    const head = { n: i + 1, name: t.strategy.name, market: t.strategy.symbol, timeframe: t.strategy.interval };
    if (t.result) {
      const r = (t.result.results ?? {}) as Record<string, unknown>;
      const costs = (t.result.costs ?? {}) as Record<string, unknown>;
      summary.done.push({
        ...head,
        backtestId: String(t.result.backtest_id ?? ""),
        returnPercent: num(r.totalReturnPercent),
        maxDrawdownPercent: Math.abs(num(r.maxDrawdownPercent)),
        trades: num(r.trades),
        totalCosts: typeof costs.totalCosts === "number" ? costs.totalCosts : null,
      });
    } else if (t.skipped) {
      summary.notLaunched++;
      summary.notLaunchedReason ??= t.skipped;
    } else if (t.error) {
      summary.failed.push({ ...head, error: t.error });
    }
  });
  return summary;
}

export const TOP = 10;

export function batchEmail(b: BatchSummary, batchId: string, lang: Lang, site: string): BacktestEmail {
  const t = translator(lang);
  const url = `${site}${localePath(lang, `/lots/${batchId}`)}`;
  const settings = `${site}${localePath(lang, "/compte")}#emails`;
  const top = rankTests(b.done).slice(0, TOP);
  const reportUrl = (l: BatchLine) => `${site}${localePath(lang, `/backtests/${l.backtestId}`)}`;

  const counts = [t("Tests terminés : {0} sur {1}", [b.done.length, b.total])];
  if (b.failed.length) counts.push(t("En échec : {0}", [b.failed.length]));
  if (b.notLaunched) counts.push(t("Non lancés : {0}", [b.notLaunched]));
  const reason = b.notLaunched && b.notLaunchedReason ? b.notLaunchedReason : null;
  const caption = top.length === 0 ? t("Aucun test n'est allé au bout.") : b.done.length > TOP ? t("Les 10 meilleurs, classés par rendement ÷ baisse max.") : t("Le classement, par rendement ÷ baisse max.");
  const few = top.some(fewTrades) ? t("Moins de {0} trades : résultat peu fiable, placé en bas du classement.", [FEW_TRADES]) : null;
  const costsLine = t("Résultats frais compris (commission, spread, glissement).");
  const disclaimer = t("Résultat d'une simulation sur des données passées : il ne promet aucun gain futur et n'est pas un conseil en investissement.");
  const why = t("Tu reçois cet e-mail car ton IA a lancé ce lot de backtests.");
  const title = t("Ton lot de backtests est terminé");
  const subject = b.total === 1 ? t("Ton lot de 1 backtest est terminé") : t("Ton lot de {0} backtests est terminé", [b.total]);

  const th = (label: string, right = true) => `<th style="padding:6px 4px;font-size:11px;font-weight:600;color:${GREY};text-align:${right ? "right" : "left"}">${escapeHtml(label)}</th>`;
  const rows = top
    .map((l, i) => {
      const tag = fewTrades(l) ? `<div style="font-size:11px;color:#b7791f">${escapeHtml(t("peu de trades"))}</div>` : "";
      return `<tr style="border-top:1px solid ${LINE}">
<td style="padding:8px 4px;font-size:12px;color:${GREY};vertical-align:top">${i + 1}</td>
<td style="padding:8px 4px;vertical-align:top"><a href="${escapeHtml(reportUrl(l))}" style="color:#141821;font-weight:600;text-decoration:none">${escapeHtml(l.name)}</a><div style="font-size:11px;color:${GREY}">${escapeHtml(l.market)} · ${escapeHtml(l.timeframe)}</div>${tag}</td>
<td style="padding:8px 4px;text-align:right;white-space:nowrap;font-weight:700;color:${l.returnPercent < 0 ? RED : "#1f8f4e"};vertical-align:top">${escapeHtml(percent(l.returnPercent, lang))}</td>
<td style="padding:8px 4px;text-align:right;white-space:nowrap;color:${RED};vertical-align:top">${escapeHtml(percent(-l.maxDrawdownPercent, lang))}</td>
<td style="padding:8px 4px;text-align:right;vertical-align:top">${l.trades}</td>
</tr>`;
    })
    .join("");
  const table = top.length
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:13px;margin-bottom:8px"><tr>${th("#", false)}${th(t("Test"), false)}${th(t("Rendement"))}${th(t("Baisse max"))}${th(t("Trades"))}</tr>${rows}</table>`
    : "";
  const small = (s: string) => `<p style="margin:0 0 6px;font-size:12px;color:${GREY}">${escapeHtml(s)}</p>`;

  const html = `<div style="font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#141821;font-size:15px;line-height:1.5;max-width:480px;margin:0 auto;padding:20px 16px">
<div style="font-size:18px;font-weight:700;margin-bottom:18px">Backtest<span style="color:${BLUE}">Lab</span></div>
<div style="font-size:20px;font-weight:700;line-height:1.3;margin-bottom:6px">${escapeHtml(title)}</div>
<div style="color:${GREY};font-size:13px;margin-bottom:16px">${escapeHtml(counts.join(" · "))}${reason ? `<br>${escapeHtml(reason)}` : ""}</div>
<p style="margin:0 0 8px;font-weight:600">${escapeHtml(caption)}</p>
${table}${top.length ? small(costsLine) : ""}${few ? small(few) : ""}
<a href="${escapeHtml(url)}" style="display:block;background:${BLUE};color:#ffffff;text-align:center;text-decoration:none;font-weight:600;padding:12px;border-radius:8px;margin:12px 0 18px">${escapeHtml(t("Voir tout le lot"))}</a>
<div style="font-size:12px;color:${GREY};border-top:1px solid ${LINE};padding-top:12px;line-height:1.45">${escapeHtml(disclaimer)}<br><br>${escapeHtml(why)} <a href="${escapeHtml(settings)}" style="color:${BLUE}">${escapeHtml(t("Désactiver ces e-mails"))}</a></div>
</div>`;

  const text = [
    title,
    counts.join(" · "),
    ...(reason ? [reason] : []),
    "",
    caption,
    ...top.map((l, i) =>
      [
        `${i + 1}. ${l.name} · ${l.market} ${l.timeframe}`,
        t("{0} : {1}", [t("Rendement"), percent(l.returnPercent, lang)]),
        t("{0} : {1}", [t("Baisse max"), percent(-l.maxDrawdownPercent, lang)]),
        t("{0} : {1}", [t("Trades"), String(l.trades)]),
        ...(fewTrades(l) ? [t("peu de trades")] : []),
      ].join(" · "),
    ),
    ...(top.length ? ["", costsLine] : []),
    ...(few ? [few] : []),
    "",
    t("{0} : {1}", [t("Voir tout le lot"), url]),
    "",
    disclaimer,
    `${why} ${t("{0} : {1}", [t("Désactiver ces e-mails"), settings])}`,
  ].join("\n");

  return { subject, text, html };
}
