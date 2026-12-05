/**
 * Our long YouTube videos (not the Shorts), in a box under the glossary entry they test, on /apprendre, for everyone.
 * Keyed by glossary id (src/lib/learn/glossary.ts). Every indicator without its video yet shows a « Vidéo bientôt »
 * box (videosOf). The videos are in French: their titles stay as published.
 *
 * Each video's thumbnail is a file of the site, public/videos/<YouTube id>.jpg (640 × 360), copied once from YouTube:
 * the site loads no image from elsewhere (img-src 'self'), and the visitor's address never reaches Google.
 */
export interface LearnVideo {
  title?: string;
  url?: string;
}

export const LEARN_VIDEOS: Record<string, LearnVideo[]> = {
  bollinger: [{ title: "Bandes de Bollinger : rentables sur 5 ans ? (4 marchés, vrais frais)", url: "https://www.youtube.com/watch?v=cBoSuR8FEGo" }],
  macd: [{ title: "MACD : le croisement 12/26/9 est-il rentable sur 5 ans ? (4 marchés)", url: "https://www.youtube.com/watch?v=b6JwwdUa94c" }],
  rsi: [{ title: "J'ai testé la règle RSI 30/70 sur 4 marchés (5 ans, vrais frais)", url: "https://www.youtube.com/watch?v=3lp7_EqTZBk" }],
};

/** Entries of « Règles et indicateurs » that are the rule builder's mechanics, not an indicator: no video planned. */
export const NOT_INDICATORS = ["signal", "et-ou", "croise", "periode", "source", "ut-superieure", "decalage", "valeur"];

/**
 * The video boxes under a glossary entry: its own videos, or else one « Vidéo bientôt » box under every indicator,
 * so the page also lists the videos still to make (one per indicator, the list is kept in the cerveau).
 */
export function videosOf(entry: { id: string; category: string }): LearnVideo[] {
  return LEARN_VIDEOS[entry.id] ?? (entry.category === "regles" && !NOT_INDICATORS.includes(entry.id) ? [{}] : []);
}

/** The 11-character YouTube id of a watch link. */
export const youtubeId = (url: string): string => new URL(url).searchParams.get("v") ?? "";

/** Where the site keeps the video's thumbnail. */
export const thumbnailOf = (url: string): string => `/videos/${youtubeId(url)}.jpg`;
