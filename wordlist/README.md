# Word list overrides

`src/crossword_wordlist.txt` is the list the app loads. Score changes are not
made there by hand. They live in small files in `overrides/`, and
`tools/apply_overrides.py` writes them into the list:

```
python3 tools/apply_overrides.py          # apply every override file
python3 tools/apply_overrides.py --check  # fail if the list is out of date
```

You can also skip the script: when you push a change to any file under
`wordlist/` (including an edit made in GitHub's web editor or phone app),
the *Apply word list overrides* GitHub Action runs it, runs the word-list
tests, and commits the regenerated `src/crossword_wordlist.txt` to the same
branch a minute or so later. Pull before editing locally again.

Each file holds one `ENTRY;score` per line. Case, spaces and punctuation in
ENTRY are ignored, so `rocky iii;40` and `ROCKYIII;40` mean the same entry. A
line can end with a comment saying why:

```
ROCKYIII;40      # film title, fine fill
SUPERBOWLXLV;38  # real event, keep despite the numerals
```

A file can also group entries under tier headers. Bare lines take the score of
the header above them, so a whole tier is rescored by changing one number:

```
[familiar = 46]
as soon as I can
cup of tea
```

Files apply in filename order and a later file wins. Each rule-based file
starts with a comment describing the rule that produced it.

| File | What it does |
| --- | --- |
| `10-demote-partials-abbreviations.txt` | Partials and abbreviation junk chosen by hand (ITUP, HWYS) |
| `20-demote-vowelless-abbreviations.txt` | Rare vowelless abbreviations capped at 28 (BHT, KGS) |
| `40-raise-common-words.txt` | Common English words raised to 38–42 by word frequency |
| `45-raise-uncommon-dictionary-words.txt` | Real but uncommon words raised from 28–34 to 35 |
| `50-demote-junk-short.txt` | Rare non-dictionary short fill, repeated letters, bare Roman numerals |
| `55-demote-rare-short.txt` | Hand-reviewed rare short words (ABYSM, AGIOS, SEGAR) held at 28 |
| `60-phrases.txt` | Every phrase, in tiers: standout 50, familiar 46, solid 43, fair 37 |
| `62-phrasal-verbs.txt` | Short phrasal verbs and two-word phrases (GO OFF, ON ME, UP TO) at 44, plainer ones at 40 |
| `65-glue.txt` | Boring-but-fair short glue (APE, DNA, PTA, ESTA) at 38 |
| `66-foreign-basics.txt` | Foreign words every solver knows (HOLA, OUI, UNO, OEUF) at 40 |
| `70-crosswordese.txt` | Puzzle-only fill (ESNE, ETUI, ABACI) held at 30, below every real word |
| `75-short-fill.txt` | Reviewed 3–5 letter fragments, abbreviations and specialist fill at 25, 30 or 35 |
| `80-offensive.txt` | Slurs, held at 10 below the default solver floor |
| `90-hand-scores.txt` | Hand scores; applied last, so they beat every rule |

The common-word pass raises words to at most 42. Older scores can still be
higher. The `familiar` phrase tier sits at 46. To move a phrase, move its line to
another tier in `60-phrases.txt`.
| `62-phrasal-verbs.txt` | Short phrasal verbs and two-word phrases (GO OFF, ON ME, UP TO) at 44, plainer ones at 40 |
| `65-glue.txt` | Boring-but-fair short glue (APE, DNA, PTA, ESTA) at 38 |
| `66-foreign-basics.txt` | Foreign words every solver knows (HOLA, OUI, UNO, OEUF) at 40 |

Removing a line from an override file does not restore the entry's old score;
give it the score you want instead.

To keep an entry a rule demoted, or to rescore anything by hand, add it to
`90-hand-scores.txt` with a comment and run the script.

Bundled scores stay at 50 or below; the tests reserve higher scores for
custom lists.

## Review short fill

Run these from the repository root after applying overrides.

```
python3 tools/audit_fill.py IBOS MINS MGMT "bet on"
python3 tools/audit_fill.py --short > /tmp/short-fill.tsv
python3 tools/audit_fill.py --compare /path/to/inspector.txt
```

The columns show the grid key, current bundled score and matching overrides
in application order. The final override wins. “Bundled only” means no
override currently matches. The original score before an override requires
Git history.

`--short` lists 3–5 letter entries scored 40–49, highest first.
`--compare` accepts one ENTRY;score per line with optional trailing
backslashes. It lists only local reductions, largest first, so theme boosts
and already adopted scores stay out of the review. Use `-` for standard
input. The audit only reads files and never imports personal scores.
