"use client";

import { Link, rich, useLang, useRouter, useT } from "@/lib/client/i18n";
import { date } from "@/lib/client/format";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { authClient } from "@/lib/client/auth-client";
import { setSignedInHint } from "@/lib/signed-in-hint";
import { SOCIAL_LINKS } from "@/lib/social";
import { deletionDay } from "@/lib/deletion-email";
import { Alert, Button, Card, Field } from "./ui";
import { AlertsPanel } from "./alerts-panel";
import { NotificationsCard } from "./notifications-card";
import { TwoFactorCard } from "./two-factor-card";
import { McpCard } from "./mcp-card";

interface Me {
  user: { id: string; email: string; name: string } | null;
  hasPassword: boolean;
  isAdmin: boolean;
  twoFactor: boolean;
  testEmails: boolean;
  journalEmails: boolean;
  batchEmails?: boolean;
  deletionAt?: string | null;
  usage: {
    plan: { id: string; label: string; backtestsPerMonth: number; aiPerMonth: number; minInterval: string; historyDays: number | null; alerts: number; mcp?: boolean };
    backtests: number;
    ai: number;
    resetsAt: string;
    credits: { ai: number; backtest: number; capture?: number };
  } | null;
  billing?: {
    open: boolean;
    test: boolean;
    subscription: { plan: string; billing: "month" | "year"; status: string; periodEnd: string | null; cancelAtPeriodEnd: boolean } | null;
  };
}

const PLAN_LABELS: Record<string, string> = { trader: "Trader", advanced: "Avancé", pro: "Pro" };

/**
 * The subscription bought online and the way to its page on the site (change of offer, card and invoices, cancellation).
 * « Résilier votre abonnement » is also right here: the law wants it reached directly. Never in the phone app.
 */
function BillingBlock({ billing }: { billing: NonNullable<Me["billing"]> }) {
  const tl = useT();
  const sub = billing.subscription;
  if (!sub) return null;
  const end = sub.periodEnd ? date(new Date(sub.periodEnd).getTime(), false) : null;
  return (
    <div className="web-only flex flex-col gap-2 border-t border-line pt-3">
      <p className="text-sm">
        {tl("Abonnement {0}, {1}", [tl(PLAN_LABELS[sub.plan] ?? sub.plan), sub.billing === "year" ? tl("à l'année") : tl("au mois")])}
        {end && (sub.cancelAtPeriodEnd ? tl(" · se termine le {0}", [end]) : tl(" · renouvelé le {0}", [end]))}
        {billing.test && <span className="ml-1 text-xs text-warn">{tl("(mode test)")}</span>}
      </p>
      {sub.status === "past_due" && <Alert tone="warn">{tl("Le dernier paiement n'est pas passé. Mets ta carte à jour pour garder ton offre.")}</Alert>}
      <Link href="/compte/abonnement" className="self-start rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:brightness-110">
        {tl("Gérer mon abonnement")}</Link>
      <p className="text-xs text-muted">
        {tl("Changer d'offre, carte bancaire et factures.")}{" "}
        {!sub.cancelAtPeriodEnd && (
          <Link href="/compte/abonnement/resilier" className="underline underline-offset-2 hover:text-fg">
            {tl("Résilier votre abonnement")}</Link>
        )}
      </p>
    </div>
  );
}

function Meter({ label, used, max }: { label: string; used: number; max: number }) {
  const share = Math.min(1, used / Math.max(1, max));
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="num text-muted">
          {used} / {max}
        </span>
      </div>
      <div className="mt-1 h-2 rounded-full bg-panel-2">
        <div className={`h-2 rounded-full ${share >= 1 ? "bg-down" : share > 0.8 ? "bg-warn" : "bg-accent"}`} style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}

