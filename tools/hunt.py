"""Print missing WordNet entries as a pasteable custom list."""
import argparse
import re
from pathlib import Path

from rescore import key, wn, zipf_frequency


def candidates(topics, minimum, limit):
    existing = {key(line.split(';')[0]) for line in
                Path('src/crossword_wordlist.txt').read_text().splitlines()}
    topic = re.compile(r'\b(?:' + '|'.join(map(re.escape, topics)) + r')\b', re.I)
    found = {}
    for sense in wn.all_synsets():
        if topics:
            context = [sense.definition(), *sense.lemma_names()]
            for domain in sense.topic_domains():
                context.extend(domain.lemma_names())
            if not topic.search(' '.join(context).replace('_', ' ')):
                continue
        for lemma in sense.lemma_names():
            if not re.fullmatch('[a-z]+(?:[_-][a-z]+)*', lemma):
                continue
            entry = key(lemma)
            if entry in existing or not 3 <= len(entry) <= limit:
                continue
            phrase = lemma.replace('_', ' ')
            if entry != lemma.upper():
                # Component frequencies cannot establish a phrase's popularity.
                if topics:
                    found[entry] = (phrase, 45)
                continue
            z = zipf_frequency(lemma, 'en')
            if z >= minimum and entry not in found:
                found[entry] = (phrase, min(50, max(20, round(z * 10))))
    return found


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('topics', nargs='*', help='any matching domain or gloss term')
    parser.add_argument('--min-zipf', type=float, default=3.5)
    parser.add_argument('--max-length', type=int, default=15)
    args = parser.parse_args()
    for text, score in sorted(candidates(args.topics, args.min_zipf, args.max_length).values()):
        print(f'{text};{score}')
