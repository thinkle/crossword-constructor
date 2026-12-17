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
    if (update.fills) fills = update.fills;
    assert.equal(fills.length, Math.min(update.count, 100));
  }
  done.updates = messages.length;
  messages.splice(0, messages.length, ...fills);
  assert.equal(new Set(messages.map(m => m.letters.join(""))).size, messages.length);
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
assert.deepEqual(large.consensus, ["", "", "T", ".", "", "", "T"]);
for (const slot of large.stats) {
  assert.equal(slot.size, 120);
  for (const stat of slot.values()) assert.deepEqual(stat, {count: 119, best: 70});
}
assert(large.updates < 50);
assert.equal(messages.at(-1).id, 100);
const ranked = Object.fromEntries(Object.keys(many).map((word,i) => [word, 30 + i % 21]));
search("??T.??T", [[0,1,2],[4,5,6]], [], ranked);
const expected = Object.keys(ranked).flatMap(a => Object.keys(ranked)
  .filter(b => a !== b).map(b => ranked[a] + ranked[b]));
assert.deepEqual(messages.map(m => m.score), expected.sort((a,b) => b-a).slice(0,100));
console.log("Solution worker tests passed");
