import { solveForConstraint } from "./constraintSolver";
import { clearWordMatchCache } from "./matcher";
import {getPossibleWords} from './hinter';
onmessage = function (event) {
  // Each request can carry a different dictionary, cutoff, or filters.
  clearWordMatchCache();
  let { mode, acrosses, downs, letters, dictionary, scores, filters } = event.data;
  if (mode == "solve") {
    let words = [
      ...acrosses.map((w) => w.indices),
      ...downs.map((w) => w.indices),
    ];
    // Fixed answers are constant across solutions and can be off-list.
    const open = words.filter(indices =>
      indices.some(i => !letters[i] || letters[i] === "?"));
    const seen = new Set<string>();
    const limit = 100;
    solveForConstraint(words, letters, dictionary, scores, null, filters, grid => {
      const id = JSON.stringify(grid);
      if (seen.has(id)) return false;
      const used = new Set<string>();
      let score = 0;
      for (const indices of open) {
        const answer = indices.map(i => grid[i]).join("");
        if (used.has(answer)) return false;
        used.add(answer);
        score += scores[answer];
      }
      seen.add(id);
      postMessage({ status: "solution", letters: grid, score });
      return seen.size >= limit;
    });
    postMessage({ status: "complete", limited: seen.size >= limit });
  } else {
    const possible = getPossibleWords(letters, acrosses, downs, dictionary, filters);
    postMessage({ status: "complete", ...possible });
  }
};
