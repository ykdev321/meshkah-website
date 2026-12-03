// يبني صفحات السور الجديدة في مجلد /surah ويحدّث sitemap.xml.
// التشغيل: node tools/surah-pages/build.mjs   (من جذر المستودع)

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupA } from './data-a.mjs';
import { groupB } from './data-b.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const outDir = join(root, 'surah');
const BASE = 'https://quran-meshkah.pages.dev';
const SURAHS = [...groupA, ...groupB].sort((a, b) => a.id - b.id);

const PLACE = { makkah: 'مكية', madinah: 'مدنية' };

function ar(n) {
  return String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function pagesText(s) {
  return s.pageStart === s.pageEnd ? `الصفحة ${ar(s.pageStart)}` : `الصفحات ${ar(s.pageStart)}–${ar(s.pageEnd)}`;
}

const SPRITE = `<svg aria-hidden="true" class="svg-sprite" xmlns="http://www.w3.org/2000/svg">
<symbol id="i-moon" viewbox="0 0 24 24"><path d="M20.5 15.4A8.8 8.8 0 0 1 8.6 3.5 8.9 8.9 0 1 0 20.5 15.4Z"></path></symbol>
<symbol id="i-sun" viewbox="0 0 24 24"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path></symbol>
<symbol id="i-arrow" viewbox="0 0 24 24"><path d="M19 12H5m6-6-6 6 6 6"></path></symbol>
<symbol id="i-book" viewbox="0 0 24 24"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22.5z"></path><path d="M4 5.5v17M8 7h8M8 11h8M8 15h5"></path></symbol>
<symbol id="i-headphones" viewbox="0 0 24 24"><path d="M3 13v-1a9 9 0 0 1 18 0v1M3 13h4v7H5a2 2 0 0 1-2-2zM21 13h-4v7h2a2 2 0 0 0 2-2z"></path></symbol>
<symbol id="i-spark" viewbox="0 0 24 24"><path d="M12 2.8c.6 5.1 3.1 7.6 8.2 8.2-5.1.6-7.6 3.1-8.2 8.2-.6-5.1-3.1-7.6-8.2-8.2 5.1-.6 7.6-3.1 8.2-8.2Z"></path></symbol>
<symbol id="i-play" viewbox="0 0 24 24"><path d="m8 5 11 7-11 7z"></path></symbol>
</svg>`;

const ARCH = `<svg class="hero-arch" viewBox="0 0 600 560" width="600" height="560" aria-hidden="true" focusable="false">
<path d="M60 548V212c0-74 62-116 152-136 36-8 62-22 88-62 26 40 52 54 88 62 90 20 152 62 152 136v336"/>
<path class="arch-soft" d="M78 548V218c0-66 56-104 140-123 34-8 60-22 82-58 22 36 48 50 82 58 84 19 140 57 140 123v330"/>
<path class="arch-soft" d="M300 548V430"/>
<path class="arch-mark" d="M300 24l6 10-6 10-6-10z"/>
</svg>`;

const LITE_SCRIPT = `<script>(function(){try{var d=document.documentElement,q=new URLSearchParams(location.search).get('lite'),K='mishkat.lite.v1';if(q==='1'||q==='0')localStorage.setItem(K,q);else if(q==='auto')localStorage.removeItem(K);var o=localStorage.getItem(K),c=navigator.connection||{},m=navigator.deviceMemory,h=navigator.hardwareConcurrency,r=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches,lite=o==='1'?true:o==='0'?false:!!((m&&m<4)||(h&&h<=2)||((m&&m<=4)&&(h&&h<=4))||c.saveData||r);if(lite)d.classList.add('lite')}catch(e){}})();</script><script defer src="../assets/lite-detect.js"></script>`;

function topbar() {
  return `<header class="topbar" id="topbar">
<div class="topbar-inner">
<a aria-label="العودة إلى المصحف" class="icon-btn mobile-menu" href="../index.html"><svg class="mirror-icon"><use href="#i-arrow"></use></svg></a>
<a aria-label="مشكاة — الصفحة الرئيسية" class="brand" href="../index.html">
<img alt="" class="brand-logo" height="46" src="../icons/logo-mishkat-256.png" width="46"/>
<span class="brand-copy"><strong>مشكاة</strong><small>رفيقك مع القرآن الكريم</small></span>
</a>
<nav aria-label="التنقل الرئيسي" class="main-nav">
<a class="nav-link" href="../index.html">المصحف</a>
<a class="nav-link" href="../player.html">التلاوة</a>
<a class="nav-link" href="../tafsir.html">المصحف والتفسير</a>
<a class="nav-link" href="../hadith.html">الأحاديث</a>
<a class="nav-link nav-about" href="../about.html">عن الموقع</a>
</nav>
<div class="topbar-actions">
<a class="glass-action" href="../index.html"><svg><use href="#i-book"></use></svg><span>افتح المصحف</span></a>
<button aria-label="تغيير المظهر" class="glass-icon" id="theme-toggle" title="تغيير المظهر"><svg><use href="#i-moon"></use></svg></button>
</div>
</div>
</header>`;
}

function footer() {
  return `<footer class="site-footer about-footer glass-panel">
<div class="footer-brand">
<img alt="" height="34" src="../icons/logo-mishkat-256.png" width="34"/>
<div><strong>مشكاة</strong><small>رفيقك مع القرآن الكريم</small></div>
</div>
<p class="footer-dua">اللَّهُمَّ اجْعَلِ الْقُرْآنَ رَبِيعَ قُلُوبِنَا وَنُورَ صُدُورِنَا</p>
<div class="footer-links">
<a href="../index.html">المصحف</a>
<a href="../tafsir.html">التفسير</a>
<a href="../hadith.html">الأحاديث</a>
</div>
<div class="footer-about-bottom"><a aria-label="العودة إلى المصحف" href="../index.html"><svg><use href="#i-book"></use></svg><span>العودة إلى المصحف</span></a></div>
<div class="footer-credit"><span>صنع بواسطة</span><strong>YKdev</strong><i>•</i><a href="mailto:ykdev321@gmail.com">ykdev321@gmail.com</a></div>
</footer>`;
}

function page(s, all) {
  const url = `${BASE}/surah/${s.slug}`;
  const place = PLACE[s.place] || 'مكية';
  const others = all.filter((o) => o.slug !== s.slug);

  const stations = s.stations
    .map((st, i) => `      <li class="station">
        <span class="station-num" aria-hidden="true">${ar(i + 1)}</span>
        <div>
          <h3>${esc(st.t)}</h3>
          <p>${esc(st.d)}</p>
        </div>
      </li>`)
    .join('\n');

  const faq = [...s.faq, ...(s.faq2 || [])]
    .map((f) => `      <details class="faq-item">
        <summary>${esc(f.q)}</summary>
        <p>${esc(f.a)}</p>
      </details>`)
    .join('\n');

  const cards = others
    .map((o) => `      <a class="surah-card" href="${o.slug}">
        <span class="card-num" aria-hidden="true">${ar(o.id)}</span>
        <span><strong>${esc(o.name)}</strong><small>${ar(o.ayat)} آية · ${PLACE[o.place]}</small></span>
      </a>`)
    .join('\n');

  const virtue = s.virtue
    ? `<section class="section" aria-labelledby="virtue-title">
  <div class="virtue-card">
    <span class="virtue-icon" aria-hidden="true"><svg><use href="#i-spark"></use></svg></span>
    <div>
      <h3 id="virtue-title">فضل السورة</h3>
      <p>${esc(s.virtue.text)}</p>
      <span class="virtue-ref">${esc(s.virtue.ref)}</span>
    </div>
  </div>
</section>`
    : '';

  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        headline: `سورة ${s.name}`,
        inLanguage: 'ar',
        description: s.metaDesc,
        mainEntityOfPage: url,
        isPartOf: { '@type': 'WebSite', name: 'مشكاة', url: `${BASE}/` },
        about: { '@type': 'Book', name: 'القرآن الكريم' }
      },
      {
        '@type': 'FAQPage',
        // Keep the structured data in step with the visible list, which shows faq + faq2.
        mainEntity: [...s.faq, ...(s.faq2 || [])].map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a }
        }))
      }
    ]
  };

  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="utf-8"/>
