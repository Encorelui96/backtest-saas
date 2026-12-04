"use client";

import { useEffect, useState } from "react";
import { Link, useT } from "@/lib/client/i18n";
import { date } from "@/lib/client/format";
import { api } from "@/lib/client/api";
import { Alert, Button, Card } from "./ui";

interface Connection {
  id: string;
  name: string;
  createdAt: number;
  lastUsedAt: number | null;
}

interface McpState {
  url: string;
  allowed: boolean;
  connections: Connection[];
}

/**
 * Mon compte: connect an AI (Claude, ChatGPT…) to the account through the MCP server. The address to paste in the AI,
 * the AIs connected, each with its "Déconnecter". Without Trader, the button leads to the offers.
 */
export function McpCard() {
  const tl = useT();
  const [state, setState] = useState<McpState | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<McpState>("/api/me/mcp")
      .then(setState)
      .catch((e) => setError((e as Error).message));
  }, []);

  const copy = async () => {
    if (!state) return;
    try {
      await navigator.clipboard.writeText(state.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(tl("Copie impossible : sélectionne l'adresse et copie-la à la main."));
    }
  };

  const disconnect = async (id: string) => {
    setError(null);
    try {
      await api(`/api/me/mcp?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      setState((s) => s && { ...s, connections: s.connections.filter((c) => c.id !== id) });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Card title={tl("Connecte ton IA (MCP)")}>
      <p className="text-sm text-muted">
        {tl("Lance des backtests et lis leurs résultats depuis Claude, ChatGPT ou une autre IA qui accepte les connecteurs MCP.")}</p>
      {state && state.allowed && (
        <>
          <div className="mt-3 flex gap-2">
            <input readOnly value={state.url} onFocus={(e) => e.target.select()} className="min-w-0 flex-1" aria-label={tl("Adresse du serveur MCP")} />
            <Button variant="ghost" onClick={copy}>
              {copied ? tl("Copiée") : tl("Copier")}</Button>
          </div>
          <p className="mt-2 text-xs text-muted">
            {tl("Dans ton IA, ajoute un connecteur personnalisé avec cette adresse, puis clique sur « Autoriser » sur la page qui s'ouvre. Chaque backtest lancé par ton IA compte dans ton quota du mois.")}</p>
        </>
      )}
      {state && !state.allowed && (
        <>
          <Link href="/tarifs" className="web-only mt-3 inline-block rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:brightness-110">
            {tl("Connecter mon MCP")}</Link>
          <p className="mt-2 text-xs text-muted">{tl("Réservé aux offres Trader, Avancé et Pro.")}</p>
        </>
      )}
      {state && state.connections.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-t border-line text-sm">
          {state.connections.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 py-2">
              <span>
                {c.name}
                <span className="block text-xs text-muted">
                  {c.lastUsedAt ? tl("Connectée le {0}, dernier usage le {1}", [date(c.createdAt, false), date(c.lastUsedAt)]) : tl("Connectée le {0}", [date(c.createdAt, false)])}
                </span>
              </span>
              <Button variant="ghost" onClick={() => disconnect(c.id)}>
                {tl("Déconnecter")}</Button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <div className="mt-2">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
    </Card>
  );
}
