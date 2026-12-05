"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/client/i18n";
import { api } from "@/lib/client/api";
import { CHATGPT_PLUGINS, claudeLink } from "@/lib/mcp-links";
import { Alert, Button, Card } from "./ui";

const APP_BUTTON = "inline-flex items-center justify-center rounded-md px-3 py-2.5 text-sm font-semibold text-white hover:brightness-110";

/** Each app's own colour, like the « Nos réseaux » buttons (no logo: names only). */
const CLAUDE_COLOUR = "#D97757";
const CHATGPT_COLOUR = "#000000";

const PILL = "rounded px-1.5 py-0.5 text-xs font-semibold leading-4 text-white";

/** The home button's label: « Connecter » then each app's name on its own colour, as in the panel. */
export function ConnectAiLabel() {
  const tl = useT();
  return (
    <>
      {tl("Connecter")}
      <span className={PILL} style={{ background: CLAUDE_COLOUR }}>Claude</span>
      <span className={`${PILL} ring-1 ring-white/20`} style={{ background: CHATGPT_COLOUR }}>ChatGPT</span>
    </>
  );
}

/**
 * The ways to connect an AI to the account through the MCP server: one click for Claude, the steps for ChatGPT with
 * the address copied (it has no prefilled link), and the address to copy for the others.
 */
export function ConnectAiOptions({ url }: { url: string }) {
  const tl = useT();
  const [copied, setCopied] = useState<"address" | "chatgpt" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guide, setGuide] = useState(false);
  const [touch, setTouch] = useState(false);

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

  /** ChatGPT has no prefilled link: the address is copied and the steps show here, before the user leaves for its Plugins page. */
  const chatgpt = async () => {
    setGuide(true);
    setTouch(window.matchMedia("(pointer: coarse)").matches);
    await copy("chatgpt");
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <a href={claudeLink(url)} target="_blank" rel="noopener noreferrer" className={APP_BUTTON} style={{ background: CLAUDE_COLOUR }}>
          Claude</a>
        {/* A thin light edge: black on the site's dark background would lose its outline. */}
        <button type="button" onClick={chatgpt} className={`${APP_BUTTON} border border-white/20`} style={{ background: CHATGPT_COLOUR }}>
          ChatGPT</button>
      </div>
      {guide && (
        <div className="rounded-md border border-line p-3 text-sm">
          <p className="font-medium">{tl("Ajouter Backtest Lab à ChatGPT")}</p>
          {touch && <p className="mt-1 text-warn">{tl("Sur téléphone, ChatGPT n'affiche pas cet ajout : fais-le depuis un ordinateur, sur chatgpt.com.")}</p>}
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>{tl("Ouvre la page Plugins de ChatGPT avec le bouton ci-dessous.")}</li>
            <li>{tl("Clique sur « + » en haut à droite, puis « Ajouter un serveur MCP personnalisé » (Add custom MCP server).")}</li>
            <li>{tl("Nom : Backtest Lab. Adresse : colle celle qui vient d'être copiée. Authentification : OAuth.")}</li>
            <li>{tl("Accepte l'avertissement et crée le plugin, puis clique sur « Autoriser » sur la page Backtest Lab qui s'ouvre.")}</li>
          </ol>
          <p className="mt-2 text-xs text-muted">{tl("Pas de « + » ? Dans ChatGPT, Paramètres → Sécurité et connexion : active le mode développeur, puis reviens sur Plugins.")}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <a href={CHATGPT_PLUGINS} target="_blank" rel="noopener noreferrer" className={`${APP_BUTTON} border border-white/20`} style={{ background: CHATGPT_COLOUR }}>
              {tl("Ouvrir les Plugins de ChatGPT →")}</a>
            {copied === "chatgpt" && <span className="text-xs text-muted">{tl("Adresse copiée.")}</span>}
          </div>
        </div>
      )}
      <div>
        <p className="mb-1 text-xs text-muted">{tl("Une autre IA (Le Chat, Cursor, VS Code, Claude Code…) : copie l'adresse dans ses connecteurs MCP.")}</p>
        <div className="flex gap-2">
          <input readOnly value={url} onFocus={(e) => e.target.select()} className="min-w-0 flex-1" aria-label={tl("Adresse du serveur MCP")} />
          <Button variant="ghost" onClick={() => copy("address")}>
            {copied === "address" ? tl("Copiée") : tl("Copier")}</Button>
        </div>
      </div>
      <p className="text-xs text-muted">
        {tl("Ton IA ouvre ensuite une page Backtest Lab : clique sur « Autoriser ». Chaque backtest lancé par ton IA compte dans ton quota du mois.")}</p>
      <p className="text-xs text-muted">
        {tl("Ensuite, écris-lui simplement « Teste ma stratégie avec Backtest Lab » : elle te pose quelques questions, te résume ce qui sera testé, et ne lance rien sans ton oui.")}</p>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}

/** The panel under the home page's banner, opened by "Connecter Claude / ChatGPT". */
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
