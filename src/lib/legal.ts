/**
 * Who publishes Backtest Lab, for the legal notice and the privacy policy.
 * French law (LCEN, art. 6) requires the publisher's identity and contact on the site:
 * fill in the empty fields. An empty field shows "à compléter" on the pages.
 */
export const EDITOR = {
  /** First and last name, or company name. */
  name: "Gabin Le Meur",
  /** e.g. "Entrepreneur individuel (micro-entreprise)" or "SAS au capital de 1 000 €". Empty until the company exists. */
  status: "Entrepreneur individuel (EI)",
  /** SIREN or RCS number, once the business is registered. */
  siren: "SIREN 991 750 530, immatriculé au RCS · SIRET 991 750 530 00016",
  /** Postal address. */
  address: "3 allée des Patissiaux, 35510 Cesson-Sévigné",
  /** Contact address for users and for personal data requests. */
  email: "service-clients@backtestlab.fr",
  /** Person responsible for the content (usually the same as name). */
  director: "Gabin Le Meur",
};

/**
 * The terms of sale settings, read by /conditions (section "Conditions de vente"). Both are needed before
 * selling to consumers: an empty field shows "à compléter" on the page.
 */
export const SALES = {
  /**
   * The VAT line. The business is under the VAT franchise (franchise en base, CGI art. 293 B, said by its accountant on
   * 2 December 2026): no VAT is charged, and this line must be on the terms of sale and on every invoice. Under VAT, it
   * would read "Prix TTC, TVA française de 20 % incluse" and the Stripe prices would need a tax rate.
   */
  vat: "TVA non applicable, article 293 B du CGI",
  /** The same line on the English pages. */
  vatEn: "VAT not applicable, article 293 B of the French tax code (CGI)",
  /**
   * The consumer mediator every seller to consumers must name (Code de la consommation, art. L612-1 and L616-1):
   * CM2C, listed by the CECMC under « Vente en ligne, vente à distance », joined on 2 December 2026 for 3 years.
   */
  mediator: {
    name: "CM2C, Centre de Médiation de la Consommation des Conciliateurs de justice, 49 rue de Ponthieu, 75008 Paris",
    site: "https://www.cm2c.net",
  },
};

export const HOST = {
  name: "Render Inc.",
  // Check the full postal address and phone number in your Render contract or invoices.
  address: "San Francisco, Californie, États-Unis",
  site: "https://render.com",
  /** Where the servers and the database run (render.yaml: region frankfurt). */
  dataLocation: "Francfort (Allemagne)",
};

/** Date of the last change to the legal pages. */
export const LEGAL_UPDATED = "2 décembre 2026";
