"""Trace bundled scores or compare them with a local inspector export."""
import argparse
import sys
from collections import defaultdict

from apply_overrides import LIST, key, override_rows


def parse(lines):
    # Like the app, normalize grid keys and let the last occurrence win.
    scores = {}
    for n, line in enumerate(lines, 1):
        line = line.strip().removesuffix('\\').strip()
        if not line:
            continue
        raw, sep, score = line.rpartition(';')
        if not sep or not key(raw):
            raise ValueError(f'line {n}: expected ENTRY;score')
        scores[key(raw)] = int(score)
    return scores


def reductions(local, bundled):
    return sorted((w for w, score in local.items() if w in bundled and score < bundled[w]),
                  key=lambda w: (local[w] - bundled[w], w))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('entries', nargs='*', help='words or quoted phrases to look up')
    parser.add_argument('--compare', type=argparse.FileType('r', encoding='utf8'),
                        help='list only downgrades from an inspector file or - for stdin')
    parser.add_argument('--short', action='store_true', help='list 3–5 letter entries at 40–49')
    args = parser.parse_args()
    if sum(map(bool, (args.entries, args.compare, args.short))) != 1:
        parser.error('choose entries, --compare, or --short')
    with LIST.open(encoding='utf8') as f:
        bundled = parse(f)
    history = defaultdict(list)
    for path, line, raw, score in override_rows():
        history[key(raw)].append(f'{path.name}:{line} ({score})')
    if args.compare:
        try:
            local = parse(args.compare)
        except ValueError as exc:
            parser.error(str(exc))
        entries = reductions(local, bundled)
    elif args.short:
        entries = sorted((w for w, score in bundled.items() if 3 <= len(w) <= 5 and 40 <= score < 50),
                         key=lambda w: (-bundled[w], w))
    else:
        entries = [key(raw) for raw in args.entries]
    for w in entries:
        score = str(bundled.get(w, 'absent'))
        if args.compare:
            score += f' -> {local[w]}'
        source = ' -> '.join(history[w]) or ('bundled only' if w in bundled else '')
        print(f'{w}\t{score}\t{source}')


if __name__ == '__main__':
    main()
