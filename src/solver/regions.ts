import { buildIndexes, searchRegion } from "./constraintSolver";

// Already filled crossings impose no dependency between open words.
function partition(words: number[][], letters: string[]) {
  const fixed: number[][] = [];
  const regions: number[][][] = [];
  const owner = new Map<number, number[][]>();
  for (const word of words) {
    const cells = word.filter(i => !letters[i] || letters[i] === "?");
    if (!cells.length) {
      fixed.push(word);
      continue;
    }
    const neighbors = new Set(cells.map(i => owner.get(i)).filter(Boolean));
    const region = [word];
    for (const other of neighbors) {
      regions.splice(regions.indexOf(other), 1);
      region.push(...other);
    }
    regions.push(region);
    for (const slot of region) for (const i of slot) {
      if (!letters[i] || letters[i] === "?") owner.set(i, region);
    }
  }
  return {fixed, regions};
}

type Grid = string[];
// An empty step lets the worker check its time slice even on failed branches.
type Stream = () => Generator<Grid | undefined, void, void>;

// Grow a rectangle of pairs one row or column at a time. Each new fill
// pairs only with previously seen fills on the opposite side. After a
// block fills up, stream the rest of the right side and replay it for
// the next left block. Memory stays bounded even for huge products.
function* pairs(left: Stream, right: Stream): Generator<Grid | undefined, void, void> {
  const block = 256;
  const a = left();
  let done = false;
  while (!done) {
    const b = right();
    const rows: Grid[] = [], columns: Grid[] = [];
    let ended = false;
    while ((!done && rows.length < block) || !ended) {
      for (const isRow of [true, false]) {
        const growingRows = !done && rows.length < block;
        if (isRow && !growingRows) continue;
        if (!isRow && (ended || (growingRows && columns.length >= block))) continue;
        const step = (isRow ? a : b).next();
        if (step.done) {
          if (isRow) done = true;
          else ended = true;
          if (!(isRow ? rows : columns).length) return;
        } else if (!step.value) yield;
        else {
          const grid = step.value;
          if (isRow) rows.push(grid);
          else if (growingRows) columns.push(grid);
          for (const other of isRow ? columns : rows) {
            yield grid.map((v, i) => !v || v === "?" ? other[i] : v);
          }
        }
      }
    }
  }
}

export function* solveRegions(words: number[][], letters: Grid, dictionary: string[],
  scores: Record<string, number>, filters: RegExp[], accept: (grid: Grid) => boolean,
  progress: (grid: Grid) => void, cleanValue: number, wasm = true, parallel = false,
  addNodes = (n: number) => {}): Generator<void, null, void> {
  const {regions} = partition(words, letters);
  if (!regions.length) {
    accept(letters);
    return null;
  }
  const budget = Math.max(1, Math.floor(192 / regions.length));
  const indexes = buildIndexes(words, letters, dictionary, filters, wasm);
  const streams: Stream[] = regions.map(region => () =>
    searchRegion(region, letters, indexes, scores, cleanValue, budget, progress));
  // Keep the remote stream on the outer left so it never needs replay.
  let helper: Worker;
  if (parallel && typeof Worker !== "undefined") {
    try { helper = new Worker("/build/worker.js"); } catch { /* single-worker fallback */ }
  }
  if (helper) {
    const region = regions[0];
    const split = regions.length === 1;
    const entries: string[] = [];
    for (const length of new Set(region.map(w => w.length))) {
      for (const word of indexes.get(length).words) entries.push(word);
    }
    const weights = Float64Array.from(entries, w => scores[w]);
    let packet: {grids: Grid[]; nodes: number; done: boolean};
    let failed = false;
    helper.onerror = () => failed = true;
    helper.onmessage = event => packet = event.data;
    helper.postMessage({mode: "region", region, letters, dictionary: entries, weights,
      cleanValue, budget, wasm, split}, [weights.buffer]);
    const remote: Stream = function* () {
      while (true) {
        while (!packet) {
          if (failed) {
            helper.terminate();
            throw new Error("Search helper failed");
          }
          waiting = true;
          yield;
        }
        waiting = false;
        const batch = packet;
        packet = null;
        addNodes(batch.nodes);
        if (!batch.done) helper.postMessage(null);
        yield* batch.grids;
        if (batch.done) return;
      }
    };
    streams.shift();
    if (split) {
      const local = searchRegion(region, letters, indexes, scores, cleanValue, budget, progress, 0, 2);
      streams.push(function* () {
        const sources = [local, remote()];
        while (sources.length) {
          for (const source of sources.slice()) {
            const step = source.next();
            if (step.done) sources.splice(sources.indexOf(source), 1);
            else yield step.value;
          }
        }
      });
    } else {
      const rest = combine(streams);
      streams.splice(0, streams.length, () => pairs(remote, rest));
    }
  }
  for (const grid of combine(streams)()) {
    if (grid) accept(grid);
    yield;
  }
  helper?.terminate();
  waiting = false;
  return null;
}

function combine(streams: Stream[]) {
  while (streams.length > 1) {
    const left = streams.shift(), right = streams.shift();
    streams.push(() => pairs(left, right));
  }
  return streams[0];
}

// A helper only advances on demand. One bounded batch can be in flight
// while the coordinator is paused or expanding a large Cartesian product.
export let waiting = false;
export function serveRegion({region, letters, dictionary, weights, cleanValue, budget, wasm, split}) {
  const indexes = buildIndexes(region, letters, dictionary, [], wasm);
  const values = Object.create(null);
  dictionary.forEach((word, i) => values[word] = weights[i]);
  let nodes = 0;
  const stream = searchRegion(region, letters, indexes, values, cleanValue, budget,
    () => nodes++, split ? 1 : 0, split ? 2 : 1);
  function send() {
    const until = Date.now() + 25;
    const grids: Grid[] = [];
    nodes = 0;
    let done = false;
    do {
      const step = stream.next();
      if (step.done) { done = true; break; }
      if (step.value) grids.push(step.value);
    } while (grids.length < 64 && Date.now() < until);
    postMessage({grids, nodes, done});
  }
  onmessage = send;
  send();
}
