"use client";

import { currentLang, tr } from "@/lib/i18n";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Link, useT } from "@/lib/client/i18n";
import { authClient } from "@/lib/client/auth-client";
import { api } from "@/lib/client/api";
import { ENTERPRISE, PACKS, PLANS, bundleRetail, PROMO, euros, historyMonths, isPromoCode, promoActive, promoBest, promoLastDay, promoPercent, promoPrice, quoteHref, type Billing, type PackId, type Plan, type PlanId } from "@/lib/plans";
import { EDITOR } from "@/lib/legal";
import { PROP_FIRMS, PROP_FIRMS_CHECKED } from "@/lib/prop-firms";
import { Alert } from "./ui";
import { num } from "@/lib/client/format";

const INTERVAL_LABELS: Record<string, string> = { "1m": "1 minute", "15m": "15 minutes", "1h": "1 heure" };
const SHORT_INTERVALS: Record<string, string> = { "1m": "1 min", "15m": "15 min", "1h": "1 h" };
const ORDER = Object.values(PLANS);

/** For useSyncExternalStore: the date it reads never notifies. */
const noSubscription = () => () => {};

/** The folded groups of the recharges, bundles first: they are the better deal. */
const PACK_GROUPS = [
  { id: "bundle", title: "Packs", hint: "Backtests et traductions ensemble, moins cher qu'à l'unité" },
  { id: "backtest", title: "Backtests", hint: "Pour tester plus de stratégies ce mois-ci" },
  { id: "ai", title: "Traductions par l'IA", hint: "Pour écrire plus de stratégies en français" },
  { id: "capture", title: "Lectures de captures du journal", hint: "Pour que l'IA lise plus de captures de trades" },
] as const;

/** "399 €", "569,99 $": a price as the firm gives it, in the language of the page. */
function money(value: number, currency: "€" | "$") {
  return new Intl.NumberFormat(currentLang(), {
    style: "currency",
    currency: currency === "€" ? "EUR" : "USD",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
  }).format(value);
}

/** The cheapest and the dearest challenge the site compares, each in its own currency. */
function challengeRange() {
  const sorted = [...PROP_FIRMS].sort((a, b) => a.priceValue - b.priceValue);
  const [low, high] = [sorted[0], sorted[sorted.length - 1]];
  return { low: money(low.priceValue, low.currency), high: money(high.priceValue, high.currency) };
}

/** What a card says: only what this offer adds to the one before it, in a few lines. */
function highlights(p: Plan, prev: Plan | null) {
  const lines = [tr("{0} backtests et {1} traductions par l'IA par mois", [num(p.backtestsPerMonth, 0), p.aiPerMonth])];
  if (!prev || p.minInterval !== prev.minInterval || p.historyDays !== prev.historyDays)
    lines.push(
      p.minInterval === "1m" && p.historyDays === null
        ? tr("Toutes les unités dès 1 minute, sur tout l'historique")
        : tr("Unités de temps à partir de {0}, sur les {1} derniers mois", [tr(INTERVAL_LABELS[p.minInterval] ?? p.minInterval), historyMonths(p) ?? ""]),
    );
  if (!prev) lines.push(tr("Verdict de robustesse et estimation de challenge prop firm"));
  else if (p.advanced && !prev.advanced) lines.push(tr("Robustesse détaillée et comparatif des prop firms"));
  if (!prev) lines.push(tr("Journal de trading : 1 compte, statistiques et calendrier"));
  else if (p.journalDashboard && !prev.journalDashboard) lines.push(tr("Journal complet : {0} comptes, tableau de bord et analyses", [p.journalAccounts]));
  if (p.live && !prev?.live) lines.push(tr("Suivi Live et {0} alertes Telegram", [p.alerts]));
  if (p.indicatorTier === 1 && (prev?.indicatorTier ?? 0) === 0) lines.push(tr("Indicateurs en plus : Heikin Ashi, Stoch RSI, Aroon, CMF"));
  if (p.indicatorTier === 2 && (prev?.indicatorTier ?? 0) < 2) lines.push(tr("Tous les indicateurs avancés : structure de marché, FVG, divergences"));
  if (p.walkForward && !prev?.walkForward) lines.push(tr("Optimisation des paramètres validée en walk-forward"));
  if (prev?.live && (p.concurrentJobs > prev.concurrentJobs || p.alerts > prev.alerts))
    lines.push(tr("{0} backtests en même temps, {1} alertes Telegram", [p.concurrentJobs, p.alerts]));
  if (prev?.journalDashboard && (p.journalCaptures !== prev.journalCaptures || p.journalImages > prev.journalImages)) {
    const reads = p.journalCaptures === null ? tr("lectures par l'IA sans limite") : tr("{0} lectures par l'IA", [num(p.journalCaptures, 0)]);
    lines.push(
      p.journalAccounts > prev.journalAccounts
        ? tr("Journal : {0} comptes, {1}, {2} graphiques", [p.journalAccounts, reads, num(p.journalImages, 0)])
        : tr("Journal : {0}, {1} graphiques", [reads, num(p.journalImages, 0)]),
    );
  }
  return lines;
}

