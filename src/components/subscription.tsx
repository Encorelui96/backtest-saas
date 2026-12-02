"use client";

import { useEffect, useState } from "react";
import { Link, useLang, useRouter, useT } from "@/lib/client/i18n";
import { api } from "@/lib/client/api";
import { PLANS, type Billing } from "@/lib/plans";
import { LEAVE_REASONS, LEAVE_REASON_LABELS, RETENTION, changeWhen, retentionPrice, type LeaveReason, type PaidPlan } from "@/lib/billing-rules";
import { longDate } from "@/lib/billing-email";
import { Alert, Button, Card } from "./ui";

/**
 * The subscription, managed on the site rather than on Stripe's page: change of offer, card and invoices (Stripe's
 * page reduced to them), and cancellation in three steps as the law asks (Code de la consommation, art. L. 215-1-1):
 * « Résilier votre abonnement », a summary with the bonus and the optional reasons, then « Confirmer la résiliation ».
 */

interface Sub {
  plan: PaidPlan;
  billing: Billing;
  status: string;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  pending: { plan: PaidPlan; billing: Billing; at: string } | null;
  bonus: { open: boolean; active: boolean };
  reference: string;
  email: string;
  test: boolean;
}

const PAID: PaidPlan[] = ["trader", "advanced", "pro"];
const priceOf = (plan: PaidPlan, billing: Billing) => (billing === "year" ? PLANS[plan].yearly : PLANS[plan].monthly);
const isPlan = (s: string | null | undefined): s is PaidPlan => s === "trader" || s === "advanced" || s === "pro";

/** The subscription from the server; `reload` reads it again after a change. */
function useSubscription() {
  const [sub, setSub] = useState<Sub | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    api<{ subscription: Sub | null }>("/api/billing/subscription")
      .then((r) => alive && setSub(r.subscription))
      .catch((e) => alive && setError((e as Error).message));
    return () => {
      alive = false;
    };
  }, [version]);
  return { sub, error, setError, reload: () => setVersion((v) => v + 1) };
}

function NoSubscription() {
  const tl = useT();
  return (
    <Card title={tl("Mon abonnement")}>
      <p className="text-sm text-muted">{tl("Tu n'as pas d'abonnement en cours.")}</p>
      <Link href="/tarifs" className="web-only mt-3 inline-block rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:brightness-110">
        {tl("Voir les tarifs →")}</Link>
    </Card>
  );
}

