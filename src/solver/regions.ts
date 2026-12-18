import { solveForConstraint } from "./constraintSolver";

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
  progress: (grid: Grid) => void, cleanValue: number): Generator<void, null, void> {
  const {fixed, regions} = partition(words, letters);
  if (!regions.length) {
    accept(letters);
    return null;
  }
  const budget = Math.max(1, Math.floor(192 / regions.length));
  const streams: Stream[] = regions.map(region => function* () {
    let found: Grid | undefined;
    const search = solveForConstraint([...fixed, ...region], letters.slice(),
      dictionary, scores, null, filters, grid => {
        found = grid;
        return false;
      }, progress, cleanValue, budget);
    for (const _ of search) {
      yield found;
      found = undefined;
    }
  });
  while (streams.length > 1) {
    const left = streams.shift(), right = streams.shift();
    streams.push(() => pairs(left, right));
  }
  for (const grid of streams[0]()) {
    if (grid) accept(grid);
    yield;
  }
  return null;
}
