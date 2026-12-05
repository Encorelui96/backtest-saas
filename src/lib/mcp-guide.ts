import { translator, type Lang, type T } from "./i18n";
import { MARKETS, market } from "./markets";
import type { Plan } from "./plans";
import { COMPARATOR_LABELS, INDICATOR_LABELS, operandLabel, stopLabel, targetLabel } from "./strategy/describe";
import { INDICATORS, indicatorTier, type BacktestConfig, type Strategy } from "./strategy/schema";
import { INTERVALS, INTERVAL_MS, MAX_HISTORY_DAYS } from "./types";

/**
 * What the MCP server tells a connected AI so the user is guided from the first message (the `start` tool), and
 * the summary of a test in plain words (prepare_backtests), which the user confirms before anything runs.
 * Texts meant for the user are written in French and translated like the site's; the notes to the AI are in English.
 * The goal, from the cerveau: the user feels led, answers a few questions, describes the strategy, and the test
 * matches what they meant. Two or three actions, nothing launched without their yes.
 */

/** What the AI says first: what Backtest Lab does, and that nothing runs without a yes. */
export const WELCOME =
  "Backtest Lab est connecté. On cadre ta stratégie ensemble en quelques questions, puis je la teste sur les marchés de ton choix, avec les vrais frais. Rien ne se lance sans ton accord.";

/** What the AI asks once the questions are answered: the strategy in the user's own words. */
export const DESCRIBE_PROMPT = "Décris-moi maintenant ta stratégie avec tes mots : quand tu entres, quand tu sors, ton stop et ton objectif.";

/** What the AI asks under the summary of prepare_backtests. */
export const CONFIRM_PROMPT = "C'est bien ça ? Réponds oui pour lancer, ou dis-moi ce qu'il faut corriger.";

export interface Question {
  id: string;
  question: string;
  /** Several answers can be picked. */
  multiple: boolean;
  options: string[];
}

/**
 * The six questions in two cards of three, asked one card after the other: the Claude app shows three clickable
 * questions at most at once, and kept only three of six (Gabin, 2026-12-05). What the strategy is first, then how
 * to test it.
 */
export const CARDS: readonly (readonly string[])[] = [
  ["markets", "indicators", "style"],
  ["period", "direction", "tests"],
];

/** The questions of each card, in order; a card a plan leaves empty is dropped. */
export function questionCards(questions: Question[]) {
  return CARDS.map((ids, i) => ({ card: i + 1, questions: ids.flatMap((id) => questions.filter((q) => q.id === id)) })).filter((c) => c.questions.length > 0);
}

/** The language of the whole conversation, named for the AI. */
export const LANGUAGE_NAMES: Record<Lang, string> = { fr: "French", en: "English" };

/** One language from start to end, the one set when the user authorized the AI (mcp-lang.ts): no mix of the two. */
export const languageRule = (lang: Lang) =>
  `Speak ${LANGUAGE_NAMES[lang]} only with this user, from your first word to your last, even if they write in another language: the language of this connection was set from their country when they authorized it.`;

/** The ranges offered for "how many tests", up to what the plan launches in one go. */
function batchRanges(max: number): [number, number][] {
  const all: [number, number][] = [
    [1, 5],
    [5, 10],
    [10, 20],
    [20, 30],
    [30, 50],
  ];
  return all.filter(([, to]) => to <= max);
}

