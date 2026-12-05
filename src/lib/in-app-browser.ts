/**
 * The browser built into an app (TikTok, Instagram, Facebook, Messenger) that opens a link from a post or an ad. Google
 * refuses to sign in there (« disallowed_useragent »), so the sign-in page hides its Google button and says how to
 * open the page in the phone's own browser instead (Gabin, 2026-12-05, before the first TikTok ad). E-mail and
 * password work as anywhere else.
 */
export type InAppBrowser = "tiktok" | "instagram" | "facebook";

const APPS: [InAppBrowser, RegExp][] = [
  // TikTok's app reports itself as musical_ly (its old name), trill or BytedanceWebview.
  ["tiktok", /musical_ly|BytedanceWebview|\btrill_\d|TikTok/i],
  ["instagram", /\bInstagram\b/i],
  // Facebook and Messenger: FBAN/FBAV on iPhone, FB_IAB/FB4A on Android.
  ["facebook", /FBAN|FBAV|FB_IAB|FB4A|FBIOS|\bMessenger\b/i],
];

/** The app whose built-in browser this is, or null for an ordinary browser. */
export function inAppBrowserOf(userAgent: string): InAppBrowser | null {
  for (const [app, sign] of APPS) if (sign.test(userAgent)) return app;
  return null;
}
