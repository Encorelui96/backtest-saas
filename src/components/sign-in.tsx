"use client";

import { localePath, tr } from "@/lib/i18n";
import { Link, useLang, useRouter, useT } from "@/lib/client/i18n";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PLANS } from "@/lib/plans";
import { linkError } from "@/lib/sign-in-error";
import { authClient } from "@/lib/client/auth-client";
import { api } from "@/lib/client/api";
import { EDITOR } from "@/lib/legal";
import { inAppBrowserOf, type InAppBrowser } from "@/lib/in-app-browser";
import { Alert, Button, Card, Field } from "./ui";

/** Only same-site paths, so the sign-in page can't be used to bounce visitors elsewhere. */
function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

type Mode = "signin" | "signup";

/** better-auth error codes in plain French. */
function message(error: { code?: string; status?: number; message?: string }, mode: Mode) {
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return tr("E-mail ou mot de passe incorrect.");
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return tr("Un compte existe déjà avec cet e-mail : connecte-toi.");
    case "PASSWORD_TOO_SHORT":
      return tr("Le mot de passe doit faire au moins 8 caractères.");
    case "PASSWORD_TOO_LONG":
      return tr("Le mot de passe est trop long (128 caractères maximum).");
    case "INVALID_EMAIL":
      return tr("Adresse e-mail invalide.");
    case "PASSWORD_COMPROMISED":
      return tr("Ce mot de passe figure dans une fuite de données connue : choisis-en un autre.");
    case "EMAIL_NOT_VERIFIED":
      return tr("Confirme d'abord ton adresse : un e-mail de confirmation vient de t'être renvoyé.");
  }
  if (error.status === 429) return tr("Trop d'essais : réessaie dans une minute.");
  return mode === "signin" ? tr("Connexion impossible. Vérifie ton e-mail et ton mot de passe.") : tr("Création du compte impossible. Réessaie.");
}

/** The second step's errors (better-auth's two-factor codes) in plain French. */
function codeMessage(error: { code?: string; status?: number }) {
  switch (error.code) {
    case "INVALID_CODE":
    case "INVALID_BACKUP_CODE":
      return tr("Code incorrect. Vérifie-le et réessaie.");
    case "INVALID_TWO_FACTOR_COOKIE":
      return tr("La vérification a expiré : reconnecte-toi avec ton mot de passe.");
    case "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE":
    case "ACCOUNT_TEMPORARILY_LOCKED":
      return tr("Trop de codes incorrects : réessaie dans quelques minutes.");
  }
  if (error.status === 429) return tr("Trop d'essais : réessaie dans une minute.");
  return tr("Vérification impossible. Réessaie.");
}

/** What was just sent by e-mail, shown instead of the form. */
type Sent = "link" | "verify" | "reset";

const SENT: Record<Sent, { title: string; text: string }> = {
  link: { title: "Vérifie ta boîte mail.", text: "Un lien de connexion vient d'être envoyé à {email}. Il est valable 10 minutes." },
  verify: { title: "Confirme ton adresse.", text: "Un e-mail vient d'être envoyé à {email}. Clique sur le lien qu'il contient pour activer ton compte (valable 1 heure)." },
  reset: { title: "Vérifie ta boîte mail.", text: "Si un compte existe pour {email}, un lien pour choisir un nouveau mot de passe vient d'y être envoyé. Il est valable 1 heure." },
};

