"use client";

import { useEffect, useState } from "react";
import { Link, useT } from "@/lib/client/i18n";
import { api } from "@/lib/client/api";
import { date, money, pct, tone } from "@/lib/client/format";
import { FEW_TRADES } from "@/lib/batch-ranking";
import type { BatchView } from "@/lib/server/batch-view";
import { Alert, Card } from "./ui";

/** While tests run, the page looks again this often. */
const REFRESH_MS = 10_000;

/**
 * A batch of backtests an AI launched: every finished test, ranked like in the e-mail (return ÷ max drawdown, fewer
 * than 30 trades last), each opening its report; then those still running, failed or not launched.
 */
export function BatchResults({ id }: { id: string }) {
  const tl = useT();
  const [batch, setBatch] = useState<BatchView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const b = await api<BatchView>(`/api/lots/${encodeURIComponent(id)}`);
        if (stop) return;
        setBatch(b);
        setError(null);
        if (!b.over) timer = setTimeout(load, REFRESH_MS);
      } catch (e) {
        if (!stop) setError((e as Error).message);
      }
    };
    void load();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id]);

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!batch) return <p className="text-muted">{tl("Chargement…")}</p>;

  const counts = [tl("Tests terminés : {0} sur {1}", [batch.ranked.length, batch.total])];
  if (batch.failed.length) counts.push(tl("En échec : {0}", [batch.failed.length]));
  if (batch.notLaunched) counts.push(tl("Non lancés : {0}", [batch.notLaunched]));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">{batch.total === 1 ? tl("Lot de 1 backtest") : tl("Lot de {0} backtests", [batch.total])}</h1>
        <p className="text-sm text-muted">
          {tl("Lancé par ton IA le {0}", [date(batch.launchedAt)])} · {batch.over ? tl("terminé") : tl("en cours")}
        </p>
        <p className="mt-1 text-sm">{counts.join(" · ")}</p>
        {batch.notLaunched > 0 && batch.notLaunchedReason && <p className="text-sm text-muted">{batch.notLaunchedReason}</p>}
      </div>

      <Card title={tl("Le classement, par rendement ÷ baisse max")}>
        {batch.ranked.length === 0 ? (
          <p className="text-sm text-muted">{batch.over ? tl("Aucun test n'est allé au bout.") : tl("Les premiers résultats arrivent.")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="num w-full text-sm">
              <thead className="text-xs text-muted">
                <tr className="text-left">
                  <th className="font-normal">#</th>
                  <th className="font-normal">{tl("Test")}</th>
                  <th className="text-right font-normal">{tl("Rendement")}</th>
                  <th className="text-right font-normal">{tl("Baisse max")}</th>
                  <th className="text-right font-normal">{tl("Trades")}</th>
                  <th className="text-right font-normal">{tl("Frais")}</th>
                </tr>
              </thead>
              <tbody>
                {batch.ranked.map((l) => (
                  <tr key={l.n} className="border-t border-line/50 align-top">
                    <td className="py-1.5 pr-2 text-muted">{l.rank}</td>
                    <td className="max-w-[16rem] py-1.5 pr-3">
                      <Link href={`/backtests/${l.backtestId}`} className="font-medium hover:text-accent">
                        {l.name}
                      </Link>
                      <div className="text-[11px] text-muted">
                        {l.market} · {l.timeframe}
                        {l.fewTrades && <span className="ml-1 text-warn">· {tl("peu de trades")}</span>}
                      </div>
                    </td>
                    <td className={`py-1.5 text-right font-semibold ${tone(l.returnPercent)}`}>{pct(l.returnPercent)}</td>
                    <td className="py-1.5 text-right text-down">{pct(-l.maxDrawdownPercent)}</td>
                    <td className="py-1.5 text-right">{l.trades}</td>
                    <td className="py-1.5 text-right text-muted">{money(l.totalCosts)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {batch.ranked.some((l) => l.fewTrades) && (
          <p className="mt-2 text-xs text-muted">{tl("Moins de {0} trades : résultat peu fiable, placé en bas du classement.", [FEW_TRADES])}</p>
        )}
        <p className="mt-2 text-xs text-muted">{tl("Résultats frais compris (commission, spread, glissement).")}</p>
      </Card>

      {batch.running.length > 0 && (
        <Card title={tl("En cours")}>
          <ul className="space-y-1 text-sm">
            {batch.running.map((t) => (
              <li key={t.n}>
                {t.name} <span className="text-muted">· {t.market} · {t.timeframe} · {t.started ? tl("en calcul") : tl("en attente d'une place")}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {batch.failed.length > 0 && (
        <Card title={tl("En échec")}>
          <ul className="space-y-1 text-sm">
            {batch.failed.map((t) => (
              <li key={t.n}>
                {t.name} <span className="text-muted">· {t.market} · {t.timeframe}</span>
                <div className="text-xs text-down">{t.error}</div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="text-xs text-muted">{tl("Résultat d'une simulation sur des données passées : il ne promet aucun gain futur et n'est pas un conseil en investissement.")}</p>
    </div>
  );
}
