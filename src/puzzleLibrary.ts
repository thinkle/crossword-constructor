export type GridSave = {
  x: number;
  y: number;
  letters: string[];
  title?: string;
  author?: string;
  clues?: { across: string[]; down: string[] };
  circles?: boolean[];
  savedAt?: number;
};

export type Draft = GridSave & { scoreCutoff?: number; answers?: string[] };

export const libraryKey = "saved-crosswords";

// A shared URL opens its own puzzle, even when opened from a constructor tab.
export function draftKey(search: string) {
  return "crossword-draft-v1" + search;
}

export function validGrid(grid: GridSave) {
  return (
    grid &&
    Number.isInteger(grid.x) &&
    grid.x > 0 &&
    Number.isInteger(grid.y) &&
    grid.y > 0 &&
    Array.isArray(grid.letters) &&
    grid.letters.length === grid.x * grid.y &&
    grid.letters.every((l) => typeof l === "string")
  );
}

export function readLibrary(raw: string | null): GridSave[] {
  if (raw === null) return [];
  const list = JSON.parse(raw);
  if (!Array.isArray(list) || !list.every(validGrid))
    throw new Error("Invalid saved puzzle data");
  return list;
}

export function gridName(grid: GridSave) {
  if (grid.title?.trim()) return grid.title.trim();
  let longest = "";
  for (const across of [true, false]) {
    const step = across ? 1 : grid.x;
    const lines = across ? grid.y : grid.x;
    const length = across ? grid.x : grid.y;
    for (let line = 0; line < lines; line++) {
      let answer = "";
      for (let n = 0; n <= length; n++) {
        const letter =
          n === length
            ? "."
            : grid.letters[(across ? line * grid.x : line) + n * step];
        if (letter === ".") {
          if (answer.length > longest.length && /^[A-Z]+$/i.test(answer))
            longest = answer;
          answer = "";
        } else answer += letter || "?";
      }
    }
  }
  return longest.length >= 2 ? longest : "Untitled";
}

export function layout(grid: GridSave) {
  return (
    grid.x +
    "x" +
    grid.y +
    "/" +
    grid.letters.map((l) => (l === "." ? "." : "_")).join("")
  );
}

export function progress(grid: GridSave) {
  const white = grid.letters.filter((l) => l !== ".");
  const filled = white.filter((l) => l && l !== "?").length;
  return white.length ? Math.floor((100 * filled) / white.length) : 0;
}

// The existing library is append-only. Array order also works for legacy
// saves without timestamps and for saves made in the same millisecond.
export function groups(list: GridSave[]) {
  const grouped = new Map<string, GridSave[]>();
  for (const grid of [...list].reverse()) {
    const key = layout(grid);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(grid);
  }
  return [...grouped.values()];
}

export function keepLatest(list: GridSave[], latest: GridSave) {
  const key = layout(latest);
  return list.filter((grid) => grid === latest || layout(grid) !== key);
}
