<script lang="ts">
  export let word: {type: string; indices: number[]; word: string};
  export let number: number;
  export let entries: Map<string, {count: number; best: number}>;
  export let offset: number;
  export let constrain: (indices: number[], answer: string) => void;
  let page = 0;
  const size = 8;
  let query = "";
  // Keep discovery order so a live update never moves a button under the pointer.
  $: answers = [...entries].filter(([answer]) => answer.includes(query.trim().toUpperCase()));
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

<div>
  <strong>{number} {word.type} · {entries.size.toLocaleString()} distinct</strong>
  {#if offset >= 0}
    <p>Square letters {#each frequencies as [letter, count]}<b>{letter}</b> {count.toLocaleString()} {/each}</p>
  {/if}
  {#if entries.size > size}
    <input aria-label="Filter {word.type} answers" placeholder="Filter answers" bind:value={query} on:input={() => page = 0} />
  {/if}
  <table>
    <thead><tr><th>Answer</th><th>Fills</th><th>Best score</th><th></th></tr></thead>
    <tbody>
      {#each answers.slice(page * size, (page + 1) * size) as [answer, stat] (answer)}
        <tr><td>{answer}</td><td>{stat.count.toLocaleString()}</td><td>{stat.best}</td>
          <td>{#if word.word.includes("?")}
            <button on:click={() => constrain(word.indices, answer)}>Fix &amp; solve</button>
          {/if}</td>
        </tr>
      {:else}
        <tr><td colspan="4">No matching answers</td></tr>
      {/each}
    </tbody>
  </table>
  {#if answers.length > size}
    <button disabled={!page} on:click={() => page--}>Previous</button>
    {page + 1} / {Math.ceil(answers.length / size)}
    <button disabled={(page + 1) * size >= answers.length} on:click={() => page++}>Next</button>
  {/if}
</div>

<style>
  div { flex: 1 1 18em; font-size: .9em; }
  p { margin: .25em 0; }
  table { width: 100%; text-align: left; }
  button, input { margin: 0; padding: .2em .4em; }
</style>
