import { writable } from "svelte/store";

// Solver scoring settings that sit alongside the per-puzzle "Min word" cutoff.
export interface FillScoringSettings {
  themeBonus: number;
  hardFloor: number;
  penalty: number;
}

const key = "fillScoring";
const defaults: FillScoringSettings = { themeBonus: 100, hardFloor: 20, penalty: 2 };

function load(): FillScoringSettings {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(key) || "{}") };
  } catch {
    return { ...defaults };
  }
}

export const fillScoring = writable<FillScoringSettings>(load());
fillScoring.subscribe(value => localStorage.setItem(key, JSON.stringify(value)));
