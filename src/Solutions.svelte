<script lang="ts">
  import { onDestroy } from "svelte";
  import type { PuzzleContext } from "./puzzleStore";
  import { solvePuzzle } from "./solver";
  import { filters } from "./filters";
  import { scoredList } from "./customWordlistStore";
  import { fillScoring } from "./fillScoring";

  import { scores } from "./wordlist";
  import { wordValue } from "./solver/fillScore";
  import { compatible, named, read } from "./solver/regionPicker";
  import type { Region } from "./solver/regionPicker";
  import AnswerStats from "./AnswerStats.svelte";
  import { tick } from "svelte";
  export let exhaustive = false;
  export let highlighted: number[] = [];
  export let consensus: string[] = [];
  export let puzzle: PuzzleContext;
  const { answerStats, wordMatches, letters, autofill, x, y, scoreCutoff, acrosses, downs, currentCell, numbers } = puzzle;

  let expanded = false;
  $: cell = $currentCell?.index;
  $: slots = [...$acrosses, ...$downs];
  $: crossing = slots.map((word, i) => ({word, i})).filter(({word}) => word.indices.includes(cell));

  async function constrain(indices: number[], answer: string) {
    const next = $letters.slice();
    indices.forEach((idx, i) => next[idx] = answer[i]);
    $letters = next;
    await tick();
    if (!active.status && $letters.includes("?")) search();
  }

  type Fill = { id: number; letters: string[]; score: number };
  function session(board: string[], settings: string) {
    return {
      board: board.slice(), settings, groups: new Map<number, Fill[]>(),
      regions: [] as Region[], mixed: false,
      retained: 0, pinned: false, selected: null as number | null, index: 0,
      count: 0, nodes: 0, status: "", paused: false, exhaustive: false,
      consensus: [] as string[], preview: [] as string[],
      stats: [] as Map<string, {count: number; best: number}>[],
      run: null as ReturnType<typeof solvePuzzle> | null
    };
  }
  let active = session([], "");
  let hidden = false;
  let live = true;
  let key = "";
  const history = new Map<string, ReturnType<typeof session>>();
  let timer: ReturnType<typeof setTimeout>;
  let origin: typeof active | null = null;
  let matches = 0;
  let broader: typeof active | undefined;
  function extendsGrid(board: string[], base: string[]) {
    return board.length === base.length && board.every((v, i) =>
      v === base[i] || (base[i] === "?" && /^[A-Z]$/.test(v)));
  }
  $: listKey = JSON.stringify($scoredList);
  $: options = JSON.stringify([$x, $y, $scoreCutoff, $filters.map(String), $fillScoring]);
  $: settings = JSON.stringify([options, listKey]);
  $: switchBoard($letters, settings);
  $: stale = !!active.status && active.settings !== settings;
  $: $answerStats = active.stats;
  let previousList: string;
  function refreshHints(list: string) {
    if (previousList !== undefined && previousList !== list && $wordMatches.across.length) puzzle.updateMatches();
    previousList = list;
  }
  $: refreshHints(listKey);
  let includeMatches = false;
  const emptyEntries = new Map<string, {count: number; best: number}>();
  function ensureMatches(visible: boolean) {
    if (visible && !$wordMatches.across.length) puzzle.updateMatches();
  }
  $: ensureMatches(includeMatches && expanded && !!status && !hidden && key !== "");

  function rerun() {
    switchBoard($letters, settings, true);
    if (!active.status) search();
  }
  $: ({groups, retained, pinned, selected, index, count, nodes, status, run, paused, stats} = active);
  $: exhaustive = active.exhaustive && !stale;
  $: consensus = stale ? [] : active.consensus;
  $: $autofill = active.preview;
  $: totals = [...groups.keys()].sort((a, b) => b - a);
  $: tied = groups.get(selected) || [];

  function switchBoard(board: string[], settings: string, force = false) {
    // A dictionary edit must leave the explorer open for more edits.
    // The existing worker and its totals still describe the original list.
    if (!force && active.status && JSON.parse(active.settings)[0] === options
        && board.join("") === active.board.join("")) return;
    const next = JSON.stringify([settings, board]);
    if (next === key) return;
    closeMenu();
    clearTimeout(timer);
    const prior = origin || active;
    origin = null;
    if (active.status) {
      if (active.run && !active.paused) active.run.pause();
      history.set(key, active);
    }
    key = next;
    const saved = history.get(key);
    history.delete(key);
    // Keep one previous worker resumable and four recent result sets.
    let workers = 0;
    for (const state of [...history.values()].reverse()) {
      if (state.run && ++workers > 1) finish(state, "Saved results");
    }
    if (history.size > 4) history.delete(history.keys().next().value);
    broader = [...history.values()].reverse().find(state =>
      state.settings === settings && extendsGrid(board, state.board));
    active = saved || session(board, settings);
    if (saved) {
      if (saved.run && !saved.paused) saved.run.resume();
      return;
    }
    if (!(prior.run && !prior.paused && prior.settings === settings && board.includes("?")
      && extendsGrid(board, prior.board))) return;
    origin = prior;
    const compatible = [...prior.groups.values()].flat().filter(fill =>
      board.every((v, i) => v === "?" || v === fill.letters[i]));
    matches = compatible.length;
    if (live && matches) active.preview = compatible[0].letters;
    timer = setTimeout(search, 350);
  }

  function finish(state: typeof active, message: string) {
    state.run?.cancel();
    state.run = null;
    state.paused = false;
    state.status = message;
    if (state.selected === null) state.preview = [];
    if (state === active) active = state;
  }

  function clear() {
    clearTimeout(timer);
    origin = null;
    active = session(active.board, settings);
    key = JSON.stringify([settings, active.board]);
    hidden = false;
  }

  onDestroy(() => {
    clearInterval(watcher);
    clearTimeout(timer);
    active.run?.cancel();
    history.forEach(state => state.run?.cancel());
  });

  function search() {
    clearTimeout(timer);
    origin = null;
    const state = active;
    active.status = "Searching…";
    active.run = solvePuzzle(puzzle, result => {
      if (state === active && menuOpen()) {
        if (supportsOpen && !watcher) {
          watcher = setInterval(() => {
            if (!menuOpen()) closeMenu();
          }, 100);
        }
        // Counts are deltas. Only the latest top fills and totals are needed.
        if (result.status === "error") {
          menuError = true;
          return;
        }
        if (pending) {
          mergeStats(pending.changes, result.changes);
          result.changes = pending.changes;
          result.fills ??= pending.fills;
          result.regions ??= pending.regions;
        }
        pending = result;
        return;
      }
      if (state === active) closeMenu();
      publish(state, result);
    });
  }

  type Stats = typeof active.stats;
  function mergeStats(stats: Stats, changes: Stats) {
    changes.forEach((slot, i) => {
      if (!stats[i]) stats[i] = new Map();
      for (const [answer, delta] of slot) {
        const previous = stats[i].get(answer);
        if (previous) {
          previous.count += delta.count;
          previous.best = Math.max(previous.best, delta.best);
        } else stats[i].set(answer, delta);
      }
    });
  }

  function publish(state: typeof active, result: any) {
    if (result.status === "error") {
      finish(state, "Search failed");
      return;
    }
    if (result.regions) state.regions = result.regions;
    state.nodes = result.nodes;
    state.exhaustive = result.status === "complete";
    state.consensus = result.count > 1 || (result.count && state.exhaustive) ? result.consensus : [];
    mergeStats(state.stats, result.changes);
    const first = !state.count;
    state.count = result.count;
    if (live && !state.count && result.letters && (!state.preview.length || state.preview.includes("?"))) state.preview = result.letters;
    if (result.fills) {
      const fills: Fill[] = result.fills;
      state.retained = fills.length;
      const current = state.selected === null ? null : state.groups.get(state.selected)[state.index];
      state.pinned = !!current && !fills.some(fill => fill.id === current.id);
      if (state.pinned) fills.push(current);
      const next = new Map<number, Fill[]>();
      for (const fill of fills) {
        if (!next.has(fill.score)) next.set(fill.score, []);
        next.get(fill.score).push(fill);
      }
      state.groups = next;
      if (current) state.index = state.groups.get(state.selected).findIndex(fill => fill.id === current.id);
      else if (live && first) {
        state.selected = fills[0].score;
        state.preview = fills[0].letters;
      }
    }
    if (result.status === "complete") finish(state, state.count ? "Complete" : "No solution");
    if (active === state) active = state;
    if (broader === state) broader = state;
  }

  // Native selects can close without a change or blur (Escape, same choice).
  // Check :open only during interaction, including after the last worker report.
  let menu: HTMLSelectElement;
  let regionPanel: HTMLDivElement;
  let interacting = false;
  let pending: any;
  let menuError = false;
  let watcher: ReturnType<typeof setInterval>;
  const supportsOpen = typeof CSS !== "undefined" && CSS.supports("selector(select:open)");

  function menuOpen() {
    return supportsOpen ? !!(menu?.matches(":open") || regionPanel?.querySelector("select:open")) : interacting;
  }

  function watchMenu() {
    interacting = true;
  }

  function closeMenu() {
    if (watcher) clearInterval(watcher);
    watcher = undefined;
    interacting = false;
    if (pending) publish(active, pending);
    pending = undefined;
    if (menuError) finish(active, "Search failed");
    menuError = false;
  }

  function chooseFill() {
    // Pin the user's choice before a newer top 100 can evict it.
    const fill = whole.find(item => String(item.id) === menu.value);
    if (fill) preview(fill.score, groups.get(fill.score).indexOf(fill));
    else preview(null);
    closeMenu();
  }

  function menuKey(event: KeyboardEvent) {
    if (event.key === "Escape" || event.key === "Tab") closeMenu();
    else if ([" ", "Enter", "F4"].includes(event.key) ||
      (event.altKey && event.key === "ArrowDown")) watchMenu();
  }

  function togglePause() {
    active.paused = !active.paused;
    if (active.paused) active.run.pause(); else active.run.resume();
    active.status = active.paused ? "Paused" : "Searching…";
  }

  function preview(score: number | null, position = 0) {
    // An evicted preview stays available until the user leaves it.
    if (active.pinned && (score !== active.selected || position !== active.index)) {
      const old = active.groups.get(active.selected);
      old.pop();
      if (!old.length) active.groups.delete(active.selected);
      active.pinned = false;
    }
    active.mixed = false;
    active.selected = score;
    active.index = position;
    active.preview = score === null ? [] : active.groups.get(score)[active.index].letters;
  }

  let showRegions = false;
  let allowLinked = false;
  $: indices = slots.map(slot => slot.indices);
  $: openSlots = indices.filter(cells => cells.some(i => $letters[i] === "?"));
  $: scoring = {...$fillScoring, softFloor: $scoreCutoff};
  $: whole = totals.flatMap(score => groups.get(score));
  $: labels = named(whole.map(fill => ({
    score: fill.score, key: String(fill.id),
    words: openSlots.map(cells => read(fill.letters, cells))
  })), scores);
  $: chosenId = active.mixed ? "mix" : selected === null ? "" : String(tied[index].id);
  $: regional = showRegions && !stale && selected !== null ? active.regions.map(region => ({
    region, ...compatible(region, active.preview, indices, stats, scores, scoring, allowLinked ? active.regions : [])
  })) : [];
  let hovered = -1;
  let focused = -1;
  $: if (!regional.length || hidden) { hovered = -1; focused = -1; }
  $: highlighted = regional[hovered >= 0 ? hovered : focused]?.region.cells ?? [];
  $: mixedScore = active.mixed ? openSlots.reduce((sum, cells) =>
    sum + wordValue(scores[read(active.preview, cells)], scoring), 0) : 0;

  function swap(grid: string[]) {
    active.preview = grid;
    active.mixed = active.preview.join("") !== groups.get(selected)[index].letters.join("");
    closeMenu();
  }

  function apply() {
    const chosen = $autofill.slice();
    $letters = chosen;
  }
