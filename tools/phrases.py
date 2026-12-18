"""Review missing phrases and contiguous song-title fragments. Never edits fill."""
import argparse
import re
from pathlib import Path
from zipfile import ZipFile

from pop import WORDS, chart, read_chart


def key(text):
    return re.sub('[^A-Z]', '', text.upper())


def titles(records):
    for kind, year, _, title, _ in records:
        if kind != 'song':
            continue
        # Never splice across subtitles or silently drop numerals.
        for part in re.split(r'[()/+:;]|\s[-–—]\s', title.replace('&', ' and ')):
            words = part.split()
            for start in range(len(words)):
                for end in range(start + 2, len(words) + 1):
                    phrase = ' '.join(words[start:end])
                    if re.fullmatch(r"[A-Za-z'’ ,!?.-]+", phrase):
                        yield phrase, f'{year} | {title}'


def wordnet(path):
    with ZipFile(path) as archive:
        for pos in ('noun', 'verb', 'adj', 'adv'):
            with archive.open('wordnet/index.' + pos) as index:
                for line in index:
                    if line.startswith(b' '):
                        continue
                    lemma = line.decode().split()[0]
                    if re.fullmatch(r"[a-z]+(?:_[a-z]+)+", lemma):
                        yield lemma.replace('_', ' '), 'WordNet ' + pos


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pattern', type=str.upper, help='grid pattern, e.g. ??KEON??')
    parser.add_argument('--contains', default='', help='letters or phrase to search for')
    parser.add_argument('--wordnet', type=Path, help='NLTK wordnet.zip')
    parser.add_argument('--year', type=int, action='append', default=[], help='extra Wikipedia chart year')
    parser.add_argument('--cache', type=Path, help='optional directory with sYYYY HTML files')
    parser.add_argument('--below', type=int, help='also show existing entries below this score')
    args = parser.parse_args()
    if args.pattern and not re.fullmatch('[A-Z?]+', args.pattern):
        parser.error('use letters and ? only')
    scores = {key(w): int(s) for w, s in (line.split(';') for line in WORDS.read_text().splitlines())}
    records = read_chart()
    for year in sorted(set(args.year)):
        records.extend(chart('song', year, args.cache))
    sources = [titles(records)]
    if args.wordnet:
        sources.append(wordnet(args.wordnet))
    found = {}
    for source in sources:
        for phrase, origin in source:
            grid = key(phrase)
            if not 5 <= len(grid) <= 21 or key(args.contains) not in grid:
                continue
            if args.pattern and not re.fullmatch(args.pattern.replace('?', '.'), grid):
                continue
            if grid in scores and (args.below is None or scores[grid] >= args.below):
                continue
            found.setdefault(grid, (phrase, origin))
    print('grid\tphrase\tcurrent_score\texample_source')
    for grid, (phrase, origin) in sorted(found.items()):
        print(grid, phrase, scores.get(grid, ''), origin, sep='\t')


if __name__ == '__main__':
    main()
