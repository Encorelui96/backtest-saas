/**
 * Our long YouTube videos (not the Shorts), in a box under the glossary entry they test, on /apprendre, for everyone.
 * Keyed by glossary id (src/lib/learn/glossary.ts). A video still to come is `{}`: its box says « Vidéo bientôt »
 * until its title and url are filled in. The videos are in French: their titles stay as published.
 */
export interface LearnVideo {
  title?: string;
  url?: string;
}

export const LEARN_VIDEOS: Record<string, LearnVideo[]> = {
  rsi: [{ title: "J'ai testé la règle RSI 30/70 sur 4 marchés (5 ans, vrais frais)", url: "https://www.youtube.com/watch?v=3lp7_EqTZBk" }],
};
