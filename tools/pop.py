"""Refresh annual chart snapshots and import missing pop culture fill."""
import argparse
import csv
import re
import unicodedata
from collections import defaultdict
from pathlib import Path
from urllib.request import Request, urlopen

CHARTS = Path('tools/charts.csv')
WORDS = Path('src/crossword_wordlist.txt')
URL = {'movie': 'https://www.boxofficemojo.com/year/{}/',
       'song': 'https://en.wikipedia.org/wiki/Billboard_Year-End_Hot_100_singles_of_{}'}


def chart(kind, year, cache):
    from bs4 import BeautifulSoup
    file = cache / f'{kind[0]}{year}' if cache else None
    if file and file.exists():
        data = file.read_bytes()
    else:
        request = Request(URL[kind].format(year), headers={'User-Agent': 'CrosswordConstructor/1.0 (github.com/thinkle/crossword-constructor)'})
        with urlopen(request, timeout=45) as response:
            data = response.read()
    soup = BeautifulSoup(data.decode(), 'html.parser')
    rows = {}
    remaining = 0
    for row in soup.select('table.wikitable tr' if kind == 'song' else 'table tr'):
        for ref in row.select('sup.reference'):
            ref.decompose()
        cells = row.find_all(['td', 'th'], recursive=False)
        if kind == "song" and len(cells) == 2 and remaining:
            cells.append(previous)
            remaining -= 1
        elif kind == "song" and len(cells) == 3:
            previous = cells[2]
            remaining = int(previous.get("rowspan", 1)) - 1
        if len(cells) < 3:
            continue
        number = cells[0].get_text(strip=True)
        if not number.isdigit() or not 1 <= int(number) <= 100:
            continue
        title = cells[1].get_text().strip().strip('"')
        if kind == "movie":
            title = cells[1].find("a").get_text(strip=True)
        artists = []
        if kind == 'song':
            artists = [a.get_text(strip=True) for a in cells[2].select('a') if a.get_text(strip=True)]
            if not artists:
                artists = [cells[2].get_text(strip=True)]
        rows[int(number)] = [kind, str(year), number, title, '|'.join(artists)]
    if len(rows) != 100:
        raise ValueError((kind, year, len(rows), set(range(1, 101)) - rows.keys()))
    return [rows[i] for i in range(1, 101)]


def refresh(years, cache):
    records = read_chart() if CHARTS.exists() else []
    records = [r for r in records if int(r[1]) not in years]
    for year in years:
        for kind in URL:
            records.extend(chart(kind, year, cache))
    with CHARTS.open('w', newline='') as f:
        out = csv.writer(f, lineterminator='\n')
        out.writerow(['kind', 'year', 'rank', 'title', 'artists'])
        out.writerows(sorted(records, key=lambda r: (r[1], r[0], int(r[2]))))


def read_chart():
    with CHARTS.open(newline='') as f:
        return list(csv.reader(f))[1:]


def grid_key(text):
    text = {'P!nk': 'Pink', 'Maroon 5': 'Maroon Five', '50 Cent': 'Fifty Cent',
            'Dan + Shay': 'Dan and Shay', 'Thunderbolts*': 'Thunderbolts'}.get(text, text)
    text = re.sub(r' (?i:\([^()]*remix\))$', '', text)
    text = text.replace('&', ' and ').replace('$', 's').replace('ø', 'o')
    text = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode()
    if re.search(r'\d|[*/+@=\[\]]', text):
        return ''
    return re.sub('[^A-Z]', '', text.upper())


def additions(records, existing):
    hits = defaultdict(list)
    for kind, year, rank, title, credits in records:
        for category, name in [(kind, title)] + [('artist', a) for a in credits.split('|') if a]:
            entry = grid_key(name)
            if entry in existing or not 3 <= len(entry) <= 21:
                continue
            if re.search('FUCK|SHIT|NIGG|BITCH|PUSSY|CUNT', entry):
                continue
            hits[category, entry].append((year, int(rank)))
    result = {}
    for (category, entry), rows in hits.items():
        best = min(rank for _, rank in rows)
        years = len({year for year, _ in rows})
        score = 45 if best <= 10 else 40 if best <= 40 else 35
        score += min(4, (years - 1) * 2 + (len(rows) - years))
        if len(entry) <= 4:
            score = 25
        if entry not in result or score > result[entry][0]:
            result[entry] = (score, category)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--refresh', type=int, nargs='+', help='replace these chart years')
    parser.add_argument('--cache', type=Path, help='optional directory of mYYYY and sYYYY HTML files')
    parser.add_argument('--apply', action='store_true', help='append new fill to bundled list')
    args = parser.parse_args()
    if args.refresh:
        refresh(sorted(set(args.refresh)), args.cache)
    existing = {re.sub('[^A-Z]', '', line.split(';')[0].upper())
                for line in WORDS.read_text().splitlines()}
    found = additions(read_chart(), existing)
    lines = [f'{word};{score}' for word, (score, _) in sorted(found.items())]
    if args.apply and lines:
        with WORDS.open('ab') as f:
            f.write(('\r\n'.join(lines) + '\r\n').encode())
    for line in lines:
        print(line)


if __name__ == '__main__':
    main()
