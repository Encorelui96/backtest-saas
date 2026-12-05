"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Link, useRouter, useT } from "@/lib/client/i18n";
import { authClient } from "@/lib/client/auth-client";
import { api } from "@/lib/client/api";
import { Alert, Button, Card } from "./ui";
import { browserTimeZone } from "@/lib/mcp-lang";

interface Ask {
  client: string;
  redirectHost: string;
  allowed: boolean;
  plan: string;
  backtestsPerMonth: number;
  email: string;
}

interface Problem {
  problem: string;
  redirect: string | null;
}

/**
 * The "Autoriser" page an AI (Claude, ChatGPT…) sends its user to, to connect to the account through the MCP server.
 * Signed out: sign in first, then back here with the same request. The answer goes back to the app by navigation.
 */
export function McpConsent() {
  const tl = useT();
  const params = useSearchParams();
  const path = usePathname();
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const query = params.toString();

  useEffect(() => {
    if (isPending) return;
    if (!session) {
      router.replace(`/connexion?next=${encodeURIComponent(`${path}?${query}`)}`);
      return;
    }
    api<Ask | Problem>(`/api/oauth/authorize?${query}`)
      .then((r) => ("problem" in r ? setProblem(r) : setAsk(r)))
      .catch((e) => setError((e as Error).message));
  }, [isPending, session, query, path, router]);

  const answer = async (approve: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ redirect?: string | null; problem?: string }>("/api/oauth/authorize", { json: { params: Object.fromEntries(params), approve, timeZone: browserTimeZone() } });
      if (r.redirect) {
        window.location.assign(r.redirect);
        return;
      }
      setProblem({ problem: r.problem ?? "", redirect: null });
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  if (error) return <Alert tone="error">{error}</Alert>;
  if (problem) {
    return (
      <Card title={tl("Connexion impossible")}>
        <p className="text-sm">{tl(problem.problem)}</p>
        {problem.redirect && (
          <Button className="mt-3" variant="ghost" onClick={() => window.location.assign(problem.redirect!)}>
            {tl("Revenir à l'application")}</Button>
        )}
      </Card>
    );
  }
  if (!ask) return <p className="text-muted">{tl("Chargement…")}</p>;

  if (!ask.allowed) {
    return (
      <Card title={tl("Connecter une IA à Backtest Lab")}>
        <p className="text-sm">{tl("La connexion d'une IA (MCP) est réservée aux offres Trader, Avancé et Pro. Ton offre : {0}.", [tl(ask.plan)])}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/tarifs" className="web-only rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:brightness-110">
            {tl("Voir les offres →")}</Link>
          <Button variant="ghost" disabled={busy} onClick={() => answer(false)}>
            {tl("Annuler")}</Button>
        </div>
      </Card>
    );
  }

  return (
    <Card title={tl("Connecter {0} à ton compte", [ask.client])}>
      <p className="text-sm">{tl("{0} demande à agir en ton nom sur Backtest Lab ({1}). Il pourra :", [ask.client, ask.email])}</p>
      <ul className="mt-2 list-disc pl-5 text-sm">
        <li>{tl("lancer des backtests : chacun compte dans les {0} backtests de ton mois ;", [ask.backtestsPerMonth])}</li>
        <li>{tl("lire les résultats de tes backtests.")}</li>
      </ul>
      <p className="mt-3 text-sm text-muted">
        {tl("Il ne voit ni ton mot de passe, ni ton journal, ni ton abonnement. Tu peux le déconnecter à tout moment dans Mon compte.")}</p>
      <p className="mt-1 text-sm text-muted">{tl("Après ta réponse, tu reviens sur {0}.", [ask.redirectHost])}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => answer(true)}>
          {tl("Autoriser")}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => answer(false)}>
          {tl("Refuser")}</Button>
      </div>
    </Card>
  );
}
