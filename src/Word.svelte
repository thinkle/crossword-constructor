<script type="ts">
  import ScrollWords from "./ScrollWords.svelte";
  import WordScore from "./WordScore.svelte";

  import type { PuzzleContext, Word } from "./puzzleStore";
  import { getContext } from "svelte";
  import { scores } from "./wordlist";
  export let playMode;
  export let word: Word;
  const { matches, clues, currentCell, wordMatches, answerStats, acrosses, autofill, updateMatches } =
    getContext<PuzzleContext>("puzzleContext");

  let mode: "auto" | "fills" | "matches" | "closed" = "auto";
  function show(next: typeof mode) {
    mode = next;
  }
  let previous = "";
  $: identity = [word.type, word.index, word.word].join("/");
  $: if (identity !== previous) {
    previous = identity;
    show("auto");
  }
  $: nearby = word.indices.includes($currentCell?.index);
  $: needsMatch = word.word.includes("?");
  $: isWord = scores[word.word] !== undefined;
  $: myMatches = $wordMatches[word.type][word.index] ?? $matches[word.word];
  $: found = $answerStats[word.index + (word.type === "down" ? $acrosses.length : 0)];
  $: current = word.indices.map(i => $autofill[i]).join("");
  $: visible = mode === "matches" && !myMatches?.length && found?.size ? "fills"
    : mode !== "auto" ? mode
    : found?.size ? (nearby ? "fills" : "closed")
    : myMatches?.length && myMatches.length < 5 ? "matches" : "closed";

  // Materialize only open lists. Solver answers can be below Update's cutoff.
  function inFills(entries: Map<string, unknown>, preview: string) {
    const list = Array.from(entries?.keys() ?? []);
    if (entries?.has(preview)) return [preview, ...list.filter(w => w !== preview)];
    return list;
  }
  $: answers = visible === "fills" ? inFills(found, current)
    : visible === "matches" ? myMatches ?? [] : [];
</script>

<span
  class:neighborhood={word.indices.indexOf($currentCell?.index) > -1}
  class:current={word.indices.indexOf($currentCell?.index) > -1 &&
    word.type == $currentCell.direction}
>
  {#if playMode}
    <b>{$clues[word.type][word.index]}</b>
  {:else}
    <span class:complete={!needsMatch} class:exists={!!isWord}>
      <button
        on:click={() =>
          ($currentCell = { index: word.indices[0], direction: word.type })}
        >{word.word}</button
      >
      {#if !needsMatch}
        <WordScore word={word.word} />
      {/if}
    </span>
    {#if needsMatch}
      {#if found?.size}
        <button aria-expanded={visible === "fills"}
          on:click={() => show(visible === "fills" ? "closed" : "fills")}>
          {found.size.toLocaleString()} {found.size === 1 ? "answer" : "answers"} in fills
        </button>
      {/if}
      {#if myMatches === undefined}
        <button on:click={() => { show("matches"); updateMatches(); }}>Update matches</button>
      {:else}
        <button aria-expanded={visible === "matches"} disabled={!myMatches.length}
          on:click={() => show(visible === "matches" ? "closed" : "matches")}>
          {myMatches.length.toLocaleString()} {myMatches.length === 1 ? "match" : "matches"}
        </button>
      {/if}
      {#if answers.length}
        {#key identity + visible}
          <ScrollWords items={answers} stats={found} label="{word.type} {word.word}" let:visible={rows} let:before let:after>
            <ul style="padding-top:{before}px; padding-bottom:{after}px">
              {#each rows as match (match)}
                <li class="word-row" class:preview={match === current}>
                  {#if found?.has(match)}<strong>{match}</strong>{:else}{match}{/if}
                  <WordScore word={match} />
                  {#if found?.has(match)}
                    <small>{found.get(match).count.toLocaleString()} {found.get(match).count === 1 ? "fill" : "fills"} · Best grid {found.get(match).best}</small>
                  {/if}
                </li>
              {/each}
            </ul>
          </ScrollWords>
        {/key}
      {/if}
    {:else}
      <p
        contenteditable="true"
        type="text"
        bind:textContent={$clues[word.type][word.index]}
      />
    {/if}
  {/if}
</span>

<style>
  ul { padding: 0; margin: .25em 0 .5em 1em; list-style: none; }
  li { padding: .12em .3em; }
  li.preview { background: #eee7fc; box-shadow: inset 3px 0 #684399; }
  small { color: #514160; font: .9em sans-serif; }
  button[aria-expanded="true"] { text-decoration: underline; }
  .neighborhood {
    background-color: #ffc;
  }
  .current {
    background-color: #ff3;
  }
  p {
    border: 1px solid #ccc;
    min-width: 170px;
    min-height: 1em;
    padding: 15px;
    margin-left: 2em;
    margin-top: 0;
  }
  button {
    border: none;
    background: inherit;
  }

  button:hover {
    text-decoration: underline;
  }

  .complete {
    font-style: italic;
    color: #a77;
  }

  .complete.exists {
    font-style: bold;
    color: black;
  }

  span {
    font-size: small;
    font-family: monospace;
  }
</style>