</script>

{#if stale}
  <small role="status">Word scores changed. Fills and grid scores still use the earlier list.</small>
  <button on:click={rerun}>Solve with new scores</button>
{/if}
{#if origin}
  <span>Narrowing search… · {matches} matching saved fills</span>
  <button on:click={clear}>Stop</button>
{:else if !status}
  <button on:click={search} disabled={!$letters.includes("?")}>Solve</button>
{:else if hidden}
  <button on:click={() => hidden = false}>Show results · {status} · {count}</button>
  {#if run}
    <button on:click={togglePause}>{paused ? "Resume" : "Pause"}</button>
    <button on:click={() => finish(active, "Stopped")}>Stop</button>
  {/if}
{:else}
  <div class="solutions">
    <span>{status} · {count} {count === 1 ? "solution" : "solutions"}</span>
    {#if count && exhaustive}
      <small><strong class="forced">Green underline</strong> · Same letter in every possible fill under these settings.</small>
    {:else if count > 1 && !stale}
      <small><strong>Amber underline</strong> · Same letter so far. Other letters may still work.</small>
    {/if}
    {#if count > retained}
      <small>Showing top {retained} by score{pinned ? " plus your preview" : ""}</small>
    {/if}
    {#if run && nodes}
      <small>{nodes.toLocaleString()} regional positions explored</small>
    {/if}
    {#if run && !count}
      <label><input type="checkbox" bind:checked={live}
        on:change={event => { if (!event.currentTarget.checked) active.preview = []; }} />
        Live preview
      </label>
    {/if}
    {#if run}
      <button on:click={togglePause}>{paused ? "Resume" : "Pause"}</button>
      <button on:click={() => finish(active, "Stopped")}>Stop</button>
    {/if}
    {#if count}
      <label title="Sum over newly filled answers of each word's score, plus the theme bonus for theme entries, minus the penalty for words below Min word">
        Whole grid
        <select bind:this={menu} value={chosenId}
          on:pointerdown={watchMenu} on:keydown={menuKey}
          on:change={chooseFill} on:blur={closeMenu}>
          <option value="">Original grid</option>
          {#if active.mixed}<option value="mix" disabled>Regional mix ({mixedScore} pts)</option>{/if}
          {#each labels as option (option.key)}
            <option value={option.key}>{option.label}</option>
          {/each}
        </select>
      </label>
      {#if selected !== null}
        {#if active.mixed}
          <button on:click={() => preview(selected, index)}>Reset regions</button>
        {:else}
        <button aria-label="Previous fill" disabled={tied.length < 2} on:click={() => preview(selected, (index + tied.length - 1) % tied.length)}>‹</button>
        <span>{index + 1} of {tied.length}</span>
        <button aria-label="Next fill" disabled={tied.length < 2} on:click={() => preview(selected, (index + 1) % tied.length)}>›</button>
        {/if}
        <button on:click={apply}>Apply fill</button>
        {#if active.regions.length && !stale}
          <button aria-expanded={showRegions} on:click={() => showRegions = !showRegions}>
            {showRegions ? "Hide regions" : "Explore regions"}
          </button>
        {/if}
      {/if}
    {/if}
    {#if count || run || exhaustive}
      <button aria-expanded={expanded} on:click={() => expanded = !expanded}>
        {expanded ? "Hide answers" : "Explore answers"}
      </button>
    {/if}
    <button on:click={() => hidden = true}>Hide results</button>
    {#if !run}
      <button on:click={() => { if (confirm("Discard results for this grid?")) clear(); }}>Clear results</button>
    {/if}
    {#if regional.length}
      <div class="regions" bind:this={regionPanel}>
        {#if active.regions.some(r => r.linked)}
          <label class="linked"><input type="checkbox" bind:checked={allowLinked} /> Allow linked changes</label>
          <small>Linked sections share words, so scores overlap. {allowLinked ? "+ R2 means region 2 will also change." : "Only swaps that leave other sections unchanged are shown."}</small>
        {:else}
          <small>Preview compatible swaps from up to 50 saved fills per section.</small>
        {/if}
        {#each regional as item, i}
          <label class:focusRegion={item.region.cells.includes(cell)}>
            R{i + 1} · Row {Math.floor(item.region.cells[0] / $x) + 1}, col {item.region.cells[0] % $x + 1}{item.region.linked ? " · linked" : ""}
            <select aria-label="Region {i + 1}"
              on:mouseenter={() => hovered = i} on:mouseleave={() => hovered = -1}
              on:focus={() => focused = i} value={item.current} disabled={item.options.length < 2}
              on:pointerdown={watchMenu} on:keydown={menuKey} on:blur={() => { focused = -1; closeMenu(); }}
              on:change={event => swap(item.swaps.get(event.currentTarget.value).grid)}>
              {#each item.options as option (option.key)}
                <option value={option.key}>{option.label}</option>
              {/each}
            </select>
          </label>
        {/each}
      </div>
    {/if}
    {#if expanded && (count || run || exhaustive)}
      <section>
        <button aria-pressed={includeMatches} on:click={() => includeMatches = !includeMatches}>
          {includeMatches ? "Show fills only" : "Include Update matches"}
        </button>
        <small>Bold answers appear in at least one complete fill. Click a word score to edit it.
          {#if includeMatches}A dash means no fill found. Update uses Min word. The solver can go as low as Allow down to.{/if}
        </small>
        {#if crossing.length}
          <div class="crossings">
            {#each crossing as {word, i}, n (i)}
              <AnswerStats {word} number={$numbers[word.indices[0]]} entries={stats[i] ?? emptyEntries}
                candidates={includeMatches && word.word.includes("?") ? $wordMatches[word.type][word.index] ?? [] : []}
                offset={n === 0 ? word.indices.indexOf(cell) : -1} {constrain} />
            {/each}
          </div>
        {:else}
          Select a white square to inspect its answers.
        {/if}
      </section>
    {/if}
  </div>
{/if}

{#if broader && !hidden}
  <button title="Remove added letters and restore the earlier search"
    on:click={() => $letters = broader.board.slice()}>Return to broader grid · {broader.count.toLocaleString()} fills</button>
{/if}

<style>
  .regions { display: flex; flex-wrap: wrap; gap: .5em; width: 100%; }
  .regions small { flex-basis: 100%; }
  .regions label { display: grid; gap: .2em; padding: .3em; font-size: .9em; min-width: 0; }
  .regions .linked { display: flex; align-items: center; }
  .focusRegion { background: #fff9b0; border-radius: .4em; }
  select { max-width: min(28em, 80vw); }
  strong { border-bottom: 3px dashed #c47a00; }
  strong.forced { border-bottom: 3px solid #16835c; }
  section { flex-basis: 100%; min-width: 0; }
  .crossings { display: flex; flex-wrap: wrap; gap: 1em; }
  .solutions {
    max-width: 100%;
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
