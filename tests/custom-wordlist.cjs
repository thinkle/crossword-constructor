// Run with: node tests/custom-wordlist.cjs (after npm install)
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ts = require("typescript");

const data = new Map();
const storage = {
  getItem: key => data.has(key) ? data.get(key) : null,
  setItem: (key, value) => data.set(key, value)
};
function writable(value) {
  return {
    get: () => value,
    set: next => { value = next; },
    update: fn => { value = fn(value); }
  };
}
const get = store => store.get();

function setup(wordlist = "CHAI;30\nLATTE;40\n\nINVALID;abc\n") {
  let request;
  class Worker {
    postMessage(message) { request = message; }
  }
  const cache = {};
  function load(name) {
    if (cache[name]) return cache[name].exports;
    const filename = path.join(__dirname, "../src", name + ".ts");
    const module = { exports: {} };
    cache[name] = module;
    const result = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2018 }
    });
    const localRequire = id => {
      if (id === "svelte/store") return { writable, get };
      if (id === "./crossword_wordlist.txt") return wordlist;
      if (id === "./filters") return load("filters");
      if (id === "./wordlist") return load("wordlist");
      throw new Error("Unexpected module: " + id);
    };
    new Function("require", "module", "exports", "localStorage", "Worker", result.outputText)(
      localRequire, module, module.exports, storage, Worker
    );
    return module.exports;
  }
  return { ...load("findMatches"), request: () => request, ...load("wordlist"), ...load("customWordlistStore") };
}

const app = setup();
assert.deepStrictEqual(get(app.scoredList), []);
assert.deepStrictEqual(app.words, ["CHAI", "LATTE"]);
const parsed = app.parseWordList(" mocha \r\n\nChai;0\r\nlatte;invalid\nMOCHA;75\n", 55);
assert.deepStrictEqual(parsed, [["MOCHA", 75], ["CHAI", 0]]);
app.addWords(parsed);
assert.strictEqual(app.scores.MOCHA, 75);
assert.strictEqual(app.scores.CHAI, 0);
assert(app.words.includes("MOCHA"));
app.activate();
app.activate();
assert.strictEqual(app.words.length, 3);
assert.strictEqual(new Set(app.words).size, 3);
app.saveList();
app.addWords([["FOAM", 50], ["CHAI", 60]]);
app.loadList();
assert(!app.words.includes("FOAM"));
assert.strictEqual(app.scores.CHAI, 0);
app.scoredList.set([["MOCHA", 75]]);
app.activate();
assert.strictEqual(app.scores.CHAI, 30);
app.nextWord.set(["iced latte", 50]);
app.addNextWord();
assert.strictEqual(app.scores.ICEDLATTE, 50);
app.saveList();
const reloaded = setup();
assert.strictEqual(reloaded.scores.ICEDLATTE, 50);
assert.strictEqual(reloaded.scores.MOCHA, 75);
console.log("Custom wordlist regression tests passed");

data.clear();
const grid = setup(fs.readFileSync(path.join(__dirname, "../src/crossword_wordlist.txt"), "utf8"));
assert(grid.scores.ACR < 30 && grid.scores.ACE >= 30);
assert(grid.scores.GRANDJURY >= 30 && grid.scores.THINKITOVER >= 30);
grid.applyCustomWordList([["ACR", 60], ["ACT", 30]]);
const direct = grid.findMatches("AC?", 30);
assert.strictEqual(direct[0], "ACR");
assert(direct.includes("ACT"));
grid.getGridHints([], [], 30, () => {});
assert.deepStrictEqual(grid.request().dictionary.filter(w => /^AC.$/.test(w)), direct);
console.log("Grid score regression tests passed");
for (const phrase of ["ISNTSHELOVELY", "FOURTHANDONE", "INOVERHISHEAD", "STARANISE", "BABYPROOFING"]) {
  assert(grid.scores[phrase] >= 45, phrase);
}
assert(grid.scores.ESSO < 30);

assert.strictEqual(get(grid.nextWord)[1], 60);
const imports = grid.parseWordList("pick six\ninside baseball;75\nfoul ball;42", grid.defaultImportScore);
assert.deepStrictEqual(imports, [["PICKSIX", 60], ["INSIDEBASEBALL", 75], ["FOULBALL", 42]]);
for (const word of ["PICKSIX", "INSIDEBASEBALL", "SACRIFICEBUNT", "SQUEEZEPLAY", "SUICIDESQUEEZE"]) {
  assert(grid.scores[word] >= 45 && grid.scores[word] <= 50, word);
}
grid.addWords(imports);
assert.deepStrictEqual(grid.findMatches("PICK???", 51), ["PICKSIX"]);

// Two possible crossings. CAD + CAT averages higher, but BAD is a theme entry.
function solverModule(name, dependencies = {}) {
  const filename = path.join(__dirname, "../src/solver", name + ".ts");
  const result = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2018 }
  });
  const exports = {};
  new Function("require", "exports", "postMessage", result.outputText)(
    id => dependencies[id], exports, () => {}
  );
  return exports;
}
const solver = solverModule("constraintSolver", {"./matcher": solverModule("matcher")});
for (const [score, expected] of [[50, "C"], [51, "B"], [60, "B"]]) {
  const scores = {CAD: 50, CAT: 50, BAD: score, BAT: 30};
  const result = solver.solveForConstraint([[0,1,2], [0,3,4]], "?ADAT".split(""), Object.keys(scores), scores);
  assert.strictEqual(result[0], expected);
}
console.log("Theme priority tests passed");

for (const entry of ["BASKETBALLHOOP", "CAMERAOPERATOR", "CHESSCLUB", "COOLJAZZ",
                      "MONKEYBREAD", "FROMSTARTTOFINISH", "TRIPTHELIGHTFANTASTIC"]) {
  assert(grid.scores[entry] >= 30 && grid.scores[entry] <= 50, entry);
}
assert(grid.findMatches("TOUCHACH?RD", 30).includes("TOUCHACHORD"));
console.log("Expanded dictionary tests passed");

grid.applyCustomWordList([]);
for (const word of grid.words) {
  assert(grid.scores[word] <= 50, word);
  if (word.length <= 4) assert(grid.scores[word] < 50, word);
}
for (const word of ["ADJ", "ACR", "ESSO"]) assert(grid.scores[word] < 30, word);
for (const word of ["ACE", "CAT", "REUP", "YOYO"]) assert(grid.scores[word] >= 30, word);
for (const word of ["TOTHEHILT", "PEANUTBUTTER"]) assert(grid.scores[word] >= 45, word);
console.log("Bundled score calibration tests passed");

for (const entry of ["KNIVESOUT", "ROLLINGINTHEDEEP", "CHAPPELLROAN", "BADBUNNY"]) {
  assert(grid.scores[entry] >= 35 && grid.scores[entry] < 50, entry);
}
assert(grid.findMatches("KNIVESOU?", 30).includes("KNIVESOUT"));
console.log("Pop culture fill tests passed");
