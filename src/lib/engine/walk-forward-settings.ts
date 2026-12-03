/** What a walk-forward asks for, apart from the engine so the page can offer the choices without loading it. */

export const WF_OBJECTIVES = ["return", "profitFactor", "expectancy"] as const;
export type WfObjective = (typeof WF_OBJECTIVES)[number];

export const WF_MAX_KNOBS = 2;
export const WF_FOLDS = { min: 3, max: 8, default: 5 } as const;

export interface WfSettings {
  /** Indexes in strategyKnobs(strategy), which the report's "neighbouring settings" list in the same order. */
  knobs: number[];
  folds: number;
  objective: WfObjective;
}
