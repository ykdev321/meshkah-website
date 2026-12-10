# Translation texts (محفوظة محليًا)

These are the eight translation texts the site can show, stored with the site instead of being
fetched from a public API on every visit.

- Source: `https://api.alquran.cloud/v1/surah/{surah}/{edition}` (alquran.cloud, which serves the
  published translations listed below).
- Downloaded: 2026-12-10, by `tools/download-translations.py`.
- Each file is the **raw response body exactly as received**, one file per surah per edition:
  `data/translations/<edition>/<NNN>.json`. Nothing is edited, reordered, trimmed or reformatted.
  The text is stored, never rewritten.
- `data/integrity/manifest.json` carries the SHA-256 of every one of these files, and the service
  worker refuses to serve one whose bytes do not match.
- The site fetches the local file first and only calls the public API when a local file is missing.

| edition | language | translator / note |
| --- | --- | --- |
| `en.sahih` | الإنجليزية | Saheeh International |
| `ru.kuliev` | الروسية | Kuliev |
| `tr.vakfi` | التركية | Diyanet Vakfı |
| `zh.jian` | الصينية | Ma Jian |
| `fa.fooladvand` | الفارسية | Fooladvand |
| `fr.hamidullah` | الفرنسية | Hamidullah |
| `ur.jalandhry` | الأردية | Jalandhry |
| `uz.sodik` | الأوزبكية | Sodik |

Each translation is the work of its translator or publisher and carries its own rights; this
folder is the copy the site serves, not a claim of ownership.