/** The few multiple-choice questions that frame a session, six at most. Answering them launches nothing. */
export function setupQuestions(plan: Pick<Plan, "mcpBatch" | "indicatorTier" | "minInterval">, t: T): Question[] {
  // Each style with the longest timeframe it uses: a plan that starts above it can't test the style.
  const styles = [
    { upTo: "5m", label: "Scalp (1 à 5 minutes)" },
    { upTo: "1h", label: "Day trading (15 minutes à 1 heure)" },
    { upTo: "1d", label: "Swing (4 heures à 1 jour)" },
  ] as const;
  return [
    {
      id: "tests",
      question: t("Combien de backtests veux-tu lancer ?"),
      multiple: false,
      options: batchRanges(plan.mcpBatch).map(([from, to]) => t("{0} à {1}", [from, to])),
    },
    {
      id: "markets",
      question: t("Sur quels marchés veux-tu tester ta stratégie ?"),
      multiple: true,
      options: ["Bitcoin (BTCUSDT)", "Ethereum (ETHUSDT)", "Nasdaq 100 (NAS100)", t("Or (XAUUSD)"), "Euro / Dollar (EURUSD)", t("Un autre marché")],
    },
    {
      id: "indicators",
      question: t("Quels indicateurs utilise ta stratégie ?"),
      multiple: true,
      options: [
        "RSI",
        "MACD",
        t("Bandes de Bollinger"),
        "Ichimoku",
        t("Moyennes mobiles"),
        plan.indicatorTier >= 2 ? t("Structure de marché, order blocks, FVG") : "Order blocks (ICT)",
        t("Je ne sais pas encore"),
      ],
    },
    {
      id: "style",
      question: t("Quel est ton style de trading ?"),
      multiple: false,
      options: styles.filter((s) => INTERVAL_MS[plan.minInterval] <= INTERVAL_MS[s.upTo]).map((s) => t(s.label)),
    },
    {
      id: "period",
      question: t("Sur quelle période veux-tu tester ?"),
      multiple: false,
      options: [t("Les 6 derniers mois"), t("Les 12 derniers mois"), t("Les 2 dernières années"), t("Les 5 dernières années")],
    },
    {
      id: "direction",
      question: t("Dans quel sens trades-tu ?"),
      multiple: false,
      options: [t("Achat seulement"), t("Vente à découvert seulement"), t("Les deux")],
    },
  ];
}

/** What the account can test: markets, timeframes with their longest period, indicators of its plan. */
export function catalog(plan: Pick<Plan, "indicatorTier" | "minInterval" | "historyDays">, t: T) {
  const label = (i: (typeof INDICATORS)[number]) => `${i}: ${t(INDICATOR_LABELS[i])}`;
  const usable = INDICATORS.filter((i) => i !== "number");
  return {
    markets: [
      { symbol: "BTCUSDT", label: "Bitcoin", note: "Any Binance spot pair works the same way: ETHUSDT, SOLUSDT, BNBUSDT…" },
      ...MARKETS.map((m) => ({ symbol: m.symbol, label: t(m.label) })),
    ],
    timeframes: INTERVALS.filter((i) => INTERVAL_MS[i] >= INTERVAL_MS[plan.minInterval]).map((i) => ({
      timeframe: i,
      longest_period_days: plan.historyDays === null ? MAX_HISTORY_DAYS[i] : Math.min(MAX_HISTORY_DAYS[i], plan.historyDays),
    })),
    indicators: usable.filter((i) => indicatorTier(i) <= plan.indicatorTier).map(label),
    indicators_of_a_higher_plan: usable.filter((i) => indicatorTier(i) > plan.indicatorTier).map(label),
  };
}

export interface GuideAccount {
  plan: Plan;
  /** Backtests left this month, recharge credits included. */
  backtestsLeft: number;
}

/** The answer of the `start` tool: what to say, what to ask, in which order, and what the account can test. */
export function guide(account: GuideAccount, lang: Lang) {
  const t = translator(lang);
  const { plan } = account;
  const language = LANGUAGE_NAMES[lang];
  return {
    language,
    language_rule: `${languageRule(lang)} Show the welcome line, the questions and their choices as given here.`,
    say_first: t(WELCOME),
    account: {
      plan: t(plan.label),
      backtests_left_this_month: account.backtestsLeft,
      most_tests_in_one_launch: plan.mcpBatch,
      tests_running_at_the_same_time: plan.concurrentJobs,
    },
    question_cards: questionCards(setupQuestions(plan, t)),
    how_to_ask:
      "Ask all the questions, in two cards of three: card 1 right after the welcome line, then card 2 once card 1 is answered. If your app can show clickable choices (a multiple-choice question tool), one card is one call of that tool, with its three questions; otherwise write each card as a short numbered list the user answers in a few words. Skip only a question the user already answered. Never ask more than these.",
    steps: [
      "1. Say the welcome line (say_first), then ask card 1, then card 2. Their answers launch nothing.",
      "2. Recap the answers in two or three lines: how many tests, which markets, which timeframe and period, and how many backtests that takes from the month's quota. Then say: " + JSON.stringify(t(DESCRIBE_PROMPT)),
      "3. From their description, ask only what is missing or unclear (entry, exit, stop, target, size). Aim for the strategy that matches what they mean as closely as possible. Never fill a gap with a guess without telling them.",
      "4. Call prepare_backtests with the strategy (or its variants) and the markets. It launches nothing and returns what would be tested, in plain words.",
      "5. Show that summary and ask: " + JSON.stringify(t(CONFIRM_PROMPT)) + " Call launch_backtests only after a clear yes. Any change means prepare_backtests again, and a new yes.",
      "6. When the tests are done, compare them in one table: return, max drawdown, number of trades, costs, and the link to each report.",
    ],
    rules: [
      "Never launch a backtest the user has not confirmed: each one counts in their monthly quota.",
      "Results are a simulation on past data, never investment advice or a promise of gains.",
      `Speak ${language} only, to the end. Keep it simple: no jargon they did not use first.`,
    ],
    can_test: catalog(plan, t),
  };
}