<meta content="width=device-width, initial-scale=1, viewport-fit=cover" name="viewport"/>
<meta content="#08090a" name="theme-color"/>
<meta content="8.6.0" name="application-version"/>
<meta property="og:site_name" content="مشكاة"/>
<meta property="og:type" content="article"/>
<meta property="og:locale" content="ar_AR"/>
<meta property="og:title" content="${esc(s.metaTitle)}"/>
<meta property="og:description" content="${esc(s.metaDesc)}"/>
<meta property="og:url" content="${url}"/>
<meta property="og:image" content="${BASE}/icons/og-cover.jpg"/>
<meta property="og:image:width" content="1200"/>
<meta property="og:image:height" content="630"/>
<meta property="og:image:alt" content="شعار مشكاة — مصحف إلكتروني للقرآن الكريم"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="twitter:title" content="${esc(s.metaTitle)}"/>
<meta name="twitter:description" content="${esc(s.metaDesc)}"/>
<meta name="twitter:image" content="${BASE}/icons/og-cover.jpg"/>
<meta content="${esc(s.metaDesc)}" name="description"/>
<meta content="dark light" name="color-scheme"/>
<title>${esc(s.metaTitle)}</title>
<link rel="canonical" href="${url}"/>
<link href="../icons/favicon.svg" rel="icon" type="image/svg+xml"/>
<link href="../manifest.webmanifest" rel="manifest"/>
<link as="font" crossorigin="" href="../assets/fonts/readex-pro-ar.woff2" rel="preload" type="font/woff2"/>
<link as="font" crossorigin="" href="../assets/fonts/amiri-400-ar.woff2" rel="preload" type="font/woff2"/>
${LITE_SCRIPT}
<link href="../assets/styles.css" rel="stylesheet"/>
<link href="../assets/surah.css" rel="stylesheet"/>
<link href="../assets/i18n.css" rel="stylesheet"/>
<script type="application/ld+json">${JSON.stringify(ld)}</script>
</head>
<body class="surah-page">
${SPRITE}
${topbar()}
<main class="surah-shell" id="top">
<nav aria-label="مسار التنقل" class="crumbs">
<a href="../index.html">المصحف</a><span aria-hidden="true">›</span><a href="#other-surahs">سور مختارة</a><span aria-hidden="true">›</span><span aria-current="page">سورة ${esc(s.name)}</span>
</nav>

