import { ALL, bitIndex, WordIndex } from "./bitsets";
import { THEME_SCORE } from "./fillScore";

type Domain = { bits: Uint32Array; support: number[]; solved: number };
type State = { masks: Int32Array; domains: Domain[] };

export function buildIndexes(words: number[][], letters: string[], dictionary: string[],
  filters: RegExp[], wasm = true) {
  const fixed = new Set<string>();
  const buckets = new Map<number, string[]>();
  for (const word of words) {
    const pattern = word.map(i => letters[i] || "?").join("");
    if (pattern.includes("?")) buckets.set(word.length, []);
    else fixed.add(pattern);
  }
  for (const w of dictionary) {
    const bucket = buckets.get(w.length);
    if (bucket && !fixed.has(w) && filters.every(f => w.match(f))) bucket.push(w);
  }
  const indexes = new Map<number, WordIndex>();
  for (const [length, bucket] of buckets) indexes.set(length, new WordIndex(bucket, length, wasm));
  return indexes;
}

function size(bits: number) {
  let n = 0;
  for (; bits; bits &= bits - 1) n++;
  return n;
}

// Return -2 for an empty domain, -1 for multiple words, or the sole word ID.
function singleton(bits: Uint32Array) {
  let id = -2;
  for (let i = 0; i < bits.length; i++) {
    const b = bits[i];
    if (!b) continue;
    if (id >= 0 || (b & (b - 1))) return -1;
    id = 32 * i + bitIndex(b);
  }
  return id;
}

export function* searchRegion(words: number[][], letters: string[], indexes: Map<number, WordIndex>,
  scores: Record<string, number>, cleanValue: number, budget: number,
  progress: (grid: string[]) => void, shard = 0, shards = 1): Generator<string[] | undefined> {
  const touching: number[][] = letters.map(() => []);
  const slots = words.map((cells, slot) => {
    for (const i of cells) touching[i].push(slot);
    return indexes.get(cells.length);
  });
  const initial: State = {
    masks: Int32Array.from(letters, l => !l || l === "?" ? ALL : 1 << (l.charCodeAt(0) - 65)),
    domains: words.map((cells, s) => ({
      bits: slots[s].full, support: cells.map(() => ALL), solved: -1
    }))
  };
  const grid = (state: State) => letters.map((l, i) => {
    const m = state.masks[i];
    return touching[i].length && !(m & (m - 1)) ? String.fromCharCode(65 + bitIndex(m)) : l;
  });

  // Copy only changed domains. A crossing that loses letters requeues its
  // other slot; a forced answer removes that word from all same-length slots.
  function propagate(state: State, affected: number[]) {
    const queue = new Set(affected);
    for (const s of queue) {
      queue.delete(s);
      const old = state.domains[s], cells = words[s], index = slots[s];
      const bits = old.bits.slice();
      for (let p = 0; p < cells.length; p++) {
        const mask = state.masks[cells[p]];
        if (mask !== old.support[p]) index.restrict(bits, p, mask);
      }
      const id = singleton(bits);
      if (id === -2) return false;
      if (id >= 0 && old.solved !== id) {
        for (let j = 0; j < slots.length; j++) {
          if (s === j || slots[j] !== index) continue;
          const other = state.domains[j], bit = 1 << (id & 31);
          if (!(other.bits[id >>> 5] & bit)) continue;
          if (other.solved === id) return false;
          const reduced = other.bits.slice();
          reduced[id >>> 5] &= ~bit;
          state.domains[j] = {...other, bits: reduced};
          queue.add(j);
        }
      }
      const support = id < 0 ? index.support(bits, cells, state.masks)
        : cells.map((_, p) => 1 << (index.words[id].charCodeAt(p) - 65));
      state.domains[s] = {bits, support, solved: id};
      for (let p = 0; p < cells.length; p++) {
        const cell = cells[p];
        if (support[p] === state.masks[cell]) continue;
        state.masks[cell] = support[p];
        for (const j of touching[cell]) if (j !== s) queue.add(j);
      }
    }
    return true;
  }

  function choices(state: State, cell: number) {
    const ranks = Array.from({length: 26}, (_, letter) => ({
      letter, priority: THEME_SCORE, clean: true, sum: 0, count: 0
    }));
    for (const s of touching[cell]) {
      const p = words[s].indexOf(cell), bits = state.domains[s].bits;
      let clean = 0;
      for (let i = 0; i < bits.length; i++) {
        for (let b = bits[i]; b; b &= b - 1) {
          const word = slots[s].words[32 * i + bitIndex(b)];
          const rank = ranks[word.charCodeAt(p) - 65];
          const score = scores[word] || 0;
          rank.priority = Math.max(rank.priority, score);
          if (score >= cleanValue) clean |= 1 << rank.letter;
          rank.sum += score;
          rank.count++;
        }
      }
      for (const r of ranks) if (!(clean & (1 << r.letter))) r.clean = false;
    }
    return ranks.filter(r => r.count).sort((a,b) => b.priority - a.priority
      || Number(b.clean) - Number(a.clean) || b.sum / b.count - a.sum / a.count);
  }

  // Let the highest-ranked path run first, then rotate its live siblings.
  // No restarts: each leaf belongs to exactly one branch.
  let first = true, remaining = 256;
  const deadline = Date.now() + 150;
  function* visit(state: State, affected: number[], width: number, root: boolean): Generator<string[] | undefined> {
    if (first && (--remaining <= 0 || Date.now() >= deadline)) first = false;
    progress(grid(state));
    yield;
    if (!propagate(state, affected)) return;
    let cell = -1, best = 27;
    for (let i = 0; i < touching.length; i++) {
      if (!touching[i].length) continue;
      const n = size(state.masks[i]);
      if (n > 1 && n < best) {
        cell = i;
        best = n;
        if (n === 2) break;
      }
    }
    if (cell === -1) {
      first = false;
      if (!root || !shard) yield grid(state);
      return;
    }
    const options = choices(state, cell).filter((_, i) => !root || i % shards === shard);
    const concurrency = Math.min(width, options.length);
    for (let start = 0; start < options.length; start += concurrency) {
      const branches = options.slice(start, start + concurrency).map(({letter}) => {
        const masks = state.masks.slice();
        masks[cell] = 1 << letter;
        return visit({masks, domains: state.domains.slice()}, touching[cell],
          Math.floor(width / concurrency), false);
      });
      while (branches.length) {
        for (let i = 0; i < branches.length;) {
          const step = branches[i].next();
          if (step.done) branches.splice(i, 1);
          else {
            yield step.value;
            if (!first) i++;
          }
        }
      }
    }
  }
  yield* visit(initial, words.map((_, i) => i), budget, true);
}
