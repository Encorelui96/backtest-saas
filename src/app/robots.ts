import type { MetadataRoute } from "next";
import { IS_PREPROD, SITE_URL } from "@/lib/site";

/** Everyone, AI assistants included, may read the public pages; the app's private pages and API are off limits. */
export default function robots(): MetadataRoute.Robots {
  // The trial copy stays out of search engines: its pages would compete with backtestlab.fr's.
  if (IS_PREPROD) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", ...["", "/en"].flatMap((p) => ["/admin", "/compte", "/connexion", "/strategies/", "/backtests/", "/lots/", "/live", "/journal", "/autoriser-ia"].map((x) => p + x))] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