export function Account() {
  const tl = useT();
  const router = useRouter();
  const lang = useLang();
  const [me, setMe] = useState<Me | null>(null);

  const [paid, setPaid] = useState(false);

  useEffect(() => {
    let timers: ReturnType<typeof setTimeout>[] = [];
    api<Me>("/api/me").then((m) => {
      if (!m.user) return router.replace("/connexion?next=/compte");
      setMe(m);
      // Back from Stripe's payment page: the offer opens once Stripe's event arrives, usually within seconds.
      if (new URLSearchParams(window.location.search).get("paiement") !== "ok") return;
      setPaid(true);
      const refresh = () => api<Me>("/api/me").then((n) => n.user && setMe(n)).catch(() => {});
      timers = [3000, 8000, 20000].map((ms) => setTimeout(refresh, ms));
    });
    return () => timers.forEach(clearTimeout);
  }, [router]);

  if (!me?.user || !me.usage) return <p className="text-muted">{tl("Chargement…")}</p>;
  const u = me.usage;
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <h1 className="text-xl font-semibold">{tl("Mon compte")}</h1>
      {paid && <Alert tone="info">{tl("Paiement reçu, merci ! Ton offre ou tes crédits s'ajoutent dans quelques secondes. Le reçu arrive par e-mail.")}</Alert>}
      <Card title={tl("Offre {0}", [tl(u.plan.label)])}>
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">
            {me.user.email}
            {/* Asked for by support, and what ADMIN_USER_IDS lists. */}
            <span className="block text-[11px]">
              {tl("Identifiant du compte : ")}<span className="num select-all">{me.user.id}</span>
            </span>
          </p>
          <Meter label={tl("Backtests ce mois-ci")} used={u.backtests} max={u.plan.backtestsPerMonth} />
          <Meter label={tl("Traductions par l'IA ce mois-ci")} used={u.ai} max={u.plan.aiPerMonth} />
          <p className="text-xs text-muted">
            {tl("Unité de temps minimale : ")}{u.plan.minInterval}{tl(" · historique : ")}{u.plan.historyDays === null ? tl("complet") : tl("{0} mois", [Math.round(u.plan.historyDays / 30.44)])}{tl(" · alertes : ")}{u.plan.alerts}{tl(" · compteurs remis à zéro le ")}{date(new Date(u.resetsAt).getTime(), false)}.
          </p>
          {(u.credits.ai > 0 || u.credits.backtest > 0) && (
            <p className="text-sm">
              {rich(tl("Crédits de recharge : {0} backtest{1} et {2} traduction{3}, utilisés une fois le quota du mois épuisé."), [
                <span key="b" className="num font-semibold">{u.credits.backtest}</span>,
                u.credits.backtest > 1 ? "s" : "",
                <span key="a" className="num font-semibold">{u.credits.ai}</span>,
                u.credits.ai > 1 ? "s" : "",
              ])}</p>
          )}
          {(u.credits.capture ?? 0) > 0 && (
            <p className="text-sm">
              {rich(tl("Crédits de recharge du journal : {0} lecture{1} de captures, utilisées une fois le quota du mois épuisé."), [
                <span key="c" className="num font-semibold">{u.credits.capture}</span>,
                (u.credits.capture ?? 0) > 1 ? "s" : "",
              ])}</p>
          )}
          {me.billing && <BillingBlock billing={me.billing} />}
          {u.plan.id !== "free" && (u.backtests >= u.plan.backtestsPerMonth * 0.8 || u.ai >= u.plan.aiPerMonth * 0.8) && (
            <p className="web-only text-sm">
              {tl("Bientôt au bout de ton quota ?")}{" "}
              <Link href="/tarifs#recharges" className="text-accent hover:underline">
                {tl("Ajouter une recharge →")}</Link>
            </p>
          )}
        </div>
      </Card>
      {/* Out of the phone app, like every link to the Pricing page: stores refuse selling outside their own payment. */}
      <Card title={tl("Offres et tarifs")} className="web-only">
        <p className="text-sm text-muted">
          {u.plan.id === "free" ? tl("Plus de tests, le scalp dès 1 minute : compare les offres payantes et les recharges.") : tl("Compare les offres et les recharges.")}
        </p>
        <Link href="/tarifs" className="mt-3 inline-block rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:brightness-110">
          {tl("Voir les tarifs →")}</Link>
      </Card>
      <Card title={tl("Nos réseaux")}>
        <p className="text-sm text-muted">{tl("Nos strats testées en vidéo et les nouveautés de Backtest Lab.")}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {SOCIAL_LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-md border border-white/15 px-3 py-2 text-center text-sm font-semibold text-white hover:brightness-110"
              style={{ background: l.background, textShadow: l.textShadow }}
            >
              {l.label}
            </a>
          ))}
        </div>
      </Card>
      {me.isAdmin && (
        <Link href="/admin" className="rounded-lg border border-line bg-panel px-4 py-3 text-sm hover:border-accent">
          {tl("Pilotage : activation, rétention, coût de l'IA →")}</Link>
      )}
      <McpCard />
      <NotificationsCard />
      <AlertsPanel />
      {/* The batch e-mail only for an account that can connect an AI (Trader and up). */}
      <EmailsCard enabled={me.testEmails} journal={me.journalEmails} batch={me.usage?.plan.mcp ? (me.batchEmails ?? true) : null} />
      <PasswordCard hasPassword={me.hasPassword} onSet={() => setMe({ ...me, hasPassword: true })} />
      <TwoFactorCard enabled={me.twoFactor} hasPassword={me.hasPassword} isAdmin={me.isAdmin} onChange={(twoFactor) => setMe({ ...me, twoFactor })} />
      <DataCard hasPassword={me.hasPassword} deletionAt={me.deletionAt ?? null} />
      <Button
        variant="ghost"
        onClick={async () => {
          await authClient.signOut();
          setSignedInHint(false);
          window.location.assign(lang === "en" ? "/en" : "/");
        }}
      >
        {tl("Se déconnecter")}</Button>
    </div>
  );
}

