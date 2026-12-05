import type { Metadata } from "next";
import { Link } from "@/lib/client/i18n";
import { Fill, LegalPage, Section } from "@/components/legal-page";
import { EDITOR, HOST } from "@/lib/legal";
import { pageLang } from "@/lib/i18n/page";

export async function generateMetadata({ params }: PageProps<"/[lang]/confidentialite">): Promise<Metadata> {
  const { lang } = await pageLang(params);
  return lang === "en"
    ? { title: "Privacy · Backtest Lab", description: "The data Backtest Lab collects, why, where it is hosted and how to get it back or erase it." }
    : { title: "Confidentialité · Backtest Lab", description: "Les données que Backtest Lab collecte, pourquoi, chez qui elles sont hébergées et comment les récupérer ou les effacer." };
}

export default async function ConfidentialitePage({ params }: PageProps<"/[lang]/confidentialite">) {
  const { lang } = await pageLang(params);
  return lang === "en" ? <English /> : <French />;
}

function French() {
  return (
    <LegalPage
      title="Politique de confidentialité"
      intro="Backtest Lab collecte le minimum nécessaire pour faire fonctionner ton compte et tes tests. Pas de publicité, pas de revente de données, pas d'outil de suivi tiers."
    >
      <Section title="Qui est responsable de tes données">
        <p>
          L&apos;éditeur du site : <Fill value={EDITOR.name} />, joignable à {EDITOR.email ? <a href={`mailto:${EDITOR.email}`}>{EDITOR.email}</a> : <Fill value="" />}. Voir les{" "}
          <Link href="/mentions-legales">mentions légales</Link>.
        </p>
      </Section>

      <Section title="Ce qui est collecté">
        <ul>
          <li>
            <strong>Ton compte</strong> : ton adresse e-mail, un nom tiré de cette adresse, ton mot de passe (enregistré sous une forme brouillée qui ne permet pas de le
            retrouver) et ta date d&apos;inscription.
          </li>
          <li>
            <strong>Tes connexions</strong> : pour chaque appareil connecté, l&apos;adresse IP et le type de navigateur, gardés tant que la session est ouverte (30 jours au
            plus).
          </li>
          <li>
            <strong>Ce que tu crées</strong> : tes stratégies (règles et texte de description), tes backtests (réglages et résultats) et ton journal de trading (tes comptes,
            tes configurations, les trades et les notes que tu y écris, les images de graphique que tu y joins et les liens de capture que tu donnes).
          </li>
          <li>
            <strong>Ton utilisation</strong> : le nombre de backtests, de traductions par l&apos;IA et de captures lues pour le journal, pour appliquer les limites de ton
            offre, et ce que chacune a consommé.
          </li>
          <li>
            <strong>Tes réponses</strong>, si tu en donnes : la question de satisfaction, les offres qui t&apos;intéressent dans la page Tarifs et les paires que tu demandes.
          </li>
          <li>
            <strong>D&apos;où tu viens</strong>, si tu arrives par le lien d&apos;une de nos campagnes (une annonce Google, par exemple) : le nom de la campagne écrit dans
            le lien (comme « google / cpc »), gardé 30 jours dans ton navigateur, puis enregistré avec ton compte si tu t&apos;inscris dans la journée qui suit ta
            connexion. Aucun identifiant publicitaire n&apos;est gardé et rien n&apos;est transmis à Google ni à personne.
          </li>
          <li>
            <strong>Tes achats</strong>, si tu prends une offre payante ou une recharge : l&apos;offre, son état (en cours, résiliée), sa date de renouvellement, et la date
            à laquelle tu as accepté les conditions de vente. Ta carte bancaire n&apos;arrive jamais chez nous : tu la saisis sur la page de paiement de Stripe.
          </li>
        </ul>
        <p>
          Le choix Simple / Avancé est gardé dans ton navigateur et n&apos;est jamais envoyé au serveur.
        </p>
      </Section>

      <Section title="Pourquoi">
        <ul>
          <li>Faire fonctionner le service que tu demandes : ton compte, tes tests, tes rapports (exécution du contrat).</li>
          <li>T&apos;écrire quand un test de plus de 2 minutes se termine ou échoue : tu peux le désactiver dans Compte (intérêt légitime).</li>
          <li>Encaisser tes paiements et tenir la comptabilité (exécution du contrat, obligation légale).</li>
          <li>Protéger le service : limiter les tentatives de connexion et les abus, appliquer les quotas (intérêt légitime).</li>
          <li>
            L&apos;améliorer : des statistiques internes, comme la part des inscrits qui lancent un premier test, calculées sur l&apos;ensemble des comptes (intérêt
            légitime).
          </li>
        </ul>
      </Section>

      <Section title="Cookies">
        <p>
          Le cookie qui te garde connecté, indispensable au service, et, si tu choisis une langue avec les boutons FR / EN, un cookie qui la retient. C&apos;est
          pourquoi aucun bandeau ne te demande ton accord. Aucun cookie de publicité ni outil de mesure d&apos;audience d&apos;un tiers. Seule exception : si tu arrives par
          le lien d&apos;une de nos campagnes, ton navigateur garde le nom de cette campagne 30 jours (stockage local), pour qu&apos;on compte les inscriptions qu&apos;elle
          amène ; personne d&apos;autre ne le lit.
        </p>
      </Section>

      <Section title="L'application iPhone et Android">
        <p>
          L&apos;application Backtest Lab affiche ce site : elle collecte les mêmes données que lui. Elle n&apos;utilise ni identifiant publicitaire, ni localisation, ni
          contacts, ni photos, et ne te suit pas d&apos;une app à l&apos;autre. Apple et Google, qui la distribuent, appliquent leurs propres règles aux téléchargements et
          aux rapports de plantage que tu choisis de partager avec eux.
        </p>
        <p>
          <strong>Notifications</strong> : si tu les actives sur ton iPhone, nous gardons l&apos;adresse que donne Apple pour envoyer une notification à l&apos;app sur ce
          téléphone, avec ta langue. Apple (service APNs) reçoit le texte de chaque notification : la fin d&apos;un backtest long ou le signal d&apos;une de tes alertes.
          « Désactiver sur ce téléphone », dans Mon compte, ou la suppression de ton compte effacent cette adresse.
        </p>
      </Section>

      <Section title="Qui d'autre les voit">
        <ul>
          <li>
            <strong>{HOST.name}</strong> héberge le site et la base de données, sur des serveurs à {HOST.dataLocation}.
          </li>
          <li>
            <strong>Resend</strong> envoie les e-mails du service : il reçoit ton adresse et le contenu du message, comme les résultats clés d&apos;un test terminé.
          </li>
          <li>
            <strong>Stripe</strong> (Stripe Payments Europe, Irlande) encaisse les paiements : il reçoit ton e-mail, ton nom, les données de ta carte et l&apos;offre
            achetée, t&apos;envoie les reçus et factures, et traite aussi ces données pour ses propres obligations (lutte contre la fraude et le blanchiment).
          </li>
          <li>
            <strong>Google</strong>, si tu te connectes avec ton compte Google : Google nous transmet ton adresse e-mail et ton nom, et sait que tu te connectes à Backtest
            Lab. Rien d&apos;autre ne lui est envoyé.
          </li>
          <li>
            <strong>Anthropic</strong> (l&apos;IA Claude) reçoit le texte de stratégie que tu demandes de traduire, et les captures d&apos;écran que tu donnes au journal
            pour remplir un trade ou analyser un graphique, sans ton e-mail ni ton nom. Une capture lue pour remplir un trade n&apos;est pas gardée ; un graphique
            que tu joins à un trade ou à une note reste dans ton journal jusqu&apos;à ce que tu le supprimes.
            D&apos;après ses conditions commerciales, Anthropic n&apos;utilise pas les données reçues par son API pour entraîner ses modèles. N&apos;écris pas
            d&apos;informations personnelles dans tes descriptions, et masque ton numéro de compte sur une capture si tu préfères.
          </li>
          <li>
            <strong>Binance</strong> : le bandeau des cours et la page Live se connectent directement depuis ton navigateur aux flux de cours publics de Binance, qui voit
            alors ton adresse IP comme pour tout site visité.
          </li>
          <li>
            <strong>Twelve Data et Databento</strong> ne reçoivent que des demandes de cours (marché, dates) envoyées par nos serveurs, sans aucune donnée te concernant.
          </li>
          <li>
            <strong>Les personnes à qui tu donnes un lien de partage</strong> voient les règles et les résultats de ce backtest, sans ton nom ni ton e-mail. Tu peux retirer
            le lien à tout moment depuis le rapport ; il ne mène alors plus nulle part.
          </li>
        </ul>
        <p>
          {HOST.name}, Resend, Anthropic et Google sont des sociétés américaines, comme la maison mère de Stripe. Les transferts éventuels hors de l&apos;Union européenne sont encadrés par les garanties prévues par le
          RGPD (clauses contractuelles types de la Commission européenne ou cadre de protection des données UE–États-Unis), selon les engagements de chaque prestataire.
        </p>
      </Section>

      <Section title="Combien de temps">
        <p>
          Tant que ton compte existe. Quand tu demandes sa suppression, il est supprimé à la fin de ton abonnement, ou 30 jours après ta demande au plus ; d&apos;ici là,
          il reste ouvert et tu peux annuler la suppression dans Mon compte. À cette date, ton compte, tes stratégies, tes backtests, ton journal de trading et ton
          historique d&apos;utilisation sont effacés automatiquement de la base. Les copies de sauvegarde de l&apos;hébergeur disparaissent ensuite au fil de leur renouvellement. Les rapports de backtest sont gardés jusqu&apos;à 200 par
          compte : au-delà, les plus anciens sont supprimés, sauf ceux que tu as nommés ou partagés, et ceux d&apos;une stratégie en favori.
        </p>
        <p>
          Les factures et les données de paiement nécessaires à la comptabilité sont gardées 10 ans chez Stripe, comme la loi l&apos;exige (article L123-22 du Code de
          commerce), même après la suppression du compte. Un abonnement en cours s&apos;arrête au plus tard à la date de suppression du compte, sans renouvellement.
        </p>
      </Section>

      <Section title="Tes droits">
        <p>
          Tu peux accéder à tes données, les corriger, les effacer, en obtenir une copie, t&apos;opposer à un traitement ou demander sa limitation. Deux boutons dans{" "}
          <Link href="/compte">Mon compte</Link> le font tout de suite : « Télécharger mes données » et « Supprimer mon compte ». Pour le reste, écris à{" "}
          {EDITOR.email ? <a href={`mailto:${EDITOR.email}`}>{EDITOR.email}</a> : <Fill value="" />}. Si tu estimes que tes droits ne sont pas respectés, tu peux saisir la
          CNIL (<a href="https://www.cnil.fr">cnil.fr</a>).
        </p>
      </Section>

      <Section title="Sécurité">
        <p>
          Connexion chiffrée (HTTPS), mots de passe jamais stockés en clair, données séparées par compte et tentatives de connexion limitées. En cas de violation de données
          à risque, la CNIL et les personnes concernées seront prévenues comme le prévoit la loi.
        </p>
      </Section>
    </LegalPage>
  );
}

