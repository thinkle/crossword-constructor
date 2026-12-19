<script lang="ts">
  import { gridName, groups, keepLatest, libraryKey, progress, readLibrary } from "./puzzleLibrary";
  import type { GridSave } from "./puzzleLibrary";

  export let grid: GridSave;
  export let restore: (puzzle: GridSave) => void;
  let dialog: HTMLDialogElement;
  let saved: GridSave[] = [];
  let version: string | null;
  let status = "";
  let error = "";
  let undo: GridSave[] | null = null;
  let expanded = new Set<GridSave>();
  $: layouts = groups(saved);
  $: if (grid) status = "";

  function refresh() {
    version = localStorage.getItem(libraryKey);
    saved = readLibrary(version);
    expanded = new Set();
    undo = null;
    error = "";
  }

  function save() {
    try {
      const list = readLibrary(localStorage.getItem(libraryKey));
      list.push({...grid, savedAt: Date.now()});
      localStorage.setItem(libraryKey, JSON.stringify(list));
      status = "Saved " + gridName(grid);
    } catch {
      status = "Could not save. Check browser storage.";
    }
  }

  function open() {
    status = "";
    try {
      refresh();
    } catch {
      status = "Could not read saved grids.";
      return;
    }
    dialog.showModal();
  }

  function toggle(latest: GridSave) {
    if (expanded.has(latest)) expanded.delete(latest);
    else expanded.add(latest);
    expanded = expanded;
  }

  function update(next: GridSave[], backup: GridSave[] | null) {
    try {
      // Don't overwrite a new save made in another tab while the chooser was open.
      if (localStorage.getItem(libraryKey) !== version) {
        refresh();
        error = "Saved grids changed in another tab. Review the refreshed list and try again.";
        return;
      }
      const raw = JSON.stringify(next);
      localStorage.setItem(libraryKey, raw);
      version = raw;
      saved = next;
      undo = backup;
      error = "";
    } catch {
      error = "Could not update saved grids. Check browser storage.";
    }
  }

  function prune(group: GridSave[]) {
    const latest = group[0];
    if (confirm(`Keep only “${gridName(latest)}”? This removes ${group.length - 1} older saves with the same black squares, even if their titles or clues differ.`)) {
      update(keepLatest(saved, latest), saved);
    }
  }
</script>

<button on:click={save}>Save</button>
<button on:click={open}>Load</button>
{#if status}<small role="status">{status}</small>{/if}
<dialog bind:this={dialog} aria-label="Saved grids" on:close={() => { saved = []; expanded = new Set(); undo = null; }}>
  <header>
    <div>
      <h2>Saved grids</h2>
      {saved.length} saves · {layouts.length} layouts · Newest first
    </div>
    <button on:click={() => dialog.close()}>Close</button>
  </header>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if undo}<button on:click={() => update(undo, null)}>Undo cleanup</button>{/if}
  {#if !saved.length}
    <p>Use Save to keep a version you can open from any tab.</p>
  {/if}
  {#each layouts as group (group[0])}
    <section>
      {#each expanded.has(group[0]) ? group : group.slice(0, 1) as puzzle, i (puzzle)}
        <div class="choice" class:older={i > 0}>
          <div class="thumb" aria-hidden="true" style="grid-template-columns:repeat({puzzle.x},1fr)">
            {#each puzzle.letters as letter}
              <span class:black={letter === "."}>{letter === "?" || letter === "." ? "" : letter}</span>
            {/each}
          </div>
          <div>
            <strong>{gridName(puzzle)}</strong>
            {#if puzzle.author}<small>by {puzzle.author}</small>{/if}
            <small>{puzzle.x}×{puzzle.y} · {progress(puzzle)}% filled</small>
            <small>{puzzle.savedAt ? new Date(puzzle.savedAt).toLocaleString() : "Earlier save · date unavailable"}</small>
            {#if i === 0 && group.length > 1}
              <button aria-expanded={expanded.has(puzzle)} on:click={() => toggle(puzzle)}>
                {expanded.has(puzzle) ? "Hide older saves" : "Show all " + group.length + " versions"}
              </button>
              <button on:click={() => prune(group)}>Keep latest</button>
            {/if}
          </div>
          <button on:click={() => { restore(puzzle); dialog.close(); }}>Load</button>
        </div>
      {/each}
    </section>
  {/each}
</dialog>

<style>
  dialog { margin: auto; width: min(42rem, 90vw); max-height: 82vh; border: 0; border-radius: 1em; padding: 0 1em 1em; color: #35234a; }
  dialog::backdrop { background: #23183380; }
  header, .choice { display: flex; align-items: center; justify-content: space-between; gap: 1em; padding: .8em 0; }
  header { position: sticky; top: 0; background: white; }
  h2 { margin: 0; }
  section { border-top: 1px solid #ddd4ea; }
  .choice > div:nth-child(2) { flex: 1; overflow-wrap: anywhere; }
  .older { padding-left: 1em; background: #f8f6fb; }
  small { display: block; margin-top: .25em; }
  dialog button { margin: .4em 0 0; }
  .thumb { display: grid; width: min(25vw, 9rem); border: 1px solid #444; font: bold min(1vw, .46rem) monospace; }
  .thumb span { display: grid; place-items: center; aspect-ratio: 1; min-width: 0; outline: 1px solid #ddd; overflow: hidden; }
  .black { background: #24212b; }
</style>
