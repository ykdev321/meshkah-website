/* ============================================================
   Mishkat — «الورد اليومي» daily portion
   A self-contained module: it owns its own storage key, its own
   numbers and its own reminders. It never reads or writes the
   reader, the player or the Quran data files.

   Numbers come from the project's own mushaf: 604 pages, 6,236
   verses in 114 surahs (data/manifest.json, data/verse-to-page.json).
   ============================================================ */
(function () {
  'use strict';

  const KEY = 'mishkat.ward.v1';
  const THEME_KEY = 'mishkat.theme.v2';
  // These are the documented fallbacks. The real numbers are read from the
  // project's own data files on load (see loadRealCounts) and replace them.
  let PAGES = 604;
  let AYAHS = 6236;
  const DAY_MS = 86400000;
  const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // The day boundary is Cairo's, not the device's: a visitor abroad at 1am
  // Cairo time must still see yesterday closed and today open.
  const TZ = 'Africa/Cairo';
  let cairoFmt = null;
  try { cairoFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (_) {}

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  // The site's own language script sets this when the visitor picks English.
  const EN = window.MESHKAH_LANG === 'en';
  const T = (ar, en) => (EN ? en : ar);
  const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const wd = (i) => (EN ? WEEKDAYS_EN[i] : WEEKDAYS[i]);
  // Arabic shows the dual without a numeral: «صفحتان», not «٢ صفحتان».
  const countText = (n, unit) => (!EN && n === 2 ? unitLabel(unit, n) : num(n) + ' ' + unitLabel(unit, n));
  // Numbers in the settings note carry the serif face so ٤ and ٦ never blur together.
  const mark = (n) => '<span class="ward-num">' + num(n) + '</span>';

  const num = (n) => (EN ? String(n) : String(n).replace(/[0-9]/g, (d) => AR_DIGITS[+d]));
  const unitLabel = (unit, n) => {
    if (EN) {
      const base = unit === 'verses' ? 'verse' : 'page';
      return n === 1 ? base : base + 's';
    }
    const one = unit === 'verses' ? 'آية' : 'صفحة';
    const two = unit === 'verses' ? 'آيتان' : 'صفحتان';
    const many = unit === 'verses' ? 'آيات' : 'صفحات';
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return many;
    return one;
  };

  function dateKey(d) {
    if (!d && cairoFmt) {
      const parts = cairoFmt.formatToParts(new Date());
      const get = (t) => (parts.find((p) => p.type === t) || {}).value;
      return get('year') + '-' + get('month') + '-' + get('day');
    }
    const x = d || new Date();
    return [x.getFullYear(), String(x.getMonth() + 1).padStart(2, '0'), String(x.getDate()).padStart(2, '0')].join('-');
  }
  function shift(key, n) {
    const d = new Date(key + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return dateKey(d);
  }
  function fromKey(key) { return new Date(key + 'T00:00:00'); }

  function defaults() {
    return { v: 1, unit: 'pages', goal: 4, plan: { days: 0 }, reminder: { on: true, time: '20:00' }, days: {}, notifiedOn: null, started: null };
  }

  let state = defaults();

  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!raw || raw.v !== 1) return defaults();
      return Object.assign(defaults(), raw, {
        plan: Object.assign({ days: 0 }, raw.plan || {}),
        reminder: Object.assign({ on: true, time: '20:00' }, raw.reminder || {}),
        days: raw.days || {}
      });
    } catch (_) {
      return defaults();
    }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) {}
  }

  // ---------- the real numbers ----------
  // data/verse-to-page.json lists the first ayah of every mushaf page, so its
  // length is the page count; data/manifest.json carries the ayah count.
  function loadRealCounts() {
    const read = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([read('data/verse-to-page.json'), read('data/manifest.json')]).then(([pages, manifest]) => {
      let changed = false;
      if (Array.isArray(pages) && pages.length > 0 && pages.length !== PAGES) { PAGES = pages.length; changed = true; }
      const ayahs = manifest ? Number(manifest.quran_ayahs) : 0;
      if (ayahs > 0 && ayahs !== AYAHS) { AYAHS = ayahs; changed = true; }
      if (changed) renderAll();
    });
  }

  // ---------- the numbers ----------
  function planDaily() {
    const total = state.unit === 'verses' ? AYAHS : PAGES;
    return state.plan.days > 0 ? Math.ceil(total / state.plan.days) : state.goal;
  }
  function entry(date) { return state.days[date] || null; }
  function targetFor(date) {
    const e = entry(date);
    if (e && e.rest) return 0;
    if (e && typeof e.target === 'number') return e.target;
    return planDaily();
  }
  function doneFor(date) {
    const e = entry(date);
    return e && typeof e.done === 'number' ? Math.max(0, e.done) : 0;
  }
  function isComplete(date) {
    const t = targetFor(date);
    return t > 0 && doneFor(date) >= t;
  }
  function isRest(date) { const e = entry(date); return !!(e && e.rest); }

  function streak() {
    let d = dateKey();
    let count = 0;
    if (!isComplete(d)) d = shift(d, -1);
    for (let i = 0; i < 400; i++) {
      if (isRest(d)) { d = shift(d, -1); continue; }
      const t = targetFor(d);
      if (t > 0 && doneFor(d) >= t) { count++; d = shift(d, -1); } else break;
    }
    return count;
  }

  function totalDone() {
    return Object.keys(state.days).reduce((sum, key) => sum + doneFor(key), 0);
  }

  // ---------- storage helpers ----------
  function setDay(date, patch) {
    const current = Object.assign({}, entry(date) || {});
    const next = Object.assign(current, patch);
    if (!next.done) delete next.done;
    if (!next.target && next.target !== 0) delete next.target;
    if (!next.rest) delete next.rest;
    if (Object.keys(next).length) state.days[date] = next;
    else delete state.days[date];
  }

  // ---------- theme ----------
  // The rest of the site keeps its theme in app.js; this page carries its own
  // copy so the topbar switch works here too, with the same storage key.
  function paintTheme(light) {
    document.body.classList.toggle('light-theme', light);
    const btn = $('#theme-toggle');
    if (btn) {
      const use = btn.querySelector('use');
      if (use) use.setAttribute('href', light ? '#i-sun' : '#i-moon');
      btn.title = light ? 'المظهر الفاتح' : 'المظهر الداكن';
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', light ? '#f4f1e9' : '#08090a');
  }

  function savedTheme() {
    try {
      const raw = localStorage.getItem(THEME_KEY);
      return raw ? JSON.parse(raw) : 'dark';
    } catch (_) { return 'dark'; }
  }

  function setTheme(light) {
    paintTheme(light);
    try { localStorage.setItem(THEME_KEY, JSON.stringify(light ? 'light' : 'dark')); } catch (_) {}
  }

  // ---------- rendering ----------
  let els = {};

  function renderHero() {
    const today = dateKey();
    const target = targetFor(today);
    const done = doneFor(today);
    const rest = isRest(today);
    const pct = target > 0 ? Math.min(1, done / target) : 0;
    const C = 2 * Math.PI * 52;
    els.ringFill.style.strokeDasharray = String(C);
    els.ringFill.style.strokeDashoffset = String(C * (1 - pct));
    els.ringFill.classList.toggle('is-complete', target > 0 && done >= target);
    els.ringValue.textContent = rest ? '—' : (done === 0 ? T('ابدأ', 'Start') : num(done));
    els.ringValue.classList.toggle('is-word', !rest && done === 0);
    els.ringOf.textContent = rest
      ? T('يوم راحة', 'Rest day')
      : (done === 0
        ? T('وردك ' + num(target) + ' ' + unitLabel(state.unit, target), 'Goal ' + num(target) + ' ' + unitLabel(state.unit, target))
        : T('من ' + num(target) + ' ' + unitLabel(state.unit, target), 'of ' + num(target) + ' ' + unitLabel(state.unit, target)));
    els.addLabel.textContent = EN
      ? (state.unit === 'verses' ? 'Log a verse' : 'Log a page')
      : (state.unit === 'verses' ? 'سجّل آية' : 'سجّل صفحة');

    if (rest) {
      els.todayLine.textContent = T('النهارده يوم راحة — من غير ورد. ارتاح وارجع بكرة.', 'Today is a rest day. Take it easy and come back tomorrow.');
    } else if (target === 0) {
      els.todayLine.textContent = T('ما فيش ورد متحدد النهارده. ظبط وردك من الإعدادات.', 'No portion set for today. Set yours in the settings below.');
    } else if (done >= target) {
      els.todayLine.textContent = T('خلّصت ورد النهارده — ' + num(done) + ' من ' + num(target) + ' ' + unitLabel(state.unit, target) + '. تقبّل الله.',
        'Done for today: ' + num(done) + ' of ' + num(target) + ' ' + unitLabel(state.unit, target) + '. May Allah accept it.');
    } else if (done > 0) {
      els.todayLine.textContent = T('فاضل ' + num(target - done) + ' من ' + num(target) + ' ' + unitLabel(state.unit, target) + '. كمّل وهات الختام.',
        num(target - done) + ' of ' + num(target) + ' ' + unitLabel(state.unit, target) + ' left. Keep going.');
    } else {
      els.todayLine.textContent = T('ورد النهارده ' + num(target) + ' ' + unitLabel(state.unit, target) + '. ابدأ بخطوة صغيرة.',
        'Today: ' + num(target) + ' ' + unitLabel(state.unit, target) + '. Start with one small step.');
    }

    els.finishBtn.classList.toggle('is-done', target > 0 && done >= target);
    els.finishBtn.disabled = target === 0;
    els.addBtn.disabled = target === 0;
    els.finishLabel.textContent = target > 0 && done >= target ? T('الورد مكتمل', 'Portion complete') : T('خلّصت ورد النهارده', 'Finish today');
  }

  function renderStats() {
    const today = dateKey();
    const target = targetFor(today);
    const done = doneFor(today);
    const s = streak();
    els.streak.textContent = num(s);
    els.streakSub.textContent = s === 0
      ? T('ابدأ النهارده', 'Start today')
      : (s === 1 ? T('يوم واحد ورا بعض', '1 day in a row') : T(num(s) + ' أيام ورا بعض', num(s) + ' days in a row'));
    els.todayTarget.textContent = target > 0 ? countText(target, state.unit) : T('راحة', 'Rest');
    els.todayDone.textContent = done > 0 ? T('خلّصت ' + num(done), num(done) + ' logged') : T('ما اتسجلش', 'Not logged');
    const left = Math.max(0, target - done);
    const hasPlan = state.plan.days > 0;
    if (els.stats) els.stats.classList.toggle('is-basic', !hasPlan);
    if (els.remainingCard) els.remainingCard.hidden = !hasPlan;
    if (els.khatmaCard) els.khatmaCard.hidden = !hasPlan;
    if (els.planInvite) els.planInvite.hidden = hasPlan;
    els.remaining.textContent = target === 0 ? '—' : (left === 0 ? T('خلصت', 'Done') : countText(left, state.unit));
    els.planName.innerHTML = state.plan.days > 0
      ? T('خطة ' + mark(state.plan.days) + ' يوم', mark(state.plan.days) + '-day plan')
      : T('بدون خطة', 'No plan');
    const total = state.unit === 'verses' ? AYAHS : PAGES;
    if (state.plan.days > 0) {
      const doneTotal = Math.min(total, totalDone());
      els.khatma.textContent = num(doneTotal) + ' / ' + num(total);
      els.khatmaSub.innerHTML = T('من الختمة ' + mark(Math.round((doneTotal / total) * 100)) + '٪',
        Math.round((doneTotal / total) * 100) + '% of the khatma');
    } else {
      els.khatma.textContent = '—';
      els.khatmaSub.textContent = T('ما فيش خطة', 'No plan');
    }
  }

  function renderWeek() {
    const today = dateKey();
    const days = [];
    for (let i = 13; i >= 0; i--) days.push(shift(today, -i));
    els.week.innerHTML = '';
    days.forEach((key) => {
      const d = fromKey(key);
      const target = targetFor(key);
      const done = doneFor(key);
      const complete = target > 0 && done >= target;
      const rest = isRest(key);
      const future = key > today;
      const past = key < today;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ward-day' +
        (key === today ? ' is-today' : '') +
        (complete ? ' is-done' : '') +
        (!complete && done > 0 ? ' is-partial' : '') +
        (rest ? ' is-rest' : '') +
        (!complete && !rest && target > 0 && past ? ' is-missed' : '') +
        (future ? ' is-future' : '') +
        (past ? ' is-past' : '');
      btn.dataset.date = key;
      btn.setAttribute('aria-label', wd(d.getDay()) + ' ' + num(d.getDate()) + (complete ? T(' — مكتمل', ' — complete') : rest ? T(' — راحة', ' — rest') : '') + (past ? T(' — أرشيف، مقفول', ' — archive, closed') : ''));
      btn.innerHTML = '<span class="ward-day-label">' + (EN ? WEEKDAYS_EN[d.getDay()].slice(0, 3) : WEEKDAYS[d.getDay()].replace('ال', '')) + '</span>' +
        '<span class="ward-day-num">' + num(d.getDate()) + '</span>' +
        '<span class="ward-day-mark"></span>' +
        (past ? '<svg aria-hidden="true" class="ward-day-stamp"><use href="#i-lock"></use></svg>' : '');
      btn.addEventListener('click', () => openDay(key));
      els.week.appendChild(btn);
    });
  }

  function renderSettings() {
    $$('.ward-seg-btn').forEach((btn) => btn.setAttribute('aria-checked', String(btn.dataset.unit === state.unit)));    els.goal.value = String(state.goal);
    els.goalValue.textContent = num(state.goal);
    els.goalField.hidden = state.plan.days > 0;
    els.plan.value = state.plan.days > 0 ? String(state.plan.days) : 'none';
    const total = state.unit === 'verses' ? AYAHS : PAGES;
    els.planNote.innerHTML = state.plan.days > 0
      ? T('خطة ' + mark(state.plan.days) + ' يوم تعني ' + mark(planDaily()) + ' ' + unitLabel(state.unit, planDaily()) + ' كل يوم (المصحف ' + mark(total) + ' ' + unitLabel(state.unit, total) + ').',
        'A ' + mark(state.plan.days) + '-day plan means ' + mark(planDaily()) + ' ' + unitLabel(state.unit, planDaily()) + ' a day (the mushaf is ' + mark(total) + ' ' + unitLabel(state.unit, total) + ').')
      : T('اختار خطة وأنا أحسب لك الورد اليومي من ' + mark(total) + ' ' + unitLabel(state.unit, total) + '.',
        'Pick a plan and I will work out your daily portion from the ' + mark(total) + ' ' + unitLabel(state.unit, total) + ' of the mushaf.');
  }

  function renderReminder() {
    els.reminderOn.checked = !!state.reminder.on;
    els.reminderTime.value = state.reminder.time || '20:00';
    if (!els.reminderTime.value) {
      state.reminder.time = '20:00';
      els.reminderTime.value = '20:00';
    }
    els.reminderTime.disabled = !state.reminder.on;
    const perm = (typeof Notification !== 'undefined') ? Notification.permission : 'unsupported';
    if (perm === 'granted') {
      els.notifyState.textContent = T('إشعارات المتصفح مفعّلة — هيوصلك تذكير حتى لو الصفحة في الخلفية والتطبيق مفتوح.', 'Browser notifications are on. The reminder reaches you even when this tab is in the background.');
      els.notifyBtn.hidden = true;
    } else if (perm === 'denied') {
      els.notifyState.textContent = T('المتصفح رافض الإشعارات. التذكير هيظهر جوه الموقع لما تفتحه.', 'The browser has blocked notifications. The reminder will show inside the site when you open it.');
      els.notifyBtn.hidden = true;
    } else if (perm === 'unsupported') {
      els.notifyState.textContent = T('المتصفح ده مش بيدعم الإشعارات. التذكير هيظهر جوه الموقع.', 'This browser does not support notifications. The reminder will show inside the site.');
      els.notifyBtn.hidden = true;
    } else {
      els.notifyState.textContent = T('التذكير بيظهر جوه الموقع دايمًا. إشعارات المتصفح محتاجة موافقة منك.', 'The reminder always shows inside the site. Browser notifications need your permission.');
      els.notifyBtn.hidden = false;
    }
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
    els.iosNote.hidden = !isIOS || standalone;
  }

  function applyStaticEnglish() {
    $$('[data-en]').forEach((el) => { el.textContent = el.dataset.en; });
    $$('[data-en-aria]').forEach((el) => { el.setAttribute('aria-label', el.dataset.enAria); });
    document.title = 'Daily portion — Mishkat';
  }

  function renderAll() {
    renderHero();
    renderStats();
    renderWeek();
    renderSettings();
    renderReminder();
  }

  // ---------- actions ----------
  function addOne() {
    const today = dateKey();
    const target = targetFor(today);
    if (target === 0) return;
    const done = doneFor(today);
    setDay(today, { done: Math.min(target, done + 1) });
    save();
    renderAll();
  }

  function finishToday() {
    const today = dateKey();
    const target = targetFor(today);
    if (target === 0) return;
    setDay(today, { done: target });
    save();
    renderAll();
    if (els.live) els.live.textContent = T('تم تسجيل ورد النهارده', 'Portion saved for today');
  }

  // ---------- day sheet ----------
  let sheetDate = null;

  function openDay(key) {
    sheetDate = key;
    const d = fromKey(key);
    const target = targetFor(key);
    const rest = isRest(key);
    if (key < dateKey()) { openPast(key); return; }
    const futureDay = key > dateKey();
    if (els.dayFuture) els.dayFuture.hidden = !futureDay;
    const locked = false;
    els.sheet.hidden = false;
    els.sheetEyebrow.textContent = wd(d.getDay()) + ' ' + num(d.getDate()) + ' / ' + num(d.getMonth() + 1);
    els.sheetTitle.textContent = key === dateKey()
      ? T('ورد النهارده', 'Today')
      : T('ورد ' + num(d.getDate()) + ' ' + MONTHS[d.getMonth()], 'Portion — ' + num(d.getDate()) + ' ' + MONTHS_EN[d.getMonth()]);
    els.dayTarget.value = String(target);
    els.dayValue.textContent = num(target);
    els.dayRest.checked = rest;
    els.dayTarget.disabled = rest || locked;
    els.dayRest.disabled = locked;
    if (els.daySave) { els.daySave.disabled = false; els.daySave.textContent = T('حفظ', 'Save'); }
    if (els.dayReset) els.dayReset.hidden = false;
    $$('.ward-step[data-dstep]').forEach((b) => { b.disabled = rest; });
    requestAnimationFrame(() => {
      els.sheet.classList.add('open');
      setTimeout(() => { try { els.sheet.focus({ preventScroll: true }); } catch (_) {} }, 260);
    });
  }

  function closeDay() {
    els.sheet.classList.remove('open');
    setTimeout(() => { els.sheet.hidden = true; }, 320);
  }

  function saveDay() {
    if (!sheetDate || sheetDate < dateKey()) return;
    const rest = els.dayRest.checked;
    const value = Math.max(0, Math.min(1000, parseInt(els.dayTarget.value, 10) || 0));
    if (rest) setDay(sheetDate, { rest: true, target: 0 });
    else setDay(sheetDate, { rest: false, target: value || planDaily() });
    save();
    renderAll();
    closeDay();
  }

  function resetDay() {
    if (!sheetDate || sheetDate < dateKey()) return;
    delete state.days[sheetDate];
    save();
    renderAll();
    closeDay();
  }

  // ---------- a past day ----------
  let pastTimer = 0;

  function openPast(key) {
    const d = fromKey(key);
    if (els.pastDate) els.pastDate.textContent = wd(d.getDay()) + ' ' + num(d.getDate()) + ' ' + (EN ? MONTHS_EN[d.getMonth()] : MONTHS[d.getMonth()]);
    els.past.hidden = false;
    requestAnimationFrame(() => {
      els.past.classList.add('open');
      setTimeout(() => { try { els.past.focus({ preventScroll: true }); } catch (_) {} }, 240);
    });
  }

  function closePast() {
    els.past.classList.remove('open');
    clearTimeout(pastTimer);
    pastTimer = setTimeout(() => { els.past.hidden = true; }, 340);
  }

  // ---------- calendar (archive + today) ----------
  let calMonth = null;

  function openCal() {
    const today = fromKey(dateKey());
    calMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    els.cal.hidden = false;
    renderCal();
    requestAnimationFrame(() => {
      els.cal.classList.add('open');
      setTimeout(() => { try { els.cal.focus({ preventScroll: true }); } catch (_) {} }, 260);
    });
  }

  function closeCal() {
    els.cal.classList.remove('open');
    setTimeout(() => { els.cal.hidden = true; }, 320);
  }

  function renderCal() {
    if (!calMonth) return;
    const today = dateKey();
    const y = calMonth.getFullYear();
    const m = calMonth.getMonth();
    els.calMonth.textContent = (EN ? MONTHS_EN[m] : MONTHS[m]) + ' ' + num(y);
    els.calWeekdays.innerHTML = WEEKDAYS.map((w, i) => '<span>' + (EN ? WEEKDAYS_EN[i].slice(0, 3) : w.replace('ال', '')) + '</span>').join('');
    const pad = new Date(y, m, 1).getDay();
    const total = new Date(y, m + 1, 0).getDate();
    let html = '';
    for (let i = 0; i < pad; i++) html += '<span class="ward-cal-pad"></span>';
    for (let day = 1; day <= total; day++) {
      const key = dateKey(new Date(y, m, day));
      const target = targetFor(key);
      const done = doneFor(key);
      const complete = target > 0 && done >= target;
      const rest = isRest(key);
      const future = key > today;
      const past = key < today;
      html += '<button type="button" class="ward-cal-day' +
        (key === today ? ' is-today' : '') +
        (complete ? ' is-done' : '') +
        (rest ? ' is-rest' : '') +
        (future ? ' is-future' : '') +
        (past ? ' is-past' : '') +
        '" data-date="' + key + '"' +
        ' aria-label="' + num(day) + (future ? T(' — لسه مجاش', ' — upcoming') : past ? T(' — مقفول', ' — closed') : '') + '">' + num(day) +
        (past ? '<svg aria-hidden="true" class="ward-cal-lock"><use href="#i-lock"></use></svg>' : '') + '</button>';
    }
    els.calGrid.innerHTML = html;
    const now = fromKey(today);
    els.calNext.disabled = y > now.getFullYear() || (y === now.getFullYear() && m >= now.getMonth());
  }

  // ---------- reminder ----------
  let reminderTimer = 0;

  function checkReminder() {
    if (!state.reminder.on) { els.note.hidden = true; return; }
    const today = dateKey();
    if (isComplete(today) || isRest(today) || targetFor(today) === 0) { els.note.hidden = true; return; }
    const now = new Date();
    const [h, m] = (state.reminder.time || '20:00').split(':').map(Number);
    const due = now.getHours() > h || (now.getHours() === h && now.getMinutes() >= m);
    if (!due) { els.note.hidden = true; return; }
    els.note.hidden = false;
    const left = Math.max(0, targetFor(today) - doneFor(today));
    els.note.textContent = T('وقت الورد — فاضل ' + num(left) + ' ' + unitLabel(state.unit, left) + ' على ورد النهارده.',
      'Portion time. ' + num(left) + ' ' + unitLabel(state.unit, left) + ' left for today.');
    if (state.notifiedOn !== today && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(T('وردك مستني', 'Your portion is waiting'), { body: T('فاضل ' + num(left) + ' ' + unitLabel(state.unit, left) + ' على ورد النهارده في مشكاة.', num(left) + ' ' + unitLabel(state.unit, left) + ' left for today in Mishkat.'), icon: 'icons/logo-mishkat-256.png', tag: 'mishkat-ward' });
      } catch (_) {}
      state.notifiedOn = today;
      save();
    }
  }

  function timeLabel(h, m) {
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    const minutes = String(m).padStart(2, '0');
    if (EN) return hour12 + ':' + minutes + (h < 12 ? ' AM' : ' PM');
    return num(hour12) + ':' + num(minutes) + ' ' + (h < 12 ? 'ص' : 'م');
  }

  // Half-hour steps keep the choice to one tap on a phone and read in Arabic
  // whatever locale the browser runs in (a native time input follows the browser).
  function buildTimeOptions() {
    const sel = els.reminderTime;
    if (!sel || sel.tagName !== 'SELECT') return;
    sel.innerHTML = '';
    for (let h = 0; h < 24; h++) {
      for (let m = 0; m < 60; m += 30) {
        const opt = document.createElement('option');
        opt.value = String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
        opt.textContent = timeLabel(h, m);
        sel.appendChild(opt);
      }
    }
  }

  function askNotifications() {
    if (typeof Notification === 'undefined' || !Notification.requestPermission) return;
    Notification.requestPermission().then(() => {
      renderReminder();
      checkReminder();
    });
  }

  // ---------- wiring ----------
  function init() {
    els = {
      ringFill: $('#ward-ring-fill'),
      ringValue: $('#ward-ring-value'),
      ringOf: $('#ward-ring-of'),
      todayLine: $('#ward-today-line'),
      addBtn: $('#ward-add'),
      addLabel: $('#ward-add-label'),
      finishBtn: $('#ward-finish'),
      finishLabel: $('#ward-finish span'),
      note: $('#ward-reminder-note'),
      streak: $('#ward-streak'),
      streakSub: $('#ward-streak-sub'),
      todayTarget: $('#ward-today-target'),
      todayDone: $('#ward-today-done'),
      remaining: $('#ward-remaining'),
      planName: $('#ward-plan-name'),
      khatma: $('#ward-khatma'),
      khatmaSub: $('#ward-khatma-sub'),
      dayFuture: $('#ward-day-future'),
      week: $('#ward-week'),
    cal: $('#ward-cal'),
    past: $('#ward-past'),
    pastDate: $('#ward-past-date'),
    calGrid: $('#ward-cal-grid'),
    calMonth: $('#ward-cal-month'),
    calWeekdays: $('#ward-cal-weekdays'),
    calNext: $('#ward-cal-next'),
    dayLock: $('#ward-day-lock'),
    daySave: $('#ward-day-save'),
    dayReset: $('#ward-day-reset'),
      stats: $('.ward-stats'),
      remainingCard: $('#ward-remaining-card'),
      khatmaCard: $('#ward-khatma-card'),
      planInvite: $('#ward-plan-invite'),
      goal: $('#ward-goal'),
      goalValue: $('#ward-goal-value'),
      goalField: $('#ward-goal-field'),
      plan: $('#ward-plan'),
      planNote: $('#ward-plan-note'),
      reminderOn: $('#ward-reminder-on'),
      reminderTime: $('#ward-reminder-time'),
      notifyBtn: $('#ward-notify'),
      notifyState: $('#ward-notify-state'),
      iosNote: $('#ward-ios-note'),
      sheet: $('#ward-day-sheet'),
      sheetEyebrow: $('#ward-day-eyebrow'),
      sheetTitle: $('#ward-day-title'),
      dayTarget: $('#ward-day-target'),
      dayValue: $('#ward-day-value'),
      dayRest: $('#ward-day-rest'),
      live: $('#toast')
    };
    if (!els.ringFill) return;

    state = load();
    if (!state.started) { state.started = dateKey(); save(); }
    if (EN) applyStaticEnglish();
    buildTimeOptions();
    renderAll();
    loadRealCounts();
    checkReminder();
    clearInterval(reminderTimer);
    reminderTimer = setInterval(checkReminder, 60000);

    els.addBtn.addEventListener('click', addOne);
    els.finishBtn.addEventListener('click', finishToday);

    paintTheme(savedTheme() === 'light');
    const themeBtn = $('#theme-toggle');
    if (themeBtn) themeBtn.addEventListener('click', () => setTheme(!document.body.classList.contains('light-theme')));

    // The header is sticky; without this the page content would show through it.
    const topbar = document.querySelector('.topbar');
    const onScroll = () => { if (topbar) topbar.classList.toggle('scrolled', window.scrollY > 12); };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    // This page does not load app.js, so it registers the shared service worker itself.
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('service-worker.js').catch(() => {});
    }

    $$('.ward-seg-btn').forEach((btn) => btn.addEventListener('click', () => {
      state.unit = btn.dataset.unit;
      save();
      renderAll();
    }));

    $$('.ward-step[data-step]').forEach((btn) => btn.addEventListener('click', () => {
      const next = Math.max(1, Math.min(1000, (parseInt(els.goal.value, 10) || 1) + Number(btn.dataset.step)));
      els.goal.value = String(next);
      state.goal = next;
      save();
      renderAll();
    }));

    els.goal.addEventListener('change', () => {
      const next = Math.max(1, Math.min(1000, parseInt(els.goal.value, 10) || 1));
      state.goal = next;
      save();
      renderAll();
    });

    els.plan.addEventListener('change', () => {
      const days = els.plan.value === 'none' ? 0 : parseInt(els.plan.value, 10) || 0;
      state.plan = { days: days };
      save();
      renderAll();
    });

    els.reminderOn.addEventListener('change', () => {
      state.reminder.on = els.reminderOn.checked;
      save();
      renderAll();
      checkReminder();
    });
    els.reminderTime.addEventListener('change', () => {
      state.reminder.time = els.reminderTime.value || '20:00';
      save();
      checkReminder();
    });
    els.notifyBtn.addEventListener('click', askNotifications);

    $('#ward-day-close').addEventListener('click', closeDay);
    $('#ward-day-scrim').addEventListener('click', closeDay);
    $('#ward-day-save').addEventListener('click', saveDay);
    $('#ward-day-reset').addEventListener('click', resetDay);
    els.dayRest.addEventListener('change', () => {
      els.dayTarget.disabled = els.dayRest.checked;
      $$('.ward-step[data-dstep]').forEach((b) => { b.disabled = els.dayRest.checked; });
    });
    $$('.ward-step[data-dstep]').forEach((btn) => btn.addEventListener('click', () => {
      const next = Math.max(0, Math.min(1000, (parseInt(els.dayTarget.value, 10) || 0) + Number(btn.dataset.dstep)));
      els.dayTarget.value = String(next);
      els.dayValue.textContent = num(next);
    }));

    const pastGo = $('#ward-past-go');
    if (pastGo) pastGo.addEventListener('click', () => { closePast(); setTimeout(() => openDay(dateKey()), 120); });
    const pastScrim = $('#ward-past-scrim');
    if (pastScrim) pastScrim.addEventListener('click', closePast);

    const calOpen = $('#ward-cal-open');
    if (calOpen) calOpen.addEventListener('click', openCal);
    const calClose = $('#ward-cal-close');
    if (calClose) calClose.addEventListener('click', closeCal);
    const calScrim = $('#ward-cal-scrim');
    if (calScrim) calScrim.addEventListener('click', closeCal);
    const calPrev = $('#ward-cal-prev');
    if (calPrev) calPrev.addEventListener('click', () => { calMonth.setMonth(calMonth.getMonth() - 1); renderCal(); });
    if (els.calNext) els.calNext.addEventListener('click', () => { calMonth.setMonth(calMonth.getMonth() + 1); renderCal(); });
    if (els.calGrid) els.calGrid.addEventListener('click', (event) => {
      const btn = event.target.closest('.ward-cal-day');
      if (!btn || btn.disabled) return;
      closeCal();
      openDay(btn.dataset.date);
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && els.past && !els.past.hidden) { closePast(); return; }
      if (event.key === 'Escape' && !els.sheet.hidden) closeDay();
    });

    // another tab changed the ward: keep this one honest
    window.addEventListener('storage', (event) => {
      if (event.key !== KEY) return;
      state = load();
      renderAll();
    });

    // the day rolls over while the page is open
    setInterval(() => {
      if (els.week.dataset.day !== dateKey()) {
        els.week.dataset.day = dateKey();
        renderAll();
      }
    }, 30000);
    els.week.dataset.day = dateKey();

    window.MishkatWard = {
      get state() { return state; },
      get counts() { return { pages: PAGES, ayahs: AYAHS }; },
      get counts() { return { pages: PAGES, ayahs: AYAHS }; },
      reload() { state = load(); renderAll(); }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
