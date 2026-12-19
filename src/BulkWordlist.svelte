<script lang="ts">
  import { scoredList } from "./customWordlistStore";
  import { defaultImportScore, scores, parseWordList } from "./wordlist";
  import type { ScoredWord } from "./wordlist";
  import { createEventDispatcher } from "svelte";

  const dispatch = createEventDispatcher();
  export let text = "";
  let score = defaultImportScore;
  let newScoredList: ScoredWord[] = [];

  $: newScoredList = parseWordList(text, score);
  $: dispatch("change", { list: newScoredList, text });

  function sortList() {
    text = text.split("\n").sort((a, b) =>
      b.split(";")[0].replace(/[^A-Za-z]/g, "").length -
      a.split(";")[0].replace(/[^A-Za-z]/g, "").length
    ).join("\n");
  }

  function getCurrentStatus(word: string, custom: ScoredWord[]) {
    const existing = custom.find(w => w[0] === word);
    if (existing) return existing[1];
    return scores[word] === undefined ? "New!" : scores[word];
  }
</script>

<p>One word or phrase per line. Scores above 50 give theme entries priority. Optionally use WORD;SCORE to override the default.</p>
Default score: <input type="number" bind:value={score} />
<button on:click={sortList}>Sort</button>
<div>
  <textarea bind:value={text} />
  <ul class="echo">
    {#if newScoredList.length > 60}
      <li>{newScoredList.length.toLocaleString()} entries ready to import</li>
    {:else}
    {#each newScoredList as item}
      {#if item[0]}
        <li>{item[0]} ({item[0].length})
        [{getCurrentStatus(item[0], $scoredList)}]
        </li>
      {/if}
    {/each}
    {/if}
  </ul>
</div>

<style>
  div {
    position: relative;
  }
  .echo {
    position: absolute;
    top: 6px;
    right: 6px;
    text-align: right;
    color: grey;
    pointer-events: none;
  }
  li {
    list-style: none;
  }
  textarea {
    width: 100%;
    height: 60vh;
    border: 1px solid #aaa;
  }
</style>
