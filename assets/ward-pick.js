/* ============================================================
   Mishkat — «اجعله ورد اليوم»
   A quiet pill that appears beside the ayah the reader is on, and
   saves that ayah as today's own portion. It only writes the same
   local key the ward page uses; it never touches the Quran data.
   ============================================================ */
(function () {
  'use strict';

  var KEY = 'mishkat.ward.v1';
  var TZ = 'Africa/Cairo';
  var EN = window.MESHKAH_LANG === 'en';
  var AR = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  var num = function (n) { return EN ? String(n) : String(n).replace(/[0-9]/g, function (d) { return AR[+d]; }); };
  var T = function (ar, en) { return EN ? en : ar; };

  function today() {
    try {
      var parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
      var get = function (t) { for (var i = 0; i < parts.length; i++) if (parts[i].type === t) return parts[i].value; return ''; };
      return get('year') + '-' + get('month') + '-' + get('day');
    } catch (_) {
      var d = new Date();
      return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
    }
  }

  function readState() {
    try {
      var raw = localStorage.getItem(KEY);
      var s = raw ? JSON.parse(raw) : null;
      if (!s || typeof s !== 'object') s = {};
      if (!s.days || typeof s.days !== 'object') s.days = {};
      return s;
    } catch (_) { return { days: {} }; }
  }

  var SURAH_NAMES = null;

  function surahName(id) {
    if (!SURAH_NAMES) {
      SURAH_NAMES = {};
      var opts = document.querySelectorAll('select option');
      for (var i = 0; i < opts.length; i++) {
        var v = Number(opts[i].value);
        if (!v || v < 1 || v > 114 || SURAH_NAMES[v]) continue;
        // options read like «٢ · البقرة» or «2 - Al-Baqarah»: keep only the name
        var text = opts[i].textContent.replace(/[\u0660-\u0669]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); })
          .replace(/^[0-9\s]+/, '').replace(/^[·\-–—:]+\s*/, '').trim();
        if (text) SURAH_NAMES[v] = text;
      }
    }
    return SURAH_NAMES[id] || String(id);
  }

  var pill = null;
  var activeKey = '';

  function build() {
    var old = document.querySelector('.ward-pick');
    if (old) old.remove();
    pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'ward-pick';
    pill.hidden = true;
    pill.innerHTML = '<svg aria-hidden="true"><use href="#i-book"></use></svg><span>' +
      T('اجعله ورد اليوم', 'Make it today&#39;s portion') + '</span>';
    pill.addEventListener('click', save);
    var host = document.querySelector('.app') || document.body;
    host.appendChild(pill);
  }

  function hide() { if (pill) { pill.hidden = true; activeKey = ''; } }

  function scan() {
    // the reader rebuilds its view on every surah change: re-create the pill when it is gone
    if (!pill || !document.body.contains(pill)) build();
    var unit = document.querySelector('.ayah-unit.active-ayah');
    if (!unit) { hide(); return; }
    var surah = Number(unit.dataset.surah);
    var ayah = Number(unit.dataset.ayah);
    if (!surah || !ayah) { hide(); return; }
    var key = surah + ':' + ayah;
    if (key !== activeKey) {
      activeKey = key;
      pill.dataset.surah = String(surah);
      pill.dataset.ayah = String(ayah);
      pill.hidden = false;
    }
    place(unit);
  }

  function place(unit) {
    var r = unit.getBoundingClientRect();
    if (!r.width && !r.height) { pill.hidden = true; return; }
    pill.hidden = false;
    var w = pill.offsetWidth || 168;
    var h = pill.offsetHeight || 34;
    // The mushaf's own frame must stay untouched: the pill sits just above the
    // player dock (or the bottom edge), never on top of the text.
    var dock = document.querySelector('.player-dock');
    var floor = window.innerHeight - 12;
    if (dock) {
      var d = dock.getBoundingClientRect();
      if (d.height > 0) floor = Math.min(floor, d.top - 8);
    }
    var top = floor - h;
    if (top < 72) top = 72;
    var left = window.innerWidth / 2 - w / 2;
    left = Math.max(10, Math.min(window.innerWidth - w - 10, left));
    pill.style.left = Math.round(left) + 'px';
    pill.style.top = Math.round(top) + 'px';
  }

  function toast(message) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 4200);
  }

  function save() {
    var surah = Number(pill.dataset.surah);
    var ayah = Number(pill.dataset.ayah);
    if (!surah || !ayah) return;
    commit(surah, ayah);
  }

  function commit(surah, ayah) {
    var state = readState();
    state.days[today()] = { custom: { kind: 'ayah', surah: surah, ayah: ayah } };
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (_) {
      toast(T('مش قادر أحفظ — المساحة ممتلئة', 'Could not save — storage is full'));
      return;
    }
    toast(T('تم — ورد النهارده صار: ' + surahName(surah) + ' ' + num(ayah), 'Saved — today&#39;s portion is ' + surahName(surah) + ' ' + num(ayah)));
  }

  function wireMenu() {
    var item = document.getElementById('selection-ward');
    if (!item) return;
    item.addEventListener('click', function () {
      var menu = document.getElementById('ayah-selection-menu');
      if (!menu) return;
      var surah = Number(menu.dataset.surah);
      var ayah = Number(menu.dataset.ayah);
      menu.hidden = true;
      if (!surah || !ayah) return;
      commit(surah, ayah);
      try { window.getSelection().removeAllRanges(); } catch (_) {}
    });
  }

  function init() {
    build();
    wireMenu();
    scan();
    setInterval(scan, 400);
    window.addEventListener('scroll', scan, { passive: true });
    window.addEventListener('resize', scan);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
