# Review fill scores

Run in a Python 3.12 virtual environment from the repository root.

```sh
python -m pip install nltk==3.9.2 wordfreq==3.1.1
python -m nltk.downloader wordnet
python tools/rescore.py > review.tsv
```

The default run produces a TSV report. To rewrite the bundled dictionary
and save an audit of changed rows, run the following from a clean checkout.

```sh
python tools/rescore.py --apply > changes.tsv
git diff --stat
node tests/custom-wordlist.cjs
```

The pass preserves line order, including duplicate normalized keys (last
wins in the app). Browser overrides are separate. To reproduce the initial
pass, use the dictionary from commit 7011fe4 as input.

* Six editorial favorites retain 50. Other former 50s are reassessed.
  Short entries use English Zipf frequency, WordNet membership, names and
  inflections. Unrecognized low-frequency short fill drops to 25. A small
  set of familiar exceptions is kept above the grid cutoff.
* Longer familiar words below 35 can rise to 35 or 40. Longer former
  maximums without lexical evidence receive 35 or 40 based on length.
* For spaced entries and WordNet compounds of seven or more grid letters,
  the least frequent component suggests a score of 25, 32, 38 or 45.
  Existing scores below 50 can only rise under this phrase rule. Component
  frequency is a heuristic and can underrate idioms or overrate jargon.

WordNet and wordfreq are offline tools only.

## Hunt for missing entries

Run from the repository root after the setup above.

```sh
python tools/hunt.py --min-zipf 3.5 > missing.txt
python tools/hunt.py baseball football > sports.txt
python tools/hunt.py music jazz --max-length 21 > music.txt
```

Without topics this lists missing lowercase WordNet words. With topics it
also includes phrases matching any topic in a definition, lemma or subject
domain. The length range defaults to 3–15 grid letters. Single words get
ten times English Zipf frequency rounded and clamped to 20–50. Phrases
get a provisional 45. Review for unwanted language and incidental matches
before pasting into Bulk Add. Existing bundled entries are skipped.
Personal words are browser-local and cannot be checked by this tool.

Unscored custom imports default to 60. Explicit scores win. Scores above
50 get priority in solver branching, with average fill score breaking ties.
This is a preference, not a requirement to include every theme word.
Keep the grid minimum at 30 for ordinary crossings.
