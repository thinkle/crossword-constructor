import { collectRegions } from "./regionPicker";
import { serveRegion, waiting, solveRegions } from "./regions";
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
  let idle = 0;
  while (Date.now() < until) {
    if (search.next().done) {
      search = null;
      report(true);
      return;
    }
    if (waiting && ++idle >= 32) break;
  }
  report(false);
  schedule();
}

onmessage = function (event) {
  let { mode, acrosses, downs, letters, dictionary, scores, scoring, filters } = event.data;
  if (mode === "region") return serveRegion(event.data);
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
    const open = words.map(indices =>
      indices.some(i => !letters[i] || letters[i] === "?"));
    // Each branch fixes a different letter in the same square, so
    // separate leaves cannot produce the same grid.
    const limit = 100;
    const best: { id: number; letters: string[]; score: number }[] = [];
    // Slot order matches the puzzle stores (Across, then Down).
    // Only send counts added since the last report.
    const changes = words.map(() => new Map<string, { count: number; best: number }>());
    let consensus: string[];
    let count = 0;
    let changed = false;
    let preview: string[] | undefined;
    // Rank letters and total fills by adjusted value, so theme entries pull
    // the search toward them and penalized fill is tried last.
    const values: { [word: string]: number } = Object.create(null);
    const {weights} = event.data;
    dictionary.forEach((word, i) => values[word] = wordValue(weights ? weights[i] : scores[word], scoring));
    const picker = collectRegions(words, letters, values);
    let nodes = 0;
    let nextUpdate = 0;
    report = finished => {
      const now = Date.now();
      if (!finished && !paused && now < nextUpdate) return;
      nextUpdate = now + 200;
      postMessage({
        status: finished ? "complete" : "progress", nodes, count, changes, consensus,
        letters: count ? undefined : preview,
        regions: picker.report(),
        fills: changed ? best : undefined
      });
      for (const slot of changes) slot.clear();
      changed = false;
    };
    paused = false;
    search = solveRegions(words, letters, dictionary, values, filters, grid => {
      const used = new Set<string>();
      let score = 0;
      const answers: string[] = [];
      for (const [i, indices] of words.entries()) {
        const answer = indices.map(i => grid[i]).join("");
        answers.push(answer);
        if (!open[i]) continue;
        if (used.has(answer)) return false;
        used.add(answer);
        score += values[answer];
      }
      picker.add(grid, answers);
      count++;
      if (!consensus) consensus = grid.slice();
      else for (let i = 0; i < grid.length; i++) {
        if (consensus[i] !== grid[i]) consensus[i] = "";
      }
      answers.forEach((answer, i) => {
        const slot = changes[i];
        const stat = slot.get(answer);
        if (stat) {
          stat.count++;
          stat.best = Math.max(stat.best, score);
        } else slot.set(answer, {count: 1, best: score});
      });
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
    }, scoring.softFloor, event.data.wasm, event.data.parallel, n => nodes += n);
    schedule();
  } else {
    const possible = getPossibleWords(letters, acrosses, downs, dictionary, filters);
    postMessage({ status: "complete", ...possible });
  }
};
