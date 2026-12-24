"""List the numbers a person can look up: each one its author found on a page. A spreadsheet's cell is a machine's job.

Usage: python3 -I scripts/readable.py <places folder> <folder to write>. One file for each state.
The site makes the same key from proof.json: place, measure, category and period, with a | between them.
"""
import json
from pathlib import Path
import re
import sys


def number(text):
    said = re.sub(r'[\s$%,]', '', str(text)).replace('\u2212', '-').replace('\u2013', '-')
    match = re.fullmatch(r'\(?-?(\d+(?:\.\d+)?|\.\d+)-?\)?', said)
    return match and float(match[1]) * (-1 if said[0] in '(-' or said[-1] == '-' else 1)


def readable(folder, source):
    owner = source.rpartition('/')[0]
    found = {}
    for c in json.loads((folder / 'proof.json').read_text(encoding='utf-8')).get('checks', []):
        printed = number(c.get('as_printed', ''))
        if printed is None or any(c.get(k) for k in ('sheet', 'cell', 'row', 'file')):
            continue
        key = '|'.join([c.get('place', owner), c['measure'], c.get('category', ''), c['period']])
        found.setdefault(key, [printed, c.get('times', 1)])
    return found


def main(places, out):
    states = {}
    for proof in sorted(places.rglob('proof.json')):
        source = proof.parent.relative_to(places).as_posix()
        found = readable(proof.parent, source)
        if found:
            states.setdefault(source.partition('/')[0], {})[source] = found
    out.mkdir(parents=True, exist_ok=True)
    for state, sources in states.items():
        (out / (state + '.json')).write_text(json.dumps(sources, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]))
