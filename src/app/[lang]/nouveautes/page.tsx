import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";
import { pageLang } from "@/lib/i18n/page";

export async function generateMetadata({ params }: PageProps<"/[lang]/nouveautes">): Promise<Metadata> {
  const { t } = await pageLang(params);
  return { title: t("Nouveautés · Backtest Lab"), description: t("Ce qui a changé dans Backtest Lab, du plus récent au plus ancien.") };
}

/** Newest first. Add a line each time something visible ships: users see the product moving. English: in the dictionary (lib/i18n/en.ts). */
const CHANGES: { month: string; items: { title: string; text: string }[] }[] = [
  {
    month: "Décembre 2026",
    items: [
      {
        title: "Nouvelle vidéo : les bandes de Bollinger",
        text: "Dans Apprendre, sous les bandes de Bollinger : acheter sous la bande basse et revendre au retour à la moyenne, testé sur 5 ans et 4 marchés (Bitcoin, euro-dollar, or, Nasdaq), avec les vrais frais.",
      },
      {
        title: "Un seul e-mail à la fin d'un lot lancé par ton IA",
        text: "Quand ton IA lance un lot de backtests, il va au bout sur Backtest Lab, même si tu fermes la conversation. À la fin, un seul e-mail : les 10 meilleurs tests, classés par rendement ÷ baisse max, et un lien vers la page du lot avec tous les résultats. Ce mail se coupe dans Mon compte, rubrique E-mails.",
      },
      {
        title: "Ton IA te guide avant de lancer tes backtests",
        text: "Connectée à Backtest Lab, ton IA commence par quelques questions (marchés, indicateurs, période), te fait décrire ta stratégie avec tes mots, puis te montre ce qui sera testé : règles, stop, objectif, frais. Rien ne se lance sans ton oui. La même stratégie peut partir sur plusieurs marchés d'un coup, et ton IA compare les résultats.",
      },
      {
        title: "Connecte ton IA à Backtest Lab (MCP)",
        text: "Dès l'offre Trader, le bouton « Connecter Claude / ChatGPT » de l'accueil ajoute Backtest Lab à Claude en un clic ; pour ChatGPT et les autres IA, l'adresse se copie. Autorise-la, puis demande-lui de lancer tes backtests et d'en lire les résultats. Chaque test compte dans ton quota du mois.",
      },
      {
        title: "Nouvelle vidéo : le MACD",
        text: "Dans Apprendre, sous le MACD : le croisement 12/26/9 testé sur 5 ans et 4 marchés (Bitcoin, euro-dollar, or, Nasdaq), avec les vrais frais.",
      },
      {
        title: "Pro : optimisation walk-forward",
        text: "Dans l'onglet Robustesse d'un backtest, l'offre Pro optimise 1 ou 2 réglages de la stratégie fenêtre après fenêtre : les meilleurs réglages d'une période d'étude sont jugés sur la période suivante, jamais vue. Tu vois ce qu'une stratégie réoptimisée aurait vraiment donné, face aux réglages d'origine, avec la carte de toutes les combinaisons. Compte comme un backtest du mois.",
      },
      {
        title: "Journal : ta revue de la semaine",
        text: "Le week-end et le lundi, le journal affiche la revue de ta semaine : trades clôturés, résultat en R, gagnants, part dans le plan et ton erreur la plus coûteuse. Tu choisis un seul point à travailler, qui reste en haut du journal toute la semaine. Le lundi à 7 h, le même bilan arrive par e-mail avec tes trades encore ouverts ; désactivable dans Mon compte.",
      },
      {
        title: "Journal : ton challenge prop firm suivi en direct",
        text: "Un compte de type challenge prend les règles de ta prop firm (objectif, perte max du jour et totale, fixe ou suiveuse, jours minimum, remise à zéro), préremplies pour les challenges connus. En haut du journal : la marge du jour et la marge totale en devise et en R, la progression vers l'objectif et les jours comptés, avec une alerte à 50 % puis 80 % de la perte max du jour. Un trade ouvert après la limite est signalé hors plan.",
      },
      {
        title: "Journal : tes trades face au backtest",
        text: "Dans le journal, chaque configuration a sa page : ses résultats réels, et le bouton « Comparer au backtest » qui teste la stratégie reliée sur la période de tes trades. Trades communs, signaux manqués, trades hors backtest, l'écart trade par trade, la série de pertes et la baisse max réelles face au backtest. Offres payantes.",
      },
      {
        title: "Ton abonnement dans Backtest Lab",
        text: "Mon compte, « Gérer mon abonnement » : change d'offre, ta carte et tes factures, ou résilie, sans quitter le site. Une offre supérieure s'applique tout de suite, une offre inférieure à la fin de la période déjà payée.",
      },
      {
        title: "Tarifs et réseaux dans Mon compte",
        text: "Mon compte a un bouton vers la page Tarifs, et nos réseaux (X, Instagram, TikTok et maintenant YouTube), chacun à ses couleurs.",
      },
      {
        title: "Nos vidéos dans Apprendre",
        text: "Sous chaque indicateur, une case vidéo : la miniature et le lien quand la vidéo longue est sortie, « Vidéo bientôt » en attendant. Première : la règle RSI 30/70 sur 4 marchés.",
      },
    ],
  },
  {
    month: "Novembre 2026",
    items: [
      {
        title: "Simple et Avancé",
        text: "Le bouton Débutant / Expert devient Simple / Avancé. Rien d'autre ne change : Simple garde les aides et un « ? » à côté de chaque mot, Avancé montre tous les réglages et toutes les statistiques. C'est un réglage d'affichage, sans lien avec l'offre Avancé.",
      },
      {
        title: "Un nouveau logo",
        text: "Le L bleu dessine les axes d'un graphique et le B se pose devant. Tu le retrouves en haut du site, dans l'onglet de ton navigateur et sur l'écran d'accueil de ton téléphone.",
      },
      {
        title: "Le résumé de ta stratégie dans chaque rapport",
        text: "Un nouvel onglet « Stratégie », après « Challenge prop firm », montre les règles testées sans ouvrir l'éditeur : quand acheter ou vendre, le stop, l'objectif, la taille des positions, les heures et les frais du test. « Copier le résumé » les met dans tes notes ou ton journal, pour suivre la stratégie à la main en réel.",
      },
      {
        title: "Une offre Avancé, et plus dans chaque offre payante",
        text: "Trader passe à 14,90 € par mois et gagne des indicateurs : Heikin Ashi, Stoch RSI, Aroon, CMF. Entre Trader et Pro, l'offre Avancé (29 € par mois) ouvre la structure de marché, les FVG et les divergences. Les offres payantes gagnent aussi des backtests, des traductions par l'IA, des alertes et de la place dans le journal. Le détail est sur la page Tarifs.",
      },
      {
        title: "Importe ton journal",
        text: "Dans le journal, « Importer » lit un fichier CSV ou Excel de n'importe quel journal, l'historique de MetaTrader 4 ou 5, ou l'export de TradeZella, Tradervue et Edgewonk. Les colonnes sont trouvées toutes seules, le fichier reste dans ton navigateur, et un fichier importé deux fois n'ajoute rien.",
      },
      {
        title: "Mode clair",
        text: "Un bouton en haut de l'écran passe le site en clair ou en sombre. Par défaut, il suit le réglage de ton téléphone ou de ton ordinateur.",
      },
      {
        title: "Chercher plus vite",
        text: "Une recherche dans Apprendre (les mots, les premiers pas, les erreurs à éviter, les questions fréquentes) et dans le choix des indicateurs : tape « moyenne », « FVG » ou « bollinger ».",
      },
      {
        title: "Un journal de trading",
        text: "Note tes trades réels dans un espace à part, l'onglet Journal : résultat en R, respect de ton plan, registre des erreurs, calendrier et note du jour. Remplis un trade depuis une capture de MetaTrader ou cTrader, garde tes graphiques et fais-les analyser par l'IA si tu veux. Le tableau de bord complet (courbe des R, baisse max, analyses) vient avec les offres Trader et Pro.",
      },
      {
        title: "Un e-mail de bienvenue",
        text: "Chaque nouveau compte reçoit un e-mail de bienvenue dès que son adresse est confirmée : comment lancer son premier backtest et ce que comprend l'offre gratuite. Il n'est envoyé qu'une fois.",
      },
      {
        title: "Objectif au dernier point haut",
        text: "Nouvel objectif « Plus haut / bas récent » : un achat est revendu au plus haut des N dernières bougies, au prix exact du niveau et non à l'ouverture suivante. L'IA le choisit quand tu écris « sortir à l'ancien point haut ». Si le prix est déjà au-dessus à l'entrée, le trade n'est pas pris.",
      },
      { title: "Les trades les plus récents d'abord", text: "La liste des trades d'un backtest commence maintenant par les plus récents, et chaque trade garde son numéro dans l'ordre chronologique." },
      {
        title: "Order blocks (ICT) pour tout le monde",
        text: "Nouvel indicateur, dans toutes les offres, gratuite comprise : la dernière bougie contraire avant le mouvement qui a cassé la structure. Le haut et le bas de la zone restent disponibles tant qu'aucune clôture ne la traverse, et « Order block » vaut 1 ou −1 au premier retour du prix dedans, pour entrer sur la retouche. Groupe « ICT : order blocks » de l'éditeur de règles. Compris par l'IA.",
      },
      { title: "Stratégies favorites", text: "Une étoile à côté de chaque stratégie sur l'accueil. Les favorites passent en tête de liste, et leurs backtests ne sont jamais supprimés par le ménage automatique." },
      { title: "Tests plus légers pour le serveur", text: "Les longs tests en 1 minute consomment bien moins de mémoire et ne font plus tomber le serveur de calcul. Les rapports de backtest sont gardés jusqu'à 200 par compte : nomme ou partage ceux que tu veux garder." },
      {
        title: "Indicateurs avancés dans l'offre Pro",
        text: "Structure de marché (sommets et creux de swing, cassure de structure), Fair Value Gaps, bougies Heikin Ashi, divergences RSI et MACD, Stoch RSI, Aroon et CMF, utilisables dans les règles et compris par l'IA.",
      },
      { title: "Nouveaux indicateurs pour tous", text: "Moyennes WMA et de Hull, CCI, Williams %R, +DI et −DI, et trois nouvelles sources pour les moyennes : (haut + bas) / 2, (haut + bas + clôture) / 3 et la moyenne des quatre prix." },
      { title: "Champs de nombres plus simples", text: "Les champs de nombres se vident normalement et acceptent la virgule : tu peux taper 0,5 % de risque sans que le 0 revienne." },
      { title: "Tes alertes en tête du Live", text: "Sur la page Live, les stratégies qui ont une alerte Telegram apparaissent en premier, et le bouton indique si l'alerte est déjà active." },
      { title: "Alertes Telegram réparées", text: "Les alertes sur le forex, l'or et le QQQ ne partaient pas : elles arrivent maintenant environ une minute après la clôture de la bougie. Le Live de ces marchés montre aussi la dernière bougie plus tôt." },
      { title: "Un e-mail à la fin des longs tests", text: "Quand un test dure plus de 2 minutes, un e-mail te prévient à la fin, avec les chiffres clés et le lien vers le résultat. Tu peux le désactiver dans Compte." },
      { title: "Un chrono pendant les tests", text: "Pendant un backtest, tu vois l'étape en cours, la progression et le temps écoulé. Tu peux aussi quitter la page : le test continue et arrive sur ton accueil." },
      { title: "Un accueil plus court", text: "L'accueil affiche tes 5 derniers tests et tes 5 dernières stratégies. Voir plus ouvre le reste." },
      { title: "Demande une paire", text: "Il te manque un marché ? Demande-le depuis le choix du marché : les demandes aident à décider quoi ajouter en premier." },
      { title: "NAS100 en différé", text: "Le Live et les alertes du NAS100 indiquent maintenant clairement que leurs données ont plusieurs heures de retard. Les tests ne sont pas concernés." },
      { title: "Suis exactement ce test", text: "Suivre en direct reprend les règles du test que tu regardes, même si sa stratégie a changé depuis. Le bouton est disponible sur chaque test." },
      { title: "Reprends n'importe quel test", text: "Modifier et relancer est maintenant disponible sur chaque test, même si sa stratégie a été supprimée : ses règles, sa période et ses frais reviennent dans l'éditeur." },
      { title: "Offre Entreprise", text: "Pour une équipe, une formation ou une société : un devis selon le nombre de personnes et le volume de tests, depuis la page Tarifs." },
      { title: "L'IA dès la première étape", text: "En mode Simple, la case pour décrire ton idée en français est maintenant affichée dès la première étape." },
      { title: "Renomme et retrouve tes tests", text: "Donne à chaque backtest le nom que tu veux, et retrouve tes backtests et tes stratégies avec la recherche du tableau de bord." },
      {
        title: "Une offre gratuite plus large",
        text: "30 backtests et 5 traductions par l'IA par mois, à partir de l'unité 15 minutes, sur les 12 derniers mois. Les unités 1 et 5 minutes, tout l'historique, le détail de la robustesse, le comparatif des prop firms et le suivi Live passent aux offres Trader et Pro.",
      },
      { title: "Backtest Lab en anglais", text: "Tout le site existe aussi en anglais, sous /en : bouton FR / EN en haut de chaque page. L'IA répond dans la langue du site." },
      { title: "Alertes Telegram", text: "Les offres Trader et Pro reçoivent sur Telegram les signaux de leurs stratégies, à la clôture de chaque bougie." },
      { title: "Recharges", text: "Quand le quota du mois est épuisé, une recharge ajoute des backtests ou des traductions par l'IA, sans attendre le mois suivant. Les crédits n'expirent pas." },
      {
        title: "FTMO, FundedNext et The5ers",
        text: "L'onglet Challenge prop firm rejoue ta stratégie avec les règles de ces trois prop firms : réussite ou échec sur ta période, chances de réussite, essais et frais à prévoir, prix, partage des gains, règles sur les annonces, le week-end et le levier.",
      },
      {
        title: "Jours d'annonce économique",
        text: "L'onglet Analyse compare tes trades en position les jours de décision de la Fed ou de la BCE, ou de chiffres de l'inflation (CPI) et de l'emploi (NFP) américains, aux autres jours. La liste des trades signale ceux qui étaient concernés.",
      },
      { title: "Niveaux du day trader", text: "Haut et bas d'une plage horaire (plage d'ouverture, range de la nuit), plus haut et plus bas de la semaine dernière, points pivots et Camarilla." },
      { title: "Nouveaux indicateurs", text: "Supertrend, Parabolic SAR, Ichimoku, canaux de Keltner, compression (squeeze), Bollinger %B et largeur, Choppiness, OBV, MFI et score z." },
      { title: "Figures de bougies", text: "Bougie intérieure, avalement, pin bar et bougie la plus étroite (NR7), utilisables dans les règles et comprises par l'IA." },
      { title: "Six nouveaux modèles", text: "Tortues, repli sur la MME 21, cassure après compression, plage d'ouverture du Nasdaq, fausse cassure de la veille et Camarilla vers le pivot." },
    ],
  },
  {
    month: "Octobre 2026",
    items: [
      { title: "Onglet Analyse", text: "Tes trades regroupés par heure, jour, sens et sortie, avec les groupes qui perdent tout le long du test, et ce que le pire et le meilleur moment de chaque trade disent de ton stop et de tes sorties." },
      { title: "Onglet Risque", text: "Tes trades rejoués à 0,5 %, 1 %, 2 %, 3 % et 5 % de risque par trade : baisse à prévoir, séries de pertes, critère de Kelly et poids des frais sur le taux de gagnants nécessaire." },
      { title: "Partage d'un rapport", text: "Un lien public vers un backtest, à coller dans Discord, X ou un message, avec un aperçu de ses résultats. Tu peux le retirer à tout moment." },
      { title: "Accueil personnalisé", text: "Deux questions à l'inscription règlent le mode Simple ou Avancé et le marché de ta première stratégie." },
      { title: "Questions fréquentes", text: "Ce que fait Backtest Lab, pour qui, à quel prix, et une comparaison honnête avec TradingView, un tableur ou le backtest à la main." },
      { title: "Page Tarifs", text: "Les offres Découverte, Trader et Pro, au mois ou à l'année avec 2 mois offerts, et un avertissement quand ton quota du mois approche." },
      { title: "Tes données", text: "Télécharge tout ce que Backtest Lab garde sur toi, ou supprime ton compte en deux clics, depuis « Mon compte »." },
      { title: "Connexion par mot de passe", text: "Crée ton compte avec ton e-mail et un mot de passe, sans attendre de lien par e-mail." },
      { title: "Bandeau des marchés", text: "Bitcoin, or, EUR/USD, Nasdaq 100, Ether et Solana défilent ensemble sur le tableau de bord." },
      { title: "Mode Simple allégé", text: "Cinq étapes, les règles résumées en français, et un verdict simple pour chaque test : prometteuse, fragile, perdante." },
      { title: "Forex, or et Nasdaq", text: "Neuf paires de forex, l'or (XAU/USD) et le Nasdaq 100 (future NQ, presque 24 h/24) rejoignent les cryptos." },
      { title: "Un « ? » partout", text: "Chaque réglage a sa définition et à quoi il sert, et la page Apprendre explique les mots du trading pas à pas." },
      { title: "Traduction par l'IA plus fiable", text: "Ta stratégie en français est vérifiée puis corrigée automatiquement quand la première traduction n'est pas valable." },
    ],
  },
];

export default async function NouveautesPage({ params }: PageProps<"/[lang]/nouveautes">) {
  const { lang, t } = await pageLang(params);
  return (
    <LegalPage
      lang={lang}
      title={t("Nouveautés")}
      intro={t("Ce qui a changé dans Backtest Lab, du plus récent au plus ancien. Une idée ou un manque ? Dis-le-nous : c'est ce qui décide de la suite.")}
      updated={false}
    >
      {CHANGES.map((c) => (
        <section key={c.month} className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">{t(c.month)}</h2>
          <ul className="flex flex-col gap-2">
            {c.items.map((i) => (
              <li key={i.title} className="rounded-lg border border-line bg-panel px-4 py-3">
                <div className="font-medium">{t(i.title)}</div>
                <p className="mt-0.5 text-muted">{t(i.text)}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </LegalPage>
  );
}
