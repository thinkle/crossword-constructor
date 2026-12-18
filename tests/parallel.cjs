// Browser worker protocol over real Node threads. Run after npm run build.
const { Worker, parentPort, workerData } = require("node:worker_threads");
const assert = require("node:assert/strict");
class BrowserWorker {
  constructor() {
    this.thread = new Worker(__filename, {
      workerData: process.env.BUNDLE || "public/build/worker.js",
    });
    this.thread.on("message", (data) => this.onmessage({ data }));
  }
  postMessage(data, transfer) {
    this.thread.postMessage(data, transfer);
  }
  terminate() {
    this.thread.terminate();
  }
}
if (parentPort) {
  const js = require("node:fs").readFileSync(workerData, "utf8");
  const handle = new Function(
    "Worker",
    "postMessage",
    "let onmessage;\n" + js + "\nreturn data => onmessage({data})",
  )(BrowserWorker, (data) => parentPort.postMessage(data));
  parentPort.on("message", handle);
} else if (require.main === module) {
  async function solve(slots, parallel) {
    const dictionary = ["CAT", "BAT", "MAT", "BAG", "COT"];
    const worker = new BrowserWorker();
    return new Promise((resolve) => {
      let grids = [];
      worker.onmessage = ({ data }) => {
        if (data.fills)
          grids = data.fills.map((f) => f.letters.join("")).sort();
        if (data.status === "complete") {
          worker.terminate();
          assert.equal(new Set(grids).size, data.count);
          resolve(grids);
        }
      };
      worker.postMessage({
        mode: "solve",
        dictionary,
        weights: Float64Array.from(dictionary, () => 40),
        letters: Array(slots * 3).fill("?"),
        filters: [],
        scoring: { softFloor: 30, penalty: 2, themeBonus: 100 },
        acrosses: Array.from({ length: slots }, (_, i) => ({
          indices: [3 * i, 3 * i + 1, 3 * i + 2],
        })),
        downs: [],
        parallel,
      });
    });
  }
  (async () => {
    for (const slots of [1, 2, 3]) {
      const grids = await solve(slots, true);
      assert.equal(grids.length, [0, 5, 20, 60][slots]);
      assert.deepEqual(grids, await solve(slots, false));
    }
    console.log("Parallel branch and regional tests passed");
  })();
}
module.exports = BrowserWorker;
