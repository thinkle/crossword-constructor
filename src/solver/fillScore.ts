// How a fill is scored. Kept free of Svelte so the solver worker can use it.

// Nothing in the bundled list scores above this, so higher scores mark theme entries.
export const THEME_SCORE = 50;

export interface FillScoring {
  // Bonus added for every theme entry (score above THEME_SCORE).
  themeBonus: number;
  // Words scoring below this are allowed but penalized ("Min word" in the UI).
  softFloor: number;
  // Words scoring below this are never used.
  hardFloor: number;
  // Points subtracted per point a word falls below the soft floor.
  penalty: number;
}

export function wordValue(score: number, scoring: FillScoring): number {
  let value = score;
  if (score > THEME_SCORE) value += scoring.themeBonus;
  if (score < scoring.softFloor) value -= scoring.penalty * (scoring.softFloor - score);
  return value;
}
