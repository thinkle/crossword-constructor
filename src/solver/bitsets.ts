import { supportBytes } from "./support";

export const ALL = (1 << 26) - 1;
export const bitIndex = (bits: number) => 31 - Math.clz32(bits & -bits);

let moduleCache: WebAssembly.Module;

// One bit per dictionary entry of this length. All slots of equal length
// share the immutable index. Only the scratch bitset is overwritten.
export class WordIndex {
  readonly size: number;
  readonly full: Uint32Array;
  readonly data: Uint32Array;
  private kernel?: (address: number, bytes: number) => number;

  constructor(readonly words: string[], length: number, wasm: boolean) {
    const n = this.size = Math.ceil(words.length / 32);
    const size = n * (1 + length * 26);
    if (wasm && n && typeof WebAssembly !== "undefined") {
      try {
        const memory = new WebAssembly.Memory({initial: Math.ceil(size / 16384)});
        if (!moduleCache) moduleCache = new WebAssembly.Module(supportBytes);
        const instance = new WebAssembly.Instance(moduleCache, {env: {memory}});
        this.kernel = instance.exports.support as typeof this.kernel;
        this.data = new Uint32Array(memory.buffer);
      } catch {
        // Some content security policies disallow WebAssembly.
      }
    }
    if (!this.data) this.data = new Uint32Array(size);
    this.full = new Uint32Array(n);
    for (let id = 0; id < words.length; id++) {
      const bit = 1 << (id & 31);
      const block = id >>> 5;
      this.full[block] |= bit;
      for (let p = 0; p < length; p++) {
        this.data[(1 + 26 * p + words[id].charCodeAt(p) - 65) * n + block] |= bit;
      }
    }
  }

  // Intersect candidates with the union of the permitted letters.
  restrict(bits: Uint32Array, position: number, mask: number) {
    const n = this.size, offset = (1 + 26 * position) * n;
    for (let i = 0; i < n; i++) {
      if (!bits[i]) continue;
      let keep = 0;
      for (let m = mask; m; m &= m - 1) keep |= this.data[offset + bitIndex(m) * n + i];
      bits[i] &= keep;
    }
  }

  support(bits: Uint32Array, positions: number[], masks: Int32Array) {
    const n = this.size;
    if (this.kernel) this.data.set(bits);
    return positions.map((cell, p) => {
      const mask = masks[cell];
      if (!(mask & (mask - 1))) return mask;
      const offset = (1 + 26 * p) * n;
      if (this.kernel) return this.kernel(4 * offset, 4 * n);
      let allowed = 0;
      for (let m = mask; m; m &= m - 1) {
        const base = offset + bitIndex(m) * n;
        for (let i = 0; i < n; i++) {
          if (bits[i] & this.data[base + i]) {
            allowed |= m & -m;
            break;
          }
        }
      }
      return allowed;
    });
  }
}
