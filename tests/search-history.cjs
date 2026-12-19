const { JSDOM } = require("jsdom"),
  assert = require("assert"),
  ts = require("typescript"),
  { compile } = require("svelte/compiler");
global.window = new JSDOM("<body/>").window;
global.document = window.document;
const { writable, get } = require("svelte/store"),
  { tick } = require("svelte");
let receive,
  pauses = 0,
  resumes = 0,
  stops = 0;
function moduleFromSource(name, imports = {}) {
  const source = require("fs").readFileSync("src/solver/" + name + ".ts", "utf8");
  const exports = {};
  new Function("require", "exports", ts.transpile(source, {target: 7, module: 1}))(x => imports[x], exports);
  return exports;
}
const fillScore = moduleFromSource("fillScore");
const picker = moduleFromSource("regionPicker", {"./fillScore": fillScore});
const mocks = {
  "./wordSort": {wordSort: writable({field: "", reverse: false})},
  "./solver/regionPicker": picker,
  "./solver/fillScore": fillScore,
  "./solver": {
    solvePuzzle: (p, r) => {
      receive = r;
      return {
        cancel() {
          stops++;
        },
        pause() {
          pauses++;
        },
        resume() {
          resumes++;
        },
      };
    },
  },
};
for (const key of ["filters", "customWordlistStore", "fillScoring"])
  mocks["./" + key] = {
    [key === "customWordlistStore" ? "scoredList" : key]: writable([]),
  };
