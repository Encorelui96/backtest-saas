"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { rich, useT, useText } from "@/lib/client/i18n";
import { date, num, pct, tone } from "@/lib/client/format";
import { pollDelay } from "@/lib/poll-delay";
import type { Plan } from "@/lib/plans";
import type { WfResult } from "@/lib/engine/walk-forward";
import { WF_FOLDS, WF_MAX_KNOBS, WF_OBJECTIVES, type WfObjective, type WfSettings } from "@/lib/engine/walk-forward-settings";
import { Term } from "./learn";
import { PlanLock } from "./plan-lock";
import { Alert, Button, Card, Stat } from "./ui";

interface Stored {
  id: string;
  settings: WfSettings;
  result: WfResult;
  createdAt: number;
}

interface JobState {
  status: "queued" | "running" | "done" | "failed";
  progress: number;
  message: string | null;
  error: string | null;
  ahead: number;
}

const OBJECTIVE_LABELS: Record<WfObjective, string> = {
  return: "Rendement total",
  profitFactor: "Profit factor",
  expectancy: "Gain moyen par trade",
};

/**
 * At the bottom of the Robustness tab (Pro plan): optimizes 1 or 2 settings of the strategy, each time on a study
 * window, and measures the pick on the window that follows, which it never saw. `knobs` are the report's
 * neighbouring settings, in the order the server numbers them.
 */
