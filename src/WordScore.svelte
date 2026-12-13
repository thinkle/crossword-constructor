<script lang="ts">
  export let word: string = "";
  import { words, scores } from "./findMatches";
  import { addWord } from "./customWordlistStore";
  let isWord = words.find((w) => w == word);
  let editMode = false;
  let currentScore = scores[word];
  let newScore = currentScore === undefined ? 50 : currentScore;
  $: setScore(word);

  function setScore(word) {
    currentScore = scores[word];
    newScore = currentScore === undefined ? 50 : currentScore;
    isWord = words.find((w) => w == word);
  }

  function saveScore() {
    addWord(word, newScore);
    isWord = words.find((w) => w == word);
    currentScore = scores[word];
    newScore = currentScore === undefined ? 50 : currentScore;
    editMode = false;
  }
</script>

{#if editMode}
  <input type="number" min="-1" bind:value={newScore} />
  <button class="min" on:click={() => (editMode = false)}>&times;</button>
  <button class="min" on:click={saveScore}>Set</button>
{:else}
  <button class="min" on:click={() => { setScore(word); editMode = true; }}>
    {#if isWord}
      <span class={`score score-${Math.min(5, Math.round(currentScore / 10))}`}
        >{currentScore}</span
      >
    {:else}
      <span class="score score-0">Not on list</span>
    {/if}
  </button>
{/if}

<style>
  .score {
    font-size: small;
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