const WEEKDAYS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];

/** One test in plain words, as the user must read it before saying yes: what is tested, on what, with which rules and costs. */
export function describeTest(strategy: Strategy, config: BacktestConfig, lang: Lang) {
  const t = translator(lang);
  const phrase = (groups: Strategy["entryLong"]) =>
    groups
      .filter((g) => g.conditions.length)
      .map((g) => g.conditions.map((c) => `${operandLabel(c.left, t)} ${t(COMPARATOR_LABELS[c.op])} ${operandLabel(c.right, t)}`).join(t(" et ")))
      .join(t(", ou "));
  const noExit = t("au stop ou à l'objectif seulement");
  const long = strategy.direction !== "short";
  const short = strategy.direction !== "long";
  const known = market(strategy.symbol);
  const trailing = strategy.trailingStop;
  const extras: string[] = [];
  if (trailing.type !== "none") extras.push(t("Stop suiveur : {0}", [trailing.type === "percent" ? `${trailing.value} %` : `${trailing.value} × ATR(${trailing.atrPeriod ?? 14})`]));
  if (strategy.breakEvenAtR !== null) extras.push(t("Stop ramené à l'entrée à {0} R", [strategy.breakEvenAtR]));
  if (strategy.tradingWindow) extras.push(t("Entrées entre {0} et {1} ({2})", [strategy.tradingWindow.start, strategy.tradingWindow.end, strategy.timezone]));
  if (strategy.exitAtTime) extras.push(t("Position fermée à {0} ({1})", [strategy.exitAtTime, strategy.timezone]));
  if (strategy.maxBarsInTrade !== null) extras.push(t("Durée max {0} bougies", [strategy.maxBarsInTrade]));
  if (strategy.tradingDays.length < 7) {
    const days = [...strategy.tradingDays].sort((a, b) => a - b).map((d) => t(WEEKDAYS[d - 1] ?? String(d)));
    extras.push(t("Jours d'entrée : {0}", [days.join(", ")]));
  }
  return {
    name: strategy.name,
    market: known ? `${strategy.symbol} (${t(known.label)})` : strategy.symbol,
    timeframe: strategy.interval,
    direction: t(strategy.direction === "long" ? "Achat seulement" : strategy.direction === "short" ? "Vente à découvert seulement" : "Les deux"),
    period: `${config.startDate} → ${config.endDate}`,
    initial_capital: config.initialCapital,
    rules: {
      ...(long && { buys_when: phrase(strategy.entryLong), exits_the_buy_when: phrase(strategy.exitLong) || noExit }),
      ...(short && { sells_short_when: phrase(strategy.entryShort), exits_the_short_when: phrase(strategy.exitShort) || noExit }),
    },
    stop: stopLabel(strategy, t),
    target: targetLabel(strategy, t),
    size:
      strategy.stop.type === "none"
        ? t("Position de {0} % du capital", [strategy.positionSizePercent])
        : t("Risque de {0} % du capital par trade (levier max {1})", [strategy.riskPerTradePercent, strategy.maxLeverage]),
    ...(extras.length > 0 && { also: extras }),
    costs: t("Frais {0} % par ordre, spread {1} %, glissement {2} %", [config.feePercent, config.spreadPercent, config.slippagePercent]),
  };
}
