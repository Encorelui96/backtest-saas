import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Geist, Geist_Mono } from "next/font/google";
import { Nav, NavFallback } from "@/components/nav";
import { NativeApp } from "@/components/native-app";
import { CampaignSourceTracker } from "@/components/campaign-source";
import { APP_MODE_SCRIPT } from "@/lib/app-mode";
import { SIGNED_IN_SCRIPT } from "@/lib/signed-in-hint";
import { THEME_SCRIPT } from "@/lib/theme";
import { IS_PREPROD, SITE_NAME, SITE_URL, SOCIAL_LINKS } from "@/lib/site";
import { LANGS, hasLang, localePath, translator } from "@/lib/i18n";
import { LangProvider } from "@/lib/client/i18n";
import "../globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

const FOOTER_LINKS = [
  { href: "/tarifs", label: "Tarifs", web: true },
  { href: "/questions", label: "Questions fréquentes", web: true },
  { href: "/nouveautes", label: "Nouveautés" },
  { href: "/apprendre", label: "Apprendre" },
  { href: "/mentions-legales", label: "Mentions légales" },
  { href: "/confidentialite", label: "Confidentialité" },
  { href: "/conditions", label: "Conditions d'utilisation et de vente" },
];

export async function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  const t = translator(hasLang(lang) ? lang : "fr");
  return {
    metadataBase: new URL(SITE_URL),
    title: "Backtest Lab",
    description: t("Teste ta stratégie de trading avant d'y mettre un euro : décris-la en français, Backtest Lab la rejoue sur des années de cours (cryptos, forex, or, Nasdaq), frais compris, vérifie sa robustesse et estime tes chances en challenge prop firm."),
    openGraph: { siteName: SITE_NAME, locale: lang === "en" ? "en_US" : "fr_FR", type: "website" },
    twitter: { card: "summary_large_image" },
    appleWebApp: { capable: true, title: "Backtest Lab", statusBarStyle: "black-translucent" },
  };
}

export const viewport: Viewport = {
  // The bar colour of the phone's browser: the panel of each theme.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#121722" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLang(lang)) notFound();
  const t = translator(lang);
  // The page's nonce (proxy.ts): without it the browser would refuse the script below. Reading it renders every page on request.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    // The scripts mark <html> (phone app, signed in, theme) before React takes over.
    <html lang={lang} className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: APP_MODE_SCRIPT + ";" + SIGNED_IN_SCRIPT + ";" + THEME_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col font-sans">
        <LangProvider lang={lang}>
          {IS_PREPROD && (
            <div className="bg-warn/20 px-3 py-1 text-center text-xs font-medium">
              {t("Préproduction : site d'essai, avec sa propre base de données. Rien n'y est payant ni envoyé aux vrais utilisateurs.")}
            </div>
          )}
          <NativeApp />
          <CampaignSourceTracker />
          {/* "app-chrome": the site's bars and footer, which the trading journal hides (globals.css). */}
          <div className="app-chrome contents">
            <Suspense fallback={<NavFallback />}>
              <Nav />
            </Suspense>
          </div>
          {/* Bottom padding keeps content clear of the phone tab bar. */}
          <main className="mx-auto w-full max-w-7xl flex-1 px-3 pt-4 sm:px-4 md:pt-6">{children}</main>
          <footer className="app-chrome mx-auto flex w-full max-w-7xl flex-col gap-2 px-3 pt-6 pb-28 text-[11px] leading-relaxed text-muted sm:px-4 md:pb-6">
            <nav className="flex flex-wrap gap-x-4 gap-y-1" aria-label={t("Liens du pied de page")}>
              {FOOTER_LINKS.map((l) => (
                <Link key={l.href} href={localePath(lang, l.href)} className={l.web ? "web-only hover:text-fg" : "hover:text-fg"}>
                  {t(l.label)}
                </Link>
              ))}
            </nav>
            <nav className="web-only flex flex-wrap gap-x-4 gap-y-1" aria-label={t("Réseaux sociaux")}>
              {SOCIAL_LINKS.map((l) => (
                <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className="hover:text-fg">
                  {l.label}
                </a>
              ))}
            </nav>
            <p>
              {t(
                "Backtest Lab est un outil de simulation. Les résultats sont calculés sur des données passées : ils ne promettent aucun gain futur et ne constituent pas un conseil en investissement. Trader des cryptos, du forex, de l'or ou des indices, surtout avec un effet de levier, comporte un risque élevé de perte en capital.",
              )}
            </p>
          </footer>
        </LangProvider>
      </body>
    </html>
  );
}
