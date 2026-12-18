// Run after npm run build. Exercise the actual solver worker message protocol.
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const messages = [];
let clock = 0;
let pending;
const worker = { setTimeout: fn => pending = fn, Date: { now: () => ++clock }, onmessage: null, postMessage: data => messages.push(structuredClone(data)) };
vm.runInNewContext(fs.readFileSync("public/build/worker.js", "utf8"), worker);

function search(letters, across, down, scores, filters = []) {
  const start = clock;
  messages.length = 0;
  worker.onmessage({data: {
    mode: "solve", scoring: {softFloor: 30, penalty: 1, themeBonus: 0}, letters: letters.split(""), scores, dictionary: Object.keys(scores),
    acrosses: across.map(indices => ({indices})), downs: down.map(indices => ({indices})), filters
  }});
  function tick() {
    const step = pending;
    pending = null;
    step();
  }
  tick();
  if (pending) {
    worker.onmessage({data: {mode: "pause"}});
    tick();
    assert(!pending);
    worker.onmessage({data: {mode: "resume"}});
  }
  while (pending) tick();
  const done = messages.at(-1);
  assert.equal(done.status, "complete");
  done.stats = [...across, ...down].map(() => new Map());
  let fills = [];
  let regions = [];
  for (const update of messages) {
    update.changes.forEach((changes, i) => {
      for (const [answer, delta] of changes) {
        const prev = done.stats[i].get(answer) || {count: 0, best: -Infinity};
        done.stats[i].set(answer, {
          count: prev.count + delta.count, best: Math.max(prev.best, delta.best)
        });
      }
      const total = [...done.stats[i].values()].reduce((sum, stat) => sum + stat.count, 0);
      assert.equal(total, update.count);
    });
    if (update.count) assert(!update.letters);
    if (update.regions) regions = update.regions;
    if (update.fills) fills = update.fills;
    assert.equal(fills.length, Math.min(update.count, 100));
  }
  // The simulated clock advances per generator step, including region joins.
  // Allow immediate first, pause and terminal reports.
  assert(messages.length <= 3 + Math.floor((clock - start) / 200));
  messages.splice(0, messages.length, ...fills);
  assert.equal(new Set(messages.map(m => m.letters.join(""))).size, messages.length);
  done.regions = regions;
  return done;
}

const scores = {BAD:45, BAT:45, CAD:40, CAT:40, CAR:45, TAN:30, RAN:50};
const crossed = search("?A?ADAN", [[0,1,2]], [[0,3,4],[2,5,6]], scores);
assert.deepEqual(crossed.stats[1].get("BAD"), {count: 1, best: 120});
assert.deepEqual(crossed.stats[2].get("RAN"), {count: 1, best: 135});
assert.deepEqual(messages.map(m => m.score).sort((a,b) => a-b), [110,120,135]);
const tied = {CAT:40, BAT:40, RAT:40, HAT:40};
search("?AT.SUN", [[0,1,2],[4,5,6]], [], tied);
assert.equal(messages.length, 4);
assert(messages.every(m => m.score === 40 && m.letters.join("").endsWith("AT.SUN")));
search("?AT", [[0,1,2]], [], tied, [/^B/]);
assert.deepEqual(messages.map(m => m.letters.join("")), ["BAT"]);
search("?AX", [[0,1,2]], [], tied);
assert.equal(messages.length, 0);
search("?ATAT", [[0,1,2]], [[0,3,4]], tied);
assert.equal(messages.length, 0, "the same answer cannot fill both crossings");
const many = Object.fromEntries(Array.from({length:120}, (_,i) =>
  [String.fromCharCode(65+Math.floor(i/26),65+i%26)+"T", 35]));
