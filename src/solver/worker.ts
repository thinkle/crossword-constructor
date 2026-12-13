import { solveForConstraint } from "./constraintSolver";
import { clearWordMatchCache } from "./matcher";
import {getPossibleWords} from './hinter';
import { wordValue } from "./fillScore";

// The active search, stepped in short slices so pause/resume messages
// can be handled between them.
let search: Generator<void, string[] | null, void> | null = null;
let paused = false;
let scheduled = false;
const SLICE_MS = 50;

function schedule() {
  if (scheduled || paused || !search) return;
  scheduled = true;
  setTimeout(step, 0);
}

function step() {
  scheduled = false;
  if (paused || !search) return;
  const until = Date.now() + SLICE_MS;
  while (Date.now() < until) {
    if (search.next().done) {
      search = null;
      postMessage({ status: "complete" });
      return;
    }
  }
  schedule();
}

onmessage = function (event) {
  let { mode, acrosses, downs, letters, dictionary, scores, scoring, filters } = event.data;
  if (mode == "pause") {
    paused = true;
    return;
  }
  if (mode == "resume") {
    paused = false;
    schedule();
    return;
  }
  // Each request can carry a different dictionary, cutoff, or filters.
  clearWordMatchCache();
  if (mode == "solve") {
    let words = [
      ...acrosses.map((w) => w.indices),
      ...downs.map((w) => w.indices),
    ];
    // Fixed answers are constant across solutions and can be off-list.
    const open = words.filter(indices =>
      indices.some(i => !letters[i] || letters[i] === "?"));
    const seen = new Set<string>();
    // Rank letters and total fills by adjusted value, so theme entries pull
    // the search toward them and penalized fill is tried last.
    const values: { [word: string]: number } = Object.create(null);
    for (const word of dictionary) values[word] = wordValue(scores[word], scoring);
    let nodes = 0;
    let nextUpdate = 0;
    paused = false;
    search = solveForConstraint(words, letters, dictionary, values, null, filters, grid => {
      const id = JSON.stringify(grid);
      if (seen.has(id)) return false;
      const used = new Set<string>();
      let score = 0;
      for (const indices of open) {
        const answer = indices.map(i => grid[i]).join("");
        if (used.has(answer)) return false;
        used.add(answer);
        score += values[answer];
      }
      seen.add(id);
      postMessage({ status: "solution", letters: grid, score });
      // Keep searching until the space is exhausted or the user stops.
      return false;
    }, grid => {
      nodes++;
      const now = Date.now();
      if (now < nextUpdate) return;
      nextUpdate = now + 150;
      // Once a solution is available, keep reporting activity without moving the preview.
      postMessage({ status: "progress", nodes, letters: seen.size ? undefined : grid });
    }, scoring.softFloor);
    schedule();
  } else {
    const possible = getPossibleWords(letters, acrosses, downs, dictionary, filters);
    postMessage({ status: "complete", ...possible });
  }
};