export function SignIn() {
  const tl = useT();
  const params = useSearchParams();
  const router = useRouter();
  const next = safeNext(params.get("next"));
  const lang = useLang();
  // Addresses better-auth redirects to itself (after a link or Google): in the page's language, which the e-mails follow too.
  const back = localePath(lang, next);
  const signInPage = localePath(lang, "/connexion");
  const [mode, setMode] = useState<Mode>(params.get("mode") === "signup" ? "signup" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(linkError(params.get("error")));
  const [google, setGoogle] = useState(false);
  // Opened from TikTok, Instagram or Facebook: Google refuses to sign in inside their browser (in-app-browser.ts).
  const [inApp, setInApp] = useState<InAppBrowser | null>(null);
  const [emailLinks, setEmailLinks] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  // The second step of a password sign-in, for accounts with two-factor authentication on.
  const [secondStep, setSecondStep] = useState(false);
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(false);
  const [trust, setTrust] = useState(false);

  useEffect(() => {
    api<{ googleEnabled: boolean; emailLinksEnabled: boolean }>("/api/me")
      .then((m) => {
        // Read with the Google setting, so the button and the advice show together.
        setInApp(inAppBrowserOf(navigator.userAgent));
        setGoogle(m.googleEnabled);
        setEmailLinks(m.emailLinksEnabled);
      })
      .catch(() => {});
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const address = email.trim().toLowerCase();
    const res =
      mode === "signin"
        ? await authClient.signIn.email({ email: address, password })
        : await authClient.signUp.email({ email: address, password, name: address.split("@")[0], callbackURL: back });
    if (res.error) {
      setBusy(false);
      setError(message(res.error, mode));
      return;
    }
    // The password was right, but the account asks for a code: no session yet.
    if (mode === "signin" && (res.data as unknown as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
      setBusy(false);
      setSecondStep(true);
      return;
    }
    // With e-mail sending on, a new account opens only once its address is confirmed.
    if (mode === "signup" && emailLinks) {
      setBusy(false);
      setSent("verify");
      return;
    }
    router.replace(next);
    router.refresh();
  };

  const verifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = { code: code.trim(), trustDevice: trust };
    const { error } = backup ? await authClient.twoFactor.verifyBackupCode(body) : await authClient.twoFactor.verifyTotp(body);
    if (error) {
      setBusy(false);
      setError(codeMessage(error));
      // The 10-minute window is over: back to the password.
      if (error.code === "INVALID_TWO_FACTOR_COOKIE") setSecondStep(false);
      return;
    }
    router.replace(next);
    router.refresh();
  };

  const sendLink = async () => {
    setBusy(true);
    setError(null);
    const { error } = await authClient.signIn.magicLink({ email: email.trim(), callbackURL: back, errorCallbackURL: signInPage });
    setBusy(false);
    if (error) setError(error.status === 429 ? tl("Trop d'essais : réessaie dans une minute.") : tl("Envoi impossible. Vérifie l'adresse e-mail."));
    else setSent("link");
  };

  const sendReset = async () => {
    setBusy(true);
    setError(null);
    const { error } = await authClient.requestPasswordReset({ email: email.trim().toLowerCase(), redirectTo: localePath(lang, "/connexion/nouveau-mot-de-passe") });
    setBusy(false);
    if (error) setError(error.status === 429 ? tl("Trop d'essais : réessaie dans une minute.") : tl("Envoi impossible. Vérifie l'adresse e-mail."));
    else setSent("reset");
  };

  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-4 pt-4 sm:pt-8">
      <div className="text-center">
        <h1 className="text-xl font-semibold">{mode === "signin" ? tl("Connexion") : tl("Créer un compte")}</h1>
        <p className="mt-1 text-sm text-muted">{mode === "signin" ? tl("Content de te revoir.") : tl("Gratuit, sans carte bancaire : {0} backtests par mois offerts.", [PLANS.free.backtestsPerMonth])}</p>
      </div>
      <Card>
        <div className="mb-4 grid grid-cols-2 rounded-lg border border-line p-0.5 text-sm" role="tablist">
          {(["signin", "signup"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                setMode(m);
                setError(null);
              }}
              className={`rounded-md py-1.5 ${mode === m ? "bg-accent text-white" : "text-muted hover:text-fg"}`}
            >
              {m === "signin" ? tl("Se connecter") : tl("Créer un compte")}
            </button>
          ))}
        </div>

        {secondStep ? (
          <form onSubmit={verifyCode} className="flex flex-col gap-3">
            <p className="text-sm text-muted">{backup ? tl("Saisis un de tes codes de secours. Chaque code ne sert qu'une fois.") : tl("Saisis le code à 6 chiffres affiché par ton application d'authentification.")}</p>
            <Field label={backup ? tl("Code de secours") : tl("Code à 6 chiffres")}>
              <input
                required
                autoFocus
                inputMode={backup ? "text" : "numeric"}
                autoComplete="one-time-code"
                maxLength={backup ? 32 : 6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="num"
              />
            </Field>
            <label className="flex items-center gap-2 text-xs text-muted">
              <input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} />
              {tl("Ne plus demander de code sur cet appareil pendant 30 jours")}
            </label>
            {error && <Alert tone="error">{error}</Alert>}
            <Button type="submit" disabled={busy || !code.trim()} className="py-2">
              {busy ? tl("Un instant…") : tl("Vérifier")}
            </Button>
            <div className="flex flex-wrap justify-between gap-2 text-xs">
              <button
                type="button"
                className="text-accent hover:underline"
                onClick={() => {
                  setBackup((b) => !b);
                  setCode("");
                  setError(null);
                }}
              >
                {backup ? tl("Utiliser mon application d'authentification") : tl("Utiliser un code de secours")}
              </button>
              <button
                type="button"
                className="text-muted hover:text-fg"
                onClick={() => {
                  setSecondStep(false);
                  setCode("");
                  setError(null);
                }}
              >
                {tl("Revenir")}
              </button>
            </div>
          </form>
        ) : sent ? (
          <div className="flex flex-col gap-2 text-sm">
            <p className="font-semibold">{tl(SENT[sent].title)}</p>
            <p className="text-muted">
              {tl(SENT[sent].text).split("{email}")[0]}
              <strong className="text-fg">{email}</strong>
              {tl(SENT[sent].text).split("{email}")[1]}
            </p>
            <button onClick={() => setSent(null)} className="self-start text-xs text-accent hover:underline">
              {tl("Revenir")}</button>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-3">
            <Field label={tl("Adresse e-mail")}>
              <input type="email" inputMode="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={tl("toi@exemple.fr")} />
            </Field>
            <Field label={tl("Mot de passe")} hint={mode === "signup" ? tl("8 caractères minimum.") : undefined}>
              <div className="flex gap-1.5">
                <input
                  type={show ? "text" : "password"}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="min-w-0 flex-1"
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  className="shrink-0 rounded-md border border-line px-2 text-xs text-muted hover:text-fg"
                  aria-label={show ? tl("Masquer le mot de passe") : tl("Afficher le mot de passe")}
                >
                  {show ? tl("Masquer") : tl("Afficher")}
                </button>
              </div>
            </Field>
            {error && <Alert tone="error">{error}</Alert>}
            <Button type="submit" disabled={busy} className="py-2">
              {busy ? tl("Un instant…") : mode === "signin" ? tl("Se connecter") : tl("Créer mon compte")}
            </Button>
            {mode === "signin" &&
              (emailLinks ? (
                <button type="button" disabled={busy || !email} onClick={sendReset} className="self-start text-xs text-accent hover:underline disabled:opacity-50" title={email ? undefined : tl("Saisis d'abord ton adresse e-mail")}>
                  {tl("Mot de passe oublié ?")}</button>
              ) : (
                <p className="text-[11px] text-muted">
                  {tl("Mot de passe oublié ? Écris à ")}<a href={`mailto:${EDITOR.email}`} className="underline hover:text-fg">{EDITOR.email}</a> {tl(" depuis l'adresse du compte pour récupérer ton accès.")}</p>
              ))}
            {/* In the phone app only the password: Google refuses its browser, and an e-mail link would open outside it. */}
            {(google || (emailLinks && mode === "signin")) && <div className="web-only text-center text-xs text-muted">{tl("ou")}</div>}
            {emailLinks && mode === "signin" && (
              <Button type="button" variant="ghost" className="web-only" disabled={busy || !email} onClick={sendLink}>
                {tl("Recevoir un lien par e-mail")}</Button>
            )}
            {google && !inApp && (
              <Button type="button" variant="light" className="web-only" onClick={() => authClient.signIn.social({ provider: "google", callbackURL: back, errorCallbackURL: signInPage })}>
                {tl("Continuer avec Google")}</Button>
            )}
            {google && inApp && (
              <p className="web-only rounded-md border border-line px-3 py-2 text-center text-xs text-muted">
                {tl("Pour te connecter avec Google, ouvre cette page dans ton navigateur : touche ⋯ en haut à droite, puis « Ouvrir dans le navigateur ».")}
              </p>
            )}
          </form>
        )}
      </Card>
      <p className="text-center text-[11px] text-muted">
        {tl("En créant un compte, tu acceptes les")}{" "}
        <Link href="/conditions" className="underline hover:text-fg">
          {tl("conditions d'utilisation")}
        </Link>{" "}
        {tl("et la")}{" "}
        <Link href="/confidentialite" className="underline hover:text-fg">
          {tl("politique de confidentialité")}</Link>
        {tl(". Backtest Lab est un outil de simulation : aucun conseil en investissement.")}</p>
    </div>
  );
}