assert.equal(search("??T", [[0,1,2]], [], many).count, 120);
assert.equal(messages.length, 100);
const large = search("??T.??T", [[0,1,2],[4,5,6]], [], many);
assert.equal(large.count, 120 * 119);
assert.equal(large.regions.length, 2);
for (const region of large.regions) {
  assert.equal(new Set(region.variants).size, 50);
  assert.equal(region.witnesses.size, 0);
}
assert.equal(crossed.regions.length, 2);
for (const region of crossed.regions) {
  assert(region.linked);
  for (const variant of region.variants) {
    const grid = region.witnesses.get(variant);
    assert.equal(region.cells.map(i => grid[i]).join(""), variant);
  }
}
assert.deepEqual(large.consensus, ["", "", "T", ".", "", "", "T"]);
for (const slot of large.stats) {
  assert.equal(slot.size, 120);
  for (const stat of slot.values()) assert.deepEqual(stat, {count: 119, best: 70});
}
// Both regions should vary early, even with many completions per choice.
for (const i of [0, 4]) assert(new Set(messages.slice(0, 30).map(m => m.letters[i])).size > 1);
assert.equal(messages.at(-1).id, 100);
const ranked = Object.fromEntries(Object.keys(many).map((word,i) => [word, 30 + i % 21]));
search("??T.??T", [[0,1,2],[4,5,6]], [], ranked);
const expected = Object.keys(ranked).flatMap(a => Object.keys(ranked)
  .filter(b => a !== b).map(b => ranked[a] + ranked[b]));
assert.deepEqual(messages.map(m => m.score), expected.sort((a,b) => b-a).slice(0,100));
// Cross the 256-row replay boundary on both sides, including shared answers.
const wide = Object.fromEntries(Array.from({length:260}, (_,i) =>
  [String.fromCharCode(65+Math.floor(i/26),65+i%26)+"T", 35]));
const replay = search("??T.??T", [[0,1,2],[4,5,6]], [], wide);
assert.equal(replay.count, 260 * 259);
for (const slot of replay.stats) for (const stat of slot.values()) assert.equal(stat.count, 259);
const triple = search("?AT.?AT.?AT.CAT", [[0,1,2],[4,5,6],[8,9,10],[12,13,14]], [], tied);
assert.equal(triple.count, 6);
assert.equal(search("?AX.?AT", [[0,1,2],[4,5,6]], [], tied).count, 0);
assert.equal(search("?AT.?AX", [[0,1,2],[4,5,6]], [], tied).count, 0);
console.log("Solution worker tests passed");

// A depth-first search can spend millions of fills on EXCON alone.
// Use the real word list and stop after a bounded prefix of the search.
const board = [
  "ROAST.???.G????",
  "AUDIO.???.E????",
  "GRANDECHAILATTE",
  "....AGO.??A....",
  ".KENYON.??T???.",
  ".GLASS...MOCHA.",
  ".SIP.......???."
];
const letters = board.join("").split("");
function slots(lines, length, stride, offset) {
  const result = [];
  for (let i = 0; i < lines; i++) {
    let indices = [];
    for (let j = 0; j <= length; j++) {
      const cell = i * offset + j * stride;
      if (j < length && letters[cell] !== ".") indices.push(cell);
      else if (indices.length) {
        result.push({indices});
        indices = [];
      }
    }
  }
  return result;
}
const acrosses = slots(7, 15, 1, 15);
const downs = slots(15, 7, 15, 1);
const sixDown = acrosses.length + downs.findIndex(w => w.indices[0] === 6);
const bundled = Object.create(null);
for (const line of fs.readFileSync("src/crossword_wordlist.txt", "utf8").split(/\r?\n/)) {
  const [raw, score] = line.split(";");
  if (score) bundled[raw.toUpperCase().replace(/[^A-Z]/g, "")] = Number(score);
}
messages.length = 0;
worker.onmessage({data: {
  mode: "solve", letters, acrosses, downs, scores: bundled,
  dictionary: Object.keys(bundled).filter(w => bundled[w] >= 20),
  scoring: {softFloor: 30, penalty: 2, themeBonus: 100}, filters: []
}});
const observed = new Set();
for (let i = 0; pending && i < 500; i++) {
  const step = pending;
  pending = null;
  step();
  for (const update of messages.splice(0)) {
    assert(update.count < 15000, "6 Down alternatives should appear early");
    for (const answer of update.changes[sixDown].keys()) observed.add(answer);
  }
  if (observed.has("RECON") && observed.has("EXCON")) break;
}
assert(observed.has("RECON") && observed.has("EXCON"));
console.log("6 Down diversity test passed");
