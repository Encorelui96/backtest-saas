"use client";

import { useState } from "react";
import { api } from "@/lib/client/api";
import { useLang, useT, useText } from "@/lib/client/i18n";
import { localeTag } from "@/lib/i18n";
import { pct, r, tone } from "@/lib/client/format";
import { ERROR_LABELS, localTime } from "@/lib/journal";
import { statTrades } from "@/lib/journal-stats";
import { focusOptions, focusWeek, reviewWeek, weekReview } from "@/lib/journal-review";
import { Alert, Button, Stat } from "./ui";
import { deviceTimeZone, type JournalData } from "./journal-shared";

/**
 * Step 6 of the journal: the week's review. On Saturday and Sunday it shows the week that ends, on Monday the
 * week that ended, with a point to improve to pick for the coming week; the rest of the week, the point chosen
 * stays on top of the journal as a reminder. The same review leaves by e-mail on Monday at 7:00 (Paris).
 */
export function WeekReviewPanel({ data, now, onChanged }: { data: JournalData; now: number; onChanged: () => void }) {
  const tl = useT();
  const text = useText();
  const lang = useLang();
  const [choice, setChoice] = useState("");
  const [own, setOwn] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!now) return null;

  const timeZone = data.accounts.find((a) => !a.archived)?.timeZone ?? deviceTimeZone();
  const week = reviewWeek(now, timeZone);
  const target = focusWeek(now, timeZone);
  const focus = data.focus && data.focus.week === target ? data.focus.text : null;

  const save = async (text: string | null) => {
    setBusy(true);
    setError(null);
    try {
      await api("/api/journal/focus", { method: "PUT", json: { focus: text, timeZone } });
      setEditing(false);
      setChoice("");
      setOwn("");
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // Tuesday to Friday: only the point chosen, if any.
  if (!week) {
    if (!focus) return null;
    return (
      <div className="rounded-lg border border-accent/40 bg-accent/5 px-3 py-2 text-sm">
        <span className="font-medium">{tl("Ton point à travailler cette semaine :")}</span> {text(focus)}
      </div>
    );
  }

  const review = weekReview(statTrades(data.trades, data.accounts), week);
  // On Monday the point is for the week that starts; on the weekend, for the next one.
  const monday = localTime(now, timeZone).weekday === 0;
  const s = review.summary;
  const options = focusOptions(review);
  const picked = choice === "own" ? own.trim() : choice;
  const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(localeTag(lang), { day: "numeric", month: "long", timeZone: "UTC" });

  return (
    <section className="rounded-lg border border-line bg-panel p-3 sm:p-4">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">{tl("Ta revue de la semaine est prête")}</h2>
        <span className="text-xs text-muted">{tl("Du {0} au {1}", [day(review.start), day(review.end)])}</span>
      </div>

      {s.closed ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label={tl("Trades clôturés")} value={String(s.closed)} />
          <Stat label={tl("Résultat")} value={<span className={tone(s.totalR)}>{r(s.totalR, 1)}</span>} />
          <Stat label={tl("Gagnants")} value={pct(s.winRate === null ? null : s.winRate * 100, 0, false)} />
          <Stat label={tl("Dans le plan")} value={pct(review.planRate === null ? null : review.planRate * 100, 0, false)} />
        </div>
      ) : (
        <p className="text-sm text-muted">{tl("Aucun trade clôturé cette semaine.")}</p>
      )}
      {review.topError && (
        <p className="mt-2 text-sm">
          {tl("Ton erreur la plus coûteuse : {0} ({1} fois, {2}).", [tl(ERROR_LABELS[review.topError.code]), review.topError.count, r(review.topError.costR, 1)])}
        </p>
      )}

      <div className="mt-3 border-t border-line pt-3">
        {focus && !editing ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>
              <span className="font-medium">{monday ? tl("Ton point à travailler cette semaine :") : tl("Ton point à travailler la semaine prochaine :")}</span> {text(focus)}
            </span>
            <Button variant="ghost" onClick={() => setEditing(true)}>
              {tl("Changer")}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium" htmlFor="journal-focus">
              {monday ? tl("Un seul point à travailler cette semaine :") : tl("Un seul point à travailler la semaine prochaine :")}
            </label>
            <select id="journal-focus" value={choice} onChange={(e) => setChoice(e.target.value)}>
              <option value="">{tl("Choisir…")}</option>
              {options.map((o) => (
                <option key={o} value={o}>
                  {text(o)}
                </option>
              ))}
              <option value="own">{tl("Autre (je l'écris)")}</option>
            </select>
            {choice === "own" && <input value={own} maxLength={120} onChange={(e) => setOwn(e.target.value)} placeholder={tl("Ex. : pas de trade avant 9 h 30")} />}
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy || !picked} onClick={() => save(picked)}>
                {tl("Garder ce point")}
              </Button>
              {editing && (
                <Button variant="ghost" disabled={busy} onClick={() => save(null)}>
                  {tl("Aucun point")}
                </Button>
              )}
            </div>
            <p className="text-[11px] text-muted">{tl("Il reste affiché en haut du journal toute la semaine, et il est rappelé dans l'e-mail du lundi.")}</p>
          </div>
        )}
        {error && (
          <div className="mt-2">
            <Alert tone="error">{error}</Alert>
          </div>
        )}
      </div>
    </section>
  );
}
