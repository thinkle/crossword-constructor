// Run after npm run build. Exercise the actual solver worker message protocol.
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const messages = [];
let clock = 0;
const worker = { Date: { now: () => clock += 200 }, onmessage: null, postMessage: data => messages.push(structuredClone(data)) };
vm.runInNewContext(fs.readFileSync("public/build/worker.js", "utf8"), worker);

function search(letters, across, down, scores, filters = []) {
  messages.length = 0;
  worker.onmessage({data: {
    mode: "solve", letters: letters.split(""), scores, dictionary: Object.keys(scores),
    acrosses: across.map(indices => ({indices})), downs: down.map(indices => ({indices})), filters
  }});
  const done = messages.pop();
  assert.equal(done.status, "complete");
  const progress = messages.filter(m => m.status === "progress");
  if (letters.includes("?")) {
    assert.equal(progress[0].nodes, 1);
    assert.equal(progress[0].letters.join(""), letters);
  }
  if (letters === "?A?ADAN") {
    assert(progress.some(m => m.letters && m.letters.includes("?") && m.letters.join("") !== letters));
    const first = messages.findIndex(m => m.status === "solution");
    assert(messages.slice(first).every(m => m.status !== "progress" || !m.letters));
  }
  for (const update of progress) messages.splice(messages.indexOf(update), 1);
  assert(messages.every(m => m.status === "solution"));
  assert.equal(new Set(messages.map(m => m.letters.join(""))).size, messages.length);
  return done;
}

const scores = {BAD:45, BAT:45, CAD:40, CAT:40, CAR:45, TAN:30, RAN:50};
search("?A?ADAN", [[0,1,2]], [[0,3,4],[2,5,6]], scores);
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
assert(search("??T", [[0,1,2]], [], many).limited);
assert.equal(messages.length, 100);
console.log("Solution worker tests passed");
