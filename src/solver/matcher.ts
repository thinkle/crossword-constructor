const MAX_PATTERNS = 4096;
let patternCount = 0;
let cache = {};
let indexed: string[] | undefined;
const byLength = new Map<number, string[]>();

/* Needed if we want to change dictionaries... */
export function clearWordMatchCache() {
  indexed = undefined;
  byLength.clear();
  cache = {};
  patternCount = 0;
}

export function findMatches(
  word: string,
  dictionary: string[],
  excludes: string[] = [],
  filters: RegExp[] = []
) {
  if (dictionary !== indexed) {
    clearWordMatchCache();
    for (const entry of dictionary) {
      if (!byLength.has(entry.length)) byLength.set(entry.length, []);
      byLength.get(entry.length).push(entry);
    }
    indexed = dictionary;
  }
  if (!cache[word]) {
    if (patternCount >= MAX_PATTERNS) {
      cache = {};
      patternCount = 0;
    }
    patternCount++;
    cache[word] = (byLength.get(word.length) || []).filter(isMatch);
  }
  return cache[word].filter((w: string) =>
    !excludes.includes(w) && filters.every(f => w.match(f)));

  function isMatch(dword) {
    for (let i = 0; i < word.length; i++) {
      const letter = word[i];
      if (letter && letter !== "?" && letter !== dword[i]) return false;
    }
    return true;
  }
}
