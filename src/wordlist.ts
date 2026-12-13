import scoredFile from "./crossword_wordlist.txt";

export const defaultImportScore = 60;
export const customListName = "customListName";
export type ScoredWord = [string, number];
export const scores: { [word: string]: number } = Object.create(null);
export const words: string[] = [];

export function normalizeWord(word: string): string {
  return word.toUpperCase().replace(/[^A-Z]/g, "");
}

export function parseWordList(text: string, defaultScore?: number): ScoredWord[] {
  const entries = new Map<string, number>();
  for (const line of text.split(/\r?\n/)) {
    const [rawWord, rawScore] = line.split(";");
    const word = normalizeWord(rawWord);
    const score = rawScore === undefined
      ? defaultScore
      : rawScore.trim() === "" ? undefined : Number(rawScore);
    if (word && typeof score === "number" && Number.isFinite(score)) {
      entries.set(word, score);
    }
  }
  return Array.from(entries);
}

const baseList = parseWordList(scoredFile);

export function importWordList(lines: string | string[]) {
  const entries = parseWordList(typeof lines === "string" ? lines : lines.join("\n"));
  for (const [word, score] of entries) {
    if (!Object.prototype.hasOwnProperty.call(scores, word)) {
      words.push(word);
    }
    scores[word] = score;
  }
}

// Keep the exported array and object identities stable for existing consumers.
export function applyCustomWordList(entries: ScoredWord[]) {
  words.length = 0;
  for (const word of Object.keys(scores)) delete scores[word];
  for (const [word, score] of baseList) {
    words.push(word);
    scores[word] = score;
  }
  importWordList(entries.map(entry => entry.join(";")));
}

applyCustomWordList(parseWordList(localStorage.getItem(customListName) || ""));
