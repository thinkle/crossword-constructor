<script lang="ts">
  import WordScore from "./WordScore.svelte";
  export let candidates: string[] = [];
  export let word: {type: string; indices: number[]; word: string};
  export let number: number;
  export let entries: Map<string, {count: number; best: number}>;
  export let offset: number;
  export let constrain: (indices: number[], answer: string) => void;
  let page = 0;
  const size = 8;
  let viewport: HTMLDivElement;
  function showPage(next: number) {
    page = next;
    if (viewport) viewport.scrollTop = 0;
  }
  let query = "";
  // Keep discovery order so a live update never moves a button under the pointer.
  let previous: typeof entries;
  let previousCandidates: string[];
  let order = new Set<string>();
  function ordered(data: typeof entries, matches: string[]) {
    if (previous !== data || previousCandidates !== matches) {
      order = new Set([...data.keys(), ...matches]);
      previous = data;
      previousCandidates = matches;
    } else {
      for (const answer of data.keys()) order.add(answer);
    }
    return [...order];
  }
  $: all = ordered(entries, candidates);
  $: answers = all.filter(answer => answer.includes(query.trim().toUpperCase()));
  $: if (page * size >= answers.length && page) showPage(0);
  $: frequencies = lettersAt(entries, offset);

  function lettersAt(data: typeof entries, position: number) {
    const counts = new Map<string, number>();
    if (position >= 0) {
      for (const [answer, stat] of data) {
        const letter = answer[position];
        counts.set(letter, (counts.get(letter) || 0) + stat.count);
      }
    }
    return [...counts].sort((a,b) => b[1] - a[1]);
  }
</script>

<div class="answers">
  <div class="toolbar">
    <strong>{number} {word.type} · {entries.size.toLocaleString()} in fills</strong>
    {#if all.length > size || query}
      <input aria-label="Filter {word.type} answers" placeholder="Filter answers" bind:value={query} on:input={() => showPage(0)} />
    {/if}
    {#if answers.length > size}
      <nav aria-label="{number} {word.type} answer pages">
        <button disabled={!page} on:click={() => showPage(page - 1)}>Previous</button>
        <span aria-live="polite">{page + 1} / {Math.ceil(answers.length / size)}</span>
        <button disabled={(page + 1) * size >= answers.length} on:click={() => showPage(page + 1)}>Next</button>
      </nav>
    {/if}
  </div>
  {#if offset >= 0}
    <p>Square letters {#each frequencies as [letter, count]}<b>{letter}</b> {count.toLocaleString()} {/each}</p>
  {/if}
  <div class="viewport" class:paged={answers.length > size} bind:this={viewport}>
    <table>
      <thead><tr><th>Answer</th><th>Word score</th><th>Fills</th><th>Best grid</th><th></th></tr></thead>
      <tbody>
        {#each answers.slice(page * size, (page + 1) * size) as answer (answer)}
          <tr>
            <td class:found={entries.has(answer)}>{answer}</td>
            <td><WordScore word={answer} /></td>
            <td>{entries.get(answer)?.count.toLocaleString() ?? "—"}</td>
            <td>{entries.get(answer)?.best ?? "—"}</td>
            <td>{#if word.word.includes("?")}
              <button on:click={() => constrain(word.indices, answer)}>Fix &amp; solve</button>
            {/if}</td>
          </tr>
        {:else}
          <tr><td colspan="5">No matching answers</td></tr>
        {/each}
      </tbody>
    </table>
  </div>
</div>

<style>
  .found { font-weight: bold; }
  .answers { min-width: 0; flex: 1 1 26em; font-size: .9em; }
  .toolbar, nav { display: flex; align-items: center; gap: .4em; }
  .toolbar { flex-wrap: wrap; }
  nav { margin-left: auto; }
  nav span { min-width: 4em; text-align: center; }
  input { width: 8em; }
  .viewport { max-height: max(9em, 24vh); overflow: auto; overflow-anchor: none; }
  .paged { height: max(9em, 24vh); }
  th { position: sticky; top: 0; background: #f4effb; }
  p { margin: .25em 0; white-space: nowrap; overflow-x: auto; }
  table { width: 100%; text-align: left; }
  button, input { margin: 0; padding: .2em .4em; }
</style>
