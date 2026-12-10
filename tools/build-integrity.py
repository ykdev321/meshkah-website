#!/usr/bin/env python3
"""Build the SHA-256 manifest and the small-chunk copies of the protected text.

Protected text = Quran text, mushaf page layouts (Quran words), tafsir, hadith.
This script only READS those files. It writes:
  data/integrity/manifest.json   file -> {size, sha256}   (its own sha256 is pinned in service-worker.js)
  data/integrity/chunks.json     file -> chunk list with a sha256 per chunk
  data/chunks/<id>/<n>.bin       exact byte slices of each protected file (default 1 MB)

Why chunk files: Cloudflare Pages ignores HTTP Range requests, so a ~1 MB slice
can only be fetched if it exists as its own static file.

Usage: python3 tools/build-integrity.py [--chunk-bytes 1048576] [--check]
  --check  rebuild in memory and fail if the committed outputs differ (no writes).
"""
import argparse, hashlib, json, math, re, shutil, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'data'

def protected_files():
    out = [DATA / 'quran.json', DATA / 'verse-to-page.json']
    out += sorted((DATA / 'pages').glob('page-*.json'))
    out += sorted((DATA / 'tafsir').glob('*.json'))
    out += sorted((DATA / 'hadith').glob('ara-*.min.json'))
    out += [DATA / 'hadith' / 'nawawi40.json']
    out += sorted((DATA / 'translations').glob('*/*.json'))
    return [p for p in out if p.exists()]

def file_id(rel):
    s = rel[len('data/'):]
    s = re.sub(r'\.json$', '', s)
    return s.replace('/', '-')

def sha(b):
    return hashlib.sha256(b).hexdigest()

def canon(obj):
    return (json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(',', ':')) + '\n').encode('utf-8')

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--chunk-bytes', type=int, default=1048576)
    ap.add_argument('--check', action='store_true')
    a = ap.parse_args()
    cb = a.chunk_bytes
    files, chunks, slices = {}, {}, {}
    for p in protected_files():
        rel = p.relative_to(ROOT).as_posix()
        b = p.read_bytes()
        fid = file_id(rel)
        files[rel] = {'size': len(b), 'sha256': sha(b)}
        parts = [b[i:i + cb] for i in range(0, len(b), cb)] or [b'']
        assert b''.join(parts) == b
        chunks[rel] = {'id': fid, 'size': len(b), 'sha256': sha(b), 'chunks': [sha(x) for x in parts]}
        slices[fid] = parts
    chunks_doc = canon({'version': 1, 'chunkBytes': cb, 'files': chunks})
    chunks_rel = 'data/integrity/chunks.json'
    files[chunks_rel] = {'size': len(chunks_doc), 'sha256': sha(chunks_doc)}
    manifest_doc = canon({'version': 1, 'algorithm': 'SHA-256', 'chunkBytes': cb, 'files': files})
    msha = sha(manifest_doc)
    total_chunks = sum(len(v) for v in slices.values())
    total_bytes = sum(v['size'] for k, v in files.items() if k != chunks_rel)
    if a.check:
        ok = (ROOT / 'data/integrity/manifest.json').read_bytes() == manifest_doc and (ROOT / chunks_rel).read_bytes() == chunks_doc
        for fid, parts in slices.items():
            for i, x in enumerate(parts):
                f = ROOT / 'data/chunks' / fid / f'{i:05d}.bin'
                if not f.exists() or f.read_bytes() != x:
                    ok = False
        sw = (ROOT / 'service-worker.js').read_text(encoding='utf-8')
        ok = ok and (f"MANIFEST_SHA256 = '{msha}'" in sw)
        print('CHECK', 'OK' if ok else 'MISMATCH', msha)
        sys.exit(0 if ok else 1)
    (ROOT / 'data/integrity').mkdir(parents=True, exist_ok=True)
    (ROOT / chunks_rel).write_bytes(chunks_doc)
    (ROOT / 'data/integrity/manifest.json').write_bytes(manifest_doc)
    cdir = ROOT / 'data/chunks'
    if cdir.exists():
        shutil.rmtree(cdir)
    for fid, parts in slices.items():
        d = cdir / fid
        d.mkdir(parents=True)
        for i, x in enumerate(parts):
            (d / f'{i:05d}.bin').write_bytes(x)
    sw_path = ROOT / 'service-worker.js'
    sw = sw_path.read_text(encoding='utf-8')
    sw2, n = re.subn(r"MANIFEST_SHA256 = '[0-9a-f]*'", f"MANIFEST_SHA256 = '{msha}'", sw)
    assert n == 1, 'MANIFEST_SHA256 marker missing in service-worker.js'
    sw_path.write_text(sw2, encoding='utf-8')
    print(json.dumps({'protected_files': len(chunks), 'protected_bytes': total_bytes, 'chunk_bytes': cb,
                      'chunk_files': total_chunks, 'manifest_sha256': msha}, ensure_ascii=False))

if __name__ == '__main__':
    main()
