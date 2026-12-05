import type { Metadata } from "next";
import { Link } from "@/lib/client/i18n";
import { Fill, LegalPage, Section } from "@/components/legal-page";
import { EDITOR, SALES } from "@/lib/legal";
import { pageLang } from "@/lib/i18n/page";

export async function generateMetadata({ params }: PageProps<"/[lang]/conditions">): Promise<Metadata> {
  const { lang } = await pageLang(params);
  return { title: lang === "en" ? "Terms of use and sale · Backtest Lab" : "Conditions d'utilisation et de vente · Backtest Lab" };
}

export default async function ConditionsPage({ params }: PageProps<"/[lang]/conditions">) {
  const { lang } = await pageLang(params);
  return lang === "en" ? <English /> : <French />;
}

function French() {
  return (
    <LegalPage
      title="Conditions d'utilisation et de vente"
      intro="En créant un compte, tu acceptes ces conditions ; en achetant une offre ou une recharge, tu acceptes aussi les conditions de vente (section 11). Elles sont écrites pour être lues : si un point n'est pas clair, écris-nous."
    >
      <Section title="1. Ce qu'est Backtest Lab">
        <p>
          Backtest Lab simule des stratégies de trading sur des cours passés (cryptos, forex, or, Nasdaq 100) et en mesure les résultats et la robustesse. Il n&apos;exécute
          aucun ordre, ne détient aucun fonds et n&apos;est relié à aucun compte de courtage.
        </p>
      </Section>

      <Section title="2. Pas de conseil en investissement">
        <p>
          Un backtest décrit ce qui se serait passé, pas ce qui se passera. Les résultats ne promettent aucun gain futur et ne sont pas un conseil en investissement. Les
          décisions que tu prends sur les marchés sont sous ta seule responsabilité. Le trading, surtout avec un effet de levier (CFD, futures), peut faire perdre plus que
          prévu.
        </p>
      </Section>

      <Section title="3. Ton compte">
        <ul>
          <li>Le service est réservé aux personnes majeures.</li>
          <li>Un compte par personne, avec une adresse e-mail qui t&apos;appartient.</li>
          <li>Garde ton mot de passe pour toi : ce qui se fait avec ton compte est réputé fait par toi.</li>
        </ul>
      </Section>

      <Section title="4. Les offres et leurs limites">
        <p>
          L&apos;offre Découverte est gratuite. Chaque offre fixe un nombre de backtests et de traductions par l&apos;IA par mois, détaillé dans la page{" "}
          <Link href="/tarifs">Tarifs</Link>. Les offres payantes et les recharges sont vendues aux conditions de la section 11. Si les limites d&apos;une offre changent, le
          changement est annoncé à l&apos;avance.
        </p>
      </Section>

      <Section title="5. La traduction par l'IA">
        <p>
          Quand tu décris une stratégie en français, elle est traduite en règles par un modèle d&apos;intelligence artificielle (Claude, d&apos;Anthropic). L&apos;IA peut se
          tromper : relis les règles et la liste des choix faits par l&apos;IA avant de lancer un test. Le constructeur de règles manuel marche sans IA.
        </p>
      </Section>

      <Section title="6. Les données de marché">
        <p>
          Les cours viennent de Binance, Twelve Data et Databento. Ils peuvent contenir des erreurs, des retards ou des trous. Le forex, l&apos;or et les indices ferment le
          week-end. Le Nasdaq 100 est suivi par le contrat future NQ en continu, qui saute légèrement à chaque changement d&apos;échéance. Ces données servent à ta
          simulation personnelle : tu ne peux pas les extraire en masse, les revendre ni les redistribuer.
        </p>
      </Section>

      <Section title="7. Ce qui n'est pas permis">
        <ul>
          <li>Contourner les limites d&apos;une offre, par exemple avec plusieurs comptes ou des scripts.</li>
          <li>Perturber le service, tenter d&apos;accéder aux données d&apos;autres comptes ou à des parties non publiques.</li>
          <li>Revendre ou partager l&apos;accès à ton compte.</li>
        </ul>
        <p>En cas d&apos;abus, le compte peut être suspendu, après un avertissement quand c&apos;est possible.</p>
      </Section>

      <Section title="8. Disponibilité et responsabilité">
        <p>
          Le service est fourni tel quel, avec le soin d&apos;un service sérieux mais sans garantie de disponibilité permanente : il peut être interrompu pour maintenance ou
          en cas de panne d&apos;un prestataire. L&apos;éditeur ne peut pas être tenu responsable des pertes subies sur les marchés à partir de résultats de simulation, ni
          des erreurs des données fournies par des tiers.
        </p>
      </Section>

      <Section title="9. Ce qui t'appartient">
        <p>
          Tes stratégies et leurs descriptions restent les tiennes. Tu autorises Backtest Lab à les conserver et à les traiter uniquement pour te fournir le service. Quand
          tu partages un rapport, toute personne qui a le lien peut le consulter, jusqu&apos;à ce que tu retires le lien. Le logiciel, le nom et le design du site restent la
          propriété de l&apos;éditeur.
        </p>
      </Section>

      <Section title="10. Arrêter">
        <p>
          Tu peux supprimer ton compte à tout moment dans <Link href="/compte">Mon compte</Link> : il est supprimé à la fin de ton abonnement, ou 30 jours après ta
          demande au plus, et tout est alors effacé ; d&apos;ici là, tu peux annuler la suppression. Le détail est dans la{" "}
          <Link href="/confidentialite">politique de confidentialité</Link>.
        </p>
      </Section>

      {/* Nothing is sold in the phone app (App Store rule 3.1.1): the terms of sale stay on the website. */}
      <Section title="11. Conditions de vente (offres payantes et recharges)" id="vente" className="web-only">
        <p>
          <strong>Vendeur.</strong> {EDITOR.name}, {EDITOR.status}, {EDITOR.siren}, {EDITOR.address}, {EDITOR.email}. Ces conditions s&apos;appliquent aux achats faits
          sur backtestlab.fr ; tu les acceptes en cochant la case avant le paiement. Rien ne s&apos;achète dans l&apos;application mobile.
        </p>
        <p>
          <strong>Prix.</strong> En euros, ceux de la page <Link href="/tarifs">Tarifs</Link> au moment de l&apos;achat. <Fill value={SALES.vat} />.
        </p>
        <p>
          <strong>Paiement.</strong> Par carte bancaire, sur la page sécurisée de Stripe : Backtest Lab ne voit ni ne garde les numéros de carte. Un reçu arrive par
          e-mail ; les factures sont dans <Link href="/compte">Mon compte</Link>, « Gérer mon abonnement », « Carte bancaire et factures ».
        </p>
        <p>
          <strong>Abonnements (Trader, Avancé, Pro).</strong> Au mois ou à l&apos;année, payés d&apos;avance, ouverts dès le paiement confirmé. L&apos;abonnement se
          renouvelle automatiquement pour la même durée jusqu&apos;à sa résiliation. Une hausse de prix est annoncée par e-mail au moins 30 jours avant le renouvellement
          concerné, pour que tu puisses résilier avant.
        </p>
        <p>
          <strong>Changer d&apos;offre ou résilier.</strong> À tout moment, dans <Link href="/compte">Mon compte</Link>, « Gérer mon abonnement ». Une offre
          supérieure, ou le passage à l&apos;année, s&apos;applique tout de suite : la différence pour les jours qui restent est payée le jour même, au prorata. Une offre
          inférieure, ou le passage au mois, commence à la fin de la période déjà payée. Pour résilier : « Résilier votre abonnement », puis « Confirmer la résiliation » ;
          un e-mail confirme la demande et la date de fin. La résiliation prend effet à la fin de la période déjà payée : l&apos;offre reste ouverte jusque-là, puis le
          compte repasse en Découverte sans perdre ses données. La période commencée n&apos;est pas remboursée, sauf rétractation (ci-dessous). Supprimer ton compte
          arrête l&apos;abonnement sans renouvellement : à la fin de la période en cours si elle se termine dans les 30 jours, sinon 30 jours après la demande, sans
          remboursement du reste de la période.
        </p>
        <p>
          <strong>Recharges.</strong> Des crédits de backtests ou de traductions par l&apos;IA, payés une fois et ajoutés au compte dès le paiement. Ils n&apos;expirent pas,
          servent une fois le quota du mois épuisé, et un backtest qui échoue rend son crédit. Ils ne sont ni remboursables ni transférables, et disparaissent avec le
          compte.
        </p>
        <p>
          <strong>Droit de rétractation.</strong> Tu as 14 jours à compter de l&apos;achat pour te rétracter sans donner de motif (article L221-18 du Code de la
          consommation).
        </p>
        <ul>
          <li>
            Abonnement : en cochant la case avant le paiement, tu demandes que le service commence tout de suite. Si tu te rétractes dans les 14 jours, tu es remboursé
            du prix payé, moins la part de la période déjà écoulée (article L221-25).
          </li>
          <li>
            Recharge : c&apos;est un contenu numérique livré immédiatement. En cochant la case, tu demandes cette livraison immédiate et tu renonces expressément à ton
            droit de rétractation une fois les crédits ajoutés (article L221-28, 13°).
          </li>
          <li>
            Pour te rétracter, écris à {EDITOR.email} depuis l&apos;adresse de ton compte, par exemple : « Je vous notifie ma rétractation du contrat portant sur
            l&apos;offre … souscrite le … ». Le remboursement est fait sur la carte utilisée, dans les 14 jours qui suivent ta demande.
          </li>
        </ul>
        <p>
          <strong>Paiement refusé.</strong> Si un renouvellement échoue, Stripe réessaie pendant quelques jours et te prévient par e-mail ; l&apos;offre reste ouverte
          pendant ces essais. Sans paiement, l&apos;abonnement s&apos;arrête et le compte repasse en Découverte.
        </p>
        <p>
          <strong>Garantie légale de conformité.</strong> Le service bénéficie de la garantie légale de conformité des contenus et services numériques (articles
          L224-25-1 et suivants du Code de la consommation). En cas de problème, écris à {EDITOR.email}.
        </p>
        <p>
          <strong>Réclamation et médiation.</strong> Écris d&apos;abord à {EDITOR.email}. Si aucune solution n&apos;est trouvée, tu peux saisir gratuitement le médiateur de
          la consommation : <Fill value={SALES.mediator.name} />
          {SALES.mediator.site && <> (<a href={SALES.mediator.site} target="_blank" rel="noopener noreferrer">{SALES.mediator.site.replace(/^https:\/\//, "")}</a>)</>}.
        </p>
      </Section>

      <Section title="12. Changements et droit applicable">
        <p>
          Ces conditions peuvent évoluer ; un changement important est annoncé dans le site avant de s&apos;appliquer. Elles sont soumises au droit français. En cas de
          désaccord, cherchons d&apos;abord une solution amiable ; à défaut, les tribunaux français sont compétents, sous réserve des règles protégeant les consommateurs.
        </p>
      </Section>
    </LegalPage>
  );
}

/** Courtesy translation: the French page prevails. */
function English() {
  return (
    <LegalPage
      lang="en"
      legal
      title="Terms of use and sale"
      intro="By creating an account, you accept these terms; by buying a plan or a recharge, you also accept the terms of sale (section 11). They are written to be read: if something isn't clear, write to us."
    >
      <Section title="1. What Backtest Lab is">
        <p>
          Backtest Lab simulates trading strategies on past prices (crypto, forex, gold, Nasdaq 100) and measures their results and robustness. It executes no orders, holds
          no funds and isn&apos;t connected to any brokerage account.
        </p>
      </Section>

      <Section title="2. No investment advice">
        <p>
          A backtest describes what would have happened, not what will happen. The results promise no future gains and are not investment advice. The decisions you make
          on the markets are your sole responsibility. Trading, especially with leverage (CFDs, futures), can lose more than expected.
        </p>
      </Section>

      <Section title="3. Your account">
        <ul>
          <li>The service is for adults only.</li>
          <li>One account per person, with an email address that belongs to you.</li>
          <li>Keep your password to yourself: what is done with your account is deemed done by you.</li>
        </ul>
      </Section>

      <Section title="4. Plans and their limits">
        <p>
          The Starter plan is free. Each plan sets a number of backtests and AI translations per month, detailed on the <Link href="/tarifs">Pricing</Link> page. Paid plans
          and recharges are sold on the terms of section 11. If a plan&apos;s limits change, the change is announced in advance.
        </p>
      </Section>

      <Section title="5. AI translation">
        <p>
          When you describe a strategy in plain words, it is turned into rules by an artificial intelligence model (Claude, by Anthropic). The AI can make mistakes: read the
          rules and the list of choices the AI made before running a test. The manual rule builder works without AI.
        </p>
      </Section>

      <Section title="6. Market data">
        <p>
          Prices come from Binance, Twelve Data and Databento. They may contain errors, delays or gaps. Forex, gold and indices close at the weekend. The Nasdaq 100 is
          tracked through the continuous NQ futures contract, which jumps slightly at each roll. This data is for your personal simulation: you may not extract it in bulk,
          resell it or redistribute it.
        </p>
      </Section>

      <Section title="7. What isn't allowed">
        <ul>
          <li>Getting around a plan&apos;s limits, for example with several accounts or scripts.</li>
          <li>Disrupting the service, or trying to access other accounts&apos; data or non-public parts.</li>
          <li>Reselling or sharing access to your account.</li>
        </ul>
        <p>In case of abuse, the account may be suspended, after a warning when possible.</p>
      </Section>

      <Section title="8. Availability and liability">
        <p>
          The service is provided as is, with the care of a serious service but without a guarantee of permanent availability: it may be interrupted for maintenance or if a
          provider fails. The publisher can&apos;t be held liable for losses suffered on the markets based on simulation results, nor for errors in data supplied by third
          parties.
        </p>
      </Section>

      <Section title="9. What belongs to you">
        <p>
          Your strategies and their descriptions remain yours. You allow Backtest Lab to keep and process them only to provide you with the service. When you share a report,
          anyone with the link can view it, until you withdraw the link. The software, the name and the design of the site remain the publisher&apos;s property.
        </p>
      </Section>

      <Section title="10. Stopping">
        <p>
          You can delete your account at any time in <Link href="/compte">My account</Link>: it is deleted at the end of your subscription, or 30 days after your
          request at most, and everything is then erased; until then, you can cancel the deletion. The details are in the{" "}
          <Link href="/confidentialite">privacy policy</Link>.
        </p>
      </Section>

      <Section title="11. Terms of sale (paid plans and recharges)" id="vente" className="web-only">
        <p>
          <strong>Seller.</strong> {EDITOR.name}, {EDITOR.status}, {EDITOR.siren}, {EDITOR.address}, {EDITOR.email}. These terms apply to purchases made on
          backtestlab.fr; you accept them by ticking the box before paying. Nothing is sold in the mobile app.
        </p>
        <p>
          <strong>Prices.</strong> In euros, those of the <Link href="/tarifs">Pricing</Link> page at the time of purchase. <Fill value={SALES.vatEn} lang="en" />.
        </p>
        <p>
          <strong>Payment.</strong> By card, on Stripe&apos;s secure page: Backtest Lab neither sees nor keeps card numbers. A receipt arrives by email; invoices are in{" "}
          <Link href="/compte">My account</Link>, “Manage my subscription”, “Card and invoices”.
        </p>
        <p>
          <strong>Subscriptions (Trader, Advanced, Pro).</strong> Monthly or yearly, paid in advance, open as soon as the payment is confirmed. The subscription renews
          automatically for the same period until it is cancelled. A price rise is announced by email at least 30 days before the renewal concerned, so you can cancel
          first.
        </p>
        <p>
          <strong>Changing plan or cancelling.</strong> At any time, in <Link href="/compte">My account</Link>, “Manage my subscription”. A higher plan, or moving
          to yearly billing, applies at once: the difference for the days left is paid the same day, prorated. A lower plan, or moving to monthly billing, starts at the
          end of the period already paid. To cancel: “Cancel your subscription”, then “Confirm the cancellation”; an email confirms the request and the end date.
          Cancellation takes effect at the end of the period already paid: the plan stays open until then, then the account returns to Starter without losing its
          data. The period started isn&apos;t refunded, except on withdrawal (below). Deleting your account stops the subscription without renewing: at the end of the current
          period if it ends within 30 days, otherwise 30 days after the request, without a refund of the rest of the period.
        </p>
        <p>
          <strong>Recharges.</strong> Backtest or AI translation credits, paid once and added to the account as soon as the payment goes through. They don&apos;t expire,
          are used once the month&apos;s quota is spent, and a failed backtest gives its credit back. They can&apos;t be refunded or transferred, and disappear with the
          account.
        </p>
        <p>
          <strong>Right of withdrawal.</strong> You have 14 days from the purchase to withdraw without giving a reason (article L221-18 of the French Consumer Code).
        </p>
        <ul>
          <li>
            Subscription: by ticking the box before paying, you ask for the service to start at once. If you withdraw within 14 days, you are refunded the price paid,
            minus the share of the period already elapsed (article L221-25).
          </li>
          <li>
            Recharge: it is digital content delivered at once. By ticking the box, you ask for this immediate delivery and expressly waive your right of withdrawal once
            the credits are added (article L221-28, 13°).
          </li>
          <li>
            To withdraw, write to {EDITOR.email} from your account&apos;s address, for example: “I hereby give notice that I withdraw from the contract for the … plan taken
            on …”. The refund is made to the card used, within 14 days of your request.
          </li>
        </ul>
        <p>
          <strong>Refused payment.</strong> If a renewal fails, Stripe retries for a few days and lets you know by email; the plan stays open during these attempts.
          Without payment, the subscription stops and the account returns to Starter.
        </p>
        <p>
          <strong>Legal guarantee of conformity.</strong> The service is covered by the legal guarantee of conformity for digital content and services (articles
          L224-25-1 and following of the French Consumer Code). If something goes wrong, write to {EDITOR.email}.
        </p>
        <p>
          <strong>Complaints and mediation.</strong> Write to {EDITOR.email} first. If no solution is found, you can refer the matter free of charge to the consumer
          mediator: <Fill value={SALES.mediator.name} lang="en" />
          {SALES.mediator.site && <> (<a href={SALES.mediator.site} target="_blank" rel="noopener noreferrer">{SALES.mediator.site.replace(/^https:\/\//, "")}</a>)</>}.
        </p>
      </Section>

      <Section title="12. Changes and governing law">
        <p>
          These terms may change; a significant change is announced on the site before it applies. They are governed by French law. In case of disagreement, let&apos;s first
          look for an amicable solution; failing that, the French courts have jurisdiction, subject to the rules protecting consumers.
        </p>
      </Section>
    </LegalPage>
  );
}