mocks["./wordlist"] = { scores: { CAT: 45, BAT: 35, MAT: 30 } };
mocks["./customWordlistStore"].saveFailed = writable(false);
mocks["./customWordlistStore"].addWord = (word, score) => {
  mocks["./wordlist"].scores[word] = score;
  mocks["./customWordlistStore"].scoredList.set([[word, score]]);
};
mocks["./findMatches"] = {words: ["CAT", "BAT", "MAT"], scores: mocks["./wordlist"].scores};
const custom = mocks["./customWordlistStore"];
custom.nextWord = writable(["", 60]);
custom.saveList = () => custom.scoredList.update(entries => entries.slice());
custom.removeWord = index => custom.scoredList.update(entries => entries.filter((_, i) => i !== index));
mocks["./wordlist"].parseWordList = () => [];
const keep = {
  Solutions: "void AnswerStats; void filters; void scoredList; void fillScoring;",
  AnswerStats: "void WordScore; void ScrollWords;",
  Word: "void WordScore; void ScrollWords;",
  ScrollWords: "void scoredList; void wordSort;",
  WordScore: "void scoredList; void saveFailed;",
  CustomWordList: "void scores; void removeWord; void addWords; void addNextWord; void ScrollWords; void BulkWordlist; void scoredList; void nextWord; void saveFailed;",
  BulkWordlist: "void scoredList;",
};
for (const key of ["ScrollWords", "BulkWordlist", "CustomWordList", "WordScore", "Word", "AnswerStats", "Solutions"]) {
  let source = require("fs")
    .readFileSync("src/" + key + ".svelte", "utf8")
    .replace(
      /<script (?:lang|type)="ts">([\s\S]*?)<\/script>/,
      (_, s) =>
        "<script>" +
        ts.transpile(
          s + keep[key],
          { target: 7, module: 99, verbatimModuleSyntax: true },
        ) +
        "</script>",
    );
  let exports = {};
  new Function(
    "require",
    "exports",
    compile(source, { format: "cjs" }).js.code,
  )((x) => mocks[x] || require(x), exports);
  mocks["./" + key + ".svelte"] = exports;
}
(async () => {
  let puzzle = {};
  for (let [k, v] of Object.entries({
    letters: ["?", "?", "T"],
    autofill: [],
    answerStats: [],
    matches: {},
    clues: {across: [], down: []},
    wordMatches: {across: [], down: []},
    x: 3,
    y: 1,
    currentCell: { index: 0 },
    numbers: [1],
    acrosses: [{ indices: [0, 1, 2], type: "across", index: 0, word: "??T" }],
    downs: [],
    scoreCutoff: 30,
  }))
    puzzle[k] = writable(v);
  puzzle.updateMatches = () => puzzle.wordMatches.set({
    across: [["CAT", "BAT", "MAT"].filter(w => mocks["./wordlist"].scores[w] >= 30)], down: []
  });
  new mocks["./Solutions.svelte"].default({
    target: document.body,
    props: { puzzle },
  });
  async function click(t) {
    let b = [...document.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === t,
    );
    assert(b, document.body.textContent);
    b.click();
    await tick();
  }
  await click("Solve");
  const broad = receive;
  function report(send, count, answer) {
    send({
      status: "progress",
      count,
      consensus: [],
      changes: [new Map([[answer, { count, best: 40 }]])],
      fills: [{ letters: [...answer], score: 40, id: count }],
    });
  }
  report(broad, 10, "CAT");
  await tick();
  await click("Hide results");
  assert.equal(stops + pauses, 0);
  await click("Show results · Searching… · 10");
  puzzle.letters.set([..."C?T"]);
  await tick();
  assert.equal(pauses, 1);
  assert.match(document.body.textContent, /1 matching saved fill/);
  assert.equal(get(puzzle.autofill).join(""), "CAT");
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.notEqual(broad, receive);
  report(receive, 2, "COT");
  report(broad, 11, "BAT");
  await tick();
  assert.match(document.body.textContent, /2 solutions/);
  assert.equal(get(puzzle.autofill).join(""), "COT");
  await click("Return to broader grid · 11 fills");
  await tick();
  assert.equal(resumes, 1);
  assert.match(document.body.textContent, /11 solutions/);
  await click("Stop");
  assert.equal(stops, 1);
  assert.match(document.body.textContent, /Stopped · 11 solutions/);
  await click("Explore answers");
  await click("Include Update matches");
  const rows = () => [...document.querySelectorAll("tbody tr")];
  assert.equal(rows().length, 3);
  assert.equal(rows()[0].querySelector(".found").textContent, "CAT");
  assert.equal(rows()[2].querySelector(".found"), null);
  assert.equal(rows()[2].cells[2].textContent, "—");
  assert.equal(get(puzzle.answerStats)[0].get("CAT").count, 10);
  const sidebar = document.createElement("div");
  const word = new mocks["./Word.svelte"].default({
    target: sidebar,
    context: new Map([["puzzleContext", puzzle]]),
    props: { word: get(puzzle.acrosses)[0], playMode: false },
  });
  assert.deepEqual([...sidebar.querySelectorAll("li strong")].map(el => el.textContent), ["CAT", "BAT"]);
  assert.match(sidebar.textContent, /10 fills · Best grid 40/);
  puzzle.wordMatches.set({across: [], down: []});
  await tick();
  assert.doesNotMatch(sidebar.textContent, /undefined|No matches/);
  assert.match(sidebar.textContent, /Update matches/);
  assert.match(sidebar.textContent, /CAT/);
  puzzle.updateMatches();
  await tick();
  await click("45");
  const input = document.querySelector("input[type=number]");
  input.value = "20";
  input.dispatchEvent(new window.Event("input"));
  await click("Set");
  assert.match(document.body.textContent, /Stopped · 11 solutions/);
  assert.match(document.body.textContent, /Word scores changed/);
  assert.equal(rows()[0].cells[1].textContent.trim(), "20");
  assert.equal(rows()[0].cells[3].textContent.trim(), "40");
  assert.deepEqual(get(puzzle.wordMatches).across[0], ["BAT", "MAT"]);
  assert.match(sidebar.textContent, /CAT/); // Still present in the earlier fills.
  [...sidebar.querySelectorAll("button")].find(b => b.textContent.includes("2 matches")).click();
  await tick();
  assert.deepEqual([...sidebar.querySelectorAll("li strong")].map(el => el.textContent), ["BAT"]);
  await click("Solve with new scores");
  assert.equal(sidebar.querySelectorAll("li strong").length, 0);
  word.$destroy();
  assert.match(document.body.textContent, /Searching… · 0 solutions/);
  assert.equal(get(puzzle.answerStats).length, 0);
  const fills = [
    {letters: [..."CAT"], score: 20, id: 1},
    {letters: [..."BAT"], score: 35, id: 2},
  ];
  function update(count, best, top) {
    receive({status: "progress", count, consensus: [],
      changes: [new Map([["MAT", { count: 1, best }]])], fills: top});
  }
  update(2, 30, fills);
  await tick();
  const menu = document.querySelector("select");
  menu.dispatchEvent(new window.Event("pointerdown"));
  const before = document.body.innerHTML;
  const pausedBefore = pauses;
  update(3, 40, [{letters: [..."MAT"], score: 40, id: 3}]);
  update(4, 37);
  await tick();
  assert.equal(document.body.innerHTML, before);
  assert.equal(pauses, pausedBefore);
  menu.value = "2";
  menu.dispatchEvent(new window.Event("change"));
  await tick();
  assert.match(document.body.textContent, /4 solutions/);
  assert.equal(get(puzzle.autofill).join(""), "BAT");
  assert.deepEqual(get(puzzle.answerStats)[0].get("MAT"), {count: 3, best: 40});
  assert.match(menu.textContent, /40 pts/);
  menu.dispatchEvent(new window.KeyboardEvent("keydown", {key: " "}));
  update(5, 35);
  await tick();
  assert.match(document.body.textContent, /4 solutions/);
  menu.dispatchEvent(new window.KeyboardEvent("keydown", {key: "Escape"}));
  await tick();
  assert.match(document.body.textContent, /5 solutions/);
  await click("Stop");
  puzzle.letters.set([..."B?T"]);
  await tick();
  assert(document.body.textContent.trim().startsWith("Solve"));
  const panel = new mocks["./AnswerStats.svelte"].default({
    target: document.body,
    props: {
      word: get(puzzle.acrosses)[0], number: 1, offset: -1, constrain() {},
      entries: new Map([..."ABCDEFGHI"].map(l => [l + "AT", {count: 1, best: 40}])),
    },
  });
  const viewport = document.querySelector("table").parentElement;
  const sort = document.querySelector('[aria-label="Sort across answers"]');
  async function choose(field) {
    sort.value = field;
    sort.dispatchEvent(new window.Event("change"));
    await tick();
  }
  const rendered = () => [...viewport.querySelectorAll("tr.word-row")].map(tr => tr.cells[0].textContent);
  assert.equal(rendered().length, 9);
  assert(!document.querySelector("nav"));
  const list = Array.from({length:5000}, (_,i) => String.fromCharCode(
    65+Math.floor(i/676),65+Math.floor(i/26)%26,65+i%26));
  const large = new Map(list.map((w,i) => [w, {count:i+1,best:5000-i}]));
  panel.$set({entries:new Map([...large].slice(0,30))});
  await tick();
  assert.equal(rendered().length,30);
  panel.$set({entries:large});
  await tick();
  assert(rendered().length < 40);
  viewport.scrollTop = 4999 * 44;
  viewport.dispatchEvent(new window.Event("scroll"));
  await tick();
  assert.equal(rendered().at(-1),list.at(-1));
  const other = document.createElement("div");
  const otherPanel = new mocks["./AnswerStats.svelte"].default({
    target: other,
    props: {word: {type:"down", word:"?AT", indices:[0,1,2]}, number:2, offset:-1,
      constrain() {}, entries:new Map([["BAT",{count:1,best:70}],["CAT",{count:5,best:40}]])},
  });
  const otherSort = other.querySelector("select");
  const firstOther = () => other.querySelector("tbody td").textContent;
  await choose("fills");
  assert.equal(otherSort.value, "fills");
  assert.equal(firstOther(), "CAT");
  assert.equal(viewport.scrollTop,0);
  assert.equal(rendered()[0],list.at(-1));
  await choose("best");
  assert.equal(firstOther(), "BAT");
  assert.equal(rendered()[0],"AAA");
  await choose("alpha");
  other.querySelector('[aria-label="Reverse sort for down answers"]').click();
  await tick();
  assert.equal(rendered()[0],list.at(-1));
  await choose("score");
  assert.equal(rendered()[0],"BAT");
  const filter = document.querySelector('[aria-label="Filter across answers"]');
  filter.value = "cat";
  filter.dispatchEvent(new window.Event("input"));
  await tick();
  assert.deepEqual(rendered(),["CAT"]);
  assert.equal(otherSort.value, "score");
  assert.equal(firstOther(), "BAT");
  assert.equal(other.querySelector("input").value, "");
  otherPanel.$destroy();
  panel.$destroy();
  puzzle.letters.set([..."??T.??T"]);
  puzzle.x.set(7);
  puzzle.acrosses.set([[0,1,2],[4,5,6]].map((indices,index) =>
    ({indices,index,type:"across",word:"??T"})));
  mocks["./fillScoring"].fillScoring.set({penalty: 2, hardFloor: 20, themeBonus: 100});
  await tick();
  await click("Solve");
  const words = [[0,1,2],[4,5,6]];
  const collector = picker.collectRegions(words, [..."??T.??T"], {CAT:0, BAT:35, MAT:30});
  for (const pair of [["CAT","BAT"],["MAT","CAT"],["BAT","MAT"]])
    collector.add([...pair.join(".")],pair);
  receive({status:"complete", count:3, consensus:[], regions:collector.report(),
    changes: words.map(() => new Map(["CAT","MAT","BAT"].map(w => [w,{count:1,best:65}]))),
    fills:[{id:1, letters:[..."CAT.BAT"],score:35}]});
  await tick();
  await click("Explore regions");
  const left = document.querySelector('[aria-label="Region 1"]');
  assert.equal(left.options.length,2); // BAT would repeat on the right.
  assert.match(document.querySelector("select").textContent,/BAT \/ CAT/);
  left.value = "MA";
  left.dispatchEvent(new window.Event("change"));
  await tick();
  assert.equal(get(puzzle.autofill).join(""),"MAT.BAT");
  assert.match(document.body.textContent,/Regional mix \(65 pts\)/);
  await click("Reset regions");
  assert.equal(get(puzzle.autofill).join(""),"CAT.BAT");
  // The three Downs at the right of the BOSTON grid run through LATTE.
  const board = ["BOSTON.????.???","??????.????.???","??????.????.???",
    "GRANDECHAILATTE","???.??????.????","???.??????.????","???.??????.????"].join("").split("");
  const stacks = [];
  for (const step of [1,15]) {
    const lines = step === 1 ? 7 : 15;
    for (let line=0; line<lines; line++) {
      let indices = [];
      for (let p=0; p<=105/lines; p++) {
        const i = line * (step === 1 ? 15 : 1) + p * step;
        if (p === 105/lines || board[i] === ".") {
          if (indices.length) stacks.push(indices);
          indices = [];
        } else indices.push(i);
      }
    }
  }
  const regions = picker.patches(stacks, board);
  assert.equal(regions.length,3);
  const right = regions.find(r => r.cells.includes(12));
  assert.equal(right.cells.length,21);
  assert(right.cells.includes(104) && right.cells.includes(71));
  assert(!right.linked);
  assert(regions.every(r => r.cells.every(i => board[i] === "?")));
  assert.equal(picker.patches([[0,1],[4,5],[0,2,4],[1,3,5]], [..."??AB??"]).length,2);
  const linked = picker.patches([[0,1,2]], [..."?A?"]);
  assert.equal(linked.length,2);
  assert(linked.every(r => r.linked));
  linked[0].variants = ["C","B","M"];
  const valid = picker.compatible(linked[0], [..."CAT"], [[0,1,2]],
    [new Map([["CAT",{}],["BAT",{}],["MAN",{}]])], mocks["./wordlist"].scores,
    {softFloor:30, penalty:2, themeBonus:100});
  assert.deepEqual(valid.options.map(o=>o.key),["B","C"]);
  linked[0].witnesses.set("M", "MAN");
  const repaired = picker.compatible(linked[0], [..."CAT"], [[0,1,2]],
    [new Map([["CAT",{}],["BAT",{}],["MAN",{}]])], {...mocks["./wordlist"].scores,MAN:40},
    {softFloor:30, penalty:2, themeBonus:100}, linked);
  assert.equal(repaired.swaps.get("M").grid.join(""),"MAN");
  assert.match(repaired.options.find(o=>o.key==="M").label,/\+ R2/);
  const down = new mocks["./Word.svelte"].default({
    target: sidebar,
    context: new Map([["puzzleContext", puzzle]]),
    props: {word: {type:"down", index:0, word:"C???", indices:[0,1,2,3]}, playMode:false},
  });
  puzzle.wordMatches.set({across:[], down:[]});
  puzzle.answerStats.set([]);
  await tick();
  assert.doesNotMatch(sidebar.textContent, /undefined|No matches/);
  const foundDown = new Map(["CANE","CONE","CATS","COZY","CLUE","CUTE","CUPS"].map(w =>
    [w,{count:1234,best:1500}]));
  puzzle.answerStats.set([new Map(),new Map(),foundDown]);
  await tick();
  assert.match(sidebar.textContent, /7 answers in fills/);
  assert.match(sidebar.textContent, /1,234 fills · Best grid 1500/);
  assert.equal(sidebar.querySelectorAll("li").length,7);
  assert.match(sidebar.textContent, /CUPS/);
  down.$destroy();
  const target = document.createElement("div");
  custom.scoredList.set([["CAT",20], ["MAT",30], ["BAT",35]]);
  const editor = new mocks["./CustomWordList.svelte"].default({target});
  [...target.querySelectorAll("button")].find(b => b.textContent.includes("Show")).click();
  await tick();
  const customSort = target.querySelector('[aria-label="Sort custom words"]');
  customSort.value = "alpha";
  customSort.dispatchEvent(new window.Event("change"));
  await tick();
  const firstScore = target.querySelector(".word-row .score");
  assert.equal(firstScore.value,"35");
  firstScore.value = "24";
  firstScore.dispatchEvent(new window.Event("change"));
  await tick();
  assert.deepEqual(get(custom.scoredList)[2],["BAT",24]);
  const customFilter = target.querySelector('[aria-label="Filter custom words"]');
  customFilter.value = "mat";
  customFilter.dispatchEvent(new window.Event("input"));
  await tick();
  target.querySelector(".word-row button").click();
  await tick();
  assert.deepEqual(get(custom.scoredList),[["CAT",20],["BAT",24]]);
  editor.$destroy();
  console.log("Search history, scrolling, sorting, custom edits and regional preview checks passed");
})();