/** Courtesy translation: the French page prevails. */
function English() {
  const email = EDITOR.email ? <a href={`mailto:${EDITOR.email}`}>{EDITOR.email}</a> : <Fill lang="en" value="" />;
  return (
    <LegalPage
      lang="en"
      legal
      title="Privacy policy"
      intro="Backtest Lab collects the minimum needed to run your account and your tests. No advertising, no data resale, no third-party tracking tool."
    >
      <Section title="Who is responsible for your data">
        <p>
          The publisher of the site: <Fill lang="en" value={EDITOR.name} />, reachable at {email}. See the <Link href="/mentions-legales">legal notice</Link>.
        </p>
      </Section>

      <Section title="What is collected">
        <ul>
          <li>
            <strong>Your account</strong>: your email address, a name taken from that address, your password (stored in a scrambled form that can&apos;t be turned back
            into the password) and your sign-up date.
          </li>
          <li>
            <strong>Your sessions</strong>: for each signed-in device, the IP address and the type of browser, kept while the session is open (30 days at most).
          </li>
          <li>
            <strong>What you create</strong>: your strategies (rules and description text), your backtests (settings and results) and your trading journal (your accounts,
            your setups, the trades and notes you write in it, the chart images you attach and the capture links you give).
          </li>
          <li>
            <strong>Your usage</strong>: the number of backtests, AI translations and screenshots read for the journal, to apply the limits of your plan, and what
            each one consumed.
          </li>
          <li>
            <strong>Your answers</strong>, if you give any: the satisfaction question, the plans you&apos;re interested in on the Pricing page and the pairs you request.
          </li>
          <li>
            <strong>Where you come from</strong>, if you arrive through the link of one of our campaigns (a Google ad, for example): the campaign name written in the
            link (such as &quot;google / cpc&quot;), kept 30 days in your browser, then saved with your account if you sign up within a day of signing in. No advertising
            identifier is kept and nothing is sent to Google or anyone else.
          </li>
          <li>
            <strong>Your purchases</strong>, if you take a paid plan or a recharge: the plan, its state (running, cancelled), its renewal date, and the date you accepted
            the terms of sale. Your card never reaches us: you enter it on Stripe&apos;s payment page.
          </li>
        </ul>
        <p>The Simple / Advanced choice is kept in your browser and is never sent to the server.</p>
      </Section>

      <Section title="Why">
        <ul>
          <li>Running the service you ask for: your account, your tests, your reports (performance of the contract).</li>
          <li>Writing to you when a test of more than 2 minutes ends or fails: you can turn this off in Account (legitimate interest).</li>
          <li>Collecting your payments and keeping the accounts (performance of the contract, legal obligation).</li>
          <li>Protecting the service: limiting sign-in attempts and abuse, applying quotas (legitimate interest).</li>
          <li>Improving it: internal statistics, such as the share of sign-ups who run a first test, computed over all accounts (legitimate interest).</li>
        </ul>
      </Section>

      <Section title="Cookies">
        <p>
          The cookie that keeps you signed in, which the service needs, and, if you choose a language with the FR / EN buttons, a cookie that remembers it. That&apos;s why
          no banner asks for your consent. No advertising cookie and no third-party audience measurement tool. One exception: if you arrive through the link of one of
          our campaigns, your browser keeps the campaign&apos;s name for 30 days (local storage), so we can count the sign-ups it brings; no one else reads it.
        </p>
      </Section>

      <Section title="The iPhone and Android app">
        <p>
          The Backtest Lab app shows this site: it collects the same data as the site. It uses no advertising identifier, location, contacts or photos, and doesn&apos;t
          track you across apps. Apple and Google, who distribute it, apply their own rules to downloads and to the crash reports you choose to share with them.
        </p>
        <p>
          <strong>Notifications</strong>: if you turn them on on your iPhone, we keep the address Apple gives to send a notification to the app on that phone, with your
          language. Apple (the APNs service) receives the text of each notification: a long backtest finishing or a signal from one of your alerts. &ldquo;Turn off on this
          phone&rdquo;, in My account, or deleting your account erases this address.
        </p>
      </Section>

      <Section title="Who else sees it">
        <ul>
          <li>
            <strong>{HOST.name}</strong> hosts the site and the database, on servers in Frankfurt (Germany).
          </li>
          <li>
            <strong>Resend</strong> sends the service&apos;s emails: it receives your address and the content of the message, such as the key results of a finished test.
          </li>
          <li>
            <strong>Stripe</strong> (Stripe Payments Europe, Ireland) collects the payments: it receives your email, your name, your card details and the plan bought,
            sends you the receipts and invoices, and also processes this data for its own obligations (fraud and money-laundering prevention).
          </li>
          <li>
            <strong>Google</strong>, if you sign in with your Google account: Google sends us your email address and name, and knows you sign in to Backtest Lab. Nothing
            else is sent to it.
          </li>
          <li>
            <strong>Anthropic</strong> (the Claude AI) receives the strategy text you ask to translate, and the screenshots you give the journal to fill in a trade or
            analyse a chart, without your email or your name. A screenshot read to fill in a trade isn&apos;t kept; a chart you attach to a trade or a note stays in your
            journal until you delete it. Under its commercial terms, Anthropic
            doesn&apos;t use data received through its API to train its models. Don&apos;t write personal information in your descriptions, and hide your account number
            on a screenshot if you prefer.
          </li>
          <li>
            <strong>Binance</strong>: the price ticker and the Live page connect straight from your browser to Binance&apos;s public price feeds, which then see your IP
            address as with any site you visit.
          </li>
          <li>
            <strong>Twelve Data and Databento</strong> only receive price requests (market, dates) sent by our servers, with no data about you.
          </li>
          <li>
            <strong>People you give a share link to</strong> see the rules and results of that backtest, without your name or email. You can withdraw the link at any time
            from the report; it then leads nowhere.
          </li>
        </ul>
        <p>
          {HOST.name}, Resend, Anthropic and Google are US companies, as is Stripe&apos;s parent company. Any transfers outside the European Union are covered by the safeguards provided for by the GDPR (the European
          Commission&apos;s standard contractual clauses or the EU–US Data Privacy Framework), according to each provider&apos;s commitments.
        </p>
      </Section>

      <Section title="How long">
        <p>
          As long as your account exists. When you ask for its deletion, it is deleted at the end of your subscription, or 30 days after your request at most; until then,
          it stays open and you can cancel the deletion in My account. On that date, your account, your strategies, your backtests, your trading journal and your usage
          history are erased from the database automatically. The host&apos;s backup copies then disappear as they are renewed. Backtest reports are kept up to 200 per account: beyond that, the oldest are deleted, except
          those you named or shared, and those of a favourite strategy.
        </p>
        <p>
          Invoices and the payment data needed for the accounts are kept for 10 years at Stripe, as the law requires (article L123-22 of the French Commercial Code), even
          after the account is deleted. A running subscription stops on the account&apos;s deletion date at the latest, without renewing.
        </p>
      </Section>

      <Section title="Your rights">
        <p>
          You can access your data, correct it, erase it, get a copy of it, object to processing or ask for it to be restricted. Two buttons in{" "}
          <Link href="/compte">My account</Link> do it right away: “Download my data” and “Delete my account”. For anything else, write to {email}. If you believe your
          rights aren&apos;t respected, you can complain to the CNIL, the French data protection authority (<a href="https://www.cnil.fr">cnil.fr</a>).
        </p>
      </Section>

      <Section title="Security">
        <p>
          Encrypted connection (HTTPS), passwords never stored in clear text, data kept apart by account and sign-in attempts limited. In the event of a risky data breach,
          the CNIL and the people concerned will be informed as the law requires.
        </p>
      </Section>
    </LegalPage>
  );
}
