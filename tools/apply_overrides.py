#!/usr/bin/env python3
"""Apply wordlist/overrides/*.txt to src/crossword_wordlist.txt.

Each override file holds `ENTRY;score` lines, optionally followed by a
`# comment` saying why (blank lines and lines starting with `#` are ignored).
A tier header such as `[familiar = 46]` gives every following bare `ENTRY`
line (no `;score`) that score, until the next header, so a whole group can
be rescored by editing one number. Files are applied in filename order, so a later file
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

def override_rows():
    for path in sorted(OVERRIDES.glob('*.txt')):
        tier = None
        for n, line in enumerate(path.read_text(encoding='utf8').splitlines(), 1):
            line = line.split('#', 1)[0].strip()
            if not line:
                continue
            if line.startswith('['):
                header = re.fullmatch(r'\[\s*([^\]=]+?)\s*=\s*(\d+)\s*\]', line)
                if not header:
                    sys.exit(f'{path.name}:{n}: tier header must look like [name = 40], got {line!r}')
                tier = int(header.group(2))
                continue
            raw, sep, score = line.rpartition(';')
            if not sep:
                raw, score = line, tier
                if score is None:
                    sys.exit(f'{path.name}:{n}: {line!r} has no score and no tier header above it')
            elif not raw or not score.strip().isdigit():
                sys.exit(f'{path.name}:{n}: expected ENTRY;score, got {line!r}')
            yield path, n, raw, int(score)


def load_overrides():
    return {key(raw): (raw, score) for _, _, raw, score in override_rows()}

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
