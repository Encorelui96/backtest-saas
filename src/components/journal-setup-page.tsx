"use client";

import { useEffect, useMemo, useState } from "react";
import { Link, useT } from "@/lib/client/i18n";
import { api } from "@/lib/client/api";
import { date, pct, r, tone } from "@/lib/client/format";
import { pollDelay } from "@/lib/poll-delay";
import { closedResult, discipline, summarize, type JournalSetup } from "@/lib/journal";
import { MIN_COMPARE_SAMPLE, compareToBacktest, comparePeriod, sameMarket, type Comparison, type RealTrade, type TestTrade } from "@/lib/journal-compare";
import { defaultConfig, type BacktestConfig, type Strategy } from "@/lib/strategy/schema";
import { INTERVAL_MS } from "@/lib/types";
import { Alert, Button, Card, Stat } from "./ui";
import type { JournalData } from "./journal-shared";

interface JobState {
  status: "queued" | "running" | "done" | "failed";
  progress: number;
  message: string | null;
  resultId: string | null;
  error: string | null;
  ahead: number;
}

/** The fields of a stored backtest the comparison reads (GET /api/backtests/[id]). */
interface StoredTest {
  id: string;
  strategy: Strategy;
  config: BacktestConfig;
  report: { trades: TestTrade[] };
}

const SHOWN = 40;

/**
 * A setup's own page (step 4 of the journal): its description, its real figures, the strategy it is
 * tied to, and the comparison to that strategy's backtest over the period of its trades.
 */
