# Word list overrides

`src/crossword_wordlist.txt` is the list the app loads. Score changes are not
made there by hand. They live in small files in `overrides/`, and
`tools/apply_overrides.py` writes them into the list:

```
python3 tools/apply_overrides.py          # apply every override file
python3 tools/apply_overrides.py --check  # fail if the list is out of date
```

Each file holds one `ENTRY;score` per line. Case, spaces and punctuation in
ENTRY are ignored, so `rocky iii;40` and `ROCKYIII;40` mean the same entry. A
line can end with a comment saying why:

```
ROCKYIII;40      # film title, fine fill
SUPERBOWLXLV;38  # real event, keep despite the numerals
```

Files apply in filename order and a later file wins. Each rule-based file
starts with a comment describing the rule that produced it.

| File | What it does |
| --- | --- |
| `10-demote-partials-abbreviations.txt` | Partials and abbreviation junk chosen by hand (ITUP, HWYS) |
| `20-demote-vowelless-abbreviations.txt` | Rare vowelless abbreviations capped at 28 (BHT, KGS) |
| `30-raise-idioms.txt` | Three-plus-word idioms from WordNet raised to 50 |
| `40-raise-common-words.txt` | Common English words raised to 40–45 by word frequency |
| `50-demote-junk-short.txt` | Rare non-dictionary short fill, repeated letters, bare Roman numerals |
| `90-hand-scores.txt` | Hand scores; applied last, so they beat every rule |

To keep an entry a rule demoted, or to rescore anything by hand, add it to
`90-hand-scores.txt` with a comment and run the script.

Bundled scores stay at 50 or below; the tests reserve higher scores for
custom lists.
