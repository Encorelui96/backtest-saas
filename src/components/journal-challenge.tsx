"use client";

import { useT } from "@/lib/client/i18n";
import { num, pct } from "@/lib/client/format";
import type { JournalAccount } from "@/lib/journal";
import { challengeState } from "@/lib/journal-challenge";
import { Alert, Stat } from "./ui";
import { amount, challengeTrades, type JournalData } from "./journal-shared";

/**
 * A challenge account at a glance (step 5 of the journal): what can still be lost today and overall,
 * in its currency and in R, how far the target is, the days counted, and the alert at 50 % then 80 %
 * of the day's loss limit.
 */
export function ChallengePanel({ data, account, now }: { data: JournalData; account: JournalAccount; now: number }) {
  const tl = useT();
  const rules = account.challenge;
  if (!rules) return null;
  const s = challengeState(account.capital, rules, challengeTrades(data, account.id, null, account.currency), now);
  const oneR = (account.capital * account.riskPct) / 100;
  const inR = (x: number | null) => (x === null || !oneR ? "" : tl("soit {0} R", [num(x / oneR, 1)]));
  const usedPct = s.dailyUsed === null ? null : pct(s.dailyUsed * 100, 0, false);

  return (
    <section className="rounded-lg border border-line bg-panel p-3 sm:p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">
          {account.name} · {tl(rules.phase)}
        </h2>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${s.breach ? "bg-down/15 text-down" : s.passed ? "bg-up/15 text-up" : "bg-panel-2 text-muted"}`}
        >
          {s.breach
            ? s.breach.rule === "daily"
              ? tl("Raté le {0} : perte max du jour", [s.breach.day])
              : tl("Raté le {0} : perte max totale", [s.breach.day])
            : s.passed
              ? tl("Objectif atteint")
              : tl("En cours")}
        </span>
      </div>

      {!s.breach && s.alert > 0 && (
        <div className="mb-2">
          <Alert tone={s.alert >= 80 ? "error" : "warn"}>
            {s.alert >= 100
              ? tl("Perte max du jour atteinte : plus aucun trade aujourd'hui sur ce compte.")
              : tl("Tu as utilisé {0} de ta perte max du jour : il reste {1} avant la limite.", [usedPct ?? "", amount(s.dailyLeft, account.currency)])}
          </Alert>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={tl("Marge du jour")} value={s.dailyLeft === null ? "—" : amount(s.dailyLeft, account.currency)} hint={inR(s.dailyLeft)} />
        <Stat label={tl("Marge totale")} value={s.totalLeft === null ? "—" : amount(s.totalLeft, account.currency)} hint={inR(s.totalLeft)} />
        <Stat
          label={tl("Objectif")}
          value={pct(Math.min(s.progress, 9.99) * 100, 0, false)}
          hint={tl("{0} sur {1}", [amount(s.profit, account.currency, true), amount(s.target, account.currency)])}
        />
        <Stat label={tl("Jours comptés")} value={s.minDays ? `${s.daysCounted} / ${s.minDays}` : String(s.daysCounted)} />
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded bg-panel-2" aria-hidden>
        <div className="h-full bg-up" style={{ width: `${Math.min(100, s.progress * 100)}%` }} />
      </div>
      <p className="mt-2 text-[11px] text-muted">
        {tl("Calculé avec tes trades clôturés : un trade encore ouvert n'y est pas, alors que la prop firm compte son résultat en cours.")}
      </p>
    </section>
  );
}

/** The panels of the challenge accounts the filter shows (all of them when no account is chosen). */
export function ChallengePanels({ data, accountId, now }: { data: JournalData; accountId: string; now: number }) {
  const shown = data.accounts.filter((a) => !a.archived && a.kind === "challenge" && a.challenge && (!accountId || a.id === accountId));
  if (!shown.length) return null;
  return (
    <div className="flex flex-col gap-3">
      {shown.map((a) => (
        <ChallengePanel key={a.id} data={data} account={a} now={now} />
      ))}
    </div>
  );
}
