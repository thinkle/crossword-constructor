<script lang="ts">
  import ScrollWords from "./ScrollWords.svelte";
  import WordScore from "./WordScore.svelte";
  export let candidates: string[] = [];
  export let word: {type: string; indices: number[]; word: string};
  export let number: number;
  export let entries: Map<string, {count: number; best: number}>;
  export let offset: number;
  export let constrain: (indices: number[], answer: string) => void;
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
  <strong>{number} {word.type} · {entries.size.toLocaleString()} in fills</strong>
  {#if offset >= 0}
    <p>Square letters {#each frequencies as [letter, count]}<b>{letter}</b> {count.toLocaleString()} {/each}</p>
  {/if}
  <ScrollWords items={all} stats={entries} label="{word.type} answers" let:visible let:before let:after>
    <table>
      <thead><tr><th>Answer</th><th>Word score</th><th>Fills</th><th>Best grid</th><th></th></tr></thead>
      <tbody>
        {#if before}<tr aria-hidden="true" style="height:{before}px"><td colspan="5"></td></tr>{/if}
        {#each visible as answer (answer)}
          <tr class="word-row">
            <td class:found={entries.has(answer)}>{answer}</td>
            <td><WordScore word={answer} /></td>
            <td>{entries.get(answer)?.count.toLocaleString() ?? "—"}</td>
            <td>{entries.get(answer)?.best ?? "—"}</td>
            <td>{#if word.word.includes("?")}
              <button on:click={() => constrain(word.indices, answer)}>Fix &amp; solve</button>
            {/if}</td>
          </tr>
        {/each}
        {#if after}<tr aria-hidden="true" style="height:{after}px"><td colspan="5"></td></tr>{/if}
      </tbody>
    </table>
  </ScrollWords>
</div>

<style>
  .found { font-weight: bold; }
  .answers { min-width: 0; flex: 1 1 26em; font-size: .9em; }
  th { position: sticky; top: 0; background: #f4effb; }
  p { margin: .25em 0; white-space: nowrap; overflow-x: auto; }
  table { border-spacing: 0; width: 100%; text-align: left; }
  button { margin: 0; padding: .2em .4em; }
</style>
