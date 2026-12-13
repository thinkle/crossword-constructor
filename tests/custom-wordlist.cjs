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

function setup() {
  const cache = {};
  function load(name) {
    if (cache[name]) return cache[name].exports;
    const filename = path.join(__dirname, "../src", name + ".ts");
    const module = { exports: {} };
    cache[name] = module;
    const result = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2018 }
    });
    const localRequire = id => {
      if (id === "svelte/store") return { writable, get };
      if (id === "./crossword_wordlist.txt") return "CHAI;30\nLATTE;40\n\nINVALID;abc\n";
      if (id === "./wordlist") return load("wordlist");
      throw new Error("Unexpected module: " + id);
    };
    new Function("require", "module", "exports", "localStorage", result.outputText)(
      localRequire, module, module.exports, storage
    );
    return module.exports;
  }
  return { ...load("wordlist"), ...load("customWordlistStore") };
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
