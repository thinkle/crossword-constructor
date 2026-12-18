// Run from the repository root after installing wabt.
const fs = require("node:fs");
require("wabt")().then(wabt => {
  const file = "tools/support.wat";
  const mod = wabt.parseWat(file, fs.readFileSync(file, "utf8"));
  mod.validate();
  const bytes = mod.toBinary({}).buffer;
  fs.writeFileSync("src/solver/support.ts",
    "// Generated from tools/support.wat by node tools/build-support.cjs\n" +
    "export const supportBytes = new Uint8Array([\n" +
    Array.from({length: Math.ceil(bytes.length / 16)}, (_, i) =>
      "  " + bytes.slice(i*16, i*16+16).join(", ") + ",").join("\n") + "\n]);\n");
});
