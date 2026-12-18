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
assert.deepStrictEqual(get(setup().scoredList), parsed);
app.addWords([["FOAM", 50], ["CHAI", 60]]);
assert.strictEqual(setup().scores.FOAM, 50);
assert.strictEqual(setup().scores.CHAI, 60);
app.removeWord(2);
assert(!setup().words.includes("FOAM"));
app.scoredList.set([["MOCHA", 75]]);
app.activate();
assert.strictEqual(app.scores.CHAI, 30);
app.nextWord.set(["iced latte", 50]);
app.addNextWord();
assert.strictEqual(app.scores.ICEDLATTE, 50);
const reloaded = setup();
assert.strictEqual(reloaded.scores.ICEDLATTE, 50);
assert.strictEqual(reloaded.scores.MOCHA, 75);
assert.strictEqual(reloaded.scores.CHAI, 30);
reloaded.addWord("mocha", 80);
assert.strictEqual(setup().scores.MOCHA, 80);
reloaded.removeWord(0);
reloaded.removeWord(0);
assert.deepStrictEqual(get(setup().scoredList), []);
const write = storage.setItem;
storage.setItem = () => { throw new Error("Quota exceeded"); };
reloaded.addWords([["ESPRESSO", 60]]);
assert.strictEqual(get(reloaded.saveFailed), true);
assert.strictEqual(reloaded.scores.ESPRESSO, 60);
storage.setItem = write;
reloaded.saveList();
assert.strictEqual(get(reloaded.saveFailed), false);
assert.strictEqual(setup().scores.ESPRESSO, 60);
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
const bitsets = solverModule("bitsets", {"./support": solverModule("support")});
const solver = solverModule("constraintSolver", {"./bitsets": bitsets, "./fillScore": solverModule("fillScore")});
for (const [score, expected] of [[50, "C"], [51, "B"], [60, "B"]]) {
  const scores = {CAD: 50, CAT: 50, BAD: score, BAT: 30};
  const slots = [[0,1,2], [0,3,4]], grid = "?ADAT".split("");
  const indexes = solver.buildIndexes(slots, grid, Object.keys(scores), []);
  const search = solver.searchRegion(slots, grid, indexes, scores, 0, 1, () => {});
  let result;
  do { result = search.next(); } while (!result.done && !result.value);
  assert.strictEqual(result.value[0], expected);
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

for (const phrase of [
  "SIXSEVEN", "NOCAP", "FREEFALLIN", "FREEFALLING", "HOTTOGO", "ALLOFME",
  "TAKEONME", "LETYOURLIGHTSHINE", "THISLITTLELIGHTOFMINE", "INAFAMILYWAY",
  "UNDERTHEGUN", "SPINTHEBOTTLE", "FILETMIGNON", "FILLETMIGNON", "LIGHTOFMINE"
]) {
  assert(grid.scores[phrase] >= 30 && grid.scores[phrase] <= 50, phrase);
}
assert(grid.findMatches("TAKE?NME", 30).includes("TAKEONME"));
console.log("Phrase fill tests passed");

for (const phrase of [
  "PIGSINABLANKET", "GEEKOUTON", "HOGWILD", "VIBESHIFT", "ITISWHATITIS",
  "SPILLTHETEA", "MAKINWHOOPEE", "TOUCHGRASS", "SCANTILYCLAD", "COLDSOBER", "GRINDOUT"
]) {
  assert.strictEqual(grid.scores[phrase], 50, phrase);
}
for (const phrase of ["ASTONESTHROW", "ASTITCHINTIME", "CURIOSITYKILLEDTHECAT"]) {
  assert(grid.scores[phrase] >= 30, phrase);
}
assert(grid.findMatches("TOUCHG?ASS", 50).includes("TOUCHGRASS"));
console.log("Idiom and proverb tests passed");

for (const entry of [
  "OLIVIAPOPE", "HOMERSIMPSON", "THEGOODPLACE", "ELEANORSHELLSTROP",
  "CHIDIANAGONYE", "SHONDARHIMES", "MICHAELSCHUR", "DENZELWASHINGTON",
  "GRETAGERWIG", "TONIMORRISON", "MAYAANGELOU", "NANCYPELOSI",
  "PABLONERUDA", "MARGARETATWOOD", "NELSONMANDELA", "RHIMES", "SCHUR"
]) {
  assert(grid.scores[entry] >= 30 && grid.scores[entry] < 50, entry);
}
assert(grid.findMatches("THEGOODP?ACE", 30).includes("THEGOODPLACE"));
assert(grid.findMatches("OL?VIAPOPE", 30).includes("OLIVIAPOPE"));
console.log("Proper noun fill tests passed");

for (const entry of [
  "MARKBITTMAN", "PADMALAKSHMI", "KENJILOPEZALT", "JKENJILOPEZALT",
  "JOYOFCOOKING", "THEJOYOFCOOKING", "MOOSEWOOD", "MOOSEWOODCOOKBOOK",
  "WALDENPOND", "NORTHBRIDGE", "OLDNORTHBRIDGE", "CONCORDRIVER",
  "RYEBREAD", "GARLICNAAN", "ALOOGOBI", "MARYOLIVER", "LOUISAMAYALCOTT"
]) {
  assert(grid.scores[entry] >= 40 && grid.scores[entry] <= 50, entry);
}
assert(grid.findMatches("ALOO?OBI", 30).includes("ALOOGOBI"));
assert(grid.findMatches("GARLIC?AAN", 30).includes("GARLICNAAN"));
console.log("Food, literature and local fill tests passed");

for (const phrase of [
  "PINCHOFSALT", "QUARTERCUP", "MELTEDBUTTER", "BLOOMTHESPICES",
  "CREAMTHEBUTTER", "LEMONZEST", "GRATEDNUTMEG"
]) {
  assert(grid.scores[phrase] >= 45 && grid.scores[phrase] <= 50, phrase);
}
assert(grid.findMatches("BLOOMTHE?PICES", 50).includes("BLOOMTHESPICES"));
assert.strictEqual(grid.scores.EGGROCK, 25);
console.log("Recipe phrase tests passed");

for (const phrase of [
  "PANSAUCE", "MAKEAROUX", "SLOWPOUR", "HEAVYPOUR", "DOINTERVALS",
  "SPLASHPLAY", "STEPINIT", "TALKOUTOFTURN", "BENDTHEKNEE", "NEGATIVESPLIT",
  "HILLREPEATS", "ZONETWO", "MOVETHECHAINS", "NEATORONTHEROCKS"
]) {
  assert(grid.scores[phrase] >= 30, phrase);
}
assert.strictEqual(grid.scores.TYPETWOFUN, 50);
assert(grid.findMatches("TYPE???FUN", 50).includes("TYPETWOFUN"));
console.log("Outdoor, sports and conversational fill tests passed");

for (const [word, score] of Object.entries({
  MIDRIFF: 40, BODYPIERCING: 40, MIDON: 20, MIDOFF: 20, LINGKO: 10, OILNUT: 15, TSCOPE: 10, DEWWORM: 20,
  SOUPFIN: 15, BOWWOOD: 15, DRYUNIT: 15, GEEGEE: 25, BODYPAD: 30, BUYFOOD: 25,
})) assert.strictEqual(grid.scores[word], score, word);
// Familiar phrases sit in a tier of wordlist/overrides/60-phrases.txt; check the
// preference, not the tier's current number.
for (const phrase of ["COOKUP", "POPFLY", "BANGOUT", "BETAWAVE", "CARDSHARK", "FOULBALL"]) {
  assert(grid.scores[phrase] >= 45, phrase);
}
console.log("WordNet phrase score tests passed");
