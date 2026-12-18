<script lang="ts">
  import { scores } from "./wordlist";
  import { addWord, scoredList, saveFailed } from "./customWordlistStore";
  import { tick } from "svelte";
  export let word: string;
  let editMode = false;
  let input: HTMLInputElement;
  let newScore: number;
  let saved = false;
  // The custom list updates the shared score table in place.
  $: currentScore = $scoredList && scores[word];
  $: if (word) { editMode = false; saved = false; }

  async function edit() {
    newScore = currentScore ?? 50;
    editMode = true;
    await tick();
    input?.focus();
    input?.select();
  }

  function saveScore() {
    if (!Number.isFinite(newScore)) return;
    if (newScore !== currentScore) {
      addWord(word, newScore);
      saved = true;
    }
    editMode = false;
  }
</script>

{#if editMode}
  <input type="number" step="any" aria-label="Word score for {word}" bind:this={input} bind:value={newScore}
    on:keydown={event => {
      if (event.key === "Enter") saveScore();
      if (event.key === "Escape") editMode = false;
    }} />
  <button class="min" disabled={!Number.isFinite(newScore)} on:click={saveScore}>Set</button>
  <button class="min" aria-label="Cancel score edit" on:click={() => editMode = false}>&times;</button>
{:else}
  <button class="min" title="Edit {word} in your custom word list" aria-label="Edit {word} score, {currentScore ?? 'not on list'}" on:click={edit}>
    {#if currentScore !== undefined}
      <span class={`score score-${Math.min(5, Math.round(currentScore / 10))}`}>{currentScore}</span>
    {:else}
      <span class="score score-0">Not on list</span>
    {/if}
  </button>
  {#if saved && $saveFailed}<small role="alert">Couldn’t save locally</small>{/if}
{/if}

<style>
  .score {
    font-size: small; text-decoration: underline dotted; text-underline-offset: 3px;
  }
  .score-5 {
    color: black;
    font-weight: bold;
  }
  .score-4 {
    color: #111;
    font-weight: 400;
  }
  .score-3 {
    color: #333;
    font-weight: 400;
  }
  .score-2 {
    color: #555;
    font-weight: 300;
  }
  .score-1 {
    color: #222;
    font-weight: 200;
  }
  .score-0 {
    color: #aaa;
    font-weight: 100;
  }
  input {
    width: 4em;
  }
</style>
