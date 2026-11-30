"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/client/i18n";
import { disablePush, enablePush, pushState, pushTurnedOff, type PushState } from "@/lib/client/native";
import { Alert, Button, Card } from "./ui";

/** On the account page, in the iPhone app only: notifications for long backtests and alert signals. */
export function NotificationsCard() {
  const tl = useT();
  const [state, setState] = useState<PushState | "off" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    pushState().then((s) => setState(s === "granted" && pushTurnedOff() ? "off" : s));
  }, []);

  // In a browser, or an app built before notifications: nothing to show.
  if (state === null || state === "unavailable") return null;

  const act = async (fn: () => Promise<PushState | "off">) => {
    setBusy(true);
    setError(null);
    try {
      setState(await fn());
    } catch {
      setError(tl("Les notifications n'ont pas pu être activées. Réessaie dans un instant."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={tl("Notifications")}>
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-muted">
          {tl("Reçois une notification sur ce téléphone quand un backtest long est terminé et quand une de tes alertes donne un signal.")}
        </p>
        {state === "granted" ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-up">{tl("✅ Activées sur ce téléphone")}</span>
            <button disabled={busy} onClick={() =>
                act(async () => {
                  await disablePush();
                  return "off" as const;
                })
              } className="text-xs text-muted hover:text-down">
              {tl("Désactiver sur ce téléphone")}</button>
          </div>
        ) : state === "denied" ? (
          <p>{tl("Les notifications sont refusées pour Backtest Lab. Pour les recevoir : Réglages de l'iPhone → Backtest Lab → Notifications.")}</p>
        ) : (
          <Button disabled={busy} onClick={() => act(enablePush)} className="self-start">
            {state === "off" ? tl("Réactiver les notifications") : tl("Activer les notifications")}</Button>
        )}
        {error && <Alert tone="error">{error}</Alert>}
      </div>
    </Card>
  );
}
