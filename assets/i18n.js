/* Mishkat language switch: Arabic (default, untouched) and English interface.
   English mode translates interface text only. Quran text, tafsir and hadith texts
   stay as published. The choice is saved in localStorage and applied on every page. */
(() => {
  'use strict';
  const KEY = 'mishkat.lang.v1';
  let lang = 'ar';
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'en' || q === 'ar') localStorage.setItem(KEY, q);
    lang = localStorage.getItem(KEY) === 'en' ? 'en' : 'ar';
  } catch (_) {}

  function addToggle() {
    const theme = document.getElementById('theme-toggle');
    if (!theme || document.getElementById('lang-toggle')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'lang-toggle';
    b.className = 'glass-icon lang-toggle en-keep';
    b.textContent = lang === 'en' ? 'عربي' : 'EN';
    b.setAttribute('aria-label', lang === 'en' ? 'Switch to Arabic' : 'Switch to English');
    b.title = b.getAttribute('aria-label');
    b.addEventListener('click', () => {
      try { localStorage.setItem(KEY, lang === 'en' ? 'ar' : 'en'); } catch (_) {}
      location.reload();
    });
    theme.parentNode.insertBefore(b, theme);
  }

  if (lang !== 'en') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addToggle); else addToggle();
    return;
  }

  const UI = window.MESHKAH_I18N_UI || {};
  const DYN = window.MESHKAH_I18N_DYN || {};
  const SURAH = window.MESHKAH_SURAH_EN || {};
  const RECITER = window.MESHKAH_RECITER_EN || {};
  const ORD = ['الأول','الثاني','الثالث','الرابع','الخامس','السادس','السابع','الثامن','التاسع','العاشر','الحادي عشر','الثاني عشر','الثالث عشر','الرابع عشر','الخامس عشر','السادس عشر','السابع عشر','الثامن عشر','التاسع عشر','العشرون','الحادي والعشرون','الثاني والعشرون','الثالث والعشرون','الرابع والعشرون','الخامس والعشرون','السادس والعشرون','السابع والعشرون','الثامن والعشرون','التاسع والعشرون','الثلاثون'];
  const AR = /[\u0600-\u06FF]/;
  const dig = s => String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/٪/g, '%');
  const norm = s => String(s).replace(/\s+/g, ' ').trim();
  const surahEn = n => { n = norm(n).replace(/^سورة\s+/, ''); return SURAH[n] || null; };

  const EXACT = Object.assign({}, DYN, UI, window.MESHKAH_I18N_SURAH || {});
  Object.assign(EXACT, {
    'حفص (دون تظليل كلمات)': 'Hafs (no word highlighting)',
    'ترجمة إنجليزية': 'English translation',
    'ترجمة إنجليزية (نسيم سلطان)': 'English translation (Naeem Sultan)',
    'ترجمة منطوقة': 'spoken translation',
    'مصحف المدينة': 'Madinah Mushaf',
    'تزامن الكلمات متاح': 'Word sync available',
    'تلاوة كاملة': 'Full recitation',
    'تلاوة مع ترجمة': 'Recitation with translation',
    'مشاري العفاسي': 'Mishary Alafasy',
    'محمد أيوب': 'Muhammad Ayyub',
    'السديس والشريم': 'Al-Sudais and Al-Shuraim'
  });
  const MONTHS = {'يناير':'January','فبراير':'February','مارس':'March','أبريل':'April','مايو':'May','يونيو':'June','يوليو':'July','أغسطس':'August','سبتمبر':'September','أكتوبر':'October','نوفمبر':'November','ديسمبر':'December'};
  const DAYS = {'الأحد':'Sunday','الاثنين':'Monday','الإثنين':'Monday','الثلاثاء':'Tuesday','الأربعاء':'Wednesday','الخميس':'Thursday','الجمعة':'Friday','السبت':'Saturday'};
  const PATTERNS = [
    [/^(\S+)، ([٠-٩\d]+) (\S+)$/, m => DAYS[m[1]] && MONTHS[m[3]] ? DAYS[m[1]] + ', ' + MONTHS[m[3]] + ' ' + dig(m[2]) : null],
    [/^([٠-٩\d]+) · (.+)$/, m => SURAH[norm(m[2])] ? dig(m[1]) + ' · ' + SURAH[norm(m[2])] : null],
    [/^سورة رقم ([٠-٩\d]+) · (مكية|مدنية)$/, m => 'Surah no. ' + dig(m[1]) + ' · ' + (m[2] === 'مكية' ? 'Makkan' : 'Madinan')],
    [/^الصفحات ([٠-٩\d]+)[–-]([٠-٩\d]+)$/, m => 'Pages ' + dig(m[1]) + ' to ' + dig(m[2])],
    [/^الجزء ([٠-٩\d]+)[–-]([٠-٩\d]+)$/, m => 'Juz ' + dig(m[1]) + ' to ' + dig(m[2])],
    [/^الجزء ([٠-٩\d]+)$/, m => 'Juz ' + dig(m[1])],
    [/^([٠-٩\d]+) آيات$/, m => dig(m[1]) + ' ayahs'],
    [/^سورة (.+)$/, m => { const s = surahEn(m[1]); return s ? 'Surah ' + s : null; }],
    [/^(?:الآية|آية) ([٠-٩\d]+)$/, m => 'Ayah ' + dig(m[1])],
    [/^الصفحة ([٠-٩\d]+)$/, m => 'Page ' + dig(m[1])],
    [/^الصفحة ([٠-٩\d]+) من ([٠-٩\d]+)$/, m => 'Page ' + dig(m[1]) + ' of ' + dig(m[2])],
    [/^(?:صفحة المصحف|صفحة عرض) ([٠-٩\d]+) من ([٠-٩\d]+)$/, m => 'Mushaf page ' + dig(m[1]) + ' of ' + dig(m[2])],
    [/^صفحة ([٠-٩\d]+) [–-] ([٠-٩\d]+)$/, m => 'Pages ' + dig(m[1]) + ' to ' + dig(m[2])],
    [/^الجزء (.+)$/, m => { const i = ORD.indexOf(norm(m[1])); return i >= 0 ? 'Juz ' + (i + 1) : null; }],
    [/^([٠-٩\d]+) آية$/, m => dig(m[1]) + ' ayahs'],
    [/^([٠-٩\d]+) آية في الصفحة$/, m => dig(m[1]) + ' ayahs on the page'],
    [/^([٠-٩\d]+) (?:قارئ|قرّاء|قارئان|قارئاً|قارئًا)$/, m => dig(m[1]) + ' reciters'],
    [/^([٠-٩\d]+) تسجيلات · سورة كاملة$/, m => dig(m[1]) + ' recordings · full surah'],
    [/^([٠-٩\d]+) صفحة مؤكدة من ([٠-٩\d]+)$/, m => dig(m[1]) + ' pages confirmed of ' + dig(m[2])],
    [/^السورة رقم ([٠-٩\d]+) في ترتيب المصحف$/, m => 'Surah number ' + dig(m[1]) + ' in the Mushaf order'],
    [/^السورة رقم ([٠-٩\d]+)$/, m => 'Surah number ' + dig(m[1])],
    [/^الحديث ([٠-٩\d]+)$/, m => 'Hadith ' + dig(m[1])],
    [/^(.+) · رقم (.+)$/, m => { const n = EXACT[norm(m[1])]; return n ? n + ' · No. ' + dig(m[2]) : null; }],
    [/^عرض كل السور \(([٠-٩\d]+)\)$/, m => 'Show all surahs (' + dig(m[1]) + ')'],
    [/^حجم خط المصحف: ([٠-٩\d]+)٪$/, m => 'Mushaf font size: ' + dig(m[1]) + '%'],
    [/^الترجمة · (.+)$/, m => 'Translation · ' + (EXACT[norm(m[1])] || m[1])],
    [/^بدأت تلاوة سورة (.+)$/, m => { const s = surahEn(m[1]); return s ? 'Started reciting Surah ' + s : null; }],
    [/^استئناف تلاوة سورة (.+)$/, m => { const s = surahEn(m[1]); return s ? 'Resuming the recitation of Surah ' + s : null; }],
    [/^انتهت سورة (.+)\.$/, m => { const s = surahEn(m[1]); return s ? 'Surah ' + s + ' has ended.' : null; }],
    [/^تم اختيار سورة (.+)\. اضغط تشغيل لبدء التلاوة\.$/, m => { const s = surahEn(m[1]); return s ? 'Surah ' + s + ' selected. Press play to start the recitation.' : null; }],
    [/^تم تنزيل سورة (.+) بصوت (.+)\.$/, m => { const s = surahEn(m[1]); return s ? 'Surah ' + s + ' downloaded, recited by ' + (RECITER[norm(m[2])] || m[2]) + '.' : null; }],
    [/^أُرسل طلب تحميل سورة (.+) بصوت (.+)\. .*$/, m => { const s = surahEn(m[1]); return s ? 'The download request for Surah ' + s + ' by ' + (RECITER[norm(m[2])] || m[2]) + ' was sent. If the browser opens an audio player instead of saving, use the player menu and choose download.' : null; }],
    [/^تم اختيار (.+)$/, m => RECITER[norm(m[1])] ? RECITER[norm(m[1])] + ' selected' : null],
    [/^الترجمة الصوتية مفعّلة — (.+)$/, m => 'Spoken translation on: ' + (EXACT[norm(m[1])] || m[1])],
    [/^لغة الترجمة: (.+)$/, m => 'Translation language: ' + (EXACT[norm(m[1])] || m[1])],
    [/^تعذّر تشغيل صوت الترجمة \((.+)\)\.$/, m => 'The translation audio could not be played (' + (EXACT[norm(m[1])] || m[1]) + ').'],
    [/^تم حفظ ([٠-٩\d]+) من ٦٠٤ صفحة؛ سيُستكمل الحفظ عند توفر الإنترنت\.$/, m => dig(m[1]) + ' of 604 pages saved; saving will continue when the internet is available.'],
    [/^يُحفظ الآن: ([٠-٩\d]+) من ٦٠٤ صفحة$/, m => 'Saving now: ' + dig(m[1]) + ' of 604 pages'],
    [/^متوقف مؤقتًا عند ([٠-٩\d]+) من ٦٠٤ صفحة$/, m => 'Paused at ' + dig(m[1]) + ' of 604 pages'],
    [/^محفوظ حتى الآن ([٠-٩\d]+) من ٦٠٤ صفحة$/, m => dig(m[1]) + ' of 604 pages saved so far'],
    [/^الآية ([٠-٩\d]+) · (.+)$/, null],
    [/^من (.+) إلى (.+)$/, m => { const a = surahEn(m[1]), b = surahEn(m[2]); return a && b ? 'From ' + a + ' to ' + b : null; }],
    [/^مجموعة (.+) ناقصة: ([٠-٩\d]+) حديثاً فقط\.$/, m => 'The ' + (EXACT[norm(m[1])] || m[1]) + ' collection is incomplete: only ' + dig(m[2]) + ' hadiths.'],
    [/^الحديث ([٠-٩\d]+) · (.+)$/, null],
    [/^الصفحة ([٠-٩\d]+)$/, m => 'Page ' + dig(m[1])],
    [/^نهاية الآية ([٠-٩\d]+)$/, m => 'End of ayah ' + dig(m[1])],
    [/^([٠-٩\d]+)٪$/, m => dig(m[1]) + '%'],
    [/^([٠-٩\d]+) \/ ([٠-٩\d]+)$/, m => dig(m[1]) + ' / ' + dig(m[2])],
    [/^([٠-٩\d]+) من ([٠-٩\d]+)$/, m => dig(m[1]) + ' of ' + dig(m[2])],
    [/^([٠-٩:\d٫.]+)$/, m => dig(m[1])]
  ].filter(p => p[1]);

  const cache = new Map();
  function translatePart(raw) {
    const t = norm(raw);
    if (!t) return null;
    if (cache.has(t)) return cache.get(t);
    let out = null;
    if (EXACT[t] !== undefined) out = EXACT[t];
    else if (RECITER[t]) out = RECITER[t];
    else if (SURAH[t] && t.length > 1) out = SURAH[t];
    else {
      for (const [re, fn] of PATTERNS) { const m = t.match(re); if (m) { out = fn(m); if (out) break; } }
    }
    cache.set(t, out);
    return out;
  }
  function translate(raw) {
    const t = norm(raw);
    if (!AR.test(t) && !/[٠-٩]/.test(t)) return null;
    const whole = translatePart(t);
    if (whole) return whole;
    if (t.includes(' · ')) {
      const parts = t.split(' · ').map(p => translatePart(p) || p);
      const out = parts.join(' · ');
      return out === t ? null : out;
    }
    if (t.includes(' — ')) {
      const out = t.split(' — ').map(p => translatePart(p) || p).join(' — ');
      return out === t ? null : out;
    }
    // Sentence prefix + dynamic tail, e.g. an error message followed by a hint.
    for (const key of Object.keys(DYN)) {
      if (key.length > 18 && t.includes(key)) {
        return t.split(key).join(DYN[key]);
      }
    }
    return null;
  }

  const SKIP = '.mushaf-line, .mushaf-basmala-line, .mushaf-surah-title-row, .quran-word, .ayah-unit, .verse-end, .avatar, .player-avatar, .position-emblem, #tafsir-text, #hadith-text, .tafsir-entry-text, .tafsir-entry-body, .hadith-text, .hadith-body, .translation-row p, #daily-verse-text, .library-verse-heading + *, .surah-item-copy small, .search-result p, script, style, .en-keep';
  const ATTRS = ['aria-label', 'title', 'placeholder', 'alt', 'content'];
  const done = new WeakSet();

  function skipNode(el) { return el && el.closest && el.closest(SKIP); }

  function doText(node) {
    const parent = node.parentElement;
    if (!parent || skipNode(parent)) return;
    const value = node.nodeValue;
    if (!AR.test(value) && !/[٠-٩]/.test(value)) return;
    const out = translate(value);
    if (out && out !== value) {
      const lead = value.match(/^\s*/)[0], trail = value.match(/\s*$/)[0];
      node.nodeValue = lead + out + trail;
    }
  }
  function doAttrs(el) {
    if (el.nodeType !== 1 || skipNode(el)) return;
    for (const a of ATTRS) {
      if (a === 'content' && el.tagName !== 'META') continue;
      const v = el.getAttribute(a);
      if (v && (AR.test(v) || /[٠-٩]/.test(v))) {
        if (a === 'content' && !/description|title/.test(el.getAttribute('name') || el.getAttribute('property') || '')) continue;
        const out = translate(v);
        if (out && out !== v) el.setAttribute(a, out);
      }
    }
  }
  function walk(root) {
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1) return;
    if (skipNode(root)) return;
    doAttrs(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let n = w.nextNode();
    while (n) {
      if (n.nodeType === 3) doText(n); else if (!skipNode(n)) doAttrs(n);
      n = w.nextNode();
    }
  }

  // Browsers without :has() (Chrome < 105, Safari < 15.4, Firefox < 121) get the
  // same arrow flip through this class; the CSS rule is gated on .lang-en.
  function markArrows(root) {
    if (!root || !root.querySelectorAll) return;
    const uses = root.querySelectorAll('svg > use');
    for (const use of uses) {
      const href = use.getAttribute('href') || use.getAttribute('xlink:href') || '';
      if (href !== '#i-arrow') continue;
      const svg = use.parentElement;
      if (svg && svg.tagName.toLowerCase() === 'svg' && !svg.classList.contains('mirror-icon')) svg.classList.add('flip-arrow');
    }
  }

  function setup() {
    const html = document.documentElement;
    html.setAttribute('lang', 'en');
    html.setAttribute('dir', 'ltr');
    html.classList.add('lang-en');
    const t = translate(document.title); if (t) document.title = t;
    addToggle();
    walk(document.body);
    walk(document.head);
    markArrows(document.body);
    const mo = new MutationObserver(list => {
      mo.disconnect();
      try {
        for (const m of list) {
          if (m.type === 'childList') m.addedNodes.forEach(node => { walk(node); markArrows(node); });
          else if (m.type === 'characterData') doText(m.target);
          else if (m.type === 'attributes') doAttrs(m.target);
        }
      } finally { observe(); }
    });
    function observe() {
      mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    }
    observe();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
  window.MESHKAH_LANG = 'en';
})();
