<script lang="ts">
  import { wordSort } from "./wordSort";
  import { scores } from "./wordlist";
  import { scoredList } from "./customWordlistStore";

  export let items: string[];
  export let label: string;
  export let stats: Map<string, {count: number; best: number}> | undefined = undefined;
  export let custom = false;

  let query = "";
  // Custom words have no grid stats, so use insertion order for those fields.
  $: sort = custom && ["fills", "best"].includes($wordSort.field) ? "" : $wordSort.field;
  $: reverse = $wordSort.reverse;
  $: if ($wordSort) reset();
  let viewport: HTMLDivElement;
  let scroll = 0;
  let height = 0;
  const rowHeight = 44;
  const buffer = 6;

  function measure(node: HTMLElement) {
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => height = node.clientHeight);
    observer.observe(node);
    return {destroy: () => observer.disconnect()};
  }

  function reset() {
    scroll = 0;
    if (viewport) viewport.scrollTop = 0;
  }

  function sorted(list: string[], field: string, reversed: boolean, data: typeof stats) {
    if (!field) return list;
    const dir = reversed ? -1 : 1;
    const value = (w: string) => field === "score" ? scores[w]
      : field === "fills" ? data?.get(w)?.count ?? 0 : data?.get(w)?.best;
    return list.slice().sort((a,b) => {
      const alpha = a < b ? -1 : a > b ? 1 : 0;
      if (field === "alpha") return dir * alpha;
      const left = value(a), right = value(b);
      // Keep unavailable scores last in either direction.
      if (left == null || right == null) return Number(left == null) - Number(right == null) || alpha;
      return dir * (right - left) || alpha;
    });
  }

  $: needle = query.toUpperCase().replace(/[^A-Z]/g, "");
  $: matches = needle ? items.filter(w => w.includes(needle)) : items;
  // Score edits update the shared lookup in place.
  $: ordered = $scoredList && sorted(matches, sort, reverse, stats);
  $: total = ordered.length;
  $: virtual = total > 60;
  $: windowSize = Math.ceil((height || 352) / rowHeight) + 2 * buffer;
  $: start = virtual ? Math.max(0, Math.min(total - windowSize, Math.floor(scroll / rowHeight) - buffer)) : 0;
  $: end = virtual ? Math.min(total, start + windowSize) : total;
  $: visible = ordered.slice(start, end);
</script>

{#if items.length > 1 || query}
  <div class="controls">
    <input type="search" aria-label="Filter {label}" placeholder="Filter" bind:value={query} on:input={reset} />
    <select aria-label="Sort {label}" value={sort} on:change={event => $wordSort = { field: event.currentTarget.value, reverse: false }}>
      <option value="">Default</option>
      <option value="alpha">Alphabetical</option>
      <option value="score">Word score</option>
      {#if !custom}
        <option value="fills">Fills</option>
        <option value="best">Best grid</option>
      {/if}
    </select>
    {#if sort}
      <button aria-label="Reverse sort for {label}" title="Reverse sort" on:click={() => $wordSort = { field: sort, reverse: !reverse }}>
        {sort === "alpha" ? reverse ? "Z–A" : "A–Z" : reverse ? "↑" : "↓"}
      </button>
    {/if}
    {#if query}<small>{total.toLocaleString()} of {items.length.toLocaleString()}</small>{/if}
  </div>
{/if}
<!-- Allow keyboard users to scroll the list with arrow keys and Page Down. -->
<!-- svelte-ignore a11y-no-noninteractive-tabindex -->
<div class="viewport" class:virtual class:custom bind:this={viewport} use:measure
  role="region" aria-label={label} tabindex="0" on:scroll={() => scroll = viewport.scrollTop}>
  {#if total}
    <slot {visible} before={start * rowHeight} after={(total-end) * rowHeight} />
  {:else}
    <small>No matching words</small>
  {/if}
</div>

<style>
  .controls { display: flex; flex-wrap: wrap; align-items: center; gap: .3em; margin: .25em 0; }
  input, select, button { margin: 0; padding: .25em .4em; }
  input { width: 7em; min-width: 0; }
  .viewport { max-height: max(9em, 24vh); overflow: auto; overflow-anchor: none; }
  .custom { max-height: 45vh; }
  .virtual :global(.word-row) { height: 44px; box-sizing: border-box; white-space: nowrap; }
  .virtual :global(.word-row input), .virtual :global(.word-row button) { margin: 0; max-height: 40px; }
</style>