export function SubscriptionPage() {
  const tl = useT();
  const lang = useLang();
  const { sub, error, setError, reload } = useSubscription();
  // Coming from the Pricing page: the offer picked there opens ready to confirm.
  const [asked] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search)));
  const askedBilling = asked?.get("periode");
  const askedPlan = asked?.get("offre");
  const [billing, setBilling] = useState<Billing | null>(askedBilling === "year" || askedBilling === "month" ? askedBilling : null);
  const [target, setTarget] = useState<PaidPlan | null>(isPlan(askedPlan) ? askedPlan : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (sub === undefined) return error ? <Alert tone="error">{error}</Alert> : <p className="text-muted">{tl("Chargement…")}</p>;
  if (!sub) return <NoSubscription />;

  const shown = billing ?? sub.billing;
  const day = (iso: string | null) => (iso ? longDate(iso, lang) : "");
  const label = (plan: PaidPlan) => tl(PLANS[plan].label);
  const per = (plan: PaidPlan, b: Billing) => tl(b === "year" ? "{0:euros} par an" : "{0:euros} par mois", [priceOf(plan, b)]);

  const act = async (key: string, body: Record<string, unknown>, success: string) => {
    setError(null);
    setDone(null);
    setBusy(key);
    try {
      const r = await api<{ payment?: string | null }>("/api/billing/subscription", { json: body });
      if ("payment" in r) {
        // The bank asks to approve the payment: Stripe's invoice page does it, the offer changes once paid.
        if (r.payment) return window.location.assign(r.payment);
        setError(tl("Le paiement n'est pas passé. Mets ta carte à jour, puis réessaie."));
      } else {
        setDone(success);
        setTarget(null);
      }
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(null);
  };

  const card = async () => {
    setError(null);
    setBusy("card");
    try {
      const r = await api<{ url: string }>("/api/billing/portal", { json: {} });
      window.location.assign(r.url);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <div>
        <Link href="/compte" className="text-sm text-muted hover:text-fg">
          {tl("← Mon compte")}</Link>
        <h1 className="mt-1 text-xl font-semibold">{tl("Mon abonnement")}</h1>
      </div>
      {sub.test && <Alert tone="warn">{tl("Mode test, visible des administrateurs seulement : aucun paiement réel.")}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      {done && <Alert tone="info">{done}</Alert>}

      <Card title={tl("Ton offre")}>
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-base font-semibold">
            {label(sub.plan)} · {per(sub.plan, sub.billing)}
          </p>
          {sub.cancelAtPeriodEnd ? (
            <>
              <Alert tone="warn">
                {tl("Ton abonnement se termine le {0} : ton offre reste ouverte jusque-là, puis ton compte repasse en Découverte, sans perdre tes données.", [day(sub.periodEnd)])}</Alert>
              <Button className="self-start" disabled={busy !== null} onClick={() => act("resume", { action: "resume" }, tl("C'est reparti : ton abonnement continue."))}>
                {tl("Reprendre mon abonnement")}</Button>
            </>
          ) : (
            sub.periodEnd && <p className="text-muted">{tl("Prochain paiement le {0}.", [day(sub.periodEnd)])}</p>
          )}
          {sub.status === "past_due" && <Alert tone="warn">{tl("Le dernier paiement n'est pas passé. Mets ta carte à jour pour garder ton offre.")}</Alert>}
          {sub.bonus.active && <p className="text-up">{tl("Bonus en cours : −{0} % sur tes {1} prochains mois.", [RETENTION.percentOff, RETENTION.months])}</p>}
          {sub.pending && (
            <div className="flex flex-wrap items-center gap-2">
              <p>{tl("Passe à l'offre {0} ({1}) le {2}.", [label(sub.pending.plan), sub.pending.billing === "year" ? tl("à l'année") : tl("au mois"), day(sub.pending.at)])}</p>
              <Button variant="ghost" disabled={busy !== null} onClick={() => act("drop", { action: "drop-change" }, tl("Changement annulé : tu gardes ton offre {0}.", [label(sub.plan)]))}>
                {tl("Annuler ce changement")}</Button>
            </div>
          )}
        </div>
      </Card>

      <Card title={tl("Changer d'offre")}>
        <div className="flex flex-col gap-3">
          <div className="flex self-start rounded-full border border-line bg-panel p-1 text-sm" role="tablist" aria-label={tl("Facturation")}>
            {(["month", "year"] as const).map((b) => (
              <button
                key={b}
                role="tab"
                aria-selected={shown === b}
                onClick={() => setBilling(b)}
                className={`rounded-full px-4 py-1.5 ${shown === b ? "bg-accent text-white" : "text-muted hover:text-fg"}`}
              >
                {b === "month" ? tl("Au mois") : tl("À l'année · 2 mois offerts")}
              </button>
            ))}
          </div>
          {sub.cancelAtPeriodEnd && <p className="text-sm text-muted">{tl("Reprends ton abonnement pour changer d'offre.")}</p>}
          {PAID.map((p) => {
            const when = changeWhen({ plan: sub.plan, billing: sub.billing }, { plan: p, billing: shown });
            const open = target === p && when !== null;
            return (
              <div key={p} className={`flex flex-col gap-2 rounded-md border p-3 ${open ? "border-accent" : "border-line"}`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">{label(p)}</div>
                    <div className="text-sm text-muted">{per(p, shown)}</div>
                  </div>
                  {when === null ? (
                    <span className="text-sm text-muted">{tl("Ton offre")}</span>
                  ) : (
                    <Button variant={open ? "primary" : "ghost"} disabled={busy !== null || sub.cancelAtPeriodEnd} onClick={() => setTarget(open ? null : p)}>
                      {tl("Passer à {0}", [label(p)])}</Button>
                  )}
                </div>
                {open && (
                  <div className="flex flex-col gap-2 border-t border-line pt-2 text-sm">
                    <p>
                      {when === "now"
                        ? tl("Tu passes à l'offre {0} tout de suite. Tu paies aujourd'hui la différence pour les jours qui restent, puis {1}.", [label(p), per(p, shown)])
                        : tl("Tu passes à l'offre {0} le {1}, à la fin de la période déjà payée. Rien à payer d'ici là, puis {2}.", [label(p), day(sub.periodEnd), per(p, shown)])}
                    </p>
                    {when === "end" && sub.bonus.active && <p className="text-warn">{tl("Le bonus −{0} % s'arrête au changement d'offre.", [RETENTION.percentOff])}</p>}
                    <div className="flex gap-2">
                      <Button
                        disabled={busy !== null}
                        onClick={() =>
                          act(
                            `change:${p}`,
                            { action: "change", plan: p, billing: shown },
                            when === "now" ? tl("C'est fait : tu es passé à l'offre {0}.", [label(p)]) : tl("C'est noté : tu passes à l'offre {0} le {1}.", [label(p), day(sub.periodEnd)]),
                          )
                        }
                      >
                        {busy === `change:${p}` ? tl("Un instant…") : tl("Confirmer")}</Button>
                      <Button variant="ghost" disabled={busy !== null} onClick={() => setTarget(null)}>
                        {tl("Annuler")}</Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <div className="flex flex-col items-start gap-2 text-sm">
        <button onClick={card} disabled={busy !== null} className="text-muted underline-offset-2 hover:text-fg hover:underline disabled:opacity-60">
          {busy === "card" ? tl("Ouverture…") : tl("Carte bancaire et factures →")}</button>
        {!sub.cancelAtPeriodEnd && (
          <Link href="/compte/abonnement/resilier" className="text-muted underline underline-offset-2 hover:text-fg">
            {tl("Résilier votre abonnement")}</Link>
        )}
      </div>
    </div>
  );
}

export function CancelPage() {
  const tl = useT();
  const lang = useLang();
  const router = useRouter();
  const { sub, error, setError, reload } = useSubscription();
  const [reasons, setReasons] = useState<LeaveReason[]>([]);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ kind: "cancelled"; endsAt: string | null } | { kind: "kept" } | null>(null);

  if (sub === undefined) return error ? <Alert tone="error">{error}</Alert> : <p className="text-muted">{tl("Chargement…")}</p>;
  if (!sub) return <NoSubscription />;

  const day = (iso: string | null) => (iso ? longDate(iso, lang) : "");
  const label = tl(PLANS[sub.plan].label);
  const billingLabel = sub.billing === "year" ? tl("à l'année") : tl("au mois");

  const send = async (key: string, body: Record<string, unknown>) => {
    setError(null);
    setBusy(key);
    try {
      const r = await api<{ endsAt?: string | null }>("/api/billing/subscription", { json: body });
      setBusy(null);
      return r;
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
      return null;
    }
  };
  const keep = async () => {
    if (await send("bonus", { action: "bonus" })) {
      setResult({ kind: "kept" });
      reload();
    }
  };
  const confirm = async () => {
    const r = await send("cancel", { action: "cancel", reasons, comment: comment.trim() || undefined });
    if (r) {
      setResult({ kind: "cancelled", endsAt: r.endsAt ?? sub.periodEnd });
      reload();
    }
  };
  const resume = async () => {
    if (await send("resume", { action: "resume" })) router.push("/compte/abonnement");
  };

  if (result?.kind === "kept")
    return (
      <div className="mx-auto flex max-w-xl flex-col gap-4">
        <h1 className="text-xl font-semibold">{tl("Merci de rester !")}</h1>
        <Alert tone="info">
          {tl("C'est fait : −{0} % sur tes {1} prochains mois. Ton offre {2} continue.", [RETENTION.percentOff, RETENTION.months, label])}</Alert>
        <Link href="/compte/abonnement" className="self-start text-sm text-accent hover:underline">
          {tl("Voir mon abonnement →")}</Link>
      </div>
    );

  if (result?.kind === "cancelled" || sub.cancelAtPeriodEnd) {
    const endsAt = result?.kind === "cancelled" ? result.endsAt : sub.periodEnd;
    return (
      <div className="mx-auto flex max-w-xl flex-col gap-4">
        <h1 className="text-xl font-semibold">{tl("Résiliation enregistrée")}</h1>
        {error && <Alert tone="error">{error}</Alert>}
        <p className="text-sm">
          {tl("Ton offre {0} reste ouverte jusqu'au {1}. Ensuite, ton compte repasse en Découverte : tes stratégies, tes backtests et ton journal sont gardés.", [label, day(endsAt)])}
        </p>
        {result && <p className="text-sm text-muted">{tl("Un e-mail de confirmation part à {0}.", [sub.email])}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={busy !== null} onClick={resume}>
            {tl("Reprendre mon abonnement")}</Button>
          <Link href="/compte" className="text-sm text-muted hover:text-fg">
            {tl("Retour à mon compte")}</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <div>
        <Link href="/compte/abonnement" className="text-sm text-muted hover:text-fg">
          {tl("← Mon abonnement")}</Link>
        <h1 className="mt-1 text-xl font-semibold">{tl("Résilier votre abonnement")}</h1>
      </div>
      {error && <Alert tone="error">{error}</Alert>}

      {sub.bonus.open && (
        <section className="rounded-lg border-2 border-accent bg-accent/10 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-accent">{tl("Avant de partir")}</p>
          <h2 className="mt-1 text-lg font-semibold">{tl("−{0} % pendant {1} mois", [RETENTION.percentOff, RETENTION.months])}</h2>
          <p className="mt-1 text-sm">
            {tl("Garde ton offre {0} à {1} par mois pendant {2} mois au lieu de {3}, puis le prix normal. Sans engagement : tu pourras toujours résilier ensuite.", [
              label,
              tl("{0:euros}", [retentionPrice(sub.plan)]),
              RETENTION.months,
              tl("{0:euros}", [PLANS[sub.plan].monthly]),
            ])}
          </p>
          <Button className="mt-3" disabled={busy !== null} onClick={keep}>
            {busy === "bonus" ? tl("Un instant…") : tl("Je reste avec −{0} %", [RETENTION.percentOff])}</Button>
        </section>
      )}

      <Card title={tl("Ce que tu résilies")}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted">{tl("Offre")}</dt>
          <dd>
            {label} · {billingLabel}
          </dd>
          <dt className="text-muted">{tl("Compte")}</dt>
          <dd className="break-all">{sub.email}</dd>
          <dt className="text-muted">{tl("Référence")}</dt>
          <dd className="num break-all">{sub.reference}</dd>
          <dt className="text-muted">{tl("Fin")}</dt>
          <dd>{sub.periodEnd ? tl("le {0}, à la fin de la période déjà payée", [day(sub.periodEnd)]) : tl("à la fin de la période déjà payée")}</dd>
        </dl>
        <p className="mt-3 text-sm text-muted">
          {tl("Ton offre reste ouverte jusqu'à cette date, sans autre paiement. Ensuite, ton compte repasse en Découverte (gratuit) : tes stratégies, tes backtests et ton journal sont gardés.")}
        </p>
        {sub.pending && <p className="mt-1 text-sm text-warn">{tl("Le changement d'offre prévu sera annulé.")}</p>}
      </Card>

      <Card title={tl("Pourquoi tu pars ? (facultatif)")}>
        <div className="flex flex-col gap-2">
          {LEAVE_REASONS.map((r) => (
            <label key={r} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={reasons.includes(r)}
                onChange={(e) => setReasons((rs) => (e.target.checked ? [...rs, r] : rs.filter((x) => x !== r)))}
              />
              {tl(LEAVE_REASON_LABELS[r])}
            </label>
          ))}
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={1000}
            rows={3}
            placeholder={tl("Un mot pour nous aider à faire mieux")}
            className="mt-1 w-full rounded-md border border-line bg-panel-2 text-sm"
          />
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="danger" disabled={busy !== null} onClick={confirm}>
          {busy === "cancel" ? tl("Un instant…") : tl("Confirmer la résiliation")}</Button>
        <Link href="/compte/abonnement" className="text-sm text-muted hover:text-fg">
          {tl("Retour")}</Link>
      </div>
    </div>
  );
}
