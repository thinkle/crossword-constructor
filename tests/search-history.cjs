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
const mocks = {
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
for (const key of ["WordScore", "Word", "AnswerStats", "Solutions"]) {
  let source = require("fs")
    .readFileSync("src/" + key + ".svelte", "utf8")
    .replace(
      /<script (?:lang|type)="ts">([\s\S]*?)<\/script>/,
      (_, s) =>
        "<script>" +
        ts.transpile(
          s +
            (key === "Solutions"
              ? " void AnswerStats; void filters; void scoredList; void fillScoring;"
              : key === "AnswerStats" || key === "Word" ? " void WordScore;" : " void scoredList; void saveFailed;"),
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
  menu.value = "35";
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
  assert(!viewport.contains(document.querySelector("nav")));
  viewport.scrollTop = 120;
  await click("Next");
  assert.equal(viewport.scrollTop, 0);
  assert.equal(rows()[0].cells[0].textContent, "IAT");
  await click("Previous");
  assert.equal(rows()[0].cells[0].textContent, "AAT");
  panel.$destroy();
  console.log("Search history checks passed");
})();