export function WalkForwardCard({ backtestId, knobs, plan }: { backtestId: string; knobs: { label: string; base: number }[]; plan: Plan | null }) {
  const tl = useT();
  const tx = useText();
  const [list, setList] = useState<Stored[] | null>(null);
  const [shown, setShown] = useState(0);
  const [chosen, setChosen] = useState<number[]>(() => (knobs.length ? [0] : []));
  const [folds, setFolds] = useState<number>(WF_FOLDS.default);
  const [objective, setObjective] = useState<WfObjective>("return");
  const [job, setJob] = useState<JobState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const allowed = plan?.walkForward ?? false;

  const load = useCallback(
    () =>
      api<Stored[]>(`/api/backtests/${backtestId}/walkforward`).then(
        (l) => {
          setList(l);
          setShown(0);
        },
        () => setList([]),
      ),
    [backtestId],
  );

  useEffect(() => {
    load();
  }, [load]);

  const toggle = (i: number) =>
    setChosen((c) => (c.includes(i) ? c.filter((x) => x !== i) : c.length >= WF_MAX_KNOBS ? [...c.slice(1), i] : [...c, i]));

  const run = async () => {
    setError(null);
    setJob({ status: "queued", progress: 0, message: null, error: null, ahead: 0 });
    try {
      const { jobId } = await api<{ jobId: string }>(`/api/backtests/${backtestId}/walkforward`, { json: { knobs: [...chosen].sort((a, b) => a - b), folds, objective } });
      let started = 0;
      for (;;) {
        const state = await api<JobState>(`/api/jobs/${jobId}`);
        setJob(state);
        if (state.status === "done") {
          await load();
          setJob(null);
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

  const current = list?.[shown] ?? null;

  return (
    <Card title={tl("Optimisation walk-forward")}>
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-muted">
          {rich(
            tl(
              "Cherche les meilleurs réglages sur une période d'étude, puis les juge sur la période suivante, qu'ils n'ont jamais vue. Répété sur {0} fenêtres qui avancent dans le temps : le résultat mis bout à bout est ce qu'une stratégie réoptimisée régulièrement aurait vraiment donné, sans {1}.",
            ),
            [String(folds), <Term key="s" id="surajustement">{tl("surajustement")}</Term>],
          )}
        </p>

        {plan !== null && !allowed ? (
          <PlanLock>{tl("L'optimisation walk-forward est réservée à l'offre Pro.")}</PlanLock>
        ) : !knobs.length ? (
          <p className="text-muted">{tl("Aucun réglage numérique à optimiser dans cette stratégie.")}</p>
        ) : (
          <div className="flex flex-col gap-2 rounded-md border border-line p-3">
            <div className="text-xs font-medium text-muted">{tl("Réglages à optimiser (1 ou 2)")}</div>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {knobs.map((k, i) => (
                <label key={i} className="flex items-center gap-1.5">
                  <input type="checkbox" checked={chosen.includes(i)} disabled={job !== null} onChange={() => toggle(i)} className="h-auto w-auto" />
                  {tx(k.label)}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-xs text-muted">
                {tl("Critère")}
                <select value={objective} disabled={job !== null} onChange={(e) => setObjective(e.target.value as WfObjective)}>
                  {WF_OBJECTIVES.map((o) => (
                    <option key={o} value={o}>
                      {tl(OBJECTIVE_LABELS[o])}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted">
                {tl("Fenêtres")}
                <select value={folds} disabled={job !== null} onChange={(e) => setFolds(Number(e.target.value))}>
                  {Array.from({ length: WF_FOLDS.max - WF_FOLDS.min + 1 }, (_, i) => WF_FOLDS.min + i).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <Button disabled={job !== null || !chosen.length} onClick={run}>
                {tl("Lancer l'optimisation")}
              </Button>
            </div>
            <p className="text-xs text-muted">{tl("5 valeurs par réglage, de −50 % à +50 % de la valeur testée. Compte comme 1 backtest du mois.")}</p>
            {job && (
              <div>
                <div className="h-1.5 overflow-hidden rounded bg-panel-2" aria-hidden>
                  <div className="h-full bg-accent transition-all" style={{ width: `${job.progress}%` }} />
                </div>
                <p className="mt-1 text-xs text-muted">
                  {job.status === "queued" ? tl("En attente ({0} devant)", [job.ahead]) : `${job.message ?? tl("Calcul en cours")} · ${job.progress} %`}
                </p>
              </div>
            )}
          </div>
        )}
        {error && <Alert tone="error">{error}</Alert>}

        {list && list.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            {tl("Résultats :")}
            {list.map((w, i) => (
              <button key={w.id} onClick={() => setShown(i)} className={`rounded border px-2 py-0.5 ${i === shown ? "border-accent text-fg" : "border-line hover:text-fg"}`}>
                {date(w.createdAt)}
              </button>
            ))}
          </div>
        )}
        {current && <WalkForwardResult result={current.result} />}
      </div>
    </Card>
  );
}

const VERDICTS: Record<WfResult["verdict"], { tone: "info" | "warn" | "error"; title: string; text: string }> = {
  robust: {
    tone: "info",
    title: "Tient sur des données jamais vues.",
    text: "Les réglages choisis à chaque étape gagnent encore sur la période suivante, et gardent au moins la moitié du rendement de l'étude.",
  },
  fragile: {
    tone: "warn",
    title: "Gagnant, mais fragile.",
    text: "Le résultat hors étude reste positif, mais il perd beaucoup par rapport à l'étude ou trop de fenêtres finissent en perte : les meilleurs réglages d'hier ne sont pas ceux de demain.",
  },
  losing: {
    tone: "error",
    title: "Perd sur les périodes jamais vues.",
    text: "Optimiser ces réglages ne tient pas : le gain de l'étude vient de l'ajustement au passé.",
  },
  few: {
    tone: "warn",
    title: "Trop peu de trades pour conclure.",
    text: "Il faut au moins 30 trades sur les périodes de test. Allonge la période du backtest ou baisse le nombre de fenêtres.",
  },
};

function WalkForwardResult({ result }: { result: WfResult }) {
  const tl = useT();
  const tx = useText();
  const v = VERDICTS[result.verdict];
  const values = (vs: number[]) => vs.map((x) => num(x, Number.isInteger(x) ? 0 : 2)).join(" · ");
  const isBase = (vs: number[]) => vs.every((x, j) => x === result.knobs[j].base);
  const [a, b] = result.knobs;

  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      <Alert tone={v.tone}>
        <strong>{tl(v.title)}</strong> {tl(v.text)}
      </Alert>
      <p className="text-xs text-muted">
        {tl("Optimisé : {0} · critère : {1} · {2} fenêtres", [result.knobs.map((k) => tx(k.label)).join(" + "), tl(OBJECTIVE_LABELS[result.settings.objective]), result.folds.length])}
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={tl("Hors étude, réglages réoptimisés")} value={<span className={tone(result.oos.returnPercent)}>{pct(result.oos.returnPercent)}</span>} hint={tl("{0} trades", [result.oos.trades])} />
        <Stat label={tl("Mêmes périodes, réglages d'origine")} value={<span className={tone(result.base.returnPercent)}>{pct(result.base.returnPercent)}</span>} hint={tl("{0} trades", [result.base.trades])} />
        <Stat label={tl("Efficacité")} value={result.efficiency === null ? "—" : pct(result.efficiency * 100, 0, false)} hint={tl("rendement par jour, test ÷ étude")} />
        <Stat label={tl("Fenêtres gagnantes")} value={`${result.profitableFolds} / ${result.folds.length}`} hint={tl("{0} réglage(s) différent(s) choisi(s)", [result.distinct])} />
      </div>

      <div className="-mx-3 overflow-x-auto px-3 sm:mx-0 sm:px-0">
        <table className="num w-full min-w-[520px] text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th className="text-left font-normal">{tl("Période de test")}</th>
              <th className="text-right font-normal">{tl("Réglages choisis")}</th>
              <th className="text-right font-normal">{tl("Étude")}</th>
              <th className="text-right font-normal">{tl("Test")}</th>
              <th className="text-right font-normal">{tl("Test, réglages d'origine")}</th>
            </tr>
          </thead>
          <tbody>
            {result.folds.map((f, i) => (
              <tr key={i} className="border-t border-line/50">
                <td>
                  {date(f.oosFrom, false)} → {date(f.oosTo - 1, false)}
                </td>
                <td className={`text-right ${isBase(f.values) ? "font-bold" : ""}`}>
                  {values(f.values)}
                  {f.fallback && <span className="text-xs text-muted"> {tl("(trop peu de trades)")}</span>}
                </td>
                <td className={`text-right ${tone(f.is.returnPercent)}`}>{pct(f.is.returnPercent, 0)}</td>
                <td className={`text-right ${tone(f.oos.returnPercent)}`}>
                  {pct(f.oos.returnPercent, 1)} <span className="text-xs text-muted">({f.oos.trades})</span>
                </td>
                <td className={`text-right ${tone(f.baseOos.returnPercent)}`}>{pct(f.baseOos.returnPercent, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div>
        <p className="text-xs text-muted">{tl("Rendement de chaque combinaison sur toute la période des fenêtres (la valeur testée est en gras)")}</p>
        <div className="-mx-3 mt-1 overflow-x-auto px-3 sm:mx-0 sm:px-0">
          {b ? (
            <table className="num w-full min-w-[420px] text-xs sm:text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="text-left font-normal">
                    {tx(a.label)} ↓ · {tx(b.label)} →
                  </th>
                  {b.values.map((y) => (
                    <th key={y} className={`text-right font-normal ${y === b.base ? "font-bold" : ""}`}>
                      {num(y, Number.isInteger(y) ? 0 : 2)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {a.values.map((x) => (
                  <tr key={x} className="border-t border-line/50">
                    <td className={x === a.base ? "font-bold" : ""}>{num(x, Number.isInteger(x) ? 0 : 2)}</td>
                    {b.values.map((y) => {
                      const g = result.grid.find((c) => c.values[0] === x && c.values[1] === y);
                      return (
                        <td key={y} className={`text-right ${tone(g?.returnPercent)} ${x === a.base && y === b.base ? "font-bold" : ""}`}>
                          {g ? pct(g.returnPercent, 0) : "—"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="flex whitespace-nowrap">
              {result.grid.map((g) => (
                <div key={g.values[0]} className={`flex-1 text-right ${tone(g.returnPercent)} ${g.values[0] === a.base ? "font-bold" : ""}`}>
                  <div className="text-[11px] text-muted">{num(g.values[0], Number.isInteger(g.values[0]) ? 0 : 2)}</div>
                  {pct(g.returnPercent, 0)}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <p className="text-xs text-muted">
        {tl("Chaque fenêtre d'étude est 3 fois plus longue que sa fenêtre de test. Simulation sur données passées : elle ne promet aucun gain futur et n'est pas un conseil en investissement.")}
      </p>
    </div>
  );
}
