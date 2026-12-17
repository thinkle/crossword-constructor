<script lang="ts">
  import { onDestroy } from "svelte";
  import type { PuzzleContext } from "./puzzleStore";
  import { solvePuzzle } from "./solver";
  import { filters } from "./filters";
  import { scoredList } from "./customWordlistStore";
  import { fillScoring } from "./fillScoring";

  export let puzzle: PuzzleContext;
  const { letters, autofill, x, y, scoreCutoff } = puzzle;
  type Fill = { id: number; letters: string[]; score: number };
  let groups = new Map<number, Fill[]>();
  let retained = 0;
  let pinned = false;
  let selected: number | null = null;
  let index = 0;
  let count = 0;
  let nodes = 0;
  let live = true;
  let status = "";
  let run: ReturnType<typeof solvePuzzle> | null = null;
  let paused = false;
  $: totals = [...groups.keys()].sort((a, b) => b - a);
  $: tied = groups.get(selected) || [];

  function stop(message = "Stopped") {
    if (run) run.cancel();
    run = null;
    paused = false;
    status = message;
    if (selected === null) $autofill = [];
  }

  function reset() {
    stop("");
    groups = new Map();
    pinned = false;
    selected = null;
    count = 0;
    nodes = 0;
    $autofill = [];
  }

  // Never apply results from an earlier board or dictionary.
  const subscriptions = [letters, x, y, scoreCutoff, filters, scoredList, fillScoring].map(
    store => store.subscribe(() => { if (status) reset(); })
  );
  onDestroy(() => {
    subscriptions.forEach(unsubscribe => unsubscribe());
    reset();
  });

  function search() {
    reset();
    status = "Searching…";
    run = solvePuzzle(puzzle, result => {
      if (result.status === "error") {
        stop("Search failed");
        return;
      }
      nodes = result.nodes;
      const first = !count;
      count = result.count;
      if (live && !count && result.letters) $autofill = result.letters;
      if (result.fills) {
        const fills: Fill[] = result.fills;
        retained = fills.length;
        const current = selected === null ? null : groups.get(selected)[index];
        pinned = !!current && !fills.some(fill => fill.id === current.id);
        if (pinned) fills.push(current);
        const next = new Map<number, Fill[]>();
        for (const fill of fills) {
          if (!next.has(fill.score)) next.set(fill.score, []);
          next.get(fill.score).push(fill);
        }
        groups = next;
        if (current) index = groups.get(selected).findIndex(fill => fill.id === current.id);
        else if (live && first) preview(fills[0].score);
      }
      if (result.status === "complete") stop(count ? "Complete" : "No solution");
    });
  }

  function togglePause() {
    paused = !paused;
    if (paused) run.pause(); else run.resume();
    status = paused ? "Paused" : "Searching…";
  }

  function preview(score: number | null, position = 0) {
    // An evicted preview stays available until the user leaves it.
    if (pinned && (score !== selected || position !== index)) {
      const old = groups.get(selected);
      old.pop();
      if (!old.length) groups.delete(selected);
      groups = groups;
      pinned = false;
    }
    selected = score;
    index = position;
    $autofill = score === null ? [] : groups.get(score)[index].letters;
  }

  function apply() {
    const chosen = $autofill.slice();
    reset();
    $letters = chosen;
  }
</script>

{#if !status}
  <button on:click={search} disabled={!$letters.includes("?")}>Solve</button>
{:else}
  <div class="solutions">
    <span>{status} · {count} {count === 1 ? "solution" : "solutions"}</span>
    {#if count > retained}
      <small>Showing top {retained} by score{pinned ? " plus your preview" : ""}</small>
    {/if}
    {#if run && nodes}
      <small>{nodes.toLocaleString()} positions tried</small>
    {/if}
    {#if run && !count}
      <label><input type="checkbox" bind:checked={live}
        on:change={event => { if (!event.currentTarget.checked) $autofill = []; }} />
        Live preview
      </label>
    {/if}
    {#if run}
      <button on:click={togglePause}>{paused ? "Resume" : "Pause"}</button>
      <button on:click={() => stop()}>Stop</button>
    {/if}
    {#if count}
      <label title="Sum over newly filled answers of each word's score, plus the theme bonus for theme entries, minus the penalty for words below Min word">
        Fill score
        <select value={selected ?? ""} on:change={event => preview(event.currentTarget.value === "" ? null : Number(event.currentTarget.value))}>
          <option value="">Original grid</option>
          {#each totals as score (score)}
            <option value={score}>{score} pts · {groups.get(score).length} {groups.get(score).length === 1 ? "solution" : "solutions"}</option>
          {/each}
        </select>
      </label>
      {#if selected !== null}
        <button aria-label="Previous fill" disabled={tied.length < 2} on:click={() => preview(selected, (index + tied.length - 1) % tied.length)}>‹</button>
        <span>{index + 1} of {tied.length}</span>
        <button aria-label="Next fill" disabled={tied.length < 2} on:click={() => preview(selected, (index + 1) % tied.length)}>›</button>
        <button on:click={apply}>Apply fill</button>
      {/if}
    {/if}
    <button on:click={reset}>Close</button>
  </div>
{/if}

<style>
  .solutions {
    display: flex;
    align-items: center;
    gap: .4em;
    flex-wrap: wrap;
    background: #f4effb;
    color: #422760;
    padding: .35em .6em;
    border-radius: .4em;
    font-variant-numeric: tabular-nums;
  }
  button, select { margin: 0; }
</style>
