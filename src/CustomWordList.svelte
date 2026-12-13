<script lang="ts">
  import { scores } from "./wordlist";
  import type { ScoredWord } from "./wordlist";
  import {
    loadList,
    addNextWord,
    addWords,
    scoredList,
    nextWord,
    activate,
    saveList,
  } from "./customWordlistStore";
  import BulkWordlist from "./BulkWordlist.svelte";

  $: $nextWord[0] = $nextWord[0].toUpperCase().replace(/[^A-Za-z]/g, "");
  let showList: boolean = false;
  let bulkList: ScoredWord[] = [];
  let bulkWLText = "";
  let pageOffset = 1; // human counting
  let pageSize = 10;
  $: pageOffset = Math.max(1, Math.min(pageOffset || 1, Math.ceil($scoredList.length / (pageSize || 10)) || 1));
</script>

<div class="head">
  <h4>Custom Words</h4>
  <button on:click={activate}>Use</button>
  <button on:click={loadList}>Revert</button>
  <button on:click={saveList}>Save</button>
</div>
<p>Added words are available to the solver immediately. Use applies manual edits; Save keeps the list across reloads. Revert restores the saved list.</p>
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
  <div class="pageBar">
    <label>Page: 
      <input 
        bind:value={pageOffset} 
        type="number" 
        min="1"
        max={Math.ceil($scoredList.length/pageSize)}
        ></label>
    <label>Per Page: <input bind:value={pageSize} type="number" min="5" max="200"></label>
  </div>
    {#each $scoredList.slice((pageOffset-1)*pageSize,pageOffset*pageSize) as item, i}
      <li>
        <label>Word: <input bind:value={item[0]} /></label>
        <label
          >Score: <input bind:value={item[1]} type="number" min="0" />
          {#if scores[item[0]] !== undefined}
            (Current: {scores[item[0]]})
          {/if}
        </label>
        <button
          on:click={() =>
            ($scoredList = [
              ...$scoredList.slice(0, (pageOffset - 1) * pageSize + i),
              ...$scoredList.slice((pageOffset - 1) * pageSize + i + 1),
            ])}>-</button
        >
      </li>
    {/each}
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
