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

let report: (finished: boolean) => void;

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
      report(true);
      return;
    }
  }
  report(false);
  schedule();
}

onmessage = function (event) {
  let { mode, acrosses, downs, letters, dictionary, scores, scoring, filters } = event.data;
  if (mode == "pause") {
    paused = true;
    if (search) report(false);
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
    // Each branch fixes a different letter in the same square, so
    // separate leaves cannot produce the same grid.
    const limit = 100;
    const best: { id: number; letters: string[]; score: number }[] = [];
    let count = 0;
    let changed = false;
    let preview: string[] | undefined;
    // Rank letters and total fills by adjusted value, so theme entries pull
    // the search toward them and penalized fill is tried last.
    const values: { [word: string]: number } = Object.create(null);
    for (const word of dictionary) values[word] = wordValue(scores[word], scoring);
    let nodes = 0;
    let nextUpdate = 0;
    report = finished => {
      const now = Date.now();
      if (!finished && !paused && now < nextUpdate) return;
      nextUpdate = now + 200;
      postMessage({
        status: finished ? "complete" : "progress", nodes, count,
        letters: count ? undefined : preview,
        fills: changed ? best : undefined
      });
      changed = false;
    };
    paused = false;
    search = solveForConstraint(words, letters, dictionary, values, null, filters, grid => {
      const used = new Set<string>();
      let score = 0;
      for (const indices of open) {
        const answer = indices.map(i => grid[i]).join("");
        if (used.has(answer)) return false;
        used.add(answer);
        score += values[answer];
      }
      count++;
      if (best.length < limit || score > best[limit - 1].score) {
        // Keep the earliest fills when scores tie.
        let position = best.length;
        while (position && best[position - 1].score < score) position--;
        best.splice(position, 0, { id: count, score, letters: grid });
        if (best.length > limit) best.pop();
        changed = true;
      }
      return false;
    }, grid => {
      nodes++;
      if (!count) preview = grid;
    }, scoring.softFloor);
    schedule();
  } else {
    const possible = getPossibleWords(letters, acrosses, downs, dictionary, filters);
    postMessage({ status: "complete", ...possible });
  }
};