type EmailKind = "test" | "journal" | "batch";
const EMAIL_ROUTES: Record<EmailKind, string> = { test: "/api/me/test-emails", journal: "/api/me/journal-emails", batch: "/api/me/batch-emails" };

/**
 * The e-mails: the end of a long test, the journal's Monday review, and the end of a batch an AI launched (null:
 * not shown, the plan can't connect an AI). Their "Désactiver" link opens this card, which loads after the page.
 */
function EmailsCard({ enabled, journal, batch }: { enabled: boolean; journal: boolean; batch: boolean | null }) {
  const tl = useT();
  const [on, setOn] = useState(enabled);
  const [weekly, setWeekly] = useState(journal);
  const [batches, setBatches] = useState(batch ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.location.hash === "#emails") card.current?.scrollIntoView();
  }, []);

  const toggle = async (next: boolean, which: EmailKind = "test") => {
    setBusy(true);
    setError(null);
    try {
      await api(EMAIL_ROUTES[which], { json: { enabled: next } });
      ({ test: setOn, journal: setWeekly, batch: setBatches })[which](next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={card} id="emails" className="scroll-mt-20">
      <Card title={tl("E-mails")}>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={on} disabled={busy} onChange={(e) => toggle(e.target.checked)} className="h-auto w-auto" />
          {tl("Me prévenir quand un test de plus de 2 minutes se termine ou échoue")}
        </label>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={weekly} disabled={busy} onChange={(e) => toggle(e.target.checked, "journal")} className="h-auto w-auto" />
          {tl("M'envoyer le bilan de ma semaine de trading le lundi matin (journal)")}
        </label>
        {batch !== null && (
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={batches} disabled={busy} onChange={(e) => toggle(e.target.checked, "batch")} className="h-auto w-auto" />
            {tl("Me prévenir à la fin de chaque lot lancé par mon IA")}
          </label>
        )}
        {error && (
          <div className="mt-2">
            <Alert tone="error">{error}</Alert>
          </div>
        )}
      </Card>
    </div>
  );
}

/**
 * Personal data rights: a copy of everything stored, and deleting the account. The deletion is scheduled, not
 * immediate (account-deletion.ts): at the end of the subscription or 30 days at most, cancellable until then.
 */
function DataCard({ hasPassword, deletionAt }: { hasPassword: boolean; deletionAt: string | null }) {
  const tl = useT();
  const lang = useLang();
  const [scheduled, setScheduled] = useState(deletionAt);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const card = useRef<HTMLDivElement>(null);

  // The deletion e-mail's button opens Mon compte on this card.
  useEffect(() => {
    if (window.location.hash === "#donnees") card.current?.scrollIntoView();
  }, []);

  const remove = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await api<{ deleteAt: string }>("/api/me/deletion", { json: hasPassword ? { password } : {} });
      setScheduled(r.deleteAt);
      setOpen(false);
      setPassword("");
      setWord("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    setError(null);
    setBusy(true);
    try {
      await api("/api/me/deletion", { method: "DELETE" });
      setScheduled(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={card} id="donnees" className="scroll-mt-20">
      <Card title={tl("Mes données")}>
        <div className="flex flex-col gap-3 text-sm">
          <p className="text-muted">
            {tl("Tu peux récupérer à tout moment une copie de ce que Backtest Lab garde sur toi : compte, stratégies, résultats des backtests, journal de trading, connexions. Le détail est dans la")}{" "}
            <Link href="/confidentialite" className="underline hover:text-fg">
              {tl("politique de confidentialité")}</Link>
            .
          </p>
          {scheduled && (
            <div className="flex flex-col gap-2 rounded-md border border-down/40 p-3">
              <p>
                <strong>{tl("Suppression de ton compte prévue le {0}", [deletionDay(new Date(scheduled), lang)])}</strong>
              </p>
              <p className="text-muted">{tl("À cette date, ton compte et toutes ses données seront effacés automatiquement. D'ici là, ton compte reste ouvert.")}</p>
              <div>
                <Button onClick={undo} disabled={busy}>
                  {tl("Annuler la suppression")}</Button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <a href="/api/me/export" download className="rounded-md border border-line px-3 py-1.5 font-medium hover:bg-panel-2">
              {tl("Télécharger mes données")}</a>
            {!open && !scheduled && (
              <Button variant="danger" onClick={() => setOpen(true)}>
                {tl("Supprimer mon compte")}</Button>
            )}
          </div>
          {open && !scheduled && (
            <form onSubmit={remove} className="flex flex-col gap-3 rounded-md border border-down/40 p-3">
              <p>
                {tl("Ton compte, tes stratégies et tous tes backtests seront ")}<strong>{tl("effacés définitivement")}</strong>{" "}
                {tl("à la fin de ton abonnement, ou dans 30 jours au plus.")}</p>
              <p className="text-muted">
                {tl("D'ici là, ton compte reste ouvert et tu peux annuler la suppression. Elle ne remet pas à zéro ton quota du mois.")}</p>
              {hasPassword && (
                <Field label={tl("Ton mot de passe")}>
                  <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                </Field>
              )}
              <Field label={tl("Écris SUPPRIMER pour confirmer")}>
                <input value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" />
              </Field>
              <div className="flex gap-2">
                <Button type="submit" variant="danger" disabled={busy || word.trim().toUpperCase() !== "SUPPRIMER" || (hasPassword && !password)}>
                  {busy ? tl("Envoi…") : tl("Supprimer mon compte")}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                  {tl("Annuler")}</Button>
              </div>
            </form>
          )}
          {error && <Alert tone="error">{error}</Alert>}
        </div>
      </Card>
    </div>
  );
}

/** Sets a first password (accounts made with the e-mail link have none) or changes the current one. */
function PasswordCard({ hasPassword, onSet }: { hasPassword: boolean; onSet: () => void }) {
  const tl = useT();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setDone(null);
    if (next !== confirm) return setError(tl("Les deux mots de passe ne sont pas identiques."));
    setBusy(true);
    try {
      if (hasPassword) {
        const { error } = await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true });
        if (error) {
          throw new Error(
            error.code === "INVALID_PASSWORD"
              ? tl("Mot de passe actuel incorrect.")
              : error.code === "PASSWORD_COMPROMISED"
                ? tl("Ce mot de passe figure dans une fuite de données connue : choisis-en un autre.")
                : tl("Changement impossible. Réessaie."),
          );
        }
        setDone(tl("Mot de passe changé. Tes autres appareils ont été déconnectés."));
      } else {
        await api("/api/password", { json: { password: next } });
        setDone(tl("Mot de passe enregistré : tu peux maintenant te connecter avec ton e-mail et ce mot de passe."));
        onSet();
      }
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={hasPassword ? tl("Changer de mot de passe") : tl("Définir mon mot de passe")}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        {!hasPassword && <Alert tone="info">{tl("Ton compte n'a pas encore de mot de passe. Choisis-en un pour pouvoir te connecter avec ton e-mail.")}</Alert>}
        {hasPassword && (
          <Field label={tl("Mot de passe actuel")}>
            <input type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tl("Nouveau mot de passe")} hint={tl("8 caractères minimum.")}>
            <input type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          </Field>
          <Field label={tl("Confirmer")}>
            <input type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        {done && <Alert tone="info">{done}</Alert>}
        <Button type="submit" disabled={busy}>
          {busy ? tl("Un instant…") : hasPassword ? tl("Changer le mot de passe") : tl("Enregistrer le mot de passe")}
        </Button>
      </form>
    </Card>
  );
}