/** The full comparison, one row per limit; true and false become a tick and a dash. */
function rows(): { label: string; values: (string | boolean)[] }[] {
  const each = <T,>(f: (p: Plan) => T) => ORDER.map(f);
  return [
    { label: tr("Backtests par mois"), values: each((p) => num(p.backtestsPerMonth, 0)) },
    { label: tr("Traductions par l'IA par mois"), values: each((p) => String(p.aiPerMonth)) },
    { label: tr("Unité de temps minimale"), values: each((p) => SHORT_INTERVALS[p.minInterval] ?? p.minInterval) },
    { label: tr("Historique"), values: each((p) => (p.historyDays === null ? tr("tout") : tr("{0} mois", [historyMonths(p) ?? ""]))) },
    { label: tr("Backtests en même temps"), values: each((p) => String(p.concurrentJobs)) },
    { label: tr("Robustesse détaillée"), values: each((p) => p.advanced) },
    { label: tr("Comparatif des prop firms"), values: each((p) => p.advanced) },
    { label: tr("Optimisation walk-forward"), values: each((p) => p.walkForward) },
    { label: tr("Suivi Live des stratégies"), values: each((p) => p.live) },
    { label: tr("Alertes Telegram"), values: each((p) => (p.alerts ? String(p.alerts) : false)) },
    { label: tr("Heikin Ashi, Stoch RSI, Aroon, CMF"), values: each((p) => p.indicatorTier >= 1) },
    { label: tr("Structure de marché, FVG, divergences"), values: each((p) => p.indicatorTier >= 2) },
    { label: tr("Journal : comptes"), values: each((p) => String(p.journalAccounts)) },
    { label: tr("Journal : tableau de bord complet"), values: each((p) => p.journalDashboard) },
    { label: tr("Journal : lectures par l'IA par mois"), values: each((p) => (p.journalCaptures === null ? tr("sans limite") : num(p.journalCaptures, 0))) },
    { label: tr("Journal : graphiques gardés"), values: each((p) => num(p.journalImages, 0)) },
  ];
}

interface BillingState {
  open: boolean;
  test: boolean;
  /** Open to everyone (a live key): a visitor can pay once signed in. */
  live?: boolean;
  subscription: { plan: PlanId; billing: Billing; status: string; periodEnd: string | null; cancelAtPeriodEnd: boolean } | null;
}

/** The box ticked before paying: the terms of sale, and immediate access (what it means for the withdrawal right). */
function Consent({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const tl = useT();
  return (
    <label className="flex items-start gap-2 rounded-lg border border-line bg-panel p-3 text-xs sm:text-sm">
      <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {tl("J'accepte les")}{" "}
        <Link href="/conditions#vente" className="text-accent hover:underline">
          {tl("conditions de vente")}</Link>{" "}
        {tl("et je demande l'accès immédiat. Pour une recharge, je renonce à mon droit de rétractation dès qu'elle est livrée ; pour un abonnement, si je me rétracte dans les 14 jours, je ne paie que la part déjà utilisée.")}</span>
    </label>
  );
}

/** The code of the moment: what it gives, until when, and the field to type it in. */
function PromoBox({ code, onCode, billing }: { code: string; onCode: (v: string) => void; billing: Billing }) {
  const tl = useT();
  const ok = isPromoCode(code);
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-accent bg-accent/10 p-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:p-4">
      <p>
        <span className="font-semibold">{tl("Noël : jusqu'à −{0} % avec le code {1}", [promoBest(), PROMO.code])}</span>
        <span className="text-muted">
          {" · "}
          {tl("−{0} % le premier mois, ou jusqu'à −{1} % sur la première année, pour un premier abonnement jusqu'au {2:date}", [
            PROMO.month.percentOff,
            Math.max(...Object.values(PROMO.year)),
            promoLastDay().toISOString(),
          ])}</span>
      </p>
      <div className="flex flex-col gap-1 sm:items-end">
        <label className="flex items-center gap-2">
          <span className="text-xs text-muted">{tl("Code promo")}</span>
          <input
            id="promo-code"
            value={code}
            onChange={(e) => onCode(e.target.value)}
            placeholder={PROMO.code}
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={40}
            className="num w-28 rounded-md border border-line bg-bg px-2 py-1 uppercase"
          />
        </label>
        {ok && <span className="text-xs text-up">{billing === "month" ? tl("Code appliqué ✓ L'année est encore moins chère : regarde « À l'année ».") : tl("Code appliqué ✓")}</span>}
      </div>
    </section>
  );
}

