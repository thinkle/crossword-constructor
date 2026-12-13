<script lang="ts">
  import { onDestroy } from "svelte";
  import type { PuzzleContext } from "./puzzleStore";
  import { solvePuzzle } from "./solver";
  import { filters } from "./filters";
  import { scoredList } from "./customWordlistStore";

  export let puzzle: PuzzleContext;
  const { letters, autofill, x, y, scoreCutoff } = puzzle;
  let groups = new Map<number, string[][]>();
  let selected: number | null = null;
  let index = 0;
  let count = 0;
  let status = "";
  let cancel: (() => void) | null = null;
  $: totals = [...groups.keys()].sort((a, b) => b - a);
  $: tied = groups.get(selected) || [];

  function stop(message = "Stopped") {
    if (cancel) cancel();
    cancel = null;
    status = message;
  }

  function reset() {
    stop("");
    groups = new Map();
    selected = null;
    count = 0;
    $autofill = [];
  }

  // Never apply results from an earlier board or dictionary.
  const subscriptions = [letters, x, y, scoreCutoff, filters, scoredList].map(
    store => store.subscribe(() => { if (status) reset(); })
  );
  onDestroy(() => {
    subscriptions.forEach(unsubscribe => unsubscribe());
    reset();
  });

  function search() {
    reset();
    status = "Searching…";
    cancel = solvePuzzle(puzzle, result => {
      if (result.status === "solution") {
        const group = groups.get(result.score) || [];
        group.push(result.letters);
        groups.set(result.score, group);
        groups = groups;
        count++;
      } else if (result.status === "error") {
        stop("Search failed");
      } else {
        stop(result.limited ? "Limit reached" : count ? "Complete" : "No solution");
      }
    });
  }

  function preview(score: number | null, position = 0) {
    selected = score;
    index = position;
    $autofill = score === null ? [] : groups.get(score)[index];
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
    <span>{status} · {count} found</span>
    {#if cancel}<button on:click={() => stop()}>Stop</button>{/if}
    {#if count}
      <label title="Sum of scores for newly filled across and down answers">
        Fill score
        <select value={selected} on:change={event => preview(event.currentTarget.value === "" ? null : Number(event.currentTarget.value))}>
          <option value="">Original grid</option>
          {#each totals as score (score)}
            <option value={score}>{score} pts · {groups.get(score).length} fills</option>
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