export function JournalSetupPage({ setup, data, onBack, onChanged }: { setup: JournalSetup; data: JournalData; onBack: () => void; onChanged: () => void }) {
  const tl = useT();
  const currency = useMemo(() => new Map(data.accounts.map((a) => [a.id, a.currency])), [data.accounts]);
  const trades = useMemo(() => data.trades.filter((t) => t.setupId === setup.id), [data.trades, setup.id]);
  const closed = useMemo(() => trades.filter((t) => t.close), [trades]);
  const summary = summarize(closed.map((t) => closedResult(t, currency.get(t.accountId) ?? "USD")).filter((x) => x !== null));
  const disc = discipline(closed.map((t) => ({ planFollowed: t.planFollowed, r: closedResult(t, "USD")?.r ?? null, errors: t.errors })));
  const real: RealTrade[] = useMemo(
    () =>
      closed.map((t) => ({
        id: t.id,
        side: t.side,
        openedAt: t.openedAt,
        closedAt: t.close!.closedAt,
        r: closedResult(t, "USD")?.r ?? null,
        market: t.market,
      })),
    [closed],
  );
  const period = comparePeriod(real);

  const [strategy, setStrategy] = useState<{ name: string; symbol: string; interval: string } | null>(null);
  const [loaded, setLoaded] = useState<StoredTest | null>(null);
  const [job, setJob] = useState<JobState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    if (!setup.strategyId) return;
    api<{ strategy: Strategy }>(`/api/strategies/${setup.strategyId}`).then(
      (s) => setStrategy({ name: s.strategy.name, symbol: s.strategy.symbol, interval: s.strategy.interval }),
      () => setStrategy(null),
    );
  }, [setup.strategyId]);

  useEffect(() => {
    if (!setup.compareBacktestId) return;
    api<StoredTest>(`/api/backtests/${setup.compareBacktestId}`).then(setLoaded, (e) => setError((e as Error).message));
  }, [setup.compareBacktestId]);
  // The backtest of the setup's current comparison: a reloaded setup without one shows none.
  const test = loaded && loaded.id === setup.compareBacktestId ? loaded : null;

  const comparison: Comparison | null = useMemo(
    () => (test ? compareToBacktest(real, test.report.trades, INTERVAL_MS[test.strategy.interval]) : null),
    [test, real],
  );

  const run = async () => {
    if (!setup.strategyId || !period) return;
    setError(null);
    setJob({ status: "queued", progress: 0, message: null, resultId: null, error: null, ahead: 0 });
    try {
      // The strategy as saved now, with the costs of its last backtest when there is one, over the journal's period.
      const saved = await api<{ strategy: Strategy }>(`/api/strategies/${setup.strategyId}`);
      const tests = await api<{ id: string }[]>(`/api/backtests?strategyId=${encodeURIComponent(setup.strategyId)}`);
      const last = tests[0] ? await api<{ config: BacktestConfig }>(`/api/backtests/${tests[0].id}`).catch(() => null) : null;
      const config: BacktestConfig = { ...(last?.config ?? defaultConfig()), ...period };
      const { jobId } = await api<{ jobId: string }>("/api/backtests", { json: { strategy: saved.strategy, config, strategyId: setup.strategyId } });
      let started = 0;
      for (;;) {
        const state = await api<JobState>(`/api/jobs/${jobId}`);
        setJob(state);
        if (state.status === "done" && state.resultId) {
          await api(`/api/journal/setups/${setup.id}/compare`, { method: "PUT", json: { backtestId: state.resultId } });
          setJob(null);
          onChanged();
          return;
        }
        if (state.status === "failed") throw new Error(state.error ?? tl("Le calcul a échoué."));
        if (state.status === "running" && !started) started = Date.now();
        await new Promise((res) => setTimeout(res, pollDelay(state, started)));
      }
    } catch (e) {
      setError((e as Error).message);
      setJob(null);
    }
  };

  const markets = [...new Set(trades.map((t) => t.market))];
  const strayMarkets = test ? markets.filter((m) => !sameMarket(m, test.strategy.symbol)) : [];

  return (
    <div className="flex flex-col gap-3">
      <div>
        <button onClick={onBack} className="text-xs text-muted hover:text-fg">
          {tl("← Toutes les configurations")}
        </button>
        <h2 className="mt-1 text-lg font-semibold">{setup.name}</h2>
        {setup.description && <p className="mt-1 whitespace-pre-line text-sm text-fg/85">{setup.description}</p>}
      </div>

      <Card title={tl("Résultats réels")}>
        {summary.closed ? (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label={tl("Trades clôturés")} value={summary.closed} term="trades" />
              <Stat label={tl("Taux de gagnants")} value={summary.winRate === null ? "—" : pct(summary.winRate * 100, 0, false)} term="gagnants" />
              <Stat label={tl("Espérance par trade")} value={r(summary.expectancy)} className={tone(summary.expectancy)} term="gain-moyen" />
              <Stat label={tl("Résultat total")} value={r(summary.totalR, 1)} className={tone(summary.totalR)} term="r" />
            </div>
            <p className="text-xs text-muted">
              {tl("Profit factor {0} · dans le plan {1} des trades", [
                summary.profitFactor === null ? "—" : summary.profitFactor.toFixed(2),
                disc.rate === null ? "—" : pct(disc.rate * 100, 0, false),
              ])}
              {period && ` · ${tl("du {0} au {1}", [date(Date.parse(period.startDate), false), date(Date.parse(period.endDate), false)])}`}
            </p>
            {summary.closed < MIN_COMPARE_SAMPLE && (
              <p className="text-xs text-muted">{tl("Moins de {0} trades : ces chiffres sont une indication, pas encore une preuve.", [MIN_COMPARE_SAMPLE])}</p>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted">{tl("Aucun trade clôturé pour l'instant.")}</p>
        )}
      </Card>

      <Card title={tl("Comparer au backtest")}>
        <div className="flex flex-col gap-3">
          {!data.plan.dashboard ? (
            <div className="text-sm text-muted">
              <p>{tl("La comparaison de tes trades réels au backtest de la stratégie fait partie des offres payantes.")}</p>
              <Link href="/tarifs" className="web-only mt-2 inline-block text-accent hover:underline">
                {tl("Voir les offres →")}
              </Link>
            </div>
          ) : !setup.strategyId ? (
            <p className="text-sm text-muted">{tl("Relie cette configuration à une de tes stratégies (bouton Modifier) pour comparer tes trades à son backtest.")}</p>
          ) : !period ? (
            <p className="text-sm text-muted">{tl("Clôture au moins un trade de cette configuration pour la comparer au backtest.")}</p>
          ) : (
            <>
              <p className="text-sm text-fg/85">
                {tl("Lance le backtest de « {0} » du {1} au {2}, la période de tes trades, puis les met face à face : trades communs, signaux manqués, trades hors backtest.", [
                  strategy?.name ?? tl("ta stratégie"),
                  date(Date.parse(period.startDate), false),
                  date(Date.parse(period.endDate), false),
                ])}
              </p>
              <p className="text-xs text-muted">{tl("Le backtest compte dans ton quota du mois, comme tout backtest.")}</p>
              {job ? (
                <div className="flex flex-col gap-1">
                  <div className="h-2 overflow-hidden rounded bg-panel-2">
                    <div className="h-full bg-accent transition-all" style={{ width: `${job.status === "running" ? job.progress : 3}%` }} />
                  </div>
                  <p className="text-xs text-muted">
                    {job.status === "queued" ? (job.ahead > 0 ? tl("En file d'attente ({0} avant toi)…", [job.ahead]) : tl("Démarrage…")) : `${job.message ?? tl("Calcul")} · ${job.progress} %`}
                  </p>
                </div>
              ) : (
                <div>
                  <Button onClick={run}>{setup.compareBacktestId ? tl("Refaire la comparaison") : tl("Comparer au backtest")}</Button>
                </div>
              )}
            </>
          )}
          {error && <Alert tone="error">{error}</Alert>}
        </div>
      </Card>

      {comparison && test && (
        <Card
          title={tl("Réel face au backtest")}
          actions={
            <Link href={`/backtests/${test.id}`} className="text-xs text-accent hover:underline">
              {tl("Ouvrir le backtest →")}
            </Link>
          }
        >
          <div className="flex flex-col gap-3">
            <p className="text-xs text-muted">
              {tl("Backtest de {0} en {1}, du {2} au {3}", [
                test.strategy.symbol,
                test.strategy.interval,
                date(Date.parse(test.config.startDate), false),
                date(Date.parse(test.config.endDate), false),
              ])}
              {setup.comparedAt && ` · ${tl("lancé le {0}", [date(setup.comparedAt)])}`}
            </p>
            {strayMarkets.length > 0 && (
              <Alert>
                {tl("Le backtest teste {0}, mais certains trades de cette configuration sont sur {1} : ceux-là ne peuvent pas correspondre.", [
                  test.strategy.symbol,
                  strayMarkets.join(", "),
                ])}
              </Alert>
            )}
            <div className="grid gap-2 sm:grid-cols-3">
              <Stat
                label={tl("Trades communs")}
                value={comparison.matched.length}
                hint={tl("Réel {0} · backtest {1}", [r(comparison.blocks.matchedReal.totalR, 1), r(comparison.blocks.matchedTest.totalR, 1)])}
              />
              <Stat
                label={tl("Signaux manqués")}
                value={comparison.missed.length}
                hint={tl("Le backtest y a fait {0}", [r(comparison.blocks.missed.totalR, 1)])}
              />
              <Stat
                label={tl("Trades hors backtest")}
                value={comparison.extra.length}
                hint={tl("Tu y as fait {0}", [r(comparison.blocks.extra.totalR, 1)])}
              />
            </div>
            {comparison.averageGapR !== null && (
              <p className={`text-sm ${tone(comparison.averageGapR)}`}>
                {comparison.averageGapR >= 0
                  ? tl("Sur les trades communs, ton exécution a fait en moyenne {0} de mieux que le backtest.", [r(comparison.averageGapR)])
                  : tl("Sur les trades communs, ton exécution a coûté en moyenne {0} par trade face au backtest.", [r(comparison.averageGapR)])}
              </p>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-1 pr-3 font-normal"></th>
                    <th className="py-1 pr-3 font-normal">{tl("Réel")}</th>
                    <th className="py-1 font-normal">{tl("Backtest")}</th>
                  </tr>
                </thead>
                <tbody className="num">
                  {[
                    [tl("Trades"), comparison.real.trades, comparison.test.trades],
                    [tl("Espérance"), r(comparison.real.expectancy), r(comparison.test.expectancy)],
                    [tl("Total"), r(comparison.real.totalR, 1), r(comparison.test.totalR, 1)],
                    [tl("Baisse max"), r(-comparison.real.maxDrawdownR, 1), r(-comparison.test.maxDrawdownR, 1)],
                    [tl("Plus longue série de pertes"), comparison.real.longestLosingStreak, comparison.test.longestLosingStreak],
                  ].map(([label, a, b]) => (
                    <tr key={String(label)} className="border-t border-line">
                      <td className="py-1.5 pr-3 text-xs text-muted">{label}</td>
                      <td className="py-1.5 pr-3">{a}</td>
                      <td className="py-1.5">{b}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {comparison.matched.length > 0 && (
              <div>
                <h3 className="mb-1 text-xs font-semibold text-muted">{tl("Trade par trade")}</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-muted">
                      <tr>
                        <th className="py-1 pr-3 font-normal">{tl("Entrée")}</th>
                        <th className="py-1 pr-3 font-normal">{tl("Sens")}</th>
                        <th className="py-1 pr-3 font-normal">{tl("Réel")}</th>
                        <th className="py-1 pr-3 font-normal">{tl("Backtest")}</th>
                        <th className="py-1 font-normal">{tl("Écart")}</th>
                      </tr>
                    </thead>
                    <tbody className="num">
                      {(all ? comparison.matched : comparison.matched.slice(-SHOWN)).map((p) => (
                        <tr key={p.real.id} className="border-t border-line">
                          <td className="py-1.5 pr-3 text-xs">{date(p.real.openedAt)}</td>
                          <td className="py-1.5 pr-3 text-xs">{p.real.side === "long" ? tl("Achat") : tl("Vente")}</td>
                          <td className={`py-1.5 pr-3 ${tone(p.real.r)}`}>{r(p.real.r)}</td>
                          <td className={`py-1.5 pr-3 ${tone(p.test.r)}`}>{r(p.test.r)}</td>
                          <td className={`py-1.5 ${tone(p.gapR)}`}>{r(p.gapR)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {comparison.matched.length > SHOWN && (
                  <button onClick={() => setAll(!all)} className="mt-1 text-xs text-accent hover:underline">
                    {all ? tl("Voir les {0} derniers", [SHOWN]) : tl("Voir les {0} trades communs", [comparison.matched.length])}
                  </button>
                )}
              </div>
            )}

            {comparison.missed.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer text-xs text-muted">{tl("Signaux manqués ({0})", [comparison.missed.length])}</summary>
                <ul className="num mt-1 flex flex-col gap-0.5 text-xs">
                  {comparison.missed.slice(-SHOWN).map((t) => (
                    <li key={t.entryTime}>
                      {date(t.entryTime)} · {t.side === "long" ? tl("Achat") : tl("Vente")} · <span className={tone(t.r)}>{r(t.r)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {real.length < MIN_COMPARE_SAMPLE && (
              <p className="text-xs text-muted">
                {tl("Moins de {0} trades réels : la comparaison est une indication, pas encore une preuve.", [MIN_COMPARE_SAMPLE])}
              </p>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
