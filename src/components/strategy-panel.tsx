"use client";

import { useState } from "react";
import { useT } from "@/lib/client/i18n";
import { date, formatLocale, money } from "@/lib/client/format";
import type { BacktestConfig, Strategy } from "@/lib/strategy/schema";
import { strategySummary, summaryText, type Line, type Rule } from "@/lib/strategy/summary";
import { Button, Card } from "./ui";

const TONES: Record<Rule["tone"], string> = { up: "text-up", down: "text-down", neutral: "text-fg" };

/** The report's "Stratégie" tab: the tested rules written out, to read them without opening the editor and to follow them by hand. */
export function StrategyPanel({ name, strategy, config, period }: { name: string; strategy: Strategy; config: BacktestConfig; period: { from: number; to: number } }) {
  const tl = useT();
  const n = (x: number) => x.toLocaleString(formatLocale(), { maximumFractionDigits: 4 });
  const s = strategySummary(strategy, config, period, { t: tl, n, money, date: (x) => date(x, false) });
  const [copied, setCopied] = useState(false);
  // When the browser refuses the clipboard, the text shows in a box to copy by hand.
  const [manual, setManual] = useState<string | null>(null);

  const copy = async () => {
    const text = summaryText(name, strategy.description, s, tl);
    try {
      await navigator.clipboard.writeText(text);
      setManual(null);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setManual(text);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Card
        title={tl("Résumé de la stratégie")}
        actions={
          <Button variant="ghost" onClick={copy}>
            {copied ? tl("Copié ✓") : tl("Copier le résumé")}
          </Button>
        }
      >
        {strategy.description.trim() && <p className="mb-3 whitespace-pre-line text-sm text-fg/85">{strategy.description.trim()}</p>}
        <Lines lines={s.about} />
        {manual && (
          <div className="mt-3 flex flex-col gap-1">
            <p className="text-xs text-muted">{tl("Copie impossible ici : sélectionne le texte à la main.")}</p>
            <textarea readOnly value={manual} rows={10} onFocus={(e) => e.currentTarget.select()} className="w-full font-mono text-xs" />
          </div>
        )}
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title={tl("Entrées")}>
          <div className="flex flex-col gap-3">
            {s.entries.map((rule) => (
              <Rules key={rule.title} rule={rule} />
            ))}
            {s.filters.length > 0 && <Lines lines={s.filters} />}
            <p className="text-xs text-muted">
              {tl("Règles lues à la clôture de chaque bougie de {0} : l'ordre part à l'ouverture de la bougie suivante.", [strategy.interval])}</p>
          </div>
        </Card>

        <Card title={tl("Sorties")}>
          <div className="flex flex-col gap-3">
            <Lines lines={s.exits} />
            {s.exitRules.map((rule) => (
              <Rules key={rule.title} rule={rule} />
            ))}
            <p className="text-xs text-muted">
              {tl("Stop et objectif surveillés dans la bougie ; si les deux sont touchés dans la même bougie, le test compte le stop.")}</p>
          </div>
        </Card>

        <Card title={tl("Taille des positions")}>
          <Lines lines={s.sizing} />
        </Card>

        <Card title={tl("Conditions du test")}>
          <Lines lines={s.test} />
        </Card>
      </div>
    </div>
  );
}

function Lines({ lines }: { lines: Line[] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
      {lines.map((l) => (
        <div key={l.label} className="contents">
          <dt className="text-muted">{l.label}</dt>
          <dd className="min-w-0 break-words">{l.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A rule's groups: all conditions of a group at once (and), any group (or). */
function Rules({ rule }: { rule: Rule }) {
  const tl = useT();
  return (
    <div>
      <div className={`text-sm font-semibold ${TONES[rule.tone]}`}>{rule.title}</div>
      {rule.groups.length === 0 ? (
        <p className="text-sm text-muted">{tl("Aucune règle : ce sens ne prend aucun trade.")}</p>
      ) : (
        <div className="mt-1 flex flex-col gap-1.5">
          {rule.groups.map((g, i) => (
            <div key={i}>
              {i > 0 && <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{tl("ou bien")}</div>}
              <ul className="flex flex-col gap-1 rounded-md border border-line bg-bg/40 px-3 py-2 text-sm">
                {g.map((c, j) => (
                  <li key={j} className="num">
                    {j > 0 && <span className="mr-1 text-xs text-muted">{tl("et")} </span>}
                    {c}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
