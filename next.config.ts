import type { NextConfig } from "next";
import { API_CSP } from "./src/lib/csp";

/**
 * Headers of every answer. The pages' Content Security Policy, with its nonce, is set per request by
 * src/proxy.ts (see src/lib/csp.ts); the API's stricter one is added below.
 */
const SECURITY_HEADERS = [
  // Browsers ignore it over plain HTTP, so local development is unaffected.
  // Sub-domains included: every address of the site (www redirects here) is served over HTTPS.
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // The trial copy (render.preprod.yaml): no page of it in search results.
  ...(process.env.SITE_ENV === "preprod" ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] : []),
];

/*
 * No Cache Components (cacheComponents, partialPrefetching): their pages are built in advance, and a
 * page built in advance can't carry the nonce of the request. Every page is rendered on request
 * instead (the root layout reads the nonce).
 */
const nextConfig: NextConfig = {
  // Don't advertise the framework in every response.
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: "/api/:path*", headers: [{ key: "Content-Security-Policy", value: API_CSP }] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