<section class="surah-hero">
${ARCH}
<div class="hero-inner">
<p class="hero-eyebrow rise"><span class="eyebrow-dot"></span> سورة رقم ${ar(s.id)} · ${place}</p>
<div class="medallion rise rise-2"><span>${ar(s.id)}</span></div>
<h1 class="rise rise-2">سورة ${esc(s.name)}</h1>
<p class="hero-translit rise rise-2">${esc(s.translit)}</p>
<div class="hero-divider rise rise-3" aria-hidden="true"><i></i></div>
<p class="hero-lead rise rise-3">${esc(s.lead)}</p>
<ul class="chips rise rise-4">
<li class="chip"><svg aria-hidden="true"><use href="#i-book"></use></svg><strong>${ar(s.ayat)}</strong> آية</li>
<li class="chip">${place}</li>
<li class="chip">${pagesText(s)}</li>
${s.juz ? `<li class="chip">الجزء ${s.juz}</li>` : ''}
</ul>
<div class="hero-actions rise rise-4">
<a class="btn btn-gold js-read" href="../index.html" data-surah="${s.id}" data-page="${s.pageStart}">اقرأ السورة<svg aria-hidden="true"><use href="#i-arrow"></use></svg></a>
<a class="btn btn-ghost js-listen" href="../player.html" data-surah="${s.id}">استمع للتلاوة<svg aria-hidden="true"><use href="#i-headphones"></use></svg></a>
</div>
</div>
</section>

<section class="facts glass-panel" aria-label="بطاقة السورة">
<div class="fact"><span>عدد الآيات</span><strong>${ar(s.ayat)}</strong></div>
<div class="fact"><span>النزول</span><strong>${place}</strong></div>
<div class="fact"><span>الترتيب في المصحف</span><strong>${ar(s.id)}</strong></div>
<div class="fact"><span>موضعها</span><strong>${pagesText(s)}</strong></div>
</section>