/**
 * Four offers, Trader highlighted, then the one on quote; paid offers record interest until online payment opens, then go
 * to Stripe. Once it is open to everyone, a visitor is asked to create an account first, then picks the offer here.
 */
export function Pricing() {
  const tl = useT();
  const { data: session } = authClient.useSession();
  const [billing, setBilling] = useState<Billing>("month");
  const [current, setCurrent] = useState<PlanId | null>(null);
  const [wanted, setWanted] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pay, setPay] = useState<BillingState>({ open: false, test: false, live: false, subscription: null });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [code, setCode] = useState("");
  // The clock is read in the browser only: the page is prerendered, and the code ends on a date.
  const promoOn = useSyncExternalStore(noSubscription, promoActive, () => false);
  const promoApplies = promoOn && isPromoCode(code);
  const range = challengeRange();

  // Read for visitors too: the page is prerendered, and only the server knows whether payment is open to everyone.
  useEffect(() => {
    api<{ usage: { plan: { id: PlanId } } | null; interests: string[]; billing?: BillingState }>("/api/me")
      .then((m) => {
        setCurrent(m.usage?.plan.id ?? null);
        setWanted(m.interests);
        if (m.billing) setPay(m.billing);
      })
      .catch(() => {});
  }, [session]);

  const want = async (plan: PlanId) => {
    setError(null);
    try {
      await api("/api/interest", { json: { plan, billing } });
      setWanted((w) => [...new Set([...w, plan])]);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  /** Sends the browser to Stripe's payment page; an account already subscribed is sent to its subscription page on the site. */
  const go = async (key: string, url: string, body: unknown) => {
    setError(null);
    if (url.endsWith("/checkout") && !consent) {
      setError(tl("Coche la case des conditions de vente pour continuer."));
      return;
    }
    setBusy(key);
    try {
      const r = await api<{ url: string }>(url, { json: body });
      window.location.assign(r.url);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };
  const buy = (plan: PlanId) => go(plan, "/api/billing/checkout", { plan, billing, consent: true, ...(promoApplies ? { promo: code.trim() } : {}) });
  const buyPack = (pack: PackId) => go(`pack:${pack}`, "/api/billing/checkout", { pack, consent: true });
  const sub = pay.subscription;

  const wantPack = async (pack: PackId) => {
    setError(null);
    try {
      await api("/api/interest", { json: { pack } });
      setWanted((w) => [...new Set([...w, `pack:${pack}`])]);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="mx-auto flex rounded-full border border-line bg-panel p-1 text-sm" role="tablist" aria-label={tl("Facturation")}>
        {(["month", "year"] as const).map((b) => (
          <button
            key={b}
            role="tab"
            aria-selected={billing === b}
            onClick={() => setBilling(b)}
            className={`rounded-full px-4 py-1.5 ${billing === b ? "bg-accent text-white" : "text-muted hover:text-fg"}`}
          >
            {b === "month" ? tl("Au mois") : tl("À l'année · 2 mois offerts")}
          </button>
        ))}
      </div>

      {pay.open ? (
        pay.test && (
          <Alert tone="warn">
            {tl("Mode test, visible des administrateurs seulement : aucun paiement réel. Carte 4242 4242 4242 4242, une date future et n'importe quel code.")}</Alert>
        )
      ) : pay.live ? (
        !session && <Alert tone="info">{tl("Crée ton compte gratuit, puis choisis ton offre : le paiement passe par Stripe.")}</Alert>
      ) : (
        <Alert tone="info">
          {tl("Le paiement en ligne n'est pas encore ouvert. Clique sur « Je veux cette offre » : c'est ce qui décidera quand l'ouvrir, et tu ne paies rien aujourd'hui.")}</Alert>
      )}
      {promoOn && !sub && <PromoBox code={code} onCode={setCode} billing={billing} />}
      {pay.open && !sub && <Consent checked={consent} onChange={setConsent} />}
      {error && <Alert tone="error">{error}</Alert>}

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        {ORDER.map((p, i) => {
          const featured = p.id === "trader";
          const prev = i > 0 ? ORDER[i - 1] : null;
          const discounted = promoApplies && p.monthly > 0;
          const first = discounted ? promoPrice(p, billing) : null;
          const price = billing === "year" ? (first ?? p.yearly) / 12 : (first ?? p.monthly);
          return (
            <section
              key={p.id}
              className={`relative flex flex-col rounded-xl border bg-panel p-4 sm:p-5 ${featured ? "border-accent shadow-lg shadow-accent/15 lg:-my-2 lg:py-7" : "border-line"}`}
            >
              {featured && <span className="absolute -top-3 left-4 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-semibold text-white">{tl("Recommandée")}</span>}
              <h2 className="text-lg font-semibold">{tl(p.label)}</h2>
              <p className="mt-1 min-h-10 text-sm text-muted">{tl(p.pitch)}</p>
              <div className="mt-3 flex items-baseline gap-1.5">
                {(billing === "year" || discounted) && p.monthly > 0 && <s className="num text-base text-muted">{euros(billing === "year" && discounted ? p.yearly / 12 : p.monthly)}</s>}
                {discounted && <span className="rounded-full bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-white">−{promoPercent(p.id, billing)} %</span>}
                <span className="num text-3xl font-semibold">{euros(price)}</span>
                <span className="text-sm text-muted">{tl("/ mois")}</span>
              </div>
              <p className="min-h-5 text-xs text-muted">{p.monthly === 0
                  ? tl("Gratuit, sans carte bancaire")
                  : billing === "year"
                    ? first !== null
                      ? tl("{0} la première année au lieu de {1}, puis {1} par an", [euros(first), euros(p.yearly)])
                      : tl("{0} par an, 2 mois offerts", [euros(p.yearly)])
                    : first !== null
                      ? tl("le premier mois, puis {0} par mois, sans engagement", [euros(p.monthly)])
                      : tl("sans engagement")}</p>
              {prev && <p className="mt-4 text-xs font-semibold text-muted">{tl("Tout {0}, plus :", [tl(prev.label)])}</p>}
              <ul className={`${prev ? "mt-2" : "mt-4"} flex flex-1 flex-col gap-2 text-sm`}>
                {highlights(p, prev).map((f) => (
                  <li key={f} className="flex gap-2">
                    <span className="text-up" aria-hidden>
                      ✓
                    </span>
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-5">
                {p.id === "free" ? (
                  session ? (
                    <p className="text-center text-sm text-muted">{current === "free" ? tl("Ton offre actuelle") : tl("Incluse avec ton compte")}</p>
                  ) : (
                    <Link href="/connexion?mode=signup" className="block rounded-md border border-line px-4 py-2 text-center font-medium hover:border-accent">
                      {tl("Commencer gratuitement")}</Link>
                  )
                ) : pay.open && sub ? (
                  sub.plan === p.id && sub.billing === billing ? (
                    <Link href="/compte/abonnement" className="block w-full rounded-md border border-line px-4 py-2 text-center text-sm font-medium hover:border-accent">
                      {tl("Ton offre actuelle · gérer")}</Link>
                  ) : (
                    <Link href={`/compte/abonnement?offre=${p.id}&periode=${billing}`} className="block w-full rounded-md border border-line px-4 py-2 text-center font-medium hover:border-accent">
                      {tl("Changer pour cette offre")}</Link>
                  )
                ) : current === p.id ? (
                  <p className="text-center text-sm text-muted">{tl("Ton offre actuelle")}</p>
                ) : pay.open ? (
                  <button
                    onClick={() => buy(p.id)}
                    disabled={busy !== null}
                    className={`w-full rounded-md px-4 py-2 font-medium disabled:opacity-60 ${featured ? "bg-accent text-white hover:brightness-110" : "border border-line hover:border-accent"}`}
                  >
                    {busy === p.id ? tl("Ouverture du paiement…") : tl("Choisir {0}", [tl(p.label)])}</button>
                ) : wanted.includes(p.id) ? (
                  <p className="text-center text-sm text-up">{tl("C'est noté ✓ Merci, ton choix compte pour l'ouverture.")}</p>
                ) : session ? (
                  <button
                    onClick={() => want(p.id)}
                    className={`w-full rounded-md px-4 py-2 font-medium ${featured ? "bg-accent text-white hover:brightness-110" : "border border-line hover:border-accent"}`}
                  >
                    {tl("Je veux cette offre")}</button>
                ) : (
                  <Link
                    href="/connexion?mode=signup&next=/tarifs"
                    className={`block rounded-md px-4 py-2 text-center font-medium ${featured ? "bg-accent text-white hover:brightness-110" : "border border-line hover:border-accent"}`}
                  >
                    {pay.live ? tl("Choisir {0}", [tl(p.label)]) : tl("Je veux cette offre")}</Link>
                )}
              </div>
            </section>
          );
        })}
      </div>

      <section className="rounded-xl border border-warn/40 bg-warn/10 p-4 sm:p-5">
        <h2 className="text-lg font-semibold">{tl("Un challenge raté coûte plus cher qu'un an de Trader.")}</h2>
        <p className="mt-1 text-sm text-muted">
          {tl("Un challenge prop firm pour un compte de 100 000 $ coûte entre {0} et {1} chez les firmes comparées sur Backtest Lab (prix relevés le {2}). Un an de Trader coûte {3} : de quoi tester ta stratégie sur tout l'historique et comparer les prop firms avant de payer un challenge.", [
            range.low,
            range.high,
            tl(PROP_FIRMS_CHECKED),
            euros(PLANS.trader.yearly),
          ])}
        </p>
      </section>

      <section className="rounded-xl border border-line bg-panel p-4 sm:p-5">
        <h2 className="text-lg font-semibold">{tl("Comparer les offres en détail")}</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-line text-left">
                <th className="w-[34%] py-2 pr-2 font-medium text-muted" scope="col">
                  <span className="sr-only">{tl("Offre")}</span>
                </th>
                {ORDER.map((p) => (
                  <th key={p.id} scope="col" className={`px-1 py-2 text-center font-semibold sm:px-2 ${p.id === "trader" ? "text-accent" : ""}`}>
                    {tl(p.label)}
                    <span className="num block text-[10px] font-normal text-muted sm:text-xs">{p.monthly === 0 ? tl("Gratuit") : tl("{0} / mois", [euros(billing === "year" ? p.yearly / 12 : p.monthly)])}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows().map((r) => (
                <tr key={r.label} className="border-b border-line/60 last:border-0">
                  <th scope="row" className="py-2 pr-2 text-left font-normal text-muted">
                    {r.label}
                  </th>
                  {r.values.map((v, k) => (
                    <td key={ORDER[k].id} className="num px-1 py-2 text-center sm:px-2">
                      {v === true ? <span className="text-up" aria-label={tl("oui")}>✓</span> : v === false ? <span className="text-muted" aria-label={tl("non")}>—</span> : v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="entreprise" className="flex scroll-mt-20 flex-col gap-4 rounded-xl border border-line bg-panel p-4 sm:p-5 md:flex-row md:items-center md:gap-8">
        <div className="md:w-72 md:shrink-0">
          <h2 className="text-lg font-semibold">{tl(ENTERPRISE.label)}</h2>
          <p className="mt-1 text-sm text-muted">{tl(ENTERPRISE.pitch)}</p>
          <div className="mt-3 text-3xl font-semibold">{tl("Sur devis")}</div>
          <p className="text-xs text-muted">{tl("Le prix dépend du nombre de personnes et du volume de tests.")}</p>
        </div>
        <ul className="flex flex-1 flex-col gap-2 text-sm">
          {ENTERPRISE.perks.map((perk) => (
            <li key={perk} className="flex gap-2">
              <span className="text-up" aria-hidden>
                ✓
              </span>
              {tl(perk)}
            </li>
          ))}
        </ul>
        <div className="md:w-52 md:shrink-0">
          <a
            href={quoteHref(EDITOR.email, tl("Devis offre Entreprise Backtest Lab"), [tl("Société :"), tl("Nombre de personnes :"), tl("Ton besoin :")])}
            className="block rounded-md border border-line px-4 py-2 text-center font-medium hover:border-accent"
          >
            {tl("Demander un devis")}</a>
          <p className="mt-2 text-center text-xs text-muted">{tl("ou écris à {0}", [EDITOR.email])}</p>
        </div>
      </section>

      <section id="recharges" className="mt-4 scroll-mt-20 rounded-xl border border-line bg-panel p-4 sm:p-5">
        <h2 className="text-lg font-semibold">{tl("Recharges")}</h2>
        <p className="mt-1 text-sm text-muted">
          {tl("Ton quota du mois est épuisé avant la fin du mois ? Ajoute des crédits à l'unité, sans changer d'offre. Ils servent une fois le quota mensuel utilisé, et ils n'expirent pas. Un backtest qui échoue te rend son crédit.")}</p>
        {pay.open && sub && (
          <div className="mt-3">
            <Consent checked={consent} onChange={setConsent} />
          </div>
        )}
        {current === "free" && <p className="mt-3 text-sm">{tl("Les recharges sont réservées aux abonnés : choisis d'abord une offre ci-dessus.")}</p>}
        <div className="mt-4 flex flex-col gap-2">
          {PACK_GROUPS.map((g) => {
            const packs = PACKS.filter((p) => p.group === g.id);
            return (
              <details key={g.id} className="group rounded-lg border border-line open:border-accent/60">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
                  <span className="flex flex-col">
                    <span className="font-medium">{tl(g.title)}</span>
                    <span className="text-xs text-muted">{tl(g.hint)}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-sm text-muted">
                    {tl("dès {0}", [euros(Math.min(...packs.map((p) => p.price)))])}
                    <span aria-hidden className="transition-transform group-open:rotate-180">
                      ▾
                    </span>
                  </span>
                </summary>
                <ul className="flex flex-col divide-y divide-line border-t border-line">
                  {packs.map((p) => {
                    const id = `pack:${p.id}`;
                    const units = Object.values(p.credits)[0] ?? 1;
                    const cents = (p.price * 100) / units;
                    return (
                      <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
                        <span className="min-w-0 flex-1">
                          {p.name && <span className="block font-medium">{tl(p.name)}</span>}
                          <span className={p.name ? "text-sm text-muted" : "font-medium"}>{tl(p.label)}</span>
                          <span className="block text-xs text-muted">
                            {p.group === "bundle"
                              ? tl("au lieu de {0} en recharges séparées", [euros(bundleRetail(p))])
                              : tl("soit {0} centimes l'unité", [num(cents, cents < 10 ? 1 : 0)])}
                          </span>
                        </span>
                        <span className="num text-lg font-semibold">{euros(p.price)}</span>
                        <span className="w-full sm:w-auto">
                          {current === "free" ? null : pay.open ? (
                            <button
                              onClick={() => buyPack(p.id)}
                              disabled={busy !== null}
                              className="w-full rounded-md border border-line px-3 py-1.5 text-sm font-medium hover:border-accent disabled:opacity-60 sm:w-auto"
                            >
                              {busy === id ? tl("Ouverture du paiement…") : tl("Acheter")}</button>
                          ) : wanted.includes(id) ? (
                            <span className="text-sm text-up">{tl("C'est noté ✓")}</span>
                          ) : session ? (
                            <button onClick={() => wantPack(p.id)} className="w-full rounded-md border border-line px-3 py-1.5 text-sm font-medium hover:border-accent sm:w-auto">
                              {tl("Je veux cette recharge")}</button>
                          ) : pay.live ? null : (
                            <Link href="/connexion?mode=signup&next=/tarifs" className="block rounded-md border border-line px-3 py-1.5 text-center text-sm font-medium hover:border-accent">
                              {tl("Je veux cette recharge")}</Link>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </details>
            );
          })}
        </div>
      </section>
    </div>
  );
}
