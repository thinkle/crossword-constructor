// node tests/benchmark.cjs single|parallel|js mini|coffee|full
const fs = require("fs"),
  puzzle = {
    mode: "solve",
    filters: [],
    scoring: { softFloor: 30, hardFloor: 20, penalty: 2, themeBonus: 100 },
  },
  [mode, board] = process.argv.slice(2);
const scores = {};
for (const line of fs
  .readFileSync("src/crossword_wordlist.txt", "utf8")
  .trim()
  .split(/\r?\n/)) {
  const [w, s] = line.split(";");
  scores[w.toUpperCase().replace(/[^A-Z]/g, "")] = +s;
}
Object.assign(puzzle, {
  wasm: mode !== "js",
  scores,
  dictionary: Object.keys(scores).filter((w) => scores[w] >= 20),
});
{
  const rows =
    board === "coffee"
      ? [
          "ROAST.???.G????",
          "AUDIO.???.E????",
          "GRANDECHAILATTE",
          "....AGO.??A....",
          ".KENYON.??T???.",
          ".GLASS...MOCHA.",
          ".SIP.......???.",
        ]
      : board === "mini"
        ? Array(5).fill("?????")
        : [
            "????.?????.????",
            "????.?????.????",
            "????.?????.????",
            "????????.??????",
            "...????.????...",
            "???????.???????",
            "???.???????.???",
            "???.???????.???",
            "???.???????.???",
            "???????.???????",
            "...????.????...",
            "??????.????????",
            "????.?????.????",
            "????.?????.????",
            "????.?????.????",
          ];
  let n = rows[0].length;
  puzzle.letters = rows.join("").split("");
  function slots(step) {
    let list = [];
    for (let j = 0; j < (step === 1 ? rows.length : n); j++) {
      let indices = [];
      const end = step === 1 ? n : rows.length;
      for (let i = 0; i <= end; i++) {
        let k = i * step + j * (step === 1 ? n : 1);
        if (i === end || puzzle.letters[k] === ".") {
          if (indices.length) list.push({ indices });
          indices = [];
        } else indices.push(k);
      }
    }
    return list;
  }
  puzzle.acrosses = slots(1);
  puzzle.downs = slots(n);
}
const BrowserWorker = require("./parallel.cjs");
const worker = new BrowserWorker();
const lengths = new Set(
  [...puzzle.acrosses, ...puzzle.downs].map((w) => w.indices.length),
);
puzzle.dictionary = puzzle.dictionary.filter((w) => lengths.has(w.length));
puzzle.parallel = mode === "parallel";
if (!process.env.BUNDLE) {
  puzzle.weights = Float64Array.from(puzzle.dictionary, (w) => scores[w]);
  delete puzzle.scores;
}
const start = performance.now();
const elapsed = () => Math.round(performance.now() - start);
const result = { mode, board };
function finish() {
  clearTimeout(timeout);
  worker.terminate();
  console.log(result);
}
const timeout = setTimeout(() => {
  result.timeout = true;
  finish();
}, 15000);
worker.onmessage = ({ data }) => {
  if (data.count && !result.firstReportedMs) result.firstReportedMs = elapsed();
  result.count = data.count;
  if (board === "coffee" && data.changes.some((slot) => slot.has("RECON")))
    result.recon = true;
  if (
    data.status === "complete" ||
    data.count >= (board === "coffee" ? 10000 : 1)
  ) {
    result.elapsedMs = elapsed();
    finish();
  }
};
worker.postMessage(puzzle);
