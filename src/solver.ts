// Let's think about how to do some solving...
// Start w/ something simple...
//
// 1. Get letters for each square (we already do this).
// 2. Add letters to squares w/ one letter.
// 3. Sort word list by fewest words, try words in order, until we get a solution...
// Remember state to plug back in old state...
import { get } from "svelte/store";

import type { PuzzleContext } from "./puzzleStore";
import {filters} from './filters';
import {words,scores} from './wordlist'
import { fillScoring } from './fillScoring';
export function getPossible(possible: {
  across: Set<string>;
  down: Set<string>;
}) {
  let r = [];
  if (!possible || !possible.across) {
    return [];
  }
  possible.across.forEach((l) => {
    if (possible.down.has(l)) {
      r.push(l);
    }
  });
  return r;
}


export function solvePuzzle(ps: PuzzleContext, receive: (data: any) => void) {
  const worker = new Worker("/build/worker.js");
  const softFloor = get(ps.scoreCutoff);
  const { themeBonus, hardFloor, penalty } = get(fillScoring);
  // Words between the hard and soft floors are allowed, at a cost.
  const cutoff = Math.min(hardFloor, softFloor);
  worker.onmessage = event => receive(event.data);
  worker.onerror = () => receive({ status: "error" });
  const acrosses = get(ps.acrosses), downs = get(ps.downs);
  const lengths = new Set([...acrosses, ...downs].map(w => w.indices.length));
  const dictionary = words.filter(w => lengths.has(w.length) && scores[w] >= cutoff);
  const weights = Float64Array.from(dictionary, w => scores[w]);
  worker.postMessage({
    mode: "solve",
    acrosses, downs,
    letters: get(ps.letters),
    dictionary, weights,
    parallel: navigator.hardwareConcurrency >= 2,
    scoring: { themeBonus, softFloor, hardFloor: cutoff, penalty },
    filters: get(filters),
  }, [weights.buffer]);
  return {
    pause: () => worker.postMessage({ mode: "pause" }),
    resume: () => worker.postMessage({ mode: "resume" }),
    cancel: () => {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
    },
  };
}

function fillWhereOneOption(ps: PuzzleContext) {
  let $letters = get(ps.letters);
  let $possibleLetters = get(ps.possibleLetters);
  let changes = 0;
  for (let i = 0; i < $letters.length; i++) {
    if ($letters[i] == "?") {
      let lettersForSquare = getPossible($possibleLetters[i]);      
      if (lettersForSquare.length == 0) {        
        return -1;
      } else if (lettersForSquare.length == 1) {
        $letters[i] = lettersForSquare[0];
        changes += 1;
      } else {
        console.log("Still have", lettersForSquare.length, "for square", i);
      }
    }
  }
  ps.letters.set($letters);
  return changes;
}
