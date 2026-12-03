/**
 * The site's public address, for absolute links: sitemap, robots.txt and link previews.
 * Set SITE_URL when the site moves to its own domain.
 */
export const SITE_URL = (process.env.SITE_URL ?? process.env.RENDER_EXTERNAL_URL ?? "https://backtest-lab-rnt9.onrender.com").replace(/\/$/, "");

export const SITE_NAME = "Backtest Lab";

/** The trial copy of the site (render.preprod.yaml): kept out of search engines, with a banner. */
export const IS_PREPROD = process.env.SITE_ENV === "preprod";

/** The product's accounts: in their own module, without the environment reads above, so client pages can use them. */
export { SOCIAL_LINKS } from "./social";

export const SITE_TAGLINE = "Teste ta stratégie avant d'y mettre un euro";
