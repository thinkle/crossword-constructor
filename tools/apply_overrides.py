#!/usr/bin/env python3
"""Apply wordlist/overrides/*.txt to src/crossword_wordlist.txt.

Each override file holds `ENTRY;score` lines, optionally followed by a
`# comment` saying why (blank lines and lines starting with `#` are ignored). Files are applied in filename order, so a later file
wins; keep hand scores in the highest-numbered file. An override sets the
score of every line whose letters match the entry, keeping that line's
spelling and spacing. Entries not in the list are appended.

  python3 tools/apply_overrides.py          # rewrite the list in place
  python3 tools/apply_overrides.py --check  # exit 1 if the list is stale
"""
import re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIST = ROOT / 'src' / 'crossword_wordlist.txt'
OVERRIDES = ROOT / 'wordlist' / 'overrides'

def key(raw):
    return re.sub('[^A-Za-z]', '', raw).upper()

def load_overrides():
    scores = {}
    for path in sorted(OVERRIDES.glob('*.txt')):
        for n, line in enumerate(path.read_text(encoding='utf8').splitlines(), 1):
            line = line.split('#', 1)[0].strip()
            if not line:
                continue
            raw, _, score = line.rpartition(';')
            if not raw or not score.strip().isdigit():
                sys.exit(f'{path.name}:{n}: expected ENTRY;score, got {line!r}')
            scores[key(raw)] = (raw, int(score))
    return scores

def apply(text, scores):
    out, seen = [], set()
    for line in text.splitlines(keepends=True):
        body = line.rstrip('\r\n')
        ending = line[len(body):]
        raw, sep, score = body.rpartition(';')
        k = key(raw) if sep else ''
        if k in scores:
            seen.add(k)
            body = f'{raw};{scores[k][1]}'
        out.append(body + ending)
    newline = '\r\n' if '\r\n' in text else '\n'
    if out and not out[-1].endswith(('\n', '\r')):
        out[-1] += newline
    for k, (raw, score) in scores.items():
        if k not in seen:
            out.append(f'{raw};{score}{newline}')
    return ''.join(out)

def main():
    text = LIST.read_bytes().decode('utf8')
    result = apply(text, load_overrides())
    if '--check' in sys.argv:
        if result != text:
            sys.exit('src/crossword_wordlist.txt is out of date: run tools/apply_overrides.py')
        print('word list matches overrides')
    elif result != text:
        LIST.write_bytes(result.encode('utf8'))
        print('updated src/crossword_wordlist.txt')
    else:
        print('no changes')

if __name__ == '__main__':
    main()
