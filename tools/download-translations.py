#!/usr/bin/env python3
"""Download the 8 translation texts the site shows, byte-exact, into data/translations/.

Each file is the raw response body of https://api.alquran.cloud/v1/surah/{n}/{edition},
saved unchanged. Nothing is edited or reformatted: the site stores the text, it never rewrites it.
"""
import json, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'translations'
EDITIONS = ['en.sahih', 'ru.kuliev', 'tr.vakfi', 'zh.jian', 'fa.fooladvand', 'fr.hamidullah', 'ur.jalandhry', 'uz.sodik']
BASE = 'https://api.alquran.cloud/v1/surah'


def fetch(args):
    edition, n = args
    url = f'{BASE}/{n}/{edition}'
    last = None
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'MishkatDataFetch/1.0 (+https://quran-meshkah.pages.dev)'})
            with urllib.request.urlopen(req, timeout=45) as r:
                body = r.read()
            doc = json.loads(body)
            if doc.get('code') != 200 or not isinstance(doc.get('data', {}).get('ayahs'), list):
                raise ValueError('unexpected payload')
            path = OUT / edition / f'{n:03d}.json'
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(body)
            return (edition, n, len(body), len(doc['data']['ayahs']), None)
        except Exception as e:
            last = str(e)
            time.sleep(1.5 * (attempt + 1))
    return (edition, n, 0, 0, last)


def main():
    jobs = [(e, n) for e in EDITIONS for n in range(1, 115)]
    done = 0
    total = 0
    errors = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        for edition, n, size, ayahs, err in pool.map(fetch, jobs):
            if err:
                errors.append(f'{edition}/{n}: {err}')
            else:
                done += 1
                total += size
    print(json.dumps({'files': done, 'bytes': total, 'errors': errors[:10], 'error_count': len(errors)}, ensure_ascii=False))
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
