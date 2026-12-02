/**
 * Our YouTube videos, under the glossary entry they show at work on /apprendre. Keyed by glossary id
 * (src/lib/learn/glossary.ts). The videos are in French: their titles stay as published.
 */
export const LEARN_VIDEOS: Record<string, { title: string; url: string }[]> = {
  rsi: [{ title: "J'ai testé la règle RSI 30/70 sur 4 marchés (5 ans, vrais frais)", url: "https://www.youtube.com/watch?v=3lp7_EqTZBk" }],
  niveaux: [{ title: "Stratégie Tortues sur l'or et le Nasdaq : rentable ?", url: "https://www.youtube.com/shorts/covb7TnhzKo" }],
  fvg: [{ title: "Stratégie ICT (FVG) sur le Nasdaq : rentable ?", url: "https://www.youtube.com/shorts/LFQujFF7XbY" }],
  frais: [
    { title: "Nasdaq 15m : les frais changent-ils la rentabilité ?", url: "https://www.youtube.com/shorts/qT9JVcqk9Go" },
    { title: "Backtest Nasdaq : une seule différence, laquelle ?", url: "https://www.youtube.com/shorts/yxo7hw0N1TQ" },
  ],
  "prop-firm": [
    { title: "Challenge prop firm : une strat rentable suffit ?", url: "https://www.youtube.com/shorts/-F4-blH1AL0" },
    { title: "Prop firm : objectif 10 % ou 8 %, quel écart en jours ?", url: "https://www.youtube.com/shorts/iBnF2YMmxRY" },
  ],
};
