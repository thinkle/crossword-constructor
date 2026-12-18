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
for (const key of ["AnswerStats", "Solutions"]) {
  let source = require("fs")
    .readFileSync("src/" + key + ".svelte", "utf8")
    .replace(
      /<script lang="ts">([\s\S]*?)<\/script>/,
      (_, s) =>
        "<script>" +
        ts.transpile(
          s +
            (key === "Solutions"
              ? " void AnswerStats; void filters; void scoredList; void fillScoring;"
              : ""),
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
    x: 3,
    y: 1,
    currentCell: { index: 0 },
    numbers: [1],
    acrosses: [{ indices: [0, 1, 2], type: "across", word: "?AT" }],
    downs: [],
    scoreCutoff: 30,
  }))
    puzzle[k] = writable(v);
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
  puzzle.letters.set([..."B?T"]);
  await tick();
  assert(document.body.textContent.trim().startsWith("Solve"));
  console.log("Search history checks passed");
})();
