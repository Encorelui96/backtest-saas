import { tr, type T } from "@/lib/i18n";
import { market } from "@/lib/markets";
import { COMPARATOR_LABELS, operandLabel } from "./describe";
import type { BacktestConfig, Group, Strategy } from "./schema";

/**
 * A test's rules written out to be read, and followed by hand on a chart: the report's "Stratégie" tab,
 * and its "Copier le résumé" text. Under the report so a user who ran fifty tests sees what each one tested
 * without opening the editor.
 */

export interface Line {
  label: string;
  value: string;
}

/** One rule: fires when every condition of one of its groups is true. Each group is a list of conditions. */
export interface Rule {
  title: string;
  tone: "up" | "down" | "neutral";
  groups: string[][];
}

export interface StrategySummary {
  about: Line[];
  entries: Rule[];
  /** Entry filters: hours and days. Empty when entries are allowed at any time. */
  filters: Line[];
  exits: Line[];
  exitRules: Rule[];
  sizing: Line[];
  test: Line[];
}

export interface Formats {
  t?: T;
  /** A plain number, in the page's language (0,5 in French). */
  n?: (x: number) => string;
  money?: (x: number) => string;
  date?: (t: number) => string;
}

const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

const conditionsOf = (groups: Group[], t: T) =>
  groups.filter((g) => g.conditions.length).map((g) => g.conditions.map((c) => `${operandLabel(c.left, t)} ${t(COMPARATOR_LABELS[c.op])} ${operandLabel(c.right, t)}`));

