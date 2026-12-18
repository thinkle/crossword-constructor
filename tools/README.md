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

* Editorial favorites in `STANDOUTS` retain 50. Other former 50s are reassessed.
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
get a provisional 25 until reviewed for familiarity as a whole. Review for unwanted language and incidental matches
before pasting into Bulk Add. Existing bundled entries are skipped.
Personal words are browser-local and cannot be checked by this tool.

Unscored custom imports default to 60. Explicit scores win. Scores above
50 get priority in solver branching, with average fill score breaking ties.
This is a preference, not a requirement to include every theme word.
Keep the grid minimum at 30 for ordinary crossings.

## Movies, songs and recording artists

The 2006–2026 snapshot in `tools/charts.csv` combines the first 100 rows of
each [Box Office Mojo domestic calendar year](https://www.boxofficemojo.com/year/2025/)
and [Billboard Year-End Hot 100](https://en.wikipedia.org/wiki/Billboard_Year-End_Hot_100_singles_of_2025)
as listed on Wikipedia. Replace 2025 in those links with any chart year.
2026 is a snapshot and should be refreshed after the calendar year closes.
Artists come from song credits, including featured performers, so they
share the song's rank. This is not an independent artist chart.
The scraper uses linked names where available and can miss unlinked guests.

Run from the repository root. Preview and apply use the saved CSV offline.
Only refreshing needs Beautiful Soup and network access.

```sh
python -m pip install beautifulsoup4
python tools/pop.py --refresh 2026 > preview.txt
python tools/pop.py --apply
```

Refresh replaces the specified years after checking for 100 ranks on each
chart. Apply appends only new keys, preserving all existing editorial scores.
Repeated years add two points each and additional hits within a year add
one, up to four extra points. Best ranks 1–10, 11–40 and 41–100 start at
45, 40 and 35. This estimates chart prominence, not current recognition.
Three- and four-letter additions get 25. The highest score wins across
categories. Grid keys must be 3–21 letters. Skip ambiguous numbers and
symbols except for explicit spelling rules. Check the preview for odd
credits, sensitive titles and unusual spellings before importing.

## Find phrases and song-title fragments

Run `python tools/phrases.py` from the repository root for a tab-separated
review list. The default is offline and uses the song rows of `charts.csv`.
Each suggestion contains at least two adjacent words and 5–21 grid letters.
Search a grid with one `?` per unknown letter, or look for a phrase anywhere.

```sh
python tools/phrases.py --pattern 'IN???R???'
python tools/phrases.py --contains 'in the' --below 35
python tools/phrases.py --year 1985 --contains 'take on'
python tools/phrases.py --wordnet ~/nltk_data/corpora/wordnet.zip --contains 'family'
```

Each optional `--year` uses the Wikipedia song chart reader described above
(Beautiful Soup required). Use `--cache DIRECTORY` with saved HTML named
`s1985`, for example, to avoid repeat requests. Missing files trigger a fetch.
The optional [WordNet archive](https://github.com/nltk/nltk_data/blob/gh-pages/packages/corpora/wordnet.zip)
adds complete multiword lemmas, not fragments of definitions. See
`WORDNET-LICENSE.txt`. No NLTK installation is needed for this command.

Existing grid keys are hidden unless their bundled score falls below
`--below`. Each key appears once with an example source. Browser overrides
are not included. Review spelling, recognizability and whether you can
write a good clue before adding anything. A title fragment can be
grammatical nonsense. The tool never changes the dictionary.

The first curated expansion included hand-picked expressions, WordNet
phrases, and titles and partials reviewed against the existing snapshot
and Wikipedia year-end Hot 100 charts for 1960–1969, 1972, 1975, 1978,
1981, 1984, 1987, 1990, 1993, 1996, 1999, 2002 and 2005. Scores are
editorial. Most partials and slang start at 35, familiar phrases at 40
and especially recognizable titles at 45.

## Idioms and proverbs

Sources for the idiom pass were [7ESL's idiom index](https://7esl.com/list-of-idioms/)
and Wikipedia contributors' [List of proverbial phrases](https://en.wikipedia.org/wiki/List_of_proverbial_phrases)
([history](https://en.wikipedia.org/w/index.php?title=List_of_proverbial_phrases&action=history),
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)).
The pass selected expressions up to 21 grid letters, split alternatives,
adapted dictionary placeholders to conversational forms, and added familiar
parts of longer sayings. It also included independently chosen collocations,
phrasal verbs and conversational responses. No definitions or examples
were imported.

A 50 rewards a particularly satisfying turn of phrase that sounds natural
when spoken and feels surprising in a grid. Keep these keys in
`tools/rescore.py` under `STANDOUTS` to preserve them during calibration.
Scores above 50 are reserved for user theme entries.

## Proper names and titles

The [source list](proper-noun-sources.md) records the Wikipedia tables consulted
for the names expansion. The lookup file [proper-nouns.tsv](proper-nouns.tsv)
covers new and upgraded keys in this pass only. It is an offline editorial
aid. The application still reads scores from `src/crossword_wordlist.txt`.
Use a grid key to look up its display spelling, review category and source
numbers. A key can have several meanings. A source number indicates a
matching normalized key in a table, not proof of a particular clue.

The pass separated award nominees, credited roles and titles, removed notes
and disambiguators, folded accents to ASCII, and treated an ampersand
between words as AND. Numeric titles need manual spelling. The review
included selected showrunners, surnames, and characters beyond the tables.
A writing nomination alone does not establish that somebody was a showrunner.

Repeated nominations and inclusion on prominent lists helped prioritize
candidates. Unfamiliar credits often start below 30. Recognizable names and
titles generally score 35–45. The pass never lowered an existing score or
assigned a new 50. For duplicate keys only the last source row was updated.

## Food, literature and Concord

The food pass used Wikipedia contributors' [List of chefs](https://en.wikipedia.org/wiki/List_of_chefs),
[List of Indian dishes](https://en.wikipedia.org/wiki/List_of_Indian_dishes),
[List of American sandwiches](https://en.wikipedia.org/wiki/List_of_American_sandwiches)
and [Concord, Massachusetts](https://en.wikipedia.org/wiki/Concord,_Massachusetts)
([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)), with editorial
additions for cookbook authors, titles, foods, literature and New England places.
The pass folded accents to ASCII, kept grid keys up to 21 letters, and used
common variants where initial letters or articles differ. Less familiar
chef names start at 26. Named favorites and familiar dishes generally score
40–47. Local scores reflect a Concord-area audience. The dictionary is
bundled, so the same scores apply to all users without browser overrides.
