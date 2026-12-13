import { writable, get } from "svelte/store";
import type { Writable } from "svelte/store";
import { defaultImportScore, customListName, applyCustomWordList, normalizeWord, parseWordList } from "./wordlist";
import type { ScoredWord } from "./wordlist";

export const scoredList: Writable<ScoredWord[]> = writable([]);
export const nextWord: Writable<ScoredWord> = writable(["", defaultImportScore]);

export function loadList() {
  scoredList.set(parseWordList(localStorage.getItem(customListName) || ""));
  nextWord.set(["", defaultImportScore]);
  activate();
}

export function addWords(entries: ScoredWord[]) {
  scoredList.update(current => {
    const merged = new Map<string, number>();
    for (const [rawWord, score] of [...current, ...entries]) {
      const word = normalizeWord(rawWord);
      if (word && Number.isFinite(score)) merged.set(word, score);
    }
    return Array.from(merged);
  });
  activate();
}

export function addWord(word: string, score: number) {
  if (!normalizeWord(word) || !Number.isFinite(score)) return;
  addWords([[word, score]]);
  saveList();
}

export function addNextWord() {
  const [word, score] = get(nextWord);
  if (!normalizeWord(word) || !Number.isFinite(score)) return;
  addWords([[word, score]]);
  nextWord.set(["", defaultImportScore]);
}

export function getListAsString() {
  return get(scoredList).map(entry => entry.join(";")).join("\n");
}

export function saveList() {
  activate();
  localStorage.setItem(customListName, getListAsString());
}

export function activate() {
  // Normalize manual edits too, and collapse duplicate entries (last wins).
  const entries = parseWordList(getListAsString());
  scoredList.set(entries);
  applyCustomWordList(entries);
}

loadList();
