const { JSDOM } = require("jsdom"),
  assert = require("assert/strict");
const js = require("fs").readFileSync("public/build/bundle.js", "utf8");
const key = "saved-crosswords",
  dk = "crossword-draft-v1";
const sample = {
  x: 5,
  y: 3,
  letters: [..."CATS.????.TEA.."],
  clues: { across: ["cats", "", "tea"], down: [] },
  circles: [true],
};
const other = {
  x: 3,
  y: 3,
  letters: [..."G??R??I??"],
  title: "Other",
  author: "A",
};
const list = [sample, { ...sample, title: "second" }, other];
const tick = () => new Promise((r) => setTimeout(r, 30));
async function tab(saves, draft) {
  const dom = new JSDOM(
    '<body><script src="/build/bundle.js"></script></body>',
    { url: "https://example.org", runScripts: "outside-only" },
  );
  const w = dom.window;
  w.console.log = () => {};
  w.Worker = class {
    postMessage() {}
    terminate() {}
  };
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new w.Event("close"));
  };
  w.URL.createObjectURL = () => "";
  w.URL.revokeObjectURL = () => {};
  w.confirm = () => true;
  w.localStorage.setItem(key, JSON.stringify(saves));
  if (draft) w.sessionStorage.setItem(dk, JSON.stringify(draft));
  w.eval(js);
  await tick();
  return w;
}
const snapshot = (w) => JSON.parse(w.sessionStorage.getItem(dk));
const library = (w) => JSON.parse(w.localStorage.getItem(key));
async function click(root, text) {
  const button = [...root.querySelectorAll("button")].find(
    (b) => b.textContent.trim() === text,
  );
  assert(button, "Missing " + text);
  button.click();
  await tick();
}
(async () => {
  const w = await tab(list, sample);
  const doc = w.document;
  assert.match(doc.title, /^CATS · 5×3/);
  assert.equal(doc.querySelectorAll("input.square").length, 15);
  assert.equal(doc.querySelector("header input").value, "5");
  assert.deepEqual(snapshot(w).clues, sample.clues);
  assert.deepEqual(snapshot(w).circles, [true]);
  await click(doc, "Play");
  assert(!doc.title.includes("CATS"));
  await click(doc, "Construct");
  assert(doc.title.includes("CATS"));
  const first = doc.querySelector("input.square");
  first.value = "B";
  first.dispatchEvent(new w.Event("input"));
  await tick();
  assert.equal(snapshot(w).letters[0], "B");
  assert.match(doc.title, /^BATS/);
  const field = doc.querySelector("input.title");
  field.value = "Draft A";
  field.dispatchEvent(new w.Event("input"));
  await tick();
  const draft = snapshot(w);
  assert.equal(draft.title, "Draft A");
  assert.deepEqual(library(w), list);
  const second = await tab(list);
  assert.equal(snapshot(second).title, "Other");
  await click(second.document, "Save");
  const newer = library(second);
  assert.equal(newer.length, 4);
  assert(newer.at(-1).savedAt);
  const reload = await tab(newer, draft);
  assert.equal(snapshot(reload).title, "Draft A");
  assert.deepEqual(snapshot(reload).letters, draft.letters);
  reload.close();
  second.close();
  await click(doc, "Load");
  const dialog = doc.querySelector("dialog");
  assert.equal(dialog.querySelectorAll(".choice").length, 2);
  assert.match(dialog.textContent, /Earlier save/);
  await click(dialog, "Show all 2 versions");
  assert.equal(dialog.querySelectorAll(".choice").length, 3);
  assert.match(dialog.textContent, /CATS/);
  w.localStorage.setItem(key, JSON.stringify(newer));
  await click(dialog, "Keep latest");
  assert.deepEqual(library(w), newer);
  assert.match(dialog.textContent, /another tab/);
  w.confirm = () => false;
  await click(dialog, "Keep latest");
  assert.deepEqual(library(w), newer);
  w.confirm = () => true;
  await click(dialog, "Keep latest");
  assert.deepEqual(library(w), [sample, list[1], newer.at(-1)]);
  await click(dialog, "Undo cleanup");
  assert.deepEqual(library(w), newer);
  await click(dialog, "Load");
  assert.equal(snapshot(w).title, "Other");
  assert.equal(doc.querySelector("header input").value, "3");
  assert.deepEqual(snapshot(w).circles, []);
  await click(doc, "Load");
  await click(dialog.querySelectorAll("section")[1], "Show all 2 versions");
  await click(dialog.querySelector(".older"), "Load");
  assert.equal(snapshot(w).title, "");
  assert.equal(snapshot(w).author, "");
  assert.equal(doc.querySelector("header input").value, "5");
  assert.deepEqual(snapshot(w).clues, sample.clues);
  w.close();
  console.log(
    "Tab drafts, layout groups, safe cleanup and legacy saves passed",
  );
})().catch((e) => {
  console.error(e.stack.slice(0, 900));
  process.exit(1);
});
