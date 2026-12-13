"""Offline review only. Run from the repo root. See tools/README.md."""
import csv
import re
import sys
from pathlib import Path

from nltk.corpus import wordnet as wn
from wordfreq import zipf_frequency


def key(text):
    return re.sub('[^A-Z]', '', text.upper())


def lexicon():
    words, phrases, names = set(), {}, set()
    for synset in wn.all_synsets():
        for lemma in synset.lemma_names():
            entry = key(lemma)
            if lemma.lower() != lemma:
                names.add(entry)
            elif re.fullmatch('[a-z]+', lemma):
                words.add(entry)
            elif re.fullmatch('[a-z]+(?:[_-][a-z]+)+', lemma):
                phrases[entry] = lemma.replace('_', ' ')
    return words, phrases, names


def suggest(raw, old, lex):
    words, phrases, names = lex
    entry = key(raw)
    # Preserve explicit boundaries before the app strips punctuation.
    if len(entry) >= 7 and len(raw.split()) >= 2:
        return max(old, 45), 'spaced phrase', raw
    if entry in words:
        z = zipf_frequency(entry.lower(), 'en')
        if len(entry) <= 4 and old == 50 and z >= 4:
            return (40 if z >= 4.5 else 35), 'common short word', z
        if len(entry) >= 5 and z >= 3.5 and old < 35:
            return (40 if z >= 4 else 35), 'familiar word', z
        return old, 'word', z
    if len(entry) >= 7 and entry in phrases and entry not in names:
        return max(old, 45), 'WordNet phrase', phrases[entry]
    if len(entry) in (3, 4) and old == 50 and entry not in names:
        z = zipf_frequency(entry.lower(), 'en')
        if z < 2.5 and not wn.synsets(entry.lower()):
            return 25, 'review rare short fill', z
    return old, '', ''


def main():
    lex = lexicon()
    entries = {}
    for line in Path('src/crossword_wordlist.txt').read_text().splitlines():
        raw, score = line.split(';')
        entries[key(raw)] = raw, int(score)
    out = csv.writer(sys.stdout, delimiter='\t', lineterminator='\n')
    out.writerow(['entry', 'old', 'suggested', 'reason', 'evidence', 'bulk_import'])
    for entry, (raw, old) in entries.items():
        new, reason, evidence = suggest(raw, old, lex)
        if new != old:
            out.writerow([entry, old, new, reason, evidence, f'{entry};{new}'])


if __name__ == '__main__':
    main()
