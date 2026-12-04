"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/client/i18n";
import { api } from "@/lib/client/api";
import { CHATGPT_CONNECTORS, claudeLink, cursorLink, vscodeLink } from "@/lib/mcp-links";
import { Alert, Button, Card } from "./ui";

const APP_BUTTON = "inline-flex items-center justify-center rounded-md border border-line bg-bg px-3 py-2 text-sm font-medium hover:border-accent";

/**
 * The ways to connect an AI to the account through the MCP server: one click for Claude, Cursor and VS Code,
 * ChatGPT's connectors page with the address copied (it has no prefilled link), and the address to copy for the others.
 */
export function ConnectAiOptions({ url }: { url: string }) {
  const tl = useT();
  const [copied, setCopied] = useState<"address" | "chatgpt" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const copy = async (what: "address" | "chatgpt") => {
    setError(null);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(what);
      return true;
    } catch {
      setError(tl("Copie impossible : sélectionne l'adresse et copie-la à la main."));
      return false;
    }
  };

  const chatgpt = async () => {
    // The tab opens first: a browser lets a click open a window, not a promise resolved later.
    const tab = window.open(CHATGPT_CONNECTORS, "_blank", "noopener,noreferrer");
    await copy("chatgpt");
    if (!tab) window.location.assign(CHATGPT_CONNECTORS);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <a href={claudeLink(url)} target="_blank" rel="noopener noreferrer" className={APP_BUTTON}>
          Claude</a>
        <button type="button" onClick={chatgpt} className={APP_BUTTON}>
          ChatGPT</button>
        <a href={cursorLink(url)} className={APP_BUTTON}>
          Cursor</a>
        <a href={vscodeLink(url)} className={APP_BUTTON}>
          VS Code</a>
      </div>
      {copied === "chatgpt" && (
        <Alert tone="info">
          {tl("Adresse copiée. Dans ChatGPT, crée une application avec cette adresse (il faut y activer le mode développeur, réservé à ses offres payantes), puis autorise Backtest Lab.")}</Alert>
      )}
      <div>
        <p className="mb-1 text-xs text-muted">{tl("Une autre IA (Le Chat, Gemini CLI, Claude Code…) : copie l'adresse dans ses connecteurs MCP.")}</p>
        <div className="flex gap-2">
          <input readOnly value={url} onFocus={(e) => e.target.select()} className="min-w-0 flex-1" aria-label={tl("Adresse du serveur MCP")} />
          <Button variant="ghost" onClick={() => copy("address")}>
            {copied === "address" ? tl("Copiée") : tl("Copier")}</Button>
        </div>
      </div>
      <p className="text-xs text-muted">
        {tl("Ton IA ouvre ensuite une page Backtest Lab : clique sur « Autoriser ». Chaque backtest lancé par ton IA compte dans ton quota du mois.")}</p>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}

/** The panel under the home page's banner, opened by "Connecter mon IA". */
export function ConnectAiPanel({ onClose }: { onClose: () => void }) {
  const tl = useT();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ url: string }>("/api/me/mcp")
      .then((r) => setUrl(r.url))
      .catch((e) => setError((e as Error).message));
  }, []);

  return (
    <Card
      title={tl("Connecte ton IA à Backtest Lab")}
      actions={
        <button type="button" onClick={onClose} className="text-sm text-muted hover:text-fg" aria-label={tl("Fermer")}>
          ✕</button>
      }
    >
      <p className="mb-3 text-sm text-muted">
        {tl("Demande à ton IA de tester tes idées : elle lance les backtests sur Backtest Lab et te lit les résultats.")}</p>
      {url ? <ConnectAiOptions url={url} /> : error ? <Alert tone="error">{error}</Alert> : <p className="text-sm text-muted">{tl("Chargement…")}</p>}
    </Card>
  );
}
