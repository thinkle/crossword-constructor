// Simple constraint solver
import { findMatches } from "./matcher";
import { THEME_SCORE } from "./fillScore";

type WordIndices = number[];
type Word = {
  indices: WordIndices;
  word: string;
  matches?: string[];
};

// A generator that yields at every search node, so callers can run it in
// slices and pause or resume between them.
export function* solveForConstraint(
  words: WordIndices[],
  letters: string[],
  dictionary: string[],
  scores,
  byIndex?: {
    [key: number]: number[][];
  },
  filters: RegExp[] = [],
  // Return true to stop searching, false to backtrack for another fill.
  onSolution: (grid: string[]) => boolean = () => true,
  onProgress?: (grid: string[]) => void,
  // Words valued below this are penalized fill: try letters that need them last.
  cleanValue = -Infinity,
  budget = 1
): Generator<void, string[] | null, void> {
  let complete: Word[] = [];
  let needResolution: Word[] = [];
  if (!byIndex) {
    byIndex = buildMapByIndex(byIndex, words);
  }
  /* Get list of words we need to solve for... */
  for (let wordIndices of words) {
    let word = wordIndices.map((i) => letters[i] || "?").join("");
    if (word.indexOf("?") == -1) {
      complete.push({ indices: wordIndices, word });
    } else {
      let w = { indices: wordIndices, word };
      needResolution.push(w);
    }
  }
  if (needResolution.length == 0) {
    // we are done if we've resolved every word!
    if (onSolution(letters)) return letters;
    yield;
    return null;
  } else {
    onProgress?.(letters);
    yield;
    // Sibling generators share the geometry, never their candidate lists.
    const candidates = new Map<WordIndices, Word>();
    needResolution.forEach((w) => {
      candidates.set(w.indices, w);
      w.matches = findMatches(
        w.word,
        dictionary,
        complete.map((w) => w.word), filters
      );
    }); // got all possible matches...
    let possibleLettersBySquares: {
      [key: number]: Set<string> | null;
    } = {};
    let mostConstrained = undefined;
    let forcedToFill = false;
    for (let sq in byIndex) {
      let square = Number(sq);
      if (letters[square] == "?" || !letters[square]) {
        // squares we actually need to solve...
        let possibleLetters: Set<string> | null = null;
        let wordIndicesSet: WordIndices[] = byIndex[square];
        for (let wi of wordIndicesSet) {
          let positionOfLetter = wi.indexOf(square);
          let wordLetterMatches = candidates.get(wi).matches.map(
            (s) => s[positionOfLetter]
          );
          if (!possibleLetters) {
            possibleLetters = new Set(wordLetterMatches);
          } else {
            possibleLetters = new Set(
              [...possibleLetters].filter(
                (a) => wordLetterMatches.indexOf(a) > -1
              )
            );
          }
        }
        possibleLettersBySquares[square] = possibleLetters;
        if (possibleLetters.size == 1) {
          let ltr = possibleLetters.values().next().value;
          forcedToFill = true;
          letters[square] = ltr;
          // Now check -- did we just create a word...
          let completedWords: Word[] = [];
          for (let wordIndices of byIndex[square]) {
            let word = wordIndices
              .map((i: number) => letters[i] || "?")
              .join("");
            if (word.indexOf("?") == -1) {
              // we completed a word... is it real?              
              completedWords.push({ word, indices: wordIndices });
            }
          }
          for (let word of completedWords) {
            if (dictionary.indexOf(word.word) == -1 || filters.some(f => !word.word.match(f))) {
              return null;
            } else {
              let dup = complete.find((w) => w.word == word.word);
              if (dup) {                
                return null;
              } else {
                complete.push(word);
              }
            }
          }
          // If there is only one choice, solve right away -- recurse!
        } else if (possibleLetters.size == 0) {
          // fail fast!
          return null; // failure
        } else if (
          mostConstrained === undefined ||
          possibleLetters.size < possibleLettersBySquares[mostConstrained].size
        ) {
          mostConstrained = square;
        }
      }
    }
    // Suspended branches only need the letter choices, not match lists.
    candidates.clear();
    needResolution.length = 0;
    if (forcedToFill) {
      // recurse now with autofilled stuff...
      return yield* solveForConstraint(words, letters, dictionary, scores, byIndex, filters, onSolution, onProgress, cleanValue, budget);
    }
    // if we made it here, we have no squares w/ only one possibility and no impossible squares, so let's
    // try some things...
    let possibleLetters = [
      ...possibleLettersBySquares[mostConstrained].values(),
    ];
    // A theme candidate should not disappear into the mean of its crossings.
    const ranks = new Map(possibleLetters.map(l => [l, scoreLetter(l)]));
    possibleLetters.sort((a, b) => {
      const left = ranks.get(a);
      const right = ranks.get(b);
      return right.priority - left.priority
        || Number(right.clean) - Number(left.clean)
        || right.average - left.average;
    });
    function scoreLetter(l) {
      let words = byIndex[mostConstrained].map((indices) =>
        findMatches(
          indices
            .map((i) => (i == mostConstrained && l) || letters[i])
            .join(""),
          dictionary,
          complete.map((c) => c.word), filters
        )
      );
      let allWords = [];
      // Clean if every crossing can still be filled without penalized words.
      let clean = true;
      for (let wordSet of words) {
        allWords = [...wordSet, ...allWords];
        if (!wordSet.some(word => (scores[word] || 0) >= cleanValue)) clean = false;
      }
      // Only theme entries raise priority; everything else is ranked by average value.
      let priority = THEME_SCORE;
      let tot = 0;
      for (let word of allWords) {
        const score = scores[word] || 0;
        priority = Math.max(priority, score);
        tot += score;
      }
      return { priority, clean, average: tot / allWords.length };
    }

    // Split the concurrency budget across disjoint letter choices. Below
    // the budget boundary use ordinary DFS, without keeping siblings alive.
    const width = possibleLetters.length <= budget ? possibleLetters.length : 1;
    const childBudget = width === 1 ? 1 : Math.floor(budget / width);
    for (let start = 0; start < possibleLetters.length; start += width) {
      const branches = possibleLetters.slice(start, start + width).map(letter => {
        const child = letters.slice();
        child[mostConstrained] = letter;
        return solveForConstraint(words, child, dictionary, scores, byIndex,
          filters, onSolution, onProgress, cleanValue, childBudget);
      });
      while (branches.length) {
        for (let i = 0; i < branches.length;) {
          const step = branches[i].next();
          if (!step.done) {
            yield;
            i++;
          } else if (step.value) return step.value;
          else branches.splice(i, 1);
        }
      }
    }
    return null;
  }
}

function buildMapByIndex(
  byIndex: {},
  words: WordIndices[]
): {
  [key: number]: number[][];
} {
  byIndex = {};
  for (let indices of words) {
    for (let index of indices) {
      if (!byIndex[index]) {
        byIndex[index] = [];
      }
      byIndex[index].push(indices);
    }
  }
  return byIndex;
}
