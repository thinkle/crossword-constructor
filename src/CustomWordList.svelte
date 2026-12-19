<script lang="ts">
  import { scores } from "./wordlist";
  import type { ScoredWord } from "./wordlist";
  import {
    removeWord,
    addNextWord,
    addWords,
    scoredList,
    nextWord,
    saveFailed,
    saveList,
  } from "./customWordlistStore";
  import ScrollWords from "./ScrollWords.svelte";
  import BulkWordlist from "./BulkWordlist.svelte";

  $: $nextWord[0] = $nextWord[0].toUpperCase().replace(/[^A-Za-z]/g, "");
  let showList: boolean = false;
  let bulkList: ScoredWord[] = [];
  let bulkWLText = "";
  $: keys = $scoredList.map(([word]) => word);
  $: positions = new Map(keys.map((word,i) => [word, i]));
  function edit(word: string, column: number, value: string) {
    const entry = $scoredList[positions.get(word)];
    if (column === 0 && /[a-z]/i.test(value)) entry[0] = value;
    if (column === 1 && value.trim() && Number.isFinite(+value)) entry[1] = +value;
    saveList();
  }
</script>

<div class="head">
  <h4>Custom Words</h4>
  {#if $saveFailed}
    <span role="alert">Changes could not be saved in this browser.</span>
    <button on:click={saveList}>Retry save</button>
  {/if}
</div>
<p>Added words, removals and completed edits save automatically in this browser.</p>
<h4>Bulk Add</h4>
<button
  on:click={() => {
    addWords(bulkList);
    bulkWLText = "";
  }} disabled={!bulkList.length}>Add &amp; use bulk list</button
>
<BulkWordlist
  bind:text={bulkWLText}
  on:change={(e) => {
    bulkList = e.detail.list;

  }}
/>
<ul>
  {#if $scoredList && $scoredList.length}
    <button on:click={() => (showList = !showList)}>
      {#if showList}Hide{:else}Show{/if}
      {$scoredList.length} items currently on list
    </button>
  {/if}
  {#if showList}
    <ScrollWords items={keys} label="custom words" custom let:visible let:before let:after>
      <ul style="padding:{before}px 0 {after}px">
        {#each visible as word (word)}
          <li class="word-row">
            <label>Word <input value={word} on:change={e => edit(word, 0, e.currentTarget.value)} /></label>
            <label>Score <input class="score" type="number" min="0" value={$scoredList[positions.get(word)][1]}
              on:change={e => edit(word, 1, e.currentTarget.value)} /></label>
            <button aria-label="Remove {word}" on:click={() => removeWord(positions.get(word))}>−</button>
          </li>
        {/each}
      </ul>
    </ScrollWords>
  {/if}
  <li>
    <form on:submit|preventDefault={addNextWord}>
      <label>Word: <input bind:value={$nextWord[0]} /></label>
      <label
        >Score:
        <input class="score" bind:value={$nextWord[1]} type="number" min="0" />
        <span style="display:inline-block;width:10em"
          >{#if scores[$nextWord[0]] !== undefined}
            (Default: {scores[$nextWord[0]]})
          {/if}</span
        >
      </label>
      <input type="submit" value="Add" />
    </form>
  </li>
</ul>

<style>
  .head {
    position: sticky;
    top: 5px;
    background-color: white;
  }
  .score {
    width: 3em;
  }
  li {
    list-style: none;
  }
  label {
    display: inline-block;
  }
</style>
