"""Emit names in registry order. The Worker and the static fallback use the same names."""
import csv
import json
from pathlib import Path
import sys

def rows():
    for path in sorted((Path(__file__).resolve().parents[2] / 'registry').glob('*.csv')):
        if path.name == 'changes.csv':
            continue
        with path.open(encoding='utf8') as file:
            for r in csv.DictReader(file):
                if r.get('active') != '0':
                    yield [r['id'], r['name']]

if __name__ == '__main__':
    json.dump(list(rows()), sys.stdout, ensure_ascii=False, separators=(',', ':'))
