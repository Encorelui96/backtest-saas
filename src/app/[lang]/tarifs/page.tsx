import type { Metadata } from "next";
import { Link } from "@/lib/client/i18n";
import { Pricing } from "@/components/pricing";
import { PLANS, euros } from "@/lib/plans";
import { pageLang } from "@/lib/i18n/page";

export async function generateMetadata({ params }: PageProps<"/[lang]/tarifs">): Promise<Metadata> {
  const { lang, t } = await pageLang(params);
  return {
    title: t("Tarifs · Backtest Lab"),
    description: t("Estime tes chances sur un challenge prop firm gratuitement ({0} backtests par mois). Offres Trader à {1}, Avancé à {2} et Pro à {3} par mois, 2 mois offerts à l'année.", [
      PLANS.free.backtestsPerMonth,
      euros(PLANS.trader.monthly, lang),
      euros(PLANS.advanced.monthly, lang),
      euros(PLANS.pro.monthly, lang),
    ]),
  };
}

const FAQ: { q: string; a: string }[] = [
  {
    q: "Le challenge prop firm est-il inclus dans l'offre gratuite ?",
    a: "Oui. Après un backtest, l'onglet Challenge prop firm estime tes chances sur l'historique, firme par firme, avec les essais et les frais à prévoir. C'est une estimation sur le passé, pas une garantie de réussite.",
  },
  {
    q: "Que réservent les offres payantes ?",
    a: "Les unités 1 et 5 minutes, tout l'historique au lieu des 12 derniers mois, le détail des contrôles de robustesse (Monte Carlo, réglages voisins), le comparatif côte à côte des prop firms, le suivi Live de tes stratégies, les alertes Telegram, le journal complet et des indicateurs en plus (Heikin Ashi, Stoch RSI, Aroon, CMF). Les offres Avancé et Pro ajoutent la structure de marché, les FVG, les divergences et plus de tests chaque mois. Le verdict reste lisible avec l'offre gratuite.",
  },
  {
    q: "Pourquoi payer si l'offre gratuite existe ?",
    a: "L'offre gratuite suffit pour découvrir et tester tes premières idées, en 15 minutes et plus, sur les 12 derniers mois. Une offre payante sert quand tu testes sérieusement : les unités de 1 et 5 minutes, tout l'historique (une stratégie peut gagner sur 2 ans et perdre sur 6), le détail de la robustesse, le comparatif des prop firms, le suivi Live, les alertes et le journal complet.",
  },
  {
    q: "Qu'est-ce qu'un backtest compte ?",
    a: "Chaque test lancé et terminé compte pour un. Un test qui échoue ne compte pas. Rouvrir un rapport déjà calculé est gratuit et illimité.",
  },
  {
    q: "Que se passe-t-il quand j'atteins la limite du mois ?",
    a: "Tu peux prendre une recharge, qui ajoute des backtests ou des traductions par l'IA tout de suite, ou attendre le 1er du mois suivant. Tout le reste reste accessible : tes stratégies, tes rapports, la page Live et le constructeur de règles sans IA.",
  },
  {
    q: "Pourquoi les traductions par l'IA sont-elles limitées ?",
    a: "Chaque traduction d'une idée en règles est calculée par un modèle d'IA et coûte quelque chose à chaque fois. Une limite par offre garde les prix bas pour tout le monde. Le constructeur de règles manuel, lui, est illimité.",
  },
  {
    q: "Y a-t-il de la TVA en plus ? Y a-t-il un engagement ?",
    a: "Non : le prix affiché est celui que tu paies (TVA non applicable, article 293 B du CGI). Au mois, tu arrêtes quand tu veux. À l'année, tu paies 10 mois au lieu de 12.",
  },
  {
    q: "Backtest Lab me dit-il quoi acheter ou vendre ?",
    a: "Non. C'est un outil de simulation sur des données passées : il ne donne aucun conseil en investissement et ne promet aucun gain futur.",
  },
];

export default async function TarifsPage({ params }: PageProps<"/[lang]/tarifs">) {
  const { t } = await pageLang(params);
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 pb-6">
      <header className="text-center">
        <h1 className="text-2xl font-semibold sm:text-3xl">{t("Des tarifs simples")}</h1>
        <p className="mx-auto mt-2 max-w-xl text-sm text-muted sm:text-base">
          {t("Commence gratuitement et estime tes chances sur un challenge prop firm. Passe à une offre payante le jour où tu testes plus d'idées, ou en unités de temps courtes.")}
        </p>
      </header>
      <Pricing />
      <section className="mx-auto w-full max-w-3xl">
        <h2 className="mb-3 text-lg font-semibold">{t("Questions fréquentes")}</h2>
        <div className="flex flex-col gap-2">
          {FAQ.map((f) => (
            <details key={f.q} className="rounded-lg border border-line bg-panel px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium">{t(f.q)}</summary>
              <p className="mt-2 text-sm text-muted">{t(f.a)}</p>
            </details>
          ))}
        </div>
        <p className="mt-4 text-xs text-muted">
          {t("Voir aussi les ")}
          <Link href="/conditions" className="underline hover:text-fg">
            {t("conditions d'utilisation et de vente")}
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
