#!/usr/bin/env python3
"""Print the CSP script hashes for the inline scripts of the site.

Cloudflare Pages sends a Content-Security-Policy that allows inline scripts by
SHA-256 hash (see _headers). Every time an inline script changes, re-run this
and paste the new hashes into the script-src list.

Usage:  python3 tools/csp-hashes.py
"""
import base64
import glob
import hashlib
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXECUTABLE = {'', 'text/javascript', 'application/javascript', 'module'}


def main() -> int:
    found = {}
    files = sorted(glob.glob(os.path.join(ROOT, '*.html'))) + sorted(glob.glob(os.path.join(ROOT, 'surah', '*.html')))
    for path in files:
        with open(path, encoding='utf-8') as handle:
            page = handle.read()
        for match in re.finditer(r'<script([^>]*)>(.*?)</script>', page, re.S):
            attrs, body = match.group(1), match.group(2)
            if 'src=' in attrs:
                continue
            kind = re.search(r'type=["\']([^"\']+)', attrs)
            if (kind.group(1) if kind else '') not in EXECUTABLE:
                continue  # structured data (application/ld+json) is not executed
            digest = base64.b64encode(hashlib.sha256(body.encode('utf-8')).digest()).decode()
            found.setdefault(digest, []).append(os.path.relpath(path, ROOT))
    if not found:
        print('No inline scripts found; the CSP can drop the hash list.', file=sys.stderr)
        return 1
    print("script-src 'self' " + ' '.join(f"'sha256-{digest}'" for digest in found))
    print()
    for digest, pages in found.items():
        print(f"'sha256-{digest}'  ->  {len(pages)} page(s): {', '.join(pages[:4])}{' …' if len(pages) > 4 else ''}")
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