export function strategySummary(s: Strategy, config: BacktestConfig | null, period: { from: number; to: number } | null, f: Formats = {}): StrategySummary {
  const t = f.t ?? tr;
  const n = f.n ?? ((x: number) => String(x));
  const money = f.money ?? ((x: number) => `${n(x)} $`);
  const date = f.date ?? ((x: number) => new Date(x).toISOString().slice(0, 10));
  const long = s.direction !== "short";
  const short = s.direction !== "long";
  const hasStop = s.stop.type !== "none";
  const m = market(s.symbol);

  const about: Line[] = [
    { label: t("Marché"), value: m ? `${s.symbol} · ${t(m.label)}` : s.symbol },
    { label: t("Unité de temps"), value: s.interval },
    { label: t("Sens"), value: s.direction === "long" ? t("Achat seulement") : s.direction === "short" ? t("Vente à découvert seulement") : t("Achat et vente à découvert") },
    { label: t("Fuseau horaire"), value: s.timezone },
  ];

  const entries: Rule[] = [
    ...(long ? [{ title: t("Acheter quand"), tone: "up" as const, groups: conditionsOf(s.entryLong, t) }] : []),
    ...(short ? [{ title: t("Vendre à découvert quand"), tone: "down" as const, groups: conditionsOf(s.entryShort, t) }] : []),
  ];

  const filters: Line[] = [];
  if (s.tradingWindow) filters.push({ label: t("Heures d'entrée"), value: t("entre {0} et {1}", [s.tradingWindow.start, s.tradingWindow.end]) });
  const days = [...new Set(s.tradingDays)].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b);
  if (days.length && days.length < 7) filters.push({ label: t("Jours d'entrée"), value: days.map((d) => t(DAYS[d - 1])).join(", ") });

  const atr = (x: { value: number | null; atrPeriod: number | null }) => `${n(x.value ?? 0)} × ATR(${x.atrPeriod ?? 14})`;
  const stop = (() => {
    switch (s.stop.type) {
      case "percent":
        return t("à {0} % du prix d'entrée", [n(s.stop.value ?? 0)]);
      case "atr":
        return t("à {0} du prix d'entrée", [atr(s.stop)]);
      case "swing":
        return t("au-delà du plus bas (achat) ou du plus haut (vente) des {0} dernières bougies", [s.stop.value ?? 0]);
      default:
        return t("aucun : une seule perte peut être énorme");
    }
  })();
  const target = (() => {
    switch (s.takeProfit.type) {
      case "percent":
        return t("à {0} % du prix d'entrée", [n(s.takeProfit.value ?? 0)]);
      case "atr":
        return t("à {0} du prix d'entrée", [atr(s.takeProfit)]);
      case "r_multiple":
        return t("{0} R, soit {0} fois la distance du stop", [n(s.takeProfit.value ?? 0)]);
      case "swing":
        return t("au plus haut (achat) ou au plus bas (vente) des {0} dernières bougies", [s.takeProfit.value ?? 0]);
      default:
        return t("aucun");
    }
  })();
  const exits: Line[] = [
    { label: t("Stop"), value: stop },
    { label: t("Objectif"), value: target },
  ];
  if (s.trailingStop.type !== "none")
    exits.push({ label: t("Stop suiveur"), value: s.trailingStop.type === "percent" ? t("suit le prix à {0} %", [n(s.trailingStop.value ?? 0)]) : t("suit le prix à {0}", [atr(s.trailingStop)]) });
  if (s.breakEvenAtR) exits.push({ label: t("Point mort"), value: t("stop ramené au prix d'entrée dès +{0} R", [n(s.breakEvenAtR)]) });
  if (s.maxBarsInTrade) exits.push({ label: t("Durée max"), value: t("{0} bougies, puis sortie", [s.maxBarsInTrade]) });
  if (s.exitAtTime) exits.push({ label: t("Tout fermer à"), value: s.exitAtTime });

  const exitRules: Rule[] = [
    ...(long && conditionsOf(s.exitLong, t).length ? [{ title: t("Sortir d'un achat quand"), tone: "neutral" as const, groups: conditionsOf(s.exitLong, t) }] : []),
    ...(short && conditionsOf(s.exitShort, t).length ? [{ title: t("Sortir d'une vente quand"), tone: "neutral" as const, groups: conditionsOf(s.exitShort, t) }] : []),
  ];

  const sizing: Line[] = hasStop
    ? [{ label: t("Risque par trade"), value: t("{0} % du capital, perdu si le stop est touché", [n(s.riskPerTradePercent)]) }]
    : [{ label: t("Taille de position"), value: t("{0} % du capital", [n(s.positionSizePercent)]) }];
  sizing.push({ label: t("Levier max"), value: `× ${n(s.maxLeverage)}` });

  const test: Line[] = [];
  if (period) test.push({ label: t("Période"), value: `${date(period.from)} → ${date(period.to)}` });
  if (config) {
    test.push({ label: t("Capital de départ"), value: money(config.initialCapital) });
    test.push({ label: t("Frais"), value: t("{0} % par côté", [n(config.feePercent)]) });
    if (config.spreadPercent) test.push({ label: t("Spread"), value: t("{0} %", [n(config.spreadPercent)]) });
    if (config.slippagePercent) test.push({ label: t("Glissement"), value: t("{0} %", [n(config.slippagePercent)]) });
    if (config.fundingPercentPer8h) test.push({ label: t("Financement"), value: t("{0} % par 8 h", [n(config.fundingPercentPer8h)]) });
  }

  return { about, entries, filters, exits, exitRules, sizing, test };
}

/** "RSI(2) < 10 et Clôture > MM(200)", "…, ou …": one rule on one line. */
export function ruleText(rule: Rule, t: T = tr) {
  return rule.groups.map((g) => g.join(t(" et "))).join(t(", ou "));
}

/** The summary as plain text, to paste in notes or a trading journal. */
export function summaryText(name: string, description: string, s: StrategySummary, t: T = tr): string {
  const lines = (ls: Line[]) => ls.map((l) => `- ${l.label} : ${l.value}`);
  const rules = (rs: Rule[]) => rs.map((r) => `- ${r.title} : ${r.groups.length ? ruleText(r, t) : t("aucune règle")}`);
  const out = [name];
  if (description.trim()) out.push(description.trim());
  out.push("", ...lines(s.about));
  out.push("", t("Entrées"), ...rules(s.entries), ...lines(s.filters));
  out.push(t("Ordre passé à l'ouverture de la bougie qui suit le signal (règles lues à la clôture)."));
  out.push("", t("Sorties"), ...lines(s.exits), ...rules(s.exitRules));
  out.push("", t("Taille des positions"), ...lines(s.sizing));
  if (s.test.length) out.push("", t("Conditions du test"), ...lines(s.test));
  return out.join("\n");
}
