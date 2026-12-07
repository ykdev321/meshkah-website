/* ============================================================
   Mishkat — «اجعله ورد اليوم»
   A quiet toolbar button in the reader: it saves the ayah the reader
   is on as today's own portion. It only writes the same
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

  var active = null;

  function toolbarButton() { return document.getElementById('ward-ayah-btn'); }

  function sync() {
    var btn = toolbarButton();
    var unit = document.querySelector('.ayah-unit.active-ayah');
    var ok = false;
    if (unit) {
      var surah = Number(unit.dataset.surah);
      var ayah = Number(unit.dataset.ayah);
      if (surah && ayah) {
        active = { surah: surah, ayah: ayah };
        ok = true;
      }
    }
    if (!btn) return;
    btn.disabled = !ok;
    btn.classList.toggle('is-ready', ok);
    btn.title = ok && active
      ? T('اجعله ورد اليوم — ' + surahName(active.surah) + ' ' + num(active.ayah), 'Make it today&#39;s portion')
      : T('اجعله ورد اليوم — اختار آية الأول', 'Make it today&#39;s portion — pick an ayah first');
  }

  function toast(message) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 4200);
  }

  function commit(surah, ayah) {
    var state = readState();
    // Merge into today's entry: a page the reader already logged today must survive,
    // and a first-time visitor needs the same state shape the ward page loads.
    if (state.v !== 1) {
      state.v = 1;
      if (!state.unit) state.unit = 'pages';
      if (!state.goal) state.goal = 4;
      if (!state.plan || typeof state.plan !== 'object') state.plan = { days: 0 };
      if (!state.reminder || typeof state.reminder !== 'object') state.reminder = { on: true, time: '20:00' };
    }
    var key = today();
    var day = state.days[key] && typeof state.days[key] === 'object' ? state.days[key] : {};
    day.custom = { kind: 'ayah', surah: surah, ayah: ayah };
    state.days[key] = day;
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
    wireMenu();
    var btn = toolbarButton();
    if (btn) btn.addEventListener('click', function () { if (active) commit(active.surah, active.ayah); });
    sync();
    setInterval(sync, 500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