<section class="section" aria-labelledby="about-title">
<header class="section-head">
<span class="eyebrow"><span class="eyebrow-dot"></span> تعريف</span>
<h2 id="about-title">عن سورة ${esc(s.name)}</h2>
</header>
${s.names && s.names.length ? `<p class="names">تُعرف أيضًا بـ: ${s.names.map((n) => `<span>${esc(n)}</span>`).join(' · ')}</p>` : ''}
<div class="prose">
${s.about.map((p) => `<p>${esc(p)}</p>`).join('\n')}
${s.extra ? `<p>${esc(s.extra)}</p>` : ''}
</div>
</section>

<section class="section" aria-labelledby="stations-title">
<header class="section-head">
<span class="eyebrow"><span class="eyebrow-dot"></span> محطات</span>
<h2 id="stations-title">محطات في السورة</h2>
</header>
<ol class="station-list">
${stations}
</ol>
</section>

${virtue}

<section class="section" aria-labelledby="faq-title">
<header class="section-head">
<span class="eyebrow"><span class="eyebrow-dot"></span> أسئلة</span>
<h2 id="faq-title">أسئلة شائعة</h2>
</header>
<div class="faq-list">
${faq}
</div>
</section>

<section class="section" id="other-surahs" aria-labelledby="other-title">
<header class="section-head">
<span class="eyebrow"><span class="eyebrow-dot"></span> سور مختارة</span>
<h2 id="other-title">سور أخرى في مشكاة</h2>
<p>صفحات مختصرة عن أشهر سور القرآن، مع رابط مباشر للقراءة والاستماع.</p>
</header>
<div class="surah-grid">
${cards}
</div>
</section>

<p class="note-card">هذه الصفحة تعريفية عن السورة، ولا تغني عن قراءة القرآن نفسه. اقرأ السورة كاملة في <a href="../index.html">مصحف مشكاة</a> أو استمع لها في <a href="../player.html">مشغل التلاوة</a>.<br/>بيانات السورة (عدد الآيات والنزول والصفحات) من فهرس Quran.com، وأخبار الفضل من الصحيحين والسنن كما ذُكر في موضعه.</p>
</main>
${footer()}
<div class="mobile-cta">
<a class="btn btn-gold js-read" href="../index.html" data-surah="${s.id}" data-page="${s.pageStart}">اقرأ السورة</a>
<a class="btn btn-ghost js-listen" href="../player.html" data-surah="${s.id}">استمع</a>
</div>
<script defer="" src="../assets/i18n-names.js"></script>
<script defer="" src="../assets/i18n-dict-ui.js"></script>
<script defer="" src="../assets/i18n-dict-dyn.js"></script>
<script defer="" src="../assets/i18n-dict-surah.js"></script>
<script defer="" src="../assets/i18n.js"></script>
<script defer="" src="../assets/about.js"></script>
<script>(function(){function st(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
document.addEventListener('click',function(ev){var el=ev.target.closest('.js-read,.js-listen');if(!el)return;var s=Number(el.dataset.surah||0);if(!s)return;
if(el.classList.contains('js-read'))st('mishkat.lastView.v1',{s:s,a:1,at:Date.now()});else st('mishkat.playerLaunchTarget.v1',{s:s,a:1,at:Date.now()});});
})();</script>
</body>
</html>
`;
}

if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
for (const s of SURAHS) {
  writeFileSync(join(outDir, `${s.slug}.html`), page(s, SURAHS), 'utf8');
}

// sitemap.xml — يضيف صفحات السور مرة واحدة دون المساس بالروابط الموجودة
const sitemapPath = join(root, 'sitemap.xml');
let sitemap = readFileSync(sitemapPath, 'utf8');
const required = ['/', '/about', '/privacy', '/player', '/tafsir', '/hadith'];
for (const r of required) {
  if (!sitemap.includes(`<loc>${BASE}${r}</loc>`)) {
    throw new Error(`sitemap.xml does not contain the existing URL ${r}; aborting`);
  }
}
const extra = SURAHS.filter((s) => !sitemap.includes(`<loc>${BASE}/surah/${s.slug}</loc>`))
  .map((s) => `  <url>\n    <loc>${BASE}/surah/${s.slug}</loc>\n  </url>`)
  .join('\n');
if (extra) {
  sitemap = sitemap.replace('</urlset>', `${extra}\n</urlset>`);
  writeFileSync(sitemapPath, sitemap, 'utf8');
}

console.log(`built ${SURAHS.length} pages in ${outDir}`);
console.log(SURAHS.map((s) => `${s.id}\t${s.slug}\t${s.name}`).join('\n'));
