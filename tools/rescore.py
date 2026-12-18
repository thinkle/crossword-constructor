"""Offline score calibration. Run from the repo root. See tools/README.md."""
import argparse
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


# Editorial choices take precedence over frequency estimates.
STANDOUTS = set("""
ALLBARKANDNOBITE BABYPROOFING BAILON BLISSFULLYUNAWARE BRUTALLYHONEST COLDSOBER
DRIVEAHARDBARGAIN FATCHANCE FISHFORCOMPLIMENTS GEEKOUT GEEKOUTON GOFIGURE GOHOGWILD
GOTOUCHGRASS GRINDOUT HEAVYHITTER HOGWILD INOVERHISHEAD INSIDEBASEBALL ISNTSHELOVELY
ITISWHATITIS MAKEWHOOPEE MAKINWHOOPEE MUSICTOMYEARS NICETRY PICKSIX PICKUPTHETAB
PIGSINABLANKET PLAYYOURCARDSRIGHT READTHETEALEAVES RINGABELL RUNOUTOFSTEAM RUNTHETABLE
SCANTILYCLAD SNEAKPEEK SPILLTHETEA STARANISE STONECOLDSOBER TOUCHGRASS VIBESHIFT
WITHBELLSON YOURMILEAGEMAYVARY
PINCHOFSALT APINCHOFSALT BLOOMTHESPICES CREAMTHEBUTTER FOLDINTHECHEESE
SEASONTOTASTE STIFFPEAKS UNTILGOLDENBROWN TYPETWOFUN
""".split())


# Short phrases, names and abbreviations that frequency misses.
FAMILIAR = set("REUP OHOH YOYO IMAC SNL CALC TREX ASIS NOGO IFSO EWOK DORA ELON YWCA EKES ESL SIMP".split())


def suggest(raw, old, lex):
    words, phrases, names = lex
    entry = key(raw)
    size = len(entry)
    if entry == 'EGGROCK' or entry in STANDOUTS or old > 50:
        return old, 'editorial', ''
    if entry in FAMILIAR and old in (25, 50):
        return 35, 'editorial', ''
    if entry == 'TOTHEHILT':
        return 45, 'editorial', ''
    if size <= 4:
        if old < 50:
            return old, 'existing short score', ''
        z = zipf_frequency(entry.lower(), 'en')
        if entry in words or (wn.synsets(entry.lower()) and entry not in names):
            return (40 if z >= 4.5 else 35 if z >= 3 else 30), 'short word', z
        if entry in names or z >= 3.5:
            return (35 if z >= 4 else 30), 'name or familiar short fill', z
        return 25, 'unrecognized short fill', z

    spaced = len(raw.split()) >= 2
    if size >= 7 and (spaced or entry in phrases and entry not in words and entry not in names):
        text = raw if spaced else phrases[entry]
        # Avoid giving obscure technical terms an automatic 45.
        minimum = min(zipf_frequency(t, 'en') for t in re.split(r'[- ]+', text))
        target = 45 if minimum >= 3.5 else 38 if minimum >= 3 else 32 if minimum >= 2.5 else 25
        return (target if old == 50 else max(old, target)), 'phrase', text
    if entry in words:
        z = zipf_frequency(entry.lower(), 'en')
        target = 40 if z >= 4 else 35 if z >= 3.5 else 30
        if old == 50:
            return target, 'word', z
        if z >= 3.5 and old < 35:
            return target, 'familiar word', z
    if old == 50:
        return (40 if size >= 8 else 35), 'other former maximum', ''
    return old, '', ''


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    lex = lexicon()
    path = Path('src/crossword_wordlist.txt')
    lines = path.read_bytes().decode().splitlines(keepends=True)
    changes = {}
    out = csv.writer(sys.stdout, delimiter='\t', lineterminator='\n')
    out.writerow(['entry', 'old', 'suggested', 'reason', 'evidence', 'bulk_import'])
    for i, line in enumerate(lines):
        raw, score = line.split(';')
        old = int(score)
        new, reason, evidence = suggest(raw, old, lex)
        if new != old:
            entry = key(raw)
            out.writerow([entry, old, new, reason, evidence, f'{entry};{new}'])
            changes[i] = raw + ';' + score.replace(str(old), str(new))
    if args.apply:
        path.write_bytes(''.join(changes.get(i, line) for i, line in enumerate(lines)).encode())


if __name__ == '__main__':
    main()
