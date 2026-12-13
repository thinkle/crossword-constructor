# Review fill scores

Run in a Python 3.12 virtual environment from the repository root.

```sh
python -m pip install nltk==3.9.2 wordfreq==3.1.1
python -m nltk.downloader wordnet
python tools/rescore.py > review.tsv
```

The report compares the bundled scores with suggestions. It never edits the
dictionary or reads browser data. Filter by reason, review the evidence,
and paste only approved cells from the last column into the bulk word list.
Check existing personal scores before importing.

* Explicitly spaced entries and lowercase WordNet compounds of seven or more
  letters get a suggested minimum of 45. Matching uses the same A–Z key as
  the grid. A match can still be technical, ambiguous or an awkward fragment.
* For lowercase WordNet words, wordfreq's English Zipf frequency measures
  familiarity. Common short 50s move to 35–40. Familiar longer words below
  35 move to 35–40. Neither rule estimates how fun a clue will be.
* Rare short 50s without WordNet recognition are flagged for review at 25.
  Check names, slang and abbreviations carefully. A missing entry proves little.
* Add missing titles and idioms as spaced lines with explicit scores. This
  tool only reviews existing entries. It never invents phrases by splitting
  strings or estimates phrase frequency from individual words.

WordNet and wordfreq are offline tooling dependencies only. The browser
continues to use the bundled scores and personal overrides.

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
