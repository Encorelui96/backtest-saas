/**
 * Our long YouTube videos (not the Shorts), in a box under the glossary entry they test, on /apprendre, for everyone.
 * Keyed by glossary id (src/lib/learn/glossary.ts). A video still to come is `{}`: its box says « Vidéo bientôt »
 * until its title and url are filled in. The videos are in French: their titles stay as published.
 *
 * Each video's thumbnail is a file of the site, public/videos/<YouTube id>.jpg (640 × 360), copied once from YouTube:
 * the site loads no image from elsewhere (img-src 'self'), and the visitor's address never reaches Google.
 */
export interface LearnVideo {
  title?: string;
  url?: string;
}

export const LEARN_VIDEOS: Record<string, LearnVideo[]> = {
  rsi: [{ title: "J'ai testé la règle RSI 30/70 sur 4 marchés (5 ans, vrais frais)", url: "https://www.youtube.com/watch?v=3lp7_EqTZBk" }],
  // Still to come, from the strategies already tested (cerveau, « Autres stratégies testées » and the « Je teste ta strat » series).
  niveaux: [{}], // Tortues 20/10
  squeeze: [{}], // cassure après compression
  keltner: [{}], // NQ 15 min, cassure Keltner
  "plage-horaire": [{}], // range de la nuit, Nasdaq
  ichimoku: [{}], // Tenkan / Kijun sur le bitcoin
  "bougie-interieure": [{}], // inside day
  fvg: [{}], // ICT, retour dans le FVG
};

/** The 11-character YouTube id of a watch link. */
export const youtubeId = (url: string): string => new URL(url).searchParams.get("v") ?? "";

/** Where the site keeps the video's thumbnail. */
export const thumbnailOf = (url: string): string => `/videos/${youtubeId(url)}.jpg`;
