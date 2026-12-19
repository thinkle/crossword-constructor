import { wordValue } from "./fillScore";
import type { FillScoring } from "./fillScore";

export type Region = { cells: number[]; slots: number[]; linked: boolean; variants: string[]; witnesses: Map<string, string> };
type Scores = Record<string, number>;
type Choice = { key: string; score: number; words: string[] };

// Start with contiguous empty cells. Three parallel answers bridging the
// same two patches form a stack. Count bridges before merging so unrelated
// single crossings don't snowball into one region. Search constraints stay intact.
export function patches(words: number[][], board: string[]): Region[] {
  const edges = board.map(() => new Set<number>());
  for (const word of words) {
    for (let p = 1; p < word.length; p++) {
      const a = word[p-1], b = word[p];
      if (board[a] === "?" && board[b] === "?") {
        edges[a].add(b);
        edges[b].add(a);
      }
    }
  }
  const owner = new Map<number, number>();
  board.forEach((letter, start) => {
    if (letter !== "?" || owner.has(start)) return;
    const cells = new Set([start]);
    for (const i of cells) {
      owner.set(i, start);
      for (const j of edges[i]) cells.add(j);
    }
  });

  const bridges = new Map<string, Set<number>>();
  words.forEach((word, slot) => {
    let previous: number | undefined;
    for (const cell of word) {
      const patch = owner.get(cell);
      if (patch === undefined) continue;
      if (previous !== undefined && patch !== previous) {
        const a = Math.min(previous, patch), b = Math.max(previous, patch);
        const key = [a, b, word[1] - word[0]].join("/");
        if (!bridges.has(key)) bridges.set(key, new Set());
        const shared = bridges.get(key);
        shared.add(slot);
        if (shared.size === 3) {
          edges[a].add(b);
          edges[b].add(a);
        }
      }
      previous = patch;
    }
  });

  const result: Region[] = [];
  for (const start of new Set(owner.values())) {
    if (!owner.has(start)) continue;
    const cells = new Set([start]);
    for (const i of cells) {
      owner.delete(i);
      for (const j of edges[i]) cells.add(j);
    }
    const slots: number[] = [];
    let linked = false;
    words.forEach((indices, s) => {
      if (!indices.some(i => cells.has(i))) return;
      slots.push(s);
      if (indices.some(i => board[i] === "?" && !cells.has(i))) linked = true;
    });
    if (slots.length) result.push({ cells: [...cells], slots, linked, variants: [], witnesses: new Map() });
  }
  return result;
}

export function read(grid: string[], cells: number[]) {
  let key = "";
  for (const i of cells) key += grid[i];
  return key;
}

export function replace(grid: string[], cells: number[], key: string) {
  const next = grid.slice();
  cells.forEach((cell, i) => next[cell] = key[i]);
  return next;
}

// Keep local alternatives even when other regions crowd them out of the global top 100.
export function collectRegions(words: number[][], board: string[], values: Scores) {
  const regions = patches(words, board);
  const lists = regions.map(() => new Map<string, number>());
  let changed = false;
  return {
    add(grid: string[], answers: string[]) {
      if (regions.length < 2) return;
      regions.forEach((region, i) => {
        const list = lists[i];
        const key = read(grid, region.cells);
        if (!region.linked && list.has(key)) return;
        let score = 0;
        for (const s of region.slots) score += values[answers[s]];
        if (list.has(key) && list.get(key) >= score) return;
        const last = region.variants[49];
        if (last && score <= list.get(last)) return;
        list.set(key, score);
        if (region.linked) region.witnesses.set(key, grid.join(""));
        region.variants = [...list.keys()].sort((a,b) => list.get(b) - list.get(a));
        if (list.size > 50) {
          const removed = region.variants.pop();
          list.delete(removed);
          region.witnesses.delete(removed);
        }
        changed = true;
      });
    },
    report() {
      if (!changed) return;
      changed = false;
      return regions;
    }
  };
}

// Favor a strong anchor, then the least repeated answer among fills sharing it.
export function named(choices: Choice[], scores: Scores) {
  const counts = new Map<string, number>();
  const ranked = choices.map(choice => {
    const words = choice.words.slice().sort((a,b) => scores[b] - scores[a] || b.length - a.length);
    for (const word of words.slice(1)) {
      const pair = words[0] + "/" + word;
      counts.set(pair, (counts.get(pair) || 0) + 1);
    }
    return words;
  });
  const seen = new Map<string, number>();
  return choices.map((choice, i) => {
    const [first, ...others] = ranked[i];
    const frequency = (w: string) => counts.get(first + "/" + w);
    const second = others.sort((a,b) => frequency(a) - frequency(b))[0];
    const label = [first, second].filter(Boolean).join(" / ") + " (" + choice.score + " pts)";
    const n = (seen.get(label) || 0) + 1;
    seen.set(label, n);
    return {key: choice.key, label: label + (n > 1 ? " #" + n : "")};
  });
}

export function compatible(region: Region, grid: string[], words: number[][],
  stats: Map<string, unknown>[], scores: Scores, scoring: FillScoring, linked: Region[] = []) {
  const current = read(grid, region.cells);
  const base = words.map(cells => read(grid, cells));
  const choices: Choice[] = [];
  const swaps = new Map<string, {grid: string[]; extra: number[]}>();
  for (const key of new Set([current, ...region.variants])) {
    const next = replace(grid, region.cells, key);
    const witness = region.witnesses.get(key);
    const touched = new Set(region.slots);
    const extra = new Set<number>();
    const added = new Set([region]);
    // Repair unsupported crossings with patches from the same complete
    // fill. Recheck all touched slots after each expansion. Never cross
    // into an independent component or silently allow duplicate words.
    let valid = true;
    while (true) {
      const invalid = [...touched].find(s => !stats[s]?.has(read(next, words[s])));
      if (invalid === undefined) break;
      const i = linked.findIndex(r => !added.has(r) && r.slots.includes(invalid));
      if (!witness || i < 0) { valid = false; break; }
      const other = linked[i];
      added.add(other);
      for (const cell of other.cells) {
        if (next[cell] !== witness[cell]) extra.add(i + 1);
        next[cell] = witness[cell];
      }
      for (const s of other.slots) touched.add(s);
    }
    if (!valid) continue;
    const used = new Set(base.filter((_,i) => !touched.has(i)));
    for (const s of touched) {
      const answer = read(next, words[s]);
      if (used.has(answer)) { valid = false; break; }
      used.add(answer);
    }
    if (!valid) continue;
    const answers = region.slots.map(i => read(next, words[i]));
    const score = answers.reduce((sum,w) => sum + wordValue(scores[w], scoring), 0);
    choices.push({key, score, words: answers});
    swaps.set(key, {grid: next, extra: [...extra]});
  }
  choices.sort((a,b) => b.score - a.score);
  const options = named(choices, scores).map(option => {
    const {extra} = swaps.get(option.key);
    if (extra.length) option.label += " + " + extra.map(n => "R" + n).join(", ");
    return option;
  });
  return {current, options, swaps};
}
