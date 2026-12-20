(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const DEFAULT_QURAN_FONT_SIZE = 2.10;
  const STORAGE = {
    bookmarks: 'mishkat.bookmarks.v1',
    lastRead: 'mishkat.lastRead.v1',
    theme: 'mishkat.theme.v2',
    font: 'mishkat.font.v5',
    heardAyahs: 'mishkat.heardAyahs.v1',
    lastListened: 'mishkat.lastListened.v1',
    readPages: 'mishkat.readPages.v1',
    audioVolume: 'mishkat.audioVolume.v1',
    audioSession: 'mishkat.audioSession.v1',
    lastView: 'mishkat.lastView.v1',
    translationAudio: 'mishkat.translationAudio.v1',
    prefs: 'mishkat.prefs.v1'
  };

  // Small preferences the site remembers between visits: the last reciter, the
  // playback speed and whether the translation panel is open.
  function savePrefs() {
    try {
      writeStorage(STORAGE.prefs, { reciterId: state.reciterId, speed: audio.playbackRate || 1, translationVisible: Boolean(state.translationVisible) });
    } catch (_) {}
  }

  const audio = $('#audio');
  const state = {
    quran: [],
    reciters: [],
    activeSurah: 1,
    activeAyah: 1,
    reciterId: null,
    libraryMode: 'surahs',
    timings: new Map(),
    chapterRows: [],
    bookmarks: readStorage(STORAGE.bookmarks, []),
    lastRead: readStorage(STORAGE.lastRead, null),
    translationVisible: false,
    translationAudioOn: false,
    translationLang: 'en',
    translationSession: false,
    translationPlaying: false,
    translationAyah: null,
    translationErrors: 0,
    translationTexts: new Map(),
    translationPending: new Set(),
    translationFailed: new Set(),
    clipEnd: null,
    clipJustEndedAyah: null,
    currentSource: null,
    isSeeking: false,
    toastTimer: null,
    fontSize: Number(readStorage(STORAGE.font, DEFAULT_QURAN_FONT_SIZE)) || DEFAULT_QURAN_FONT_SIZE,
    showAllSurahs: false, showAllStudioSurahs: false, flatVerses: [], flatIndex: new Map(), pageStarts: [], pageIndex: 0, pageMapOfficial: false,
    pageEntries: [], pageLayouts: new Map(), currentPageLayout: null, pageRenderToken: 0, pageSyncPending: null, wordOverrides: new Map(),
    pageRepeat: false, repeatSegments: [], repeatSegmentIndex: 0, repeatTransitionPending: false, activeWordKey: null,
    focusMode: false, focusReturnScroll: 0,
    heardAyahs: new Set(readStorage('mishkat.heardAyahs.v1', [])),
    lastListened: readStorage('mishkat.lastListened.v1', null),
    lastCountedListenKey: null, isFullSurahPlaying: false, playerRepeat: false, playerAutoNext: true,
    audioErrorPending: false, lastPlayAttempt: null,
    tafsirCache: new Map(), tafsirPending: new Map(), tafsirIndex: null, hadiths: [], selectedHadith: 0, hadithCollectionId: 'nawawi', hadithCollectionName: 'الأربعون النووية', hadithCollectionCache: new Map(), dailyVerse: null,
    readPageRecords: readStorage('mishkat.readPages.v1', {}), lastConfirmedRead: null, previousVolume: 0.85,
  };
  if (!state.readPageRecords || Array.isArray(state.readPageRecords) || typeof state.readPageRecords !== 'object') state.readPageRecords = {};
  state.lastConfirmedRead = Object.values(state.readPageRecords).filter(item => item && Number.isFinite(Number(item.at))).sort((a,b)=>Number(b.at)-Number(a.at))[0] || null;

  const JUZ_STARTS = [1, 22, 42, 62, 82, 102, 121, 142, 162, 182, 201, 222, 242, 262, 282, 302, 322, 342, 362, 382, 402, 422, 442, 462, 482, 502, 522, 542, 562, 582];
  const ARABIC_ORDINAL = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر', 'الثامن عشر', 'التاسع عشر', 'العشرون', 'الحادي والعشرون', 'الثاني والعشرون', 'الثالث والعشرون', 'الرابع والعشرون', 'الخامس والعشرون', 'السادس والعشرون', 'السابع والعشرون', 'الثامن والعشرون', 'التاسع والعشرون', 'الثلاثون'];

  function readStorage(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch (_) { return fallback; }
  }
  function writeStorage(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* private browsing or storage disabled */ }
  }
  function escapeHTML(value) {
    return String(((v1) => v1 != null ? v1 : '')(value)).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function toArabicDigits(value) {
    return String(value).replace(/[0-9]/g, digit => ARABIC_DIGITS[Number(digit)]);
  }
  function normalizeArabic(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/[ًٌٍَُِّْـ]/g, '')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function getSurah(id) { return state.quran.find(surah => Number(surah.id) === Number(id)); }
  function getReciter() { return state.reciters.find(reciter => reciter.id === state.reciterId) || state.reciters[0]; }
  function getVerse(surahId, ayahId) {
    const surah = getSurah(surahId);
    return ((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.find(verse => Number(verse.id) === Number(ayahId)))(v1.array))(surah);
  }
  function isBookmarked(surahId, ayahId) {
    return state.bookmarks.some(item => Number(item.s) === Number(surahId) && Number(item.a) === Number(ayahId));
  }
  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
  }
  function showReaderMessage(message) {
    const box = $('#reader-message');
    box.textContent = message;
    box.hidden = false;
  }
  function hideReaderMessage() { $('#reader-message').hidden = true; }

  const RECITER_HUES = [42, 158, 196, 28, 286, 104, 340, 218, 62, 178, 250, 12];
  function reciterHue(reciter) {
    const index = state.reciters.findIndex(item => item.id === ((v1) => v1 == null ? undefined : v1.id)(reciter));
    return RECITER_HUES[(index < 0 ? 0 : index) % RECITER_HUES.length];
  }
  function reciterInitial(reciter) {
    const name = String(((v1) => v1 == null ? undefined : v1.name_ar)(reciter) || 'ق').trim();
    return name.charAt(0) || 'ق';
  }
  function toWesternDigits(value) {
    return String(value).replace(/[٠-٩]/g, digit => ARABIC_DIGITS.indexOf(digit));
  }
  function updateHeroCard() { updateDashboardProgress(); }

  function reciterCardMarkup(reciter) {
    const active = reciter.id === state.reciterId;
    const timed = Boolean(((v1) => v1 == null ? undefined : v1.word_file)(reciter.timing));
    const badge = reciter.translation ? (reciter.translation.language_label || 'ترجمة') : (timed ? 'تزامن الكلمات' : 'صوت فقط');
    return `<button class="reciter-chip ${active ? 'active' : ''}" data-reciter="${escapeHTML(reciter.id)}" aria-pressed="${active}">
      <span class="avatar" style="--hue:${reciterHue(reciter)}">${escapeHTML(reciterInitial(reciter))}</span>
      <span class="reciter-chip-copy"><strong>${escapeHTML(reciter.name_ar)}</strong><small>${escapeHTML(reciter.name_en || '')}</small></span>
      <span class="reciter-chip-badge ${reciter.translation ? 'translated' : (timed ? 'timed' : '')}">${escapeHTML(badge)}</span>
      ${active ? '<svg class="check" aria-hidden="true"><use href="#i-check"/></svg>' : ''}
    </button>`;
  }

  function renderReciterPicker() {
    const container = $('#reciter-grid');
    if (!container) return;
    const translated = state.reciters.filter(reciter => reciter.translation);
    const timed = state.reciters.filter(reciter => !reciter.translation && ((v1) => v1 == null ? undefined : v1.word_file)(reciter.timing));
    const plain = state.reciters.filter(reciter => !reciter.translation && !((v1) => v1 == null ? undefined : v1.word_file)(reciter.timing));
    const group = (title, note, items) => items.length ? `<div class="reciter-group">
      <div class="reciter-group-head"><span>${title}</span><small>${note}</small></div>
      <div class="reciter-grid-inner">${items.map(reciterCardMarkup).join('')}</div>
    </div>` : '';
    container.innerHTML = group('مع تزامن الكلمات', `${toArabicDigits(timed.length)} قرّاء`, timed) +
      group('تلاوات كاملة', `${toArabicDigits(plain.length)} قارئان`, plain) +
      group('تلاوة مع ترجمة منطوقة', `${toArabicDigits(translated.length)} تسجيلات · سورة كاملة`, translated);
  }

  function openReciterDialog() {
    renderReciterPicker();
    $('#reciter-dialog').hidden = false;
    document.body.classList.add('dialog-open');
    setTimeout(() => ((v1) => v1 == null ? undefined : v1.focus())($('#reciter-dialog-close')), 30);
  }
  function closeReciterDialog() {
    $('#reciter-dialog').hidden = true;
    document.body.classList.toggle('dialog-open', !$('#page-index-dialog').hidden || !$('#search-overlay').hidden);
    ((v1) => v1 == null ? undefined : v1.focus())($('#reciter-picker-open'));
  }
  function chooseReciter(id) {
    const select = $('#reciter-select');
    if (!select) return;
    if (select.value !== id) {
      select.value = id;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    closeReciterDialog();
  }

  function renderPageIndex() {
    const container = $('#page-index-grid');
    if (!container) return;
    container.innerHTML = JUZ_STARTS.map((start, index) => {
      const end = index + 1 < JUZ_STARTS.length ? JUZ_STARTS[index + 1] - 1 : 604;
      const pages = Array.from({ length: end - start + 1 }, (_, offset) => start + offset)
        .map(page => `<button class="page-btn" data-page="${page}" aria-label="الصفحة ${toArabicDigits(page)}">${toArabicDigits(page)}</button>`).join('');
      return `<section class="page-juz" data-juz="${index + 1}">
        <h3><span>الجزء ${ARABIC_ORDINAL[index]}</span><small>صفحة ${toArabicDigits(start)} – ${toArabicDigits(end)}</small></h3>
        <div class="page-grid">${pages}</div>
      </section>`;
    }).join('');
    updatePageIndexCurrent();
  }

  function updatePageIndexCurrent() {
    const current = state.pageIndex + 1;
    $$('.page-btn', $('#page-index-grid')).forEach(button => {
      const active = Number(button.dataset.page) === current;
      button.classList.toggle('current', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
  }

  function filterPageIndex(value) {
    const query = toWesternDigits(value).trim();
    $$('.page-juz', $('#page-index-grid')).forEach(section => {
      let visible = 0;
      $$('.page-btn', section).forEach(button => {
        const show = !query || String(button.dataset.page).includes(query) || toArabicDigits(button.dataset.page).includes(query);
        button.hidden = !show;
        if (show) visible++;
      });
      section.hidden = visible === 0;
    });
  }

  function openPageIndex() {
    renderPageIndex();
    const search = $('#page-index-search');
    if (search) search.value = '';
    $('#page-index-dialog').hidden = false;
    document.body.classList.add('dialog-open');
    setTimeout(() => ((v1) => v1 == null ? undefined : v1.focus())(search), 40);
  }
  function closePageIndex() {
    $('#page-index-dialog').hidden = true;
    document.body.classList.toggle('dialog-open', !$('#reciter-dialog').hidden || !$('#search-overlay').hidden);
    ((v1) => v1 == null ? undefined : v1.focus())($('#page-index-btn'));
  }
  async function choosePage(page) {
    closePageIndex();
    await goToPage(page);
  }

  function updateFocusBar() {
    const page = state.pageIndex + 1;
    const total = state.pageStarts.length || 604;
    const title = $('#focus-title-text');
    const input = $('#focus-page-input');
    const totalLabel = $('#focus-page-total');
    if (title) title.textContent = `الصفحة ${toArabicDigits(page)} من ${toArabicDigits(total)}`;
    if (input) { input.value = String(page); input.max = String(total); }
    if (totalLabel) totalLabel.textContent = `/ ${toArabicDigits(total)}`;
    const previous = $('#focus-prev');
    const next = $('#focus-next');
    if (previous) previous.disabled = page <= 1;
    if (next) next.disabled = page >= total;
    const fullscreen = $('#focus-fullscreen use');
    if (fullscreen) fullscreen.setAttribute('href', document.fullscreenElement ? '#i-collapse' : '#i-expand');
  }

  function setFocusMode(enabled) {
    state.focusMode = Boolean(enabled);
    document.body.classList.toggle('mushaf-focus', state.focusMode);
    const bar = $('#mushaf-focus-bar');
    if (bar) bar.hidden = !state.focusMode;
    if (state.focusMode) {
      state.focusReturnScroll = window.scrollY;
      document.body.classList.add('dialog-open');
      updateFocusBar();
      const stage = $('#mushaf-stage');
      if (stage) stage.scrollTop = 0;
      setTimeout(() => ((v1) => v1 == null ? undefined : v1.focus())($('#focus-exit')), 40);
    } else {
      document.body.classList.toggle('dialog-open', !$('#reciter-dialog').hidden || !$('#page-index-dialog').hidden || !$('#search-overlay').hidden);
      window.scrollTo({ top: state.focusReturnScroll || 0, behavior: 'auto' });
      if (document.fullscreenElement) ((v1) => v1 == null ? undefined : v1().catch(() => {}))(document.exitFullscreen);
    }
  }

  async function toggleBrowserFullscreen() {
    try {
      if (!document.fullscreenElement) await ((v1) => v1 == null ? undefined : v1())(document.documentElement.requestFullscreen);
      else await ((v1) => v1 == null ? undefined : v1())(document.exitFullscreen);
    } catch (_) {
      showToast('تعذّر تفعيل ملء الشاشة في هذا المتصفح؛ يمكنك الاستمرار في وضع العرض الكامل.');
    }
    updateFocusBar();
  }

  async function openMushafFullScreen() {
    if (!state.focusMode) setFocusMode(true);
    try {
      if (!document.fullscreenElement) await ((v1) => v1 == null ? undefined : v1())(document.documentElement.requestFullscreen);
    } catch (_) {
      // Focus mode still fills the viewport when the browser blocks the Fullscreen API.
    }
    updateFocusBar();
  }

  function setLibraryOpen(open) {
    document.body.classList.toggle('library-open', Boolean(open));
    ((v1) => v1 == null ? undefined : v1.setAttribute('aria-expanded', String(Boolean(open))))($('#mobile-menu'));
    const scrim = $('#library-scrim');
    if (scrim) scrim.hidden = !open;
  }

  async function fetchJSON(path) {
    const response = await fetch(path, { cache: 'default' });
    if (!response.ok) throw new Error(`تعذر تحميل ${path} (${response.status})`);
    return response.json();
  }

  // Translated recitations (v8.6): each edition is one file under
  // data/translated-reciters/ holding the 114 surah links of an Arabic reciter
  // with its spoken translation. They are added to the reciter list as separate
  // entries, so the Arabic-only reciters stay exactly as they were.
  async function loadTranslatedReciters() {
    try {
      const manifest = await fetchJSON('data/translated-reciters/index.json');
      const files = Array.isArray(((v1) => v1 == null ? undefined : v1.editions)(manifest)) ? manifest.editions : [];
      const loaded = await Promise.all(files.map(async item => {
        try { return await fetchJSON(`data/translated-reciters/${item.file}`); }
        catch (error) { console.info('Translated recitation unavailable:', item.file, error); return null; }
      }));
      return loaded.filter(entry => entry && ((v1) => v1 == null ? undefined : v1.surah_urls)(entry.audio) && Object.keys(entry.audio.surah_urls).length === 114);
    } catch (error) {
      console.info('Translated recitations list unavailable:', error);
      return [];
    }
  }

  function translatedReciterEntry(entry) {
    return {
      id: entry.id,
      name_ar: entry.name_ar,
      name_en: entry.name_en,
      riwayah: entry.riwayah || 'hafs_an_asim',
      style: entry.style || 'murattal_with_translation',
      audio_source: ((v1) => v1 == null ? undefined : v1.provider)(entry.source) || 'islamic.network',
      audio_category: 'by_surah',
      translation: entry.translation || null,
      timing: null,
      audio: entry.audio
    };
  }

  async function initialize() {
    try {
      const [quran, recitersData, translatedReciters] = await Promise.all([
        fetchJSON('data/quran.json'),
        fetchJSON('data/reciters.json'),
        loadTranslatedReciters()
      ]);
      try {
        if (((v1) => v1 == null ? undefined : v1.load)(document.fonts)) {
          const QuranFontSample = 'مَن جَآءَ بِٱلۡحَسَنَةِ فَلَهُۥ خَيۡرٞ مِّنۡهَا وَهُم مِّن فَزَعٖ يَوْمَئِذٍ ءَامِنُونَ';
          const quranFontLoads = Promise.all([
            document.fonts.load('16px "Noto Naskh Arabic"', QuranFontSample),
            document.fonts.load('16px "Noto Naskh Arabic Local"', QuranFontSample)
          ].map(load => load.catch(() => null)));
          // Never hold up the first Quran render for a slow font CDN. The
          // local/system fallback is immediate; the web font swaps in later.
          await Promise.race([
            quranFontLoads,
            new Promise(resolve => setTimeout(resolve, 600))
          ]);
        }
      } catch (fontError) {
        console.warn('Noto Naskh Arabic could not be preloaded; the installed Arabic Naskh fallback will be used.', fontError);
      }
      if (!Array.isArray(quran) || quran.length !== 114) throw new Error('ملف القرآن لا يحتوي على السور الـ114 المتوقعة.');
      state.quran = quran;
      state.reciters = (recitersData.reciters || []).concat(translatedReciters.map(translatedReciterEntry));
      if (state.reciters.length < 12) throw new Error('قائمة القراء غير مكتملة.');
      if (state.reciters.some(reciter => reciter.riwayah !== 'hafs_an_asim')) throw new Error('تحتوي قائمة القراء على رواية غير حفص عن عاصم.');
      if (state.reciters.some(reciter => Object.keys(((v1) => v1 == null ? undefined : v1.surah_urls)(reciter.audio) || {}).length !== 114)) throw new Error('يوجد قارئ لا يحتوي على روابط السور الـ114 كاملة.');
      const ayahCount = state.quran.reduce((sum, surah) => sum + (((v1) => v1 == null ? undefined : v1.length)(surah.array) || 0), 0);
      if (ayahCount !== 6236) throw new Error(`عدد الآيات غير مطابق: ${ayahCount}`);

      state.flatVerses = state.quran.flatMap(surah => surah.array.map(verse => ({ surah, verse })));
      state.flatIndex = new Map(state.flatVerses.map((entry, index) => [`${entry.surah.id}:${entry.verse.id}`, index]));
      setFallbackPageStarts();
      state.reciterId = (state.reciters.find(reciter => reciter.id === 'nasser_al_qatami_mp3quran') || state.reciters[0]).id;
      const savedPrefs = readStorage(STORAGE.prefs, null);
      if (savedPrefs && typeof savedPrefs === 'object') {
        if (state.reciters.some(reciter => reciter.id === savedPrefs.reciterId)) state.reciterId = savedPrefs.reciterId;
        const savedSpeed = Number(savedPrefs.speed);
        if ([...(((v1) => v1 == null ? undefined : v1.options)($('#playback-speed')) || [])].some(option => Number(option.value) === savedSpeed)) {
          audio.playbackRate = savedSpeed;
          for (const select of [$('#playback-speed'), $('#studio-speed')]) { if (select) select.value = String(savedSpeed); }
        }
        if (savedPrefs.translationVisible) {
          state.translationVisible = true;
          ((v1) => v1 == null ? undefined : v1.setAttribute('aria-pressed', 'true'))($('#translation-toggle'));
        }
      }
      const savedVolume = Number(readStorage(STORAGE.audioVolume, 0.85));
      audio.volume = Number.isFinite(savedVolume) ? Math.max(0, Math.min(1, savedVolume)) : 0.85;
      if ($('#studio-volume')) { $('#studio-volume').value = String(audio.volume); paintRangeFill($('#studio-volume')); }
      renderReciters();
      renderSurahList();
      updateBookmarkCount();
      applyTheme(readStorage(STORAGE.theme, 'dark'));
      applyFontSize(state.fontSize, false);
      const savedTranslationAudio = readStorage(STORAGE.translationAudio, null);
      if (savedTranslationAudio && typeof savedTranslationAudio === 'object') {
        state.translationAudioOn = Boolean(savedTranslationAudio.on);
        if (TRANSLATION_AUDIO_LANGS.some(lang => lang.id === savedTranslationAudio.lang)) state.translationLang = savedTranslationAudio.lang;
        if (state.translationAudioOn) {
          state.translationVisible = true;
          $('#translation-toggle').setAttribute('aria-pressed', 'true');
        }
      }
      applyTranslationAudioUI();
      updateHeroCard();

      const confirmedPosition = state.lastConfirmedRead;
      const launchTarget = document.body.classList.contains('player-standalone') ? readStorage('mishkat.playerLaunchTarget.v1', null) : null;
      if (document.body.classList.contains('player-standalone')) writeStorage('mishkat.playerLaunchTarget.v1', null);
      const launchSurah = Number(((v1) => v1 == null ? undefined : v1.s)(launchTarget) || 0);
      const launchAyah = Number(((v1) => v1 == null ? undefined : v1.a)(launchTarget) || 0);
      const lastView = readStorage(STORAGE.lastView, null);
      const resumeView = getVerse(((v1) => v1 == null ? undefined : v1.s)(lastView), ((v1) => v1 == null ? undefined : v1.a)(lastView)) ? lastView : confirmedPosition;
      const startSurahCandidate = getSurah(launchSurah) ? launchSurah : (getSurah(((v1) => v1 == null ? undefined : v1.s)(resumeView)) ? Number(resumeView.s) : 1);
      const startingSurah = startSurahCandidate;
      const startingAyahCandidate = getVerse(startingSurah, launchAyah) ? launchAyah : (getVerse(startingSurah, ((v1) => v1 == null ? undefined : v1.a)(resumeView)) ? Number(resumeView.a) : 1);
      await openSurah(startingSurah, startingAyahCandidate, false);
      initializeDashboardControls();
      if (getVerse(((v1) => v1 == null ? undefined : v1.s)(lastView), ((v1) => v1 == null ? undefined : v1.a)(lastView)) && !document.body.classList.contains('player-standalone') && !launchTarget) setNavState('reader');
      updatePlayerLabels();
      updatePlayButton();
      if (document.body.classList.contains('player-standalone')) showDashboardView('player');
      await restoreAudioSession();
      registerServiceWorker();
      paintOfflineNotice();
      window.addEventListener('offline', paintOfflineNotice);
      window.addEventListener('online', () => {
        paintOfflineNotice();
        // Nothing was loaded when the visitor arrived offline, so fetch it now.
        if (!state.flatVerses.length) location.reload();
      });
      startOnboardingTour();
      // Use the canonical Madinah Mushaf page starts when available. The reader remains usable if it is offline.
      loadOfficialPageMap().then(loaded => {
        if (loaded) { state.pageIndex = pageIndexForVerse(state.activeSurah, state.activeAyah); renderReader(); }
        requestPersistentStorage();
        // Save the pages around the current reading spot for offline use. The
        // full 604-page download is started by the user from the dashboard.
        precacheNeighborhoodPages();
      });
    } catch (error) {
      console.error(error);
      const offlineNow = !navigator.onLine;
      $('#quran-content').innerHTML = offlineNow
        ? '<div class="empty-state">مفيش اتصال بالنت، والمصحف مش محفوظ على الجهاز لسه. افتح الموقع مرة والنت شغال وهو هيتحفظ للاستخدام دون اتصال.</div>'
        : `<div class="empty-state">تعذّر تجهيز المصحف. تأكد من تشغيل الموقع عبر خادم محلي، ثم أعد تحميل الصفحة.<br><small>${escapeHTML(error.message)}</small></div>`;
      $('#surah-list').innerHTML = offlineNow
        ? '<div class="empty-state">فهرس السور محتاج اتصال بالنت أول مرة.</div>'
        : '<div class="empty-state">تعذّر تحميل فهرس السور.</div>';
      paintOfflineNotice();
    }
  }

  function renderReciters() {
    const select = $('#reciter-select');
    if (select) {
      select.innerHTML = state.reciters.map(reciter =>
        `<option value="${escapeHTML(reciter.id)}">${escapeHTML(reciter.name_ar)}${reciter.translation ? ' — ترجمة منطوقة' : (((v1) => v1 == null ? undefined : v1.word_file)(reciter.timing) ? '' : ' — حفص (دون تظليل كلمات)')}</option>`
      ).join('');
      select.value = state.reciterId;
    }
    renderReciterPicker();
    updatePlayerLabels();
  }

  // Only the open surah and two before/after are drawn in the side lists until the
  // reader asks for the rest (search or the "show all" button). Every surah stays
  // reachable; this only keeps the page's DOM small.
  const SURAH_WINDOW = 2;
  function inSurahWindow(surah) { return Math.abs(Number(surah.id) - state.activeSurah) <= SURAH_WINDOW; }

  function renderSurahList() {
    const list = $('#surah-list');
    const search = normalizeArabic($('#surah-search').value);
    if (state.libraryMode === 'bookmarks') {
      renderBookmarkList(list);
      return;
    }
    const windowed = !search && !state.showAllSurahs;
    const filtered = state.quran.filter(surah => {
      if (windowed) return inSurahWindow(surah);
      if (!search) return true;
      const text = normalizeArabic(`${surah.id} ${surah.name} ${surah.name_en} ${surah.name_translation}`);
      return text.includes(search);
    });
    if (!filtered.length && !search.length) {
      list.innerHTML = '<div class="empty-state">لا توجد سورة بهذا الاسم.</div>';
      return;
    }
    // The same field also searches inside the verse text, so typing a word
    // from an ayah lists the matching verses beneath the matching surahs.
    const verseMatches = [];
    if (search.length >= 2) {
      for (const surah of state.quran) {
        for (const verse of surah.array) {
          if (normalizeArabic(verse.ar).includes(search) || normalizeArabic(verse.en || '').includes(search)) {
            verseMatches.push({ surah, verse });
            if (verseMatches.length >= 20) break;
          }
        }
        if (verseMatches.length >= 20) break;
      }
    }
    if (!filtered.length && !verseMatches.length) {
      list.innerHTML = '<div class="empty-state">لا توجد سورة أو آية مطابقة.</div>';
      return;
    }
    const surahHtml = filtered.map(surah => `
      <button class="surah-item ${Number(surah.id) === state.activeSurah ? 'active' : ''}" data-open-surah="${surah.id}">
        <span class="surah-number"><span>${toArabicDigits(surah.id)}</span></span>
        <span class="surah-item-copy"><strong>${escapeHTML(surah.name)}</strong><small>${escapeHTML(surah.name_translation || surah.name_en || '')}</small></span>
        <span class="surah-item-meta">${toArabicDigits(surah.array.length)} آية</span>
      </button>`).join('');
    const verseHtml = verseMatches.length ? `
      <p class="dashboard-note library-verse-heading">آيات مطابقة</p>` + verseMatches.map(({ surah, verse }) => `
      <button class="surah-item saved-item" data-open-verse="${surah.id}:${verse.id}">
        <span class="surah-number"><span>${toArabicDigits(surah.id)}</span></span>
        <span class="surah-item-copy"><strong>${escapeHTML(surah.name)} · الآية ${toArabicDigits(verse.id)}</strong><small>${escapeHTML(verse.ar.slice(0, 60))}${verse.ar.length > 60 ? '…' : ''}</small></span>
        <span class="surah-item-meta">${toArabicDigits(verse.id)}</span>
      </button>`).join('') : '';
    const moreHtml = windowed ? `<button class="surah-item show-all-surahs" data-show-all-surahs type="button"><span class="surah-item-copy"><strong>عرض كل السور (${toArabicDigits(state.quran.length)})</strong></span></button>` : '';
    list.innerHTML = surahHtml + moreHtml + verseHtml;
  }

  function renderBookmarkList(target) {
    const search = normalizeArabic($('#surah-search').value);
    const filteredBookmarks = state.bookmarks.filter(item => {
      const surah = getSurah(item.s);
      const verse = getVerse(item.s, item.a);
      if (!surah || !verse) return false;
      return !search || normalizeArabic(`${surah.name} ${surah.name_en} ${verse.ar} ${verse.en || ''} ${item.a}`).includes(search);
    });
    if (!filteredBookmarks.length) {
      target.innerHTML = '<div class="empty-state">لم تحفظ آيات بعد.<br>استخدم علامة الحفظ بجوار أي آية لتعود إليها لاحقًا.</div>';
      return;
    }
    target.innerHTML = filteredBookmarks.map(item => {
      const surah = getSurah(item.s);
      const verse = getVerse(item.s, item.a);
      if (!surah || !verse) return '';
      return `<button class="surah-item saved-item" data-open-verse="${Number(item.s)}:${Number(item.a)}">
        <span class="surah-number"><span>${toArabicDigits(item.s)}</span></span>
        <span class="surah-item-copy"><strong>${escapeHTML(surah.name)} · ${toArabicDigits(item.a)}</strong><small>${escapeHTML(verse.ar.slice(0, 55))}${verse.ar.length > 55 ? '…' : ''}</small></span>
        <span class="surah-item-meta">۞</span>
      </button>`;
    }).join('');
  }

  function updateBookmarkCount() {
    $('#bookmark-count').textContent = toArabicDigits(state.bookmarks.length);
  }

  function setFallbackPageStarts() {
    const count = 604;
    const total = state.flatVerses.length;
    state.pageStarts = Array.from({ length: count }, (_, i) => Math.min(total - 1, Math.round(i * total / count)));
    state.pageMapOfficial = false;
  }

  async function loadOfficialPageMap() {
    const cacheKey = 'mishkat.madinah-pages.v2';
    const urls = [
      './data/verse-to-page.json'
    ];
    try {
      let data = readStorage(cacheKey, null);
      if (!Array.isArray(data) || data.length !== 604) {
        let lastError;
        for (const url of urls) {
          try {
            const response = await fetch(url, { cache: 'force-cache' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            data = await response.json();
            if (!Array.isArray(data) || data.length !== 604) throw new Error('ملف بدايات الصفحات غير مكتمل.');
            break;
          } catch (error) { lastError = error; }
        }
        if (!Array.isArray(data) || data.length !== 604) throw lastError || new Error('تعذر تحميل فهرس الصفحات.');
        writeStorage(cacheKey, data);
      }
      const starts = data.map(item => state.flatIndex.get(`${item.surah}:${item.ayah}`));
      if (starts.some(index => !Number.isInteger(index)) || starts[0] !== 0 || starts.some((value, i) => i > 0 && value <= starts[i - 1])) throw new Error('فهرس الصفحات لا يطابق نص القرآن المحلي.');
      state.pageStarts = starts;
      state.pageMapOfficial = true;
      return true;
    } catch (error) {
      console.info('Using approximate page boundaries until the official page map is available.', error);
      return false;
    }
  }

  async function loadMushafPage(pageNumber) {
    const page = Math.max(1, Math.min(604, Number(pageNumber)));
    if (state.pageLayouts.has(page)) return state.pageLayouts.get(page);
    const pad = String(page).padStart(3, '0');
    const urls = [
      `./data/pages/page-${pad}.json`
    ];
    const request = (async () => {
      const cacheKey = `mishkat-mushaf-layout-v3`;
      let cache = null;
      try { if ('caches' in window) cache = await caches.open(cacheKey); } catch (_) { cache = null; }
      let lastError;
      for (const url of urls) {
        try {
          if (cache) {
            const cached = await cache.match(url);
            if (cached) {
              const data = await cached.json();
              if (((v1) => v1 == null ? undefined : v1.page)(data) === page && Array.isArray(data.lines) && Array.isArray(data.verses)) return data;
            }
          }
          const response = await fetch(url, { mode: 'cors', cache: 'no-cache' });
          if (!response.ok) throw new Error(`تعذر تحميل صفحة المصحف ${page} (${response.status}).`);
          const data = await response.clone().json();
          if (((v1) => v1 == null ? undefined : v1.page)(data) !== page || !Array.isArray(data.lines) || !Array.isArray(data.verses)) throw new Error('بنية بيانات الصفحة غير صحيحة.');
          try { if (cache) await cache.put(url, response.clone()); } catch (_) { /* Cache storage is optional. */ }
          return data;
        } catch (error) { lastError = error; }
      }
      throw lastError || new Error('تعذر الوصول إلى بيانات تخطيط الصفحة.');
    })();
    state.pageLayouts.set(page, request);
    while (state.pageLayouts.size > 4) { const oldest = state.pageLayouts.keys().next().value; if (oldest === page) break; state.pageLayouts.delete(oldest); }
    try { return await request; }
    catch (error) { state.pageLayouts.delete(page); throw error; }
  }

  async function requestPersistentStorage() {
    try {
      if (((v1) => v1 == null ? undefined : v1.persist)(navigator.storage)) {
        const alreadyPersistent = await ((v1) => v1 == null ? undefined : v1())(navigator.storage.persisted);
        if (!alreadyPersistent) await navigator.storage.persist();
      }
    } catch (error) {
      console.info('Persistent browser storage was not granted; cached pages may be evicted by the browser.', error);
    }
  }

  // Offline page saving: the surah being read plus its two neighbors are saved
  // automatically (never on data-saver connections). Saving all 604 pages happens
  // only when the user asks from the dashboard, with live progress and pause/resume.
  const OFFLINE_BATCH_SURAHS = 3;
  const OFFLINE_BATCH_DELAY_MS = 60000;
  const OFFLINE_START_DELAY_MS = 4000;
  const IS_LITE = document.documentElement.classList.contains('lite');
  const OFFLINE_CACHE_NAME = 'mishkat-mushaf-layout-v3';
  const OFFLINE_COMPLETED_KEY = 'mishkat.mushaf-layout-cache.v3';
  const offlineDownloadState = { running: false, paused: false };

  function surahPageRange(surahId) {
    const surah = getSurah(surahId);
    const count = ((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.length)(v1.array))(surah) || 1;
    const first = pageIndexForVerse(surahId, 1) + 1;
    const last = pageIndexForVerse(surahId, count) + 1;
    return [Math.max(1, Math.min(604, first)), Math.max(1, Math.min(604, Math.max(first, last)))];
  }

  function offlineSurahOrder(centerSurah) {
    const total = state.quran.length || 114;
    const center = Math.max(1, Math.min(total, Number(centerSurah) || 1));
    const order = [center];
    for (let step = 1; order.length < total; step++) {
      if (center + step <= total) order.push(center + step);
      if (center - step >= 1) order.push(center - step);
      if (center + step > total && center - step < 1) break;
    }
    return order;
  }

  function waitWhileHidden() {
    return new Promise(resolve => {
      if (!document.hidden) { resolve(); return; }
      const onVisible = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', onVisible); resolve(); } };
      document.addEventListener('visibilitychange', onVisible);
    });
  }

  // Save one Mushaf page layout into the offline bucket; true when the page is
  // verified present (already cached or freshly downloaded). Already-saved pages
  // are skipped, so a resumed download never fetches them twice.
  async function cacheOfflineMushafPage(cache, page) {
    const key = `./data/pages/page-${String(page).padStart(3, '0')}.json`;
    try {
      const cached = await cache.match(key);
      if (cached) {
        const saved = await cached.clone().json();
        if (((v1) => v1 == null ? undefined : v1.page)(saved) === page && Array.isArray(saved.lines) && Array.isArray(saved.verses)) return true;
      }
      let lastError = null;
      for (const url of [key]) {
        try {
          const response = await fetch(url, { mode: 'cors', cache: 'no-cache' });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const candidate = await response.json();
          if (((v1) => v1 == null ? undefined : v1.page)(candidate) !== page || !Array.isArray(candidate.lines) || !Array.isArray(candidate.verses)) throw new Error('بيانات الصفحة غير مكتملة');
          await cache.put(key, new Response(JSON.stringify(candidate), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
          return true;
        } catch (error) { lastError = error; }
      }
      console.info(`Could not cache Mushaf page ${page}:`, lastError);
    } catch (error) {
      console.info(`Could not cache Mushaf page ${page}:`, error);
    }
    return false;
  }

  // Automatic saving stays small: only the pages of the surah being read and its
  // two neighbors, so the current reading spot works offline. Data-saver users get
  // no automatic download at all.
  async function precacheNeighborhoodPages() {
    if (!('caches' in window) || !navigator.onLine) return;
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection || {};
    if (connection.saveData) return;
    if (((v1) => v1 == null ? undefined : v1.complete)(readStorage(OFFLINE_COMPLETED_KEY, null)) === true) return;
    let cache;
    try { cache = await caches.open(OFFLINE_CACHE_NAME); }
    catch (_) { return; }
    try { await caches.delete('mishkat-mushaf-layout-v2'); } catch (_) { /* optional cleanup */ }
    await new Promise(resolve => setTimeout(resolve, OFFLINE_START_DELAY_MS));
    await waitWhileHidden();
    if (!navigator.onLine) return;
    const surahIds = offlineSurahOrder(state.activeSurah).slice(0, OFFLINE_BATCH_SURAHS);
    let verified = 0;
    for (const surahId of surahIds) {
      const [first, last] = surahPageRange(surahId);
      for (let page = first; page <= last; page++) {
        if (await cacheOfflineMushafPage(cache, page)) verified++;
      }
    }
    const existing = readStorage(OFFLINE_COMPLETED_KEY, null);
    writeStorage(OFFLINE_COMPLETED_KEY, { complete: false, pages: Math.max(((v1) => v1 == null ? undefined : v1.pages)(existing) || 0, verified), failed: 0, savedAt: new Date().toISOString() });
    updateDashboardProgress();
  }

  // Dashboard offline-download button: label and live status line.
  function updateOfflineDownloadUI(record) {
    const button = $('#offline-download-toggle');
    if (!button) return;
    const label = button.querySelector('span');
    const status = $('#offline-download-status');
    const saved = ((v1) => v1 == null ? undefined : v1.complete)(record) ? 604 : (((v1) => v1 == null ? undefined : v1.pages)(record) || 0);
    if (((v1) => v1 == null ? undefined : v1.complete)(record) === true) {
      button.disabled = true;
      label.textContent = 'اكتمل حفظ المصحف دون اتصال';
      if (status) status.textContent = '';
      return;
    }
    if (offlineDownloadState.running) {
      label.textContent = offlineDownloadState.paused ? 'استئناف الحفظ' : 'إيقاف الحفظ مؤقتًا';
      if (status) status.textContent = offlineDownloadState.paused
        ? `متوقف مؤقتًا عند ${toArabicDigits(saved)} من ٦٠٤ صفحة`
        : `يُحفظ الآن: ${toArabicDigits(saved)} من ٦٠٤ صفحة`;
      return;
    }
    label.textContent = saved > 0 ? 'استكمال حفظ المصحف دون اتصال' : 'حفظ المصحف كاملًا دون اتصال';
    if (status) status.textContent = saved > 0 ? `محفوظ حتى الآن ${toArabicDigits(saved)} من ٦٠٤ صفحة` : '';
  }

  // Full 604-page download. Started only from the dashboard button; resumable
  // because saved pages are skipped, and pausable between pages.
  async function precacheAllMushafPages() {
    if (!('caches' in window) || !navigator.onLine) return;
    if (((v1) => v1 == null ? undefined : v1.complete)(readStorage(OFFLINE_COMPLETED_KEY, null)) === true) return;
    // Drop the previous layout bucket so corrected pages replace stale copies.
    try { await caches.delete('mishkat-mushaf-layout-v2'); } catch (_) { /* optional cleanup */ }
    let cache;
    try { cache = await caches.open(OFFLINE_CACHE_NAME); }
    catch (error) { console.info('Browser cache storage is unavailable; page layouts cannot be saved offline.', error); return; }
    const done = new Set();
    let failed = 0;
    async function cachePage(page) {
      while (offlineDownloadState.paused) await new Promise(resolve => setTimeout(resolve, 400));
      if (await cacheOfflineMushafPage(cache, page)) done.add(page);
      else failed++;
    }
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection || {};
    const lowMemory = Number(navigator.deviceMemory || 4) <= 2;
    const slowNetwork = connection.saveData || ['slow-2g', '2g'].includes(connection.effectiveType);
    const workers = (IS_LITE || lowMemory || slowNetwork) ? 1 : 2;
    async function runBatch(pages) {
      let cursor = 0;
      async function worker() { while (cursor < pages.length) await cachePage(pages[cursor++]); }
      await Promise.all(Array.from({ length: workers }, () => worker()));
    }
    try {
      await new Promise(resolve => setTimeout(resolve, OFFLINE_START_DELAY_MS));
      const surahOrder = offlineSurahOrder(state.activeSurah);
      const planned = new Set();
      let announced = false;
      for (let i = 0; i < surahOrder.length; i += OFFLINE_BATCH_SURAHS) {
        if (!navigator.onLine) throw new Error('offline');
        await waitWhileHidden();
        while (offlineDownloadState.paused) await new Promise(resolve => setTimeout(resolve, 400));
        const pages = [];
        surahOrder.slice(i, i + OFFLINE_BATCH_SURAHS).forEach(surahId => {
          const [first, last] = surahPageRange(surahId);
          for (let page = first; page <= last; page++) if (!planned.has(page)) { planned.add(page); pages.push(page); }
        });
        if (pages.length) {
          if (!announced) { announced = true; showToast('يبدأ حفظ صفحات المصحف على دفعات صغيرة للاستخدام دون اتصال...'); }
          await runBatch(pages);
          writeStorage(OFFLINE_COMPLETED_KEY, { complete: false, pages: done.size, failed, savedAt: new Date().toISOString() });
          updateDashboardProgress();
          console.info(`Mishkat offline pages cached: ${done.size}/604`);
        }
        if (i + OFFLINE_BATCH_SURAHS < surahOrder.length) await new Promise(resolve => setTimeout(resolve, OFFLINE_BATCH_DELAY_MS));
      }
      if (done.size === 604 && failed === 0) {
        writeStorage(OFFLINE_COMPLETED_KEY, { complete: true, pages: 604, savedAt: new Date().toISOString() });
        updateDashboardProgress();
        showToast('اكتمل حفظ صفحات المصحف الـ604 للاستخدام دون اتصال.');
      } else {
        writeStorage(OFFLINE_COMPLETED_KEY, { complete: false, pages: done.size, failed, savedAt: new Date().toISOString() });
        if (done.size < 604) showToast(`تم حفظ ${toArabicDigits(done.size)} من ٦٠٤ صفحة؛ سيُستكمل الحفظ عند توفر الإنترنت.`);
      }
    } catch (error) {
      console.info('Mushaf page pre-caching interrupted; it can be resumed from the dashboard button.', error);
    }
  }

  function firstPageToken(pageData) {
    if (!((v1) => v1 == null ? undefined : v1.lines)(pageData)) return null;
    for (const line of pageData.lines) {
      if (line.type === 'ayah-line' && ((v1) => v1 == null ? undefined : v1.length)(line.tokens)) return line.tokens[0];
    }
    return null;
  }

  function pageIndexForVerse(surahId, ayahId) {
    const flat = ((v1) => v1 != null ? v1 : 0)(state.flatIndex.get(`${Number(surahId)}:${Number(ayahId)}`));
    let low = 0, high = state.pageStarts.length - 1, answer = 0;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (state.pageStarts[mid] <= flat) { answer = mid; low = mid + 1; }
      else high = mid - 1;
    }
    return answer;
  }

  function getPageEntries(pageIndex = state.pageIndex) {
    const start = ((v1) => v1 != null ? v1 : 0)(state.pageStarts[pageIndex]);
    const end = ((v1) => v1 != null ? v1 : state.flatVerses.length)(state.pageStarts[pageIndex + 1]);
    return state.flatVerses.slice(start, end);
  }

  function updatePageControls() {
    const page = state.pageIndex + 1;
    const total = state.pageStarts.length || 604;
    $('#page-number-input').value = String(page);
    $('#page-number-input').max = String(total);
    $('#page-total').textContent = `/ ${toArabicDigits(total)}`;
    $('#page-counter').textContent = `${state.pageMapOfficial ? 'صفحة المصحف' : 'صفحة عرض'} ${toArabicDigits(page)} من ${toArabicDigits(total)}`;
    $('#mushaf-page-number').textContent = toArabicDigits(page);
    $('#previous-page').disabled = page <= 1;
    $('#next-page').disabled = page >= total;
    updateFocusBar();
    updatePageIndexCurrent();
    updateHeroCard();
    updatePageConfirmationControl();
  }

  function updatePageConfirmationControl() {
    const button = $('#confirm-page-read');
    if (!button) return;
    const page = String(state.pageIndex + 1);
    const confirmed = Boolean(state.readPageRecords[page]);
    button.classList.toggle('confirmed', confirmed);
    button.setAttribute('aria-pressed', String(confirmed));
    const label = $('span', button);
    if (label) label.textContent = confirmed ? 'تم تأكيد قراءة الصفحة' : 'أنهيت قراءة الصفحة';
    button.title = confirmed ? 'إلغاء تأكيد قراءة هذه الصفحة' : 'تأكيد أنك قرأت هذه الصفحة';
  }

  function markCurrentPageRead() {
    const page = String(state.pageIndex + 1);
    if (state.readPageRecords[page]) {
      delete state.readPageRecords[page];
      showToast('أُزيل تأكيد قراءة هذه الصفحة.');
    } else {
      state.readPageRecords[page] = { page: Number(page), s: state.activeSurah, a: state.activeAyah, at: Date.now() };
      showToast('تم حفظ تأكيد قراءة الصفحة على هذا الجهاز.');
    }
    writeStorage(STORAGE.readPages, state.readPageRecords);
    state.lastConfirmedRead = Object.values(state.readPageRecords).filter(item => item && Number.isFinite(Number(item.at))).sort((a,b)=>Number(b.at)-Number(a.at))[0] || null;
    state.lastRead = state.lastConfirmedRead ? { ...state.lastConfirmedRead, confirmed: true } : null;
    if (state.lastRead) writeStorage(STORAGE.lastRead, state.lastRead);
    else { try { localStorage.removeItem(STORAGE.lastRead); } catch (_) {} }
    updatePageConfirmationControl();
    updateDashboardProgress();
  }

  function renderReaderFallback() {
    const html = state.pageEntries.map(({ surah: itemSurah, verse }) => {
      const tokens = String(verse.ar || '').trim().split(/\s+/).filter(Boolean);
      const active = Number(itemSurah.id) === state.activeSurah && Number(verse.id) === state.activeAyah;
      const words = tokens.map((word, i) => {
        const index = i + 1;
        return `<span class="ayah-unit" data-surah="${itemSurah.id}" data-ayah="${verse.id}"><span class="quran-word ${active ? 'ayah-word-active' : ''}" data-surah="${itemSurah.id}" data-ayah="${verse.id}" data-word="${index}" data-sync="fallback">${escapeHTML(word)}</span></span>`;
      }).join(' ');
      return `<div class="mushaf-line fallback-line">${words}<span class="verse-end">۝${toArabicDigits(verse.id)}</span></div>`;
    }).join('');
    $('#quran-content').innerHTML = html || '<div class="loading-state">لا تتوفر بيانات لهذه الصفحة.</div>';
    $('#quran-content').classList.toggle('show-translation', state.translationVisible);
  }

  function renderExactMushafPage(pageData, nextPageData) {
    const wordLookup = new Map();
    const localWordFallback = new Map();
    pageData.verses.forEach(verse => {
      const key = `${verse.surah_number}:${verse.ayah_number}`;
      (verse.words || []).forEach(word => wordLookup.set(`${key}:${word.word_index}`, word.text));
    });
    const flatLines = (pageData.lines || []).map(line => line.type === 'ayah-line' ? (line.tokens || []) : []);
    const lastPageToken = ((v1) => v1 == null ? undefined : v1.slice(-1)[0])([...flatLines].reverse().find(tokens => tokens.length)) || null;
    const nextPageFirst = firstPageToken(nextPageData);
    const lastCanClose = Number(pageData.page) === 604 || Boolean(nextPageFirst);
    const html = (pageData.lines || []).map((line, lineIndex) => {
      if (line.type === 'surah-header') {
        const nextTokens = flatLines.slice(lineIndex + 1).find(tokens => tokens.length);
        const firstToken = ((v1) => v1 == null ? undefined : v1[0])(nextTokens);
        const sid = ((v1) => v1 == null ? undefined : v1.s)(firstToken);
        const basmala = firstToken && Number(firstToken.a) === 1 && Number(sid) !== 1 && Number(sid) !== 9
          ? '<div class="mushaf-basmala-line">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</div>' : '';
        return `<div class="mushaf-surah-title-row"><span>${escapeHTML(line.text || '')}</span></div>${basmala}`;
      }
      if (line.type !== 'ayah-line' || !Array.isArray(line.tokens)) return '';
      const tokens = line.tokens;
      const words = tokens.map((token, tokenIndex) => {
        const key = `${token.s}:${token.a}`;
        let text = wordLookup.get(`${key}:${token.w}`);
        if (typeof text !== 'string' || !text) {
          // The page layout and local Quran text are separate datasets. If a
          // layout word is absent, recover that exact zero-based word from the
          // bundled verse instead of silently omitting Quran text.
          if (!localWordFallback.has(key)) {
            const localVerse = getVerse(token.s, token.a);
            localWordFallback.set(key, String(((v1) => v1 == null ? undefined : v1.ar)(localVerse) || '').trim().split(/\s+/).filter(Boolean));
          }
          text = localWordFallback.get(key)[Number(token.w)] || '';
        }
        if (typeof text !== 'string' || !text) {
          console.error(`Missing Quran word in local and page data: ${key}:${token.w}`);
          return '';
        }
        let nextToken = tokens[tokenIndex + 1] || null;
        if (!nextToken) {
          const later = flatLines.slice(lineIndex + 1).find(items => items.length);
          nextToken = ((v1) => v1 == null ? undefined : v1[0])(later) || (lastCanClose && token === lastPageToken ? (nextPageFirst || null) : null);
        }
        const closesAyah = Boolean(nextToken && `${nextToken.s}:${nextToken.a}` !== key) || (!nextToken && Number(pageData.page) === 604 && token === lastPageToken);
        const active = Number(token.s) === state.activeSurah && Number(token.a) === state.activeAyah;
        const timedIndex = Number(token.w) + 1; // Page-layout indexes are 0-based; QUD word timestamps are 1-based.
        const word = `<span class="ayah-unit ${active ? 'active-ayah' : ''}" data-surah="${token.s}" data-ayah="${token.a}"><span class="quran-word ${active ? '' : ''}" data-surah="${token.s}" data-ayah="${token.a}" data-word="${timedIndex}" data-sync="word">${escapeHTML(text)}</span></span>`;
        const marker = closesAyah ? `<span class="verse-end" aria-label="نهاية الآية ${toArabicDigits(token.a)}">۝${toArabicDigits(token.a)}</span>` : '';
        return word + marker;
      }).join(' ');
      return `<div class="mushaf-line" data-line="${lineIndex + 1}">${words}</div>`;
    }).join('');

    const translationLang = currentTranslationLang();
    const translations = pageData.verses.map(item => translationRowMarkup(item.surah_number, item.ayah_number, translationLang)).join('');
    const panelHead = `<div class="translation-panel-head"><span>الترجمة · ${escapeHTML(translationLang.label)}</span>${state.translationAudioOn ? '<span class="translation-panel-audio">مع صوت الترجمة · islamic.network</span>' : ''}</div>`;

    $('#quran-content').innerHTML = `${html}<div class="translation-panel">${panelHead}${translations}</div>`;
    $('#quran-content').classList.toggle('show-translation', state.translationVisible);
    state.currentPageLayout = pageData;
    refreshTranslationText();
    // A new page appeared while the spoken translation is being followed: keep the
    // reader on the translation of the current verse rather than at the page top.
    if (translationFollowActive()) setTimeout(() => { if (translationFollowActive()) scrollToTranslationRow(state.activeSurah, state.activeAyah); }, 60);
  }

  let viewTrackingReady = false;
  ['pointerdown', 'keydown', 'touchstart'].forEach(type => window.addEventListener(type, () => { viewTrackingReady = true; }, { once: true, passive: true }));
  function saveLastView() {
    if (!viewTrackingReady || !state.quran.length || !getVerse(state.activeSurah, state.activeAyah)) return;
    writeStorage(STORAGE.lastView, { s: state.activeSurah, a: state.activeAyah, p: state.pageIndex, at: Date.now() });
  }

  async function renderReader() {
    saveLastView();
    const surah = getSurah(state.activeSurah);
    if (!surah) return;
    const renderToken = ++state.pageRenderToken;
    const pageNumber = state.pageIndex + 1;
    state.pageEntries = getPageEntries();
    if (!state.pageEntries.length) return;
    const first = state.pageEntries[0];
    const last = state.pageEntries[state.pageEntries.length - 1];
    const firstSurah = first.surah;
    const lastSurah = last.surah;
    const headingText = firstSurah.id === lastSurah.id ? `سورة ${firstSurah.name}` : `من ${firstSurah.name} إلى ${lastSurah.name}`;
    $('#reader-location-text').textContent = `${firstSurah.name} · الصفحة ${toArabicDigits(pageNumber)}`;
    $('#surah-heading').innerHTML = `<span>${escapeHTML(headingText)} · مصحف المدينة · رواية حفص عن عاصم</span>`;
    $('#mushaf-basmalah').hidden = true;
    updatePageControls();
    renderSurahList();
    updatePlayerLabels();
    updateActiveVerseUI();
    if (!state.pageMapOfficial) {
      renderReaderFallback();
      state.currentPageLayout = null;
      return;
    }
    state.currentPageLayout = null;
    $('#quran-content').innerHTML = '<div class="loading-state">جارٍ تحميل تخطيط صفحة المصحف...</div>';
    try {
      const [pageData, nextPageData] = await Promise.all([
        loadMushafPage(pageNumber),
        pageNumber < 604 ? loadMushafPage(pageNumber + 1).catch(() => null) : Promise.resolve(null)
      ]);
      if (renderToken !== state.pageRenderToken) return;
      renderExactMushafPage(pageData, nextPageData);
      updateActiveVerseUI();
      paintActiveWord(audio.currentTime || 0);
    } catch (error) {
      if (renderToken !== state.pageRenderToken) return;
      console.warn('Mushaf page layout unavailable; using local text fallback.', error);
      renderReaderFallback();
      state.currentPageLayout = null;
      showReaderMessage('تعذر تحميل تخطيط الصفحة المطابق لمصحف المدينة. يعرض الموقع نص القرآن المحلي مؤقتًا؛ تحقق من اتصال الإنترنت لإعادة المحاولة.');
      updateActiveVerseUI();
      paintActiveWord(audio.currentTime || 0);
    }
    updatePageControls();
  }

  function getTimingRow(surahId, ayahId) {
    const rows = ((v1) => v1 == null ? undefined : v1.get(Number(surahId)))(state.timings.get(state.reciterId));
    return ((v1) => v1 == null ? undefined : v1.find(row => row.ayahId === Number(ayahId)))(rows) || null;
  }

  async function goToPage(pageNumber, scroll = true) {
    if (state.pageRepeat) stopPageRepeat();
    const index = Math.max(0, Math.min(state.pageStarts.length - 1, Number(pageNumber) - 1));
    const flat = ((v1) => v1 != null ? v1 : 0)(state.pageStarts[index]);
    const entry = state.flatVerses[flat];
    if (!entry) return;
    state.pageIndex = index;
    await openSurah(entry.surah.id, entry.verse.id, scroll);
    state.pageIndex = index;
    renderReader();
  }

  async function startPageRepeatSegment(index) {
    if (!state.pageRepeat || !state.repeatSegments.length) return;
    state.repeatSegmentIndex = index % state.repeatSegments.length;
    const segment = state.repeatSegments[state.repeatSegmentIndex];
    const repeatPageIndex = state.pageIndex;
    await openSurah(segment.s, segment.first, false);
    state.pageIndex = repeatPageIndex;
    renderReader();
    const rows = await ensureChapterTiming();
    const firstRow = rows.find(row => row.ayahId === segment.first);
    if (!firstRow || !Number.isFinite(segment.startMs) || !Number.isFinite(segment.endMs) || segment.endMs <= segment.startMs) {
      showReaderMessage(`تعذر تكرار هذا الجزء من الصفحة؛ لا تتوفر توقيتات كلمة موثوقة مع ${((v1) => v1 == null ? undefined : v1.name_ar)(getReciter())}.`);
      stopPageRepeat();
      return;
    }
    await ensureAudioSource(segment.s);
    state.clipEnd = segment.endMs / 1000;
    setActiveVerse(segment.first, false);
    audio.currentTime = Math.max(0, segment.startMs / 1000);
    await audio.play();
    updatePlayButton();
  }

  async function advancePageRepeat() {
    if (!state.pageRepeat || state.repeatTransitionPending) return;
    state.repeatTransitionPending = true;
    try {
      await startPageRepeatSegment((state.repeatSegmentIndex + 1) % state.repeatSegments.length);
    } catch (error) {
      showReaderMessage(`تعذر متابعة تكرار الصفحة: ${error.message}`);
      stopPageRepeat();
    } finally { state.repeatTransitionPending = false; }
  }

  function stopPageRepeat() {
    state.pageRepeat = false;
    state.repeatSegments = [];
    state.clipEnd = null;
    state.translationSession = false;
    stopTranslationAudio();
    $('#repeat-page').setAttribute('aria-pressed', 'false');
    $('#repeat-page').classList.remove('active');
  }

  async function togglePageRepeat() {
    if (state.pageRepeat) {
      stopPageRepeat();
      showToast('تم إيقاف تكرار الصفحة');
      return;
    }
    if (!state.pageMapOfficial) {
      showReaderMessage('تكرار الصفحة يحتاج إلى تحميل فهرس صفحات المصحف. تحقق من اتصال الإنترنت ثم أعد تحميل الموقع.');
      return;
    }
    try {
      const pageData = state.currentPageLayout || await loadMushafPage(state.pageIndex + 1);
      const tokens = (pageData.lines || []).flatMap(line => line.type === 'ayah-line' ? (line.tokens || []) : []);
      if (!tokens.length) throw new Error('لا توجد كلمات في تخطيط الصفحة.');
      const segments = [];
      for (const token of tokens) {
        let segment = segments[segments.length - 1];
        if (!segment || segment.s !== Number(token.s)) {
          segment = { s: Number(token.s), first: Number(token.a), last: Number(token.a), firstWord: Number(token.w) + 1, lastWord: Number(token.w) + 1 };
          segments.push(segment);
        } else {
          segment.last = Number(token.a);
          segment.lastWord = Number(token.w) + 1;
        }
      }
      const bySurah = await loadTiming();
      for (const segment of segments) {
        const rows = bySurah.get(segment.s) || [];
        const firstRow = rows.find(row => row.ayahId === segment.first);
        const lastRow = [...rows].reverse().find(row => row.ayahId === segment.last);
        const firstWord = ((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.find(word => word.index === segment.firstWord))(v1.words))(firstRow);
        const lastWord = ((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.find(word => word.index === segment.lastWord))(v1.words))(lastRow);
        if (!firstWord || !lastWord) throw new Error(`توقيت الكلمات غير مكتمل في سورة ${((v1) => v1 == null ? undefined : v1.name)(getSurah(segment.s)) || segment.s}.`);
        segment.startMs = firstWord.start;
        segment.endMs = lastWord.end;
      }
      state.repeatSegments = segments;
      state.pageRepeat = true;
      $('#repeat-page').setAttribute('aria-pressed', 'true');
      $('#repeat-page').classList.add('active');
      await startPageRepeatSegment(0);
      if (state.pageRepeat) showToast('تكرار الصفحة مفعّل');
    } catch (error) {
      stopPageRepeat();
      showReaderMessage(`تعذر تكرار الصفحة: ${error.message}`);
    }
  }

  async function openSurah(surahId, ayahId = 1, scroll = true) {
    const surah = getSurah(surahId);
    if (!surah) return;
    if (Number(surahId) !== state.activeSurah) {
      audio.pause();
      state.translationSession = false;
      stopTranslationAudio();
      state.clipEnd = null;
      state.currentSource = null;
      audio.removeAttribute('src');
      audio.load();
      updatePlayButton();
    }
    state.activeSurah = Number(surahId);
    state.activeAyah = getVerse(surahId, ayahId) ? Number(ayahId) : 1;
    state.pageIndex = pageIndexForVerse(state.activeSurah, state.activeAyah);
    hideReaderMessage();
    state.chapterRows = ((v1) => v1 == null ? undefined : v1.get(state.activeSurah))(state.timings.get(state.reciterId)) || [];
    renderReader();
    if (scroll) setTimeout(() => scrollToVerse(state.activeSurah, state.activeAyah, 'center'), 240);
    if (state.libraryMode === 'surahs') renderSurahList();
    updatePlayButton();
    updateDashboardProgress();
    renderSurahInformation(state.activeSurah);
  }

  // While spoken translation is playing and its panel is open, the view follows the
  // translation row of the current verse instead of jumping back up to the Arabic.
  function translationFollowActive() {
    return Boolean(state.translationAudioOn && state.translationSession && state.translationVisible && ((v1) => v1 == null ? undefined : v1.classList.contains('show-translation'))($('#quran-content')));
  }
  function scrollToTranslationRow(surahId, ayahId, block = 'center') {
    const row = $(`.translation-row[data-tkey="${Number(surahId)}:${Number(ayahId)}"]`);
    if (!row) return false;
    row.scrollIntoView({ behavior: 'smooth', block });
    return true;
  }
  function scrollToVerse(surahId, ayahId, block = 'center') {
    if (translationFollowActive() && scrollToTranslationRow(surahId, ayahId, block)) return;
    const el = $(`.ayah-unit[data-surah="${Number(surahId)}"][data-ayah="${Number(ayahId)}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block });
  }

  function setActiveVerse(ayahId, scroll = false) {
    const verse = getVerse(state.activeSurah, ayahId);
    if (!verse) return;
    state.activeAyah = Number(ayahId);
    updateActiveVerseUI();
    updateDashboardProgress();
    if (scroll) scrollToVerse(state.activeSurah, state.activeAyah);
  }

  function updateActiveVerseUI() {
    $$('.ayah-unit').forEach(unit => unit.classList.toggle('active-ayah', Number(unit.dataset.surah) === state.activeSurah && Number(unit.dataset.ayah) === state.activeAyah));
    $('#reader-location-text').textContent = `${((v1) => v1 == null ? undefined : v1.name)(getSurah(state.activeSurah)) || ''} · الآية ${toArabicDigits(state.activeAyah)} · الصفحة ${toArabicDigits(state.pageIndex + 1)}`;
    highlightTranslationRow();
    updateBookmarkVerseButton();
    updateHeroCard();
  }

  // The save-verse button in the page tools row mirrors whether the active
  // verse is already in the saved list.
  function updateBookmarkVerseButton() {
    const button = $('#bookmark-verse-toggle');
    if (!button) return;
    const saved = isBookmarked(state.activeSurah, state.activeAyah);
    button.setAttribute('aria-pressed', String(saved));
    button.classList.toggle('saved', saved);
    button.title = saved ? 'إزالة الآية من المحفوظات' : 'احفظ الآية الحالية في المحفوظات';
    const label = button.querySelector('span');
    if (label) label.textContent = saved ? 'محفوظة' : 'احفظ الآية';
  }


function buildHuffman(lengths) {
  var maxBits = 0, i;
  for (i = 0; i < lengths.length; i++) if (lengths[i] > maxBits) maxBits = lengths[i];
  var blCount = new Array(maxBits + 1);
  for (i = 0; i <= maxBits; i++) blCount[i] = 0;
  for (i = 0; i < lengths.length; i++) if (lengths[i]) blCount[lengths[i]]++;
  var nextCode = new Array(maxBits + 1);
  var code = 0;
  for (i = 1; i <= maxBits; i++) { code = (code + (blCount[i - 1] || 0)) << 1; nextCode[i] = code; }
  var map = {};
  for (i = 0; i < lengths.length; i++) {
    var len = lengths[i];
    if (!len) continue;
    map[len + ':' + nextCode[len]] = i;
    nextCode[len]++;
  }
  return { map: map, maxBits: maxBits };
}

var LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
var LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
var DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
var DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
var CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

function inflateRaw(data) {
  var pos = 0, bitBuf = 0, bitCnt = 0;
  var out = new Uint8Array(Math.max(1024, data.length * 4)), outLen = 0;

  function ensure(n) {
    if (outLen + n <= out.length) return;
    var next = new Uint8Array(Math.max(out.length * 2, outLen + n + 1024));
    next.set(out.subarray(0, outLen));
    out = next;
  }
  function bits(n) {
    while (bitCnt < n) {
      if (pos >= data.length) throw new Error('inflate: بيانات ناقصة');
      bitBuf |= data[pos++] << bitCnt;
      bitCnt += 8;
    }
    var v = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n;
    bitCnt -= n;
    return v;
  }
  function decode(h) {
    var code = 0;
    for (var len = 1; len <= h.maxBits; len++) {
      code = (code << 1) | bits(1);
      var sym = h.map[len + ':' + code];
      if (sym !== undefined) return sym;
    }
    throw new Error('inflate: رمز غير صالح');
  }
  function fixedTables() {
    var lit = new Array(288), i;
    for (i = 0; i < 144; i++) lit[i] = 8;
    for (; i < 256; i++) lit[i] = 9;
    for (; i < 280; i++) lit[i] = 7;
    for (; i < 288; i++) lit[i] = 8;
    var dist = new Array(30);
    for (i = 0; i < 30; i++) dist[i] = 5;
    return { lit: buildHuffman(lit), dist: buildHuffman(dist) };
  }
  function dynamicTables() {
    var hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4;
    var clLens = new Array(19), i;
    for (i = 0; i < 19; i++) clLens[i] = 0;
    for (i = 0; i < hclen; i++) clLens[CL_ORDER[i]] = bits(3);
    var clHuff = buildHuffman(clLens);
    var lens = [];
    while (lens.length < hlit + hdist) {
      var sym = decode(clHuff);
      if (sym < 16) { lens.push(sym); continue; }
      var rep, val = 0;
      if (sym === 16) {
        if (!lens.length) throw new Error('inflate: تكرار غير صالح');
        val = lens[lens.length - 1];
        rep = 3 + bits(2);
      } else if (sym === 17) rep = 3 + bits(3);
      else rep = 11 + bits(7);
      while (rep--) lens.push(val);
    }
    return { lit: buildHuffman(lens.slice(0, hlit)), dist: buildHuffman(lens.slice(hlit)) };
  }
  function codes(tables) {
    for (;;) {
      var sym = decode(tables.lit);
      if (sym < 256) { ensure(1); out[outLen++] = sym; continue; }
      if (sym === 256) return;
      var li = sym - 257;
      if (li >= LENGTH_BASE.length) throw new Error('inflate: طول غير صالح');
      var length = LENGTH_BASE[li] + (LENGTH_EXTRA[li] ? bits(LENGTH_EXTRA[li]) : 0);
      var ds = decode(tables.dist);
      var dist = DIST_BASE[ds] + (DIST_EXTRA[ds] ? bits(DIST_EXTRA[ds]) : 0);
      if (dist > outLen) throw new Error('inflate: مسافة غير صالحة');
      ensure(length);
      for (var k = 0; k < length; k++) { out[outLen] = out[outLen - dist]; outLen++; }
    }
  }

  var last = 0;
  while (!last) {
    last = bits(1);
    var type = bits(2);
    if (type === 0) {
      bitBuf = 0; bitCnt = 0;
      var len = data[pos] | (data[pos + 1] << 8);
      pos += 4;
      ensure(len);
      out.set(data.subarray(pos, pos + len), outLen);
      outLen += len;
      pos += len;
    } else if (type === 1) {
      codes(fixedTables());
    } else if (type === 2) {
      codes(dynamicTables());
    } else {
      throw new Error('inflate: نوع كتلة غير صالح');
    }
  }
  return out.subarray(0, outLen);
}

function gunzip(bytes) {
  var i = 0;
  if (bytes.length > 18 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    var flags = bytes[3];
    i = 10;
    if (flags & 4) { var xlen = bytes[i] | (bytes[i + 1] << 8); i += 2 + xlen; }
    if (flags & 8) { while (i < bytes.length && bytes[i] !== 0) i++; i++; }
    if (flags & 16) { while (i < bytes.length && bytes[i] !== 0) i++; i++; }
    if (flags & 2) i += 2;
  }
  return inflateRaw(bytes.subarray(i));
}

function utf8(bytes) {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
  var s = '', i = 0;
  while (i < bytes.length) {
    var c = bytes[i++];
    if (c < 0x80) s += String.fromCharCode(c);
    else if (c < 0xE0) s += String.fromCharCode(((c & 0x1F) << 6) | (bytes[i++] & 0x3F));
    else if (c < 0xF0) s += String.fromCharCode(((c & 0x0F) << 12) | ((bytes[i++] & 0x3F) << 6) | (bytes[i++] & 0x3F));
    else {
      var cp = ((c & 0x07) << 18) | ((bytes[i++] & 0x3F) << 12) | ((bytes[i++] & 0x3F) << 6) | (bytes[i++] & 0x3F);
      cp -= 0x10000;
      s += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
    }
  }
  return s;
}

  // Plain-code gzip decoder used when the browser has no DecompressionStream
  // (Safari before 16.4, older Chrome and Firefox). Same output as the native path.
  function gunzipFallback(buffer) {
    return utf8(gunzip(new Uint8Array(buffer)));
  }

  async function decompressGzip(buffer) {
    if (typeof DecompressionStream === 'undefined') {
      // No native gzip in this browser: decode it here so word timing still works.
      return gunzipFallback(buffer);
    }
    const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).text();
  }

  async function loadTiming(reciter = getReciter()) {
    if (!reciter) throw new Error('لم يتم اختيار قارئ.');
    if (state.timings.has(reciter.id)) return state.timings.get(reciter.id);
    const timingPath = ((v1) => v1 == null ? undefined : v1.word_file)(reciter.timing);
    if (!timingPath) throw new Error('لا يوجد ملف توقيت لهذا القارئ.');
    const response = await fetch(timingPath);
    if (!response.ok) throw new Error(`تعذر تحميل توقيتات ${reciter.name_ar}.`);
    const raw = await decompressGzip(await response.arrayBuffer());
    const parsed = JSON.parse(raw);
    const rows = (parsed.rows || []).filter(row => row[3] === true).map(row => {
      const [ref, start, end, canonical, silenceAfter, words] = row;
      const [surahId, ayahId] = ref.split(':').map(Number);
      return {
        ref, surahId, ayahId, start, end, canonical, silenceAfter,
        words: Array.isArray(words) ? words.map(item => ({ index: Number(item[0]), start: Number(item[1]), end: Number(item[2]) })) : []
      };
    });
    const bySurah = new Map();
    rows.forEach(row => {
      if (!bySurah.has(row.surahId)) bySurah.set(row.surahId, []);
      bySurah.get(row.surahId).push(row);
    });
    bySurah.forEach(group => group.sort((a, b) => a.start - b.start));
    state.timings.set(reciter.id, bySurah);
    // Keep timing JSON in RAM for at most two reciters; Cache Storage/browser HTTP cache handles later reloads.
    while (state.timings.size > 2) { const oldest = state.timings.keys().next().value; if (oldest === reciter.id) break; state.timings.delete(oldest); }
    return bySurah;
  }

  async function ensureChapterTiming() {
    try {
      const bySurah = await loadTiming();
      state.chapterRows = bySurah.get(state.activeSurah) || [];
      renderReader();
      return state.chapterRows;
    } catch (error) {
      state.chapterRows = [];
      showReaderMessage(`${error.message} ستظل التلاوة الكاملة متاحة، لكن مزامنة الكلمات لن تعمل لهذا القارئ.`);
      return [];
    }
  }

  function getAudioUrl(surahId = state.activeSurah) {
    const reciter = getReciter();
    return ((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : ((v3) => v3 == null ? undefined : v3[String(surahId)])(v2.surah_urls))(v1.audio))(reciter) || null;
  }

  // ---- Per-ayah translated audio (v8.6) ----
  // With the option on, each verse plays the chosen reciter's Arabic clip, then a
  // separate recording of that verse's spoken translation, then the next verse.
  // Arabic recitation stays the site's own reciter audio; translation audio is the
  // per-ayah files on cdn.islamic.network (30-330 KB each) and the translated text
  // comes from the site's own pinned files (data/translations), cached in memory per surah.
  const TRANSLATION_AUDIO_CDN = 'https://cdn.islamic.network/quran/audio';
  const TRANSLATION_AUDIO_LANGS = [
    { id: 'en', label: 'الإنجليزية', audio: 'en.walk', bitrate: 192, text: 'en.sahih', dir: 'ltr', note: 'Saheeh International' },
    { id: 'ru', label: 'الروسية', audio: 'ru.kuliev-audio', bitrate: 128, text: 'ru.kuliev', dir: 'ltr', note: 'Kuliev' },
    { id: 'tr', label: 'التركية', audio: 'tr.vakfi-audio', bitrate: 128, text: 'tr.vakfi', dir: 'ltr', note: 'Diyanet Vakfı' },
    { id: 'zh', label: 'الصينية', audio: 'zh.chinese', bitrate: 128, text: 'zh.jian', dir: 'ltr', note: 'Ma Jian' },
    { id: 'fa', label: 'الفارسية', audio: 'fa.hedayatfarfooladvand', bitrate: 40, text: 'fa.fooladvand', dir: 'rtl', note: 'Fooladvand' },
    { id: 'fr', label: 'الفرنسية', audio: 'fr.leclerc', bitrate: 128, text: 'fr.hamidullah', dir: 'ltr', note: 'Hamidullah (النص)' },
    { id: 'ur', label: 'الأردية', audio: 'ur.khan', bitrate: 64, text: 'ur.jalandhry', dir: 'rtl', note: 'Jalandhry (النص)' },
    { id: 'uz', label: 'الأوزبكية', audio: 'uz.sodik-audio', bitrate: 128, text: 'uz.sodik', dir: 'ltr', note: 'Sodik' }
  ];
  const SURAH_AYAH_COUNTS = [7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6];
  const SURAH_AYAH_OFFSETS = SURAH_AYAH_COUNTS.reduce((list, count, index) => { list.push((list[index] || 0) + count); return list; }, [0]);
  const translationAudio = new Audio();
  translationAudio.preload = 'none';

  function currentTranslationLang() {
    return TRANSLATION_AUDIO_LANGS.find(lang => lang.id === state.translationLang) || TRANSLATION_AUDIO_LANGS[0];
  }

  function globalAyahNumber(surahId, ayahId) {
    const surahNumber = Number(surahId), ayahNumber = Number(ayahId);
    if (!(surahNumber >= 1 && surahNumber <= 114) || !(ayahNumber >= 1)) return 0;
    if (ayahNumber > SURAH_AYAH_COUNTS[surahNumber - 1]) return 0;
    return SURAH_AYAH_OFFSETS[surahNumber - 1] + ayahNumber;
  }

  function translationAudioUrl(surahId, ayahId, lang = currentTranslationLang()) {
    const number = globalAyahNumber(surahId, ayahId);
    if (!number) return null;
    return `${TRANSLATION_AUDIO_CDN}/${lang.bitrate}/${lang.audio}/${number}.mp3`;
  }

  function translationTextFor(surahId, ayahId, lang = currentTranslationLang()) {
    if (lang.id === 'en') {
      const verse = getVerse(surahId, ayahId);
      if (((v1) => v1 == null ? undefined : v1.en)(verse)) return verse.en;
    }
    const cached = state.translationTexts.get(`${lang.id}:${Number(surahId)}`);
    return ((v1) => v1 == null ? undefined : v1.get(Number(ayahId)))(cached) || '';
  }

  async function loadSurahTranslation(surahId, lang = currentTranslationLang()) {
    const key = `${lang.id}:${Number(surahId)}`;
    if (state.translationTexts.has(key) || state.translationPending.has(key) || state.translationFailed.has(key)) return;
    state.translationPending.add(key);
    try {
      // The translation texts are stored with the site (data/translations) and pinned by SHA-256.
      // The public API is only the fallback when a local file is missing.
      const localUrl = `data/translations/${lang.text}/${String(Number(surahId)).padStart(3, '0')}.json`;
      let response = null;
      try {
        const local = await fetch(localUrl, { cache: 'default' });
        if (local.ok) response = local;
      } catch (_) { /* not cached yet and offline: fall through to the API */ }
      // No external fallback: an unverified translation text is worse than a missing one.
      if (!response || !response.ok) throw new Error(`ملف الترجمة المحلي غير متاح (${response ? response.status : 'offline'})`);
      const payload = await response.json();
      const ayahs = ((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.ayahs)(v1.data))(payload);
      if (!Array.isArray(ayahs)) throw new Error('unexpected payload');
      state.translationTexts.set(key, new Map(ayahs.map(item => [Number(item.numberInSurah), String(item.text || '').replace(/\s+/g, ' ').trim()])));
    } catch (error) {
      state.translationFailed.add(key);
      console.info(`Translation text unavailable for ${key}`, error);
    } finally {
      state.translationPending.delete(key);
      refreshTranslationText();
    }
  }

  function translationRowMarkup(surahId, ayahId, lang) {
    const surah = getSurah(surahId);
    const text = translationTextFor(surahId, ayahId, lang);
    const body = text ? escapeHTML(text) : (lang.id === 'en' ? '' : '<span class="translation-pending">جارٍ تحميل نص الترجمة…</span>');
    return `<div class="translation-row${lang.dir === 'rtl' ? ' rtl' : ''}" data-tkey="${Number(surahId)}:${Number(ayahId)}"><strong>${escapeHTML(((v1) => v1 == null ? undefined : v1.name)(surah) || '')} · ${toArabicDigits(ayahId)}</strong><p>${body}</p></div>`;
  }

  function refreshTranslationText() {
    const rows = $$('.translation-row[data-tkey]');
    if (!rows.length) return;
    const lang = currentTranslationLang();
    const missing = new Set();
    rows.forEach(row => {
      const [surahId, ayahId] = row.dataset.tkey.split(':').map(Number);
      const paragraph = $('p', row);
      const text = translationTextFor(surahId, ayahId, lang);
      if (text) {
        if (paragraph && paragraph.textContent !== text) paragraph.textContent = text;
        return;
      }
      if (lang.id === 'en') return;
      if (state.translationFailed.has(`${lang.id}:${surahId}`)) {
        if (paragraph && !paragraph.textContent.trim()) paragraph.textContent = 'تعذّر تحميل نص هذه الترجمة الآن.';
        return;
      }
      missing.add(surahId);
    });
    missing.forEach(surahId => loadSurahTranslation(surahId, lang));
    highlightTranslationRow(state.activeAyah);
  }

  function highlightTranslationRow(ayahId = state.activeAyah) {
    $$('.translation-row[data-tkey]').forEach(row => {
      const [surahId, rowAyah] = row.dataset.tkey.split(':').map(Number);
      row.classList.toggle('active', Boolean(state.translationAudioOn) && surahId === Number(state.activeSurah) && rowAyah === Number(ayahId));
    });
  }

  function isAnythingPlaying() {
    return (state.translationPlaying && !translationAudio.paused && !translationAudio.ended) || (!audio.paused && !audio.ended);
  }

  function stopTranslationAudio() {
    state.translationPlaying = false;
    state.translationAyah = null;
    try { translationAudio.pause(); } catch (_) {}
    translationAudio.removeAttribute('src');
    const content = $('#quran-content');
    if (content) content.classList.remove('translation-speaking');
  }

  async function playTranslationClip(ayahId) {
    const lang = currentTranslationLang();
    const url = translationAudioUrl(state.activeSurah, ayahId, lang);
    if (!url) { continueTranslatedSession(); return; }
    state.translationAyah = Number(ayahId);
    state.translationPlaying = true;
    translationAudio.src = url;
    translationAudio.volume = audio.volume;
    translationAudio.playbackRate = audio.playbackRate || 1;
    highlightTranslationRow(ayahId);
    const content = $('#quran-content');
    if (content) content.classList.add('translation-speaking');
    updatePlayButton();
    if (translationFollowActive()) {
      // The row may belong to a page that is still rendering; try again shortly.
      scrollToTranslationRow(state.activeSurah, ayahId);
      setTimeout(() => { if (state.translationAyah === Number(ayahId) && translationFollowActive()) scrollToTranslationRow(state.activeSurah, ayahId); }, 450);
    }
    try {
      await translationAudio.play();
      state.translationErrors = 0;
    } catch (error) {
      state.translationPlaying = false;
      updatePlayButton();
      if (error && error.name === 'NotAllowedError') {
        // Some browsers (notably iOS Safari) block the second audio element until
        // the user presses play themselves; keep the verse so play resumes it.
        state.translationSession = false;
        showToast('المتصفح منع تشغيل صوت الترجمة تلقائيًا. اضغط زر التشغيل مرة أخرى.');
        return;
      }
      showToast(`تعذّر تشغيل صوت الترجمة (${lang.label}).`);
      continueTranslatedSession();
    }
  }

  async function continueTranslatedSession() {
    if (!state.translationSession) { updatePlayButton(); return; }
    const surah = getSurah(state.activeSurah);
    if (!surah) return;
    const index = surah.array.findIndex(verse => Number(verse.id) === state.activeAyah);
    const next = surah.array[index + 1];
    if (!next) {
      state.translationSession = false;
      stopTranslationAudio();
      showToast(`انتهت سورة ${surah.name}.`);
      updatePlayButton();
      return;
    }
    await playAyah(next.id);
  }

  function applyTranslationAudioUI() {
    const toggle = $('#translation-audio-toggle');
    const select = $('#translation-audio-lang');
    if (toggle) {
      toggle.setAttribute('aria-pressed', String(state.translationAudioOn));
      toggle.classList.toggle('active', state.translationAudioOn);
    }
    if (select) {
      if (!select.options.length) select.innerHTML = TRANSLATION_AUDIO_LANGS.map(lang => `<option value="${escapeHTML(lang.id)}">${escapeHTML(lang.label)}</option>`).join('');
      select.value = state.translationLang;
      select.hidden = !state.translationAudioOn;
      select.classList.toggle('visible', state.translationAudioOn);
    }
  }

  // Turning the spoken translation off must take effect at once: the reciter
  // carries on through the surah instead of stopping at the end of the ayah, and
  // a translation clip that was speaking is cut and the recitation resumes.
  function releaseTranslatedSessionToPlainRecitation(clipWasSpeaking) {
    const rows = state.chapterRows || [];
    if (!rows.length || !((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.word_file)(v1.timing))(getReciter())) return;
    const wasPlayingArabic = !audio.paused && !audio.ended;
    if (!wasPlayingArabic && !clipWasSpeaking) return;
    state.clipEnd = null;
    state.clipJustEndedAyah = null;
    state.isFullSurahPlaying = true;
    if (clipWasSpeaking) {
      const index = rows.findIndex(row => row.ayahId === Number(state.activeAyah));
      const next = rows[index + 1];
      if (!next) { updatePlayButton(); return; }
      audio.currentTime = next.start / 1000;
      audio.play().then(updatePlayButton).catch(() => updatePlayButton());
    }
    updatePlayButton();
  }

  function setTranslationAudioEnabled(enabled) {
    state.translationAudioOn = Boolean(enabled);
    writeStorage(STORAGE.translationAudio, { on: state.translationAudioOn, lang: state.translationLang });
    if (state.translationAudioOn) {
      if (!state.translationVisible) {
        state.translationVisible = true;
        const content = $('#quran-content');
        if (content) content.classList.add('show-translation');
        const toggle = $('#translation-toggle');
        if (toggle) toggle.setAttribute('aria-pressed', 'true');
      }
      refreshTranslationText();
      showToast(`الترجمة الصوتية مفعّلة — ${currentTranslationLang().label}`);
    } else {
      const wasSession = state.translationSession;
      const clipWasSpeaking = Boolean(state.translationPlaying || state.translationAyah);
      state.translationSession = false;
      stopTranslationAudio();
      if (wasSession) releaseTranslatedSessionToPlainRecitation(clipWasSpeaking);
      highlightTranslationRow();
      showToast('تم إيقاف الترجمة الصوتية');
    }
    applyTranslationAudioUI();
    updatePlayButton();
  }

  function setTranslationLang(langId) {
    if (!TRANSLATION_AUDIO_LANGS.some(lang => lang.id === langId)) return;
    state.translationLang = langId;
    state.translationErrors = 0;
    state.translationFailed.clear();
    writeStorage(STORAGE.translationAudio, { on: state.translationAudioOn, lang: state.translationLang });
    applyTranslationAudioUI();
    refreshTranslationText();
    showToast(`لغة الترجمة: ${currentTranslationLang().label}`);
  }

  // Cross-page playback continuity (v8.5): the live session is saved here so
  // any other page of the site can pick the recitation up where it stopped.
  let audioSessionLastSave = 0;
  let audioStallTimer = 0;

  function saveAudioSession() {
    if (!state.currentSource) return;
    const reciter = getReciter();
    const surah = getSurah(state.activeSurah);
    writeStorage(STORAGE.audioSession, {
      v: 1,
      url: state.currentSource,
      reciterId: ((v1) => v1 == null ? undefined : v1.id)(reciter) || null,
      reciterName: ((v1) => v1 == null ? undefined : v1.name_ar)(reciter) || '',
      surah: state.activeSurah,
      surahName: ((v1) => v1 == null ? undefined : v1.name)(surah) || '',
      ayah: state.activeAyah,
      time: audio.currentTime || 0,
      playing: !audio.paused && !audio.ended,
      rate: audio.playbackRate || 1,
      mode: state.isFullSurahPlaying ? 'surah' : (state.clipEnd ? 'clip' : 'free'),
      clipEnd: state.clipEnd || null,
      at: Date.now()
    });
  }

  function saveAudioSessionThrottled(force = false) {
    const now = Date.now();
    if (force || now - audioSessionLastSave > 2000) { audioSessionLastSave = now; saveAudioSession(); }
  }

  function clearAudioStallWatch() {
    if (audioStallTimer) { clearTimeout(audioStallTimer); audioStallTimer = 0; }
  }

  function armAudioStallWatch() {
    clearAudioStallWatch();
    audioStallTimer = setTimeout(() => {
      audioStallTimer = 0;
      if (!audio.paused && !audio.ended && state.currentSource) {
        showAudioError('توقّف بث الصوت عن التقدّم؛ يبدو أن الاتصال بخادم التلاوة انقطع أو أن الخادم لا يستجيب.', { kind: 'position', time: audio.currentTime || 0 });
      }
    }, 15000);
  }

  function showAudioError(message, attempt) {
    if (attempt) state.lastPlayAttempt = attempt;
    state.audioErrorPending = true;
    const box = $('#reader-message');
    if (!box) return;
    box.innerHTML = '';
    const text = document.createElement('span');
    text.className = 'reader-message-text';
    text.textContent = message;
    const actions = document.createElement('span');
    actions.className = 'reader-message-actions';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'reader-message-btn';
    retry.textContent = 'إعادة المحاولة';
    retry.addEventListener('click', () => { retryLastPlayback(); });
    const choose = document.createElement('button');
    choose.type = 'button';
    choose.className = 'reader-message-btn';
    choose.textContent = 'اختر قارئًا آخر';
    choose.addEventListener('click', () => { openReciterDialog(); });
    actions.append(retry, choose);
    box.append(text, actions);
    box.hidden = false;
  }

  async function retryLastPlayback() {
    const attempt = state.lastPlayAttempt;
    hideReaderMessage();
    try {
      if (((v1) => v1 == null ? undefined : v1.kind)(attempt) === 'ayah' && getVerse(attempt.surahId || state.activeSurah, attempt.ayahId)) {
        if (Number(attempt.surahId) && Number(attempt.surahId) !== state.activeSurah) await openSurah(Number(attempt.surahId), Number(attempt.ayahId), false);
        return await playAyah(Number(attempt.ayahId));
      }
      await ensureChapterTiming();
      // After a load failure the media element is stuck in its error state;
      // force a fresh fetch of the same catalog URL instead of waiting on it.
      if (audio.error || audio.networkState === 3) {
        state.currentSource = null;
        audio.removeAttribute('src');
        audio.load();
      }
      await ensureAudioSource(state.activeSurah);
      if (attempt && Number.isFinite(attempt.time) && attempt.time > 0) {
        const ceiling = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration - 0.5 : attempt.time;
        audio.currentTime = Math.max(0, Math.min(attempt.time, ceiling));
      }
      await audio.play();
      updatePlayButton();
      updatePlayerLabels();
    } catch (error) {
      showAudioError(`ما زال التشغيل متعذّرًا: ${error.message}`, state.lastPlayAttempt);
    }
  }

  async function restoreAudioSession() {
    const session = readStorage(STORAGE.audioSession, null);
    if (!session || session.playing !== true) return;
    if (!Number.isFinite(Number(session.at)) || Date.now() - Number(session.at) > 60000) return;
    const surahId = Number(session.surah);
    if (!getSurah(surahId)) return;
    const url = typeof session.url === 'string' ? session.url : '';
    if (!url) return;
    try {
      if (session.reciterId && session.reciterId !== state.reciterId && state.reciters.some(reciter => reciter.id === session.reciterId)) {
        state.reciterId = session.reciterId;
        renderReciters();
      }
      // Only resume when the saved source is still this reciter's catalog URL
      // for the surah; reciter audio links are never invented or rewritten.
      if (getAudioUrl(surahId) !== url) return;
      await openSurah(surahId, Number(session.ayah) || 1, false);
      await ensureChapterTiming();
      await ensureAudioSource(surahId);
      audio.currentTime = Math.max(0, Number(session.time) || 0);
      const rate = Number(session.rate);
      if (rate > 0) {
        audio.playbackRate = rate;
        for (const select of [$('#playback-speed'), $('#studio-speed')]) {
          if (select && Array.from(select.options || []).some(option => Number(option.value) === rate)) select.value = String(session.rate);
        }
      }
      state.clipEnd = session.mode === 'clip' && Number(session.clipEnd) > audio.currentTime ? Number(session.clipEnd) : null;
      state.isFullSurahPlaying = session.mode === 'surah';
      state.lastPlayAttempt = { kind: 'position', time: audio.currentTime };
      await audio.play();
      updatePlayerLabels();
      updatePlayButton();
      showToast(`استئناف تلاوة سورة ${getSurah(surahId).name}`);
    } catch (error) {
      state.isFullSurahPlaying = false;
      updatePlayButton();
      updatePlayerLabels();
      if (error && error.name === 'NotAllowedError') {
        // The browser wants one tap before sound; keep the session alive so
        // the next page (or the play button here) can resume within its window.
        writeStorage(STORAGE.audioSession, session);
        showToast('اضغط زر التشغيل لمتابعة التلاوة من حيث توقفت.');
      } else {
        showAudioError(`تعذّر استئناف التلاوة: ${error.message}`, { kind: 'position', time: Number(session.time) || 0 });
      }
    }
  }

  function waitForAudioMetadata() {
    if (audio.readyState >= 1) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(new Error('انتهت مهلة انتظار ملف الصوت.')), 18000);
      const loaded = () => finish();
      const failed = () => finish(new Error('تعذر الوصول إلى ملف الصوت من خادم التلاوة.'));
      function finish(error) {
        clearTimeout(timer);
        audio.removeEventListener('loadedmetadata', loaded);
        audio.removeEventListener('error', failed);
        error ? reject(error) : resolve();
      }
      audio.addEventListener('loadedmetadata', loaded, { once: true });
      audio.addEventListener('error', failed, { once: true });
    });
  }

  async function ensureAudioSource(surahId = state.activeSurah) {
    const url = getAudioUrl(surahId);
    if (!url) throw new Error('لا يوجد رابط صوتي لهذه السورة مع القارئ المحدد.');
    if (state.currentSource !== url) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      state.currentSource = url;
      audio.src = url;
      audio.load();
    }
    await waitForAudioMetadata();
    return url;
  }

  async function playSurah() {
    hideReaderMessage();
    if (state.translationAudioOn && ((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.word_file)(v1.timing))(getReciter())) {
      // With translated audio on, listening runs verse by verse so that every
      // verse is followed by its spoken translation before the next one.
      await openSurah(state.activeSurah, 1, false);
      await ensureChapterTiming();
      return playAyah(1);
    }
    state.isFullSurahPlaying = true;
    if (state.pageRepeat) stopPageRepeat();
    await openSurah(state.activeSurah, 1, false);
    if (((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.word_file)(v1.timing))(getReciter())) await ensureChapterTiming();
    try {
      await ensureAudioSource(state.activeSurah);
      state.clipEnd = null;
      setActiveVerse(1, false);
      await audio.play();
      updatePlayerLabels();
      updatePlayButton();
      showToast(`بدأت تلاوة سورة ${getSurah(state.activeSurah).name}`);
    } catch (error) {
      state.isFullSurahPlaying = false;
      showAudioError(`تعذّر بدء التلاوة: ${error.message} تحقق من اتصال الإنترنت أو جرّب قارئًا آخر.`, { kind: 'position', time: 0 });
      updatePlayButton();
    }
  }

  const DIRECT_DOWNLOAD_MAX_BYTES = 200 * 1024 * 1024;

  // ------------------------------------------------------------------
  // Download dialog (v8.7.1): before anything is downloaded the user sees
  // the reciter, the surah, the file type, the file size and the duration,
  // and can listen to the recitation in a small preview player.
  // ------------------------------------------------------------------
  const DOWNLOAD_ESTIMATE_KBPS = 128; // the islamic.network editions are 128 kbps
  const DOWNLOAD_NO_CORS_HOST = 'cdn.islamic.network';
  const downloadDialog = { token: 0, size: 0, sizeFailed: false, duration: 0, durationFailed: false, approx: false, seeking: false };

  function dialogIsEnglish() { return window.MESHKAH_LANG === 'en'; }
  function dialogText(arabic, english) { return dialogIsEnglish() ? english : arabic; }
  function dialogDigits(value) { return dialogIsEnglish() ? String(value) : toArabicDigits(String(value)); }
  function setDialogText(selector, text) {
    const element = $(selector);
    if (element) element.textContent = text;
  }
  function formatFileSize(bytes, approximate) {
    const megabytes = bytes / (1024 * 1024);
    const digits = megabytes >= 100 ? String(Math.round(megabytes)) : megabytes >= 10 ? megabytes.toFixed(1) : megabytes.toFixed(2);
    const value = dialogIsEnglish() ? digits : digits.replace('.', '٫');
    return (approximate ? '≈ ' : '') + dialogDigits(value) + dialogText(' ميجابايت', ' MB');
  }
  function formatClock(seconds) {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const rest = total % 60;
    const two = value => (value < 10 ? '0' + value : String(value));
    return dialogDigits(hours > 0 ? hours + ':' + two(minutes) + ':' + two(rest) : minutes + ':' + two(rest));
  }
  function estimateAudioBytes(seconds) { return Math.round(seconds * DOWNLOAD_ESTIMATE_KBPS * 1000 / 8); }
  function surahEnglishName(surah) {
    // The interface dictionary first, so the dialog uses the same English name
    // as the rest of the site (Al-Kahf, not "The Cave").
    const dictionary = window.MESHKAH_SURAH_EN || {};
    return dictionary[surah.name] || surah.name_translation || surah.name_en || surah.name;
  }
  function surahTitleText(surah) {
    if (!surah) return '';
    if (dialogIsEnglish()) return 'Surah ' + surahEnglishName(surah);
    return 'سورة ' + surah.name;
  }
  function anyDialogLayerOpen() {
    return ['#reciter-dialog', '#page-index-dialog', '#search-overlay'].some(selector => {
      const element = $(selector);
      return Boolean(element) && !element.hidden;
    }) || state.focusMode;
  }
  function updateDownloadSize() {
    const value = $('#download-size-value');
    if (!value) return;
    if (downloadDialog.size) {
      downloadDialog.approx = false;
      value.textContent = formatFileSize(downloadDialog.size, false);
      value.classList.remove('is-loading');
    } else if (downloadDialog.sizeFailed && downloadDialog.duration) {
      // No readable Content-Length: the size is estimated from the duration.
      downloadDialog.approx = true;
      value.textContent = formatFileSize(estimateAudioBytes(downloadDialog.duration), true);
      value.classList.remove('is-loading');
    } else if (downloadDialog.sizeFailed && downloadDialog.durationFailed) {
      value.textContent = dialogText('غير متاح', 'Not available');
      value.classList.remove('is-loading');
    } else {
      value.textContent = dialogText('جارٍ حساب الحجم…', 'Checking the size…');
      value.classList.add('is-loading');
    }
  }
  function updateDownloadBitrate() {
    const slot = $('#download-preview-state');
    if (!slot) return;
    const bytes = downloadDialog.size || (downloadDialog.duration ? estimateAudioBytes(downloadDialog.duration) : 0);
    if (!bytes || !downloadDialog.duration) return;
    const kbps = Math.round(bytes * 8 / downloadDialog.duration / 1000);
    slot.textContent = (downloadDialog.approx ? '≈ ' : '') + dialogDigits(kbps) + dialogText(' كيلوبت/ث', ' kbps');
  }
  // A HEAD request gives the exact byte count on the hosts that allow CORS.
  // cdn.islamic.network sends no CORS header, so those editions fall back to
  // an estimate from the duration at their published 128 kbps.
  function readDownloadSize(url, token) {
    if (url.indexOf('//' + DOWNLOAD_NO_CORS_HOST + '/') !== -1) {
      // That host sends no CORS header at all, so the request would only fail.
      downloadDialog.sizeFailed = true;
      updateDownloadSize();
      updateDownloadBitrate();
      return;
    }
    const request = fetch(url, { method: 'HEAD', mode: 'cors' }).then(response => {
      if (!response.ok) return 0;
      return Number(response.headers.get('content-length')) || 0;
    }).catch(() => 0);
    const timeout = new Promise(resolve => setTimeout(() => resolve(-1), 9000));
    Promise.race([request, timeout]).then(result => {
      if (downloadDialog.token !== token) return;
      if (result > 0) { downloadDialog.size = result; downloadDialog.sizeFailed = false; }
      else { downloadDialog.sizeFailed = true; }
      updateDownloadSize();
      updateDownloadBitrate();
    });
  }
  function setPreviewPlaying(playing) {
    const button = $('#download-preview-toggle');
    if (!button) return;
    button.classList.toggle('is-playing', playing);
    button.setAttribute('aria-label', playing ? dialogText('إيقاف المعاينة', 'Pause the preview') : dialogText('تشغيل المعاينة', 'Play the preview'));
    const icon = $('use', button);
    if (icon) icon.setAttribute('href', playing ? '#i-pause' : '#i-play');
  }
  function updatePreviewProgress(ratioOverride) {
    const preview = $('#download-preview-audio');
    const seek = $('#download-preview-seek');
    if (!preview || !seek) return;
    const duration = Number(preview.duration) || downloadDialog.duration || 0;
    const ratio = typeof ratioOverride === 'number' ? ratioOverride : (duration ? Math.min(1, preview.currentTime / duration) : 0);
    seek.value = String(Math.round(ratio * 1000));
    seek.style.setProperty('--fill', (ratio * 100).toFixed(2) + '%');
    setDialogText('#download-preview-elapsed', formatClock(preview.currentTime));
  }
  async function toggleDownloadPreview() {
    const preview = $('#download-preview-audio');
    if (!preview) return;
    if (!preview.paused) { preview.pause(); return; }
    const main = $('#audio');
    if (main && !main.paused) main.pause();
    try {
      await preview.play();
    } catch (error) {
      showToast(dialogText('تعذّر تشغيل المعاينة الآن. جرّب مرة أخرى.', 'The preview could not play now. Try again.'));
    }
  }
  function openDownloadDialog() {
    const dialog = $('#download-dialog');
    if (!dialog) return;
    const surah = getSurah(state.activeSurah);
    const reciter = getReciter();
    const url = getAudioUrl(state.activeSurah);
    if (!surah || !reciter || !url) {
      showToast('لا يتوفر رابط صوتي للسورة والقارئ المحددين.');
      return;
    }
    downloadDialog.token += 1;
    const token = downloadDialog.token;
    downloadDialog.size = 0;
    downloadDialog.sizeFailed = false;
    downloadDialog.duration = 0;
    downloadDialog.durationFailed = false;
    downloadDialog.approx = false;
    downloadDialog.seeking = false;

    setDialogText('#download-dialog-eyebrow', dialogText('تحميل التلاوة', 'Download the recitation'));
    setDialogText('#download-dialog-title', surahTitleText(surah));
    setDialogText('#download-dialog-sub', dialogText('ملف صوتي واحد للسورة كاملة بصوت القارئ المختار. راجع التفاصيل واسمع قبل التنزيل.', 'One audio file for the whole surah, recited by the selected reciter. Check the details and listen before you download.'));
    setDialogText('#download-size-label', dialogText('حجم الملف', 'File size'));
    setDialogText('#download-duration-label', dialogText('المدة', 'Duration'));
    setDialogText('#download-reciter-label', dialogText('القارئ', 'Reciter'));
    setDialogText('#download-surah-label', dialogText('السورة', 'Surah'));
    setDialogText('#download-type-label', dialogText('نوع الملف', 'File type'));
    setDialogText('#download-preview-title', dialogText('معاينة قبل التنزيل', 'Listen before you download'));
    setDialogText('#download-dialog-start-label', dialogText('تحميل الملف', 'Download the file'));
    setDialogText('#download-dialog-cancel', dialogText('إلغاء', 'Cancel'));
    setDialogText('#download-dialog-note', dialogText('التلاوة تُبث من مصدرها الأصلي، ويُحفظ الملف على جهازك بعد التنزيل.', 'The recitation streams from its original source; the file is saved to your device after the download.'));
    setDialogText('#download-reciter-value', dialogIsEnglish() ? (reciter.name_en || reciter.name_ar) : reciter.name_ar);
    const ayahCount = surah.array ? surah.array.length : 0;
    setDialogText('#download-surah-value', dialogIsEnglish()
      ? surahEnglishName(surah) + (ayahCount ? ' · ' + ayahCount + ' ayahs' : '')
      : surah.name + (ayahCount ? ' · ' + toArabicDigits(ayahCount) + ' آيات' : ''));
    setDialogText('#download-type-value', dialogText('MP3 · صوت', 'MP3 · audio'));

    const sizeValue = $('#download-size-value');
    if (sizeValue) { sizeValue.textContent = dialogText('جارٍ حساب الحجم…', 'Checking the size…'); sizeValue.classList.add('is-loading'); }
    const durationValue = $('#download-duration-value');
    if (durationValue) { durationValue.textContent = dialogText('جارٍ قراءة المدة…', 'Reading the duration…'); durationValue.classList.add('is-loading'); }
    setDialogText('#download-preview-state', dialogText('جارٍ التجهيز…', 'Preparing…'));
    setDialogText('#download-preview-elapsed', formatClock(0));
    setDialogText('#download-preview-total', '—');
    const seek = $('#download-preview-seek');
    if (seek) { seek.value = '0'; seek.style.setProperty('--fill', '0%'); }

    const startButton = $('#download-dialog-start');
    if (startButton) { startButton.disabled = false; startButton.classList.remove('loading'); }
    setPreviewPlaying(false);

    const preview = $('#download-preview-audio');
    if (preview) {
      try { preview.pause(); } catch (_) {}
      preview.removeAttribute('src');
      try { preview.load(); } catch (_) {}
      preview.preload = 'metadata';
      preview.src = url;
    }

    dialog.hidden = false;
    document.body.classList.add('dialog-open');
    setTimeout(() => { const close = $('#download-dialog-close'); if (close) close.focus(); }, 30);

    readDownloadSize(url, token);
    setTimeout(() => {
      if (downloadDialog.token !== token) return;
      if (!downloadDialog.size) downloadDialog.sizeFailed = true;
      if (!downloadDialog.duration) {
        downloadDialog.durationFailed = true;
        const durationSlot = $('#download-duration-value');
        if (durationSlot) { durationSlot.textContent = dialogText('غير متاح', 'Not available'); durationSlot.classList.remove('is-loading'); }
      }
      updateDownloadSize();
    }, 12000);
  }
  function closeDownloadDialog() {
    const dialog = $('#download-dialog');
    if (!dialog || dialog.hidden) return;
    const preview = $('#download-preview-audio');
    if (preview) {
      try { preview.pause(); } catch (_) {}
      preview.removeAttribute('src');
      try { preview.load(); } catch (_) {}
    }
    setPreviewPlaying(false);
    downloadDialog.token += 1;
    dialog.hidden = true;
    document.body.classList.toggle('dialog-open', anyDialogLayerOpen());
    const trigger = $('#download-surah-audio');
    if (trigger) trigger.focus();
  }
  async function startSurahDownload() {
    const button = $('#download-dialog-start');
    if (button) { button.disabled = true; button.classList.add('loading'); }
    closeDownloadDialog();
    try {
      await downloadCurrentSurahAudio();
    } finally {
      if (button) { button.disabled = false; button.classList.remove('loading'); }
    }
  }
  function setupDownloadDialog() {
    const dialog = $('#download-dialog');
    if (!dialog) return;
    const trigger = $('#download-surah-audio');
    if (trigger) trigger.addEventListener('click', openDownloadDialog);
    $('#download-dialog-close').addEventListener('click', closeDownloadDialog);
    $('#download-dialog-cancel').addEventListener('click', closeDownloadDialog);
    const scrim = $('[data-close-download]');
    if (scrim) scrim.addEventListener('click', closeDownloadDialog);
    $('#download-dialog-start').addEventListener('click', startSurahDownload);
    $('#download-preview-toggle').addEventListener('click', toggleDownloadPreview);

    const preview = $('#download-preview-audio');
    if (!preview) return;
    preview.addEventListener('loadedmetadata', () => {
      const duration = Number(preview.duration);
      if (!duration || !isFinite(duration) || duration <= 0) return;
      downloadDialog.duration = duration;
      downloadDialog.durationFailed = false;
      const durationSlot = $('#download-duration-value');
      if (durationSlot) { durationSlot.textContent = formatClock(duration); durationSlot.classList.remove('is-loading'); }
      setDialogText('#download-preview-total', formatClock(duration));
      updateDownloadSize();
      updateDownloadBitrate();
    });
    preview.addEventListener('error', () => {
      if (!downloadDialog.duration) {
        downloadDialog.durationFailed = true;
        const durationSlot = $('#download-duration-value');
        if (durationSlot) { durationSlot.textContent = dialogText('غير متاح', 'Not available'); durationSlot.classList.remove('is-loading'); }
      }
      setDialogText('#download-preview-state', dialogText('المعاينة غير متاحة الآن', 'Preview unavailable'));
      updateDownloadSize();
    });
    preview.addEventListener('play', () => setPreviewPlaying(true));
    preview.addEventListener('pause', () => setPreviewPlaying(false));
    preview.addEventListener('ended', () => { setPreviewPlaying(false); try { preview.currentTime = 0; } catch (_) {} updatePreviewProgress(0); });
    preview.addEventListener('timeupdate', () => { if (!downloadDialog.seeking) updatePreviewProgress(); });

    const seek = $('#download-preview-seek');
    if (!seek) return;
    seek.addEventListener('input', () => {
      downloadDialog.seeking = true;
      const ratio = Number(seek.value) / 1000;
      seek.style.setProperty('--fill', (ratio * 100).toFixed(2) + '%');
      const duration = Number(preview.duration) || downloadDialog.duration || 0;
      setDialogText('#download-preview-elapsed', formatClock(duration * ratio));
    });
    seek.addEventListener('change', () => {
      const duration = Number(preview.duration) || downloadDialog.duration || 0;
      if (duration > 0) { try { preview.currentTime = duration * Number(seek.value) / 1000; } catch (_) {} }
      downloadDialog.seeking = false;
      updatePreviewProgress();
    });
  }

  async function downloadCurrentSurahAudio() {
    const surah = getSurah(state.activeSurah);
    const reciter = getReciter();
    const url = getAudioUrl(state.activeSurah);
    if (!surah || !reciter || !url) {
      showToast('لا يتوفر رابط صوتي للسورة والقارئ المحددين.');
      return;
    }
    const safeSurah = String(surah.name || `surah-${state.activeSurah}`).replace(/[\\/:*?"<>|]/g, '-').trim();
    const safeReciter = String(reciter.name_ar || reciter.id).replace(/[\\/:*?"<>|]/g, '-').trim();
    const filename = `${String(state.activeSurah).padStart(3, '0')}-${safeSurah}-${safeReciter}.mp3`;
    const button = $('#download-surah-audio');
    button.disabled = true;
    button.classList.add('loading');
    try {
      // The file is fetched first: some audio hosts do not let a page read their
      // files. In that case the browser downloads the link itself (below), so an
      // empty 0 B file is never created.
      let response = null;
      try {
        response = await fetch(url, { mode: 'cors' });
        if (!response.ok || !response.body) throw new Error(`تعذر جلب الملف الصوتي (${response.status || 'CORS'}).`);
      } catch (error) {
        response = null;
        console.info('The audio host does not allow reading the file; using a normal download link.', error);
      }
      if (response) {
        // Normal surah files (up to about 120 MB) are saved straight to the Downloads
        // folder with no "where to save" dialog. Very large or unknown-size files are
        // streamed to disk instead, so they never fill the memory of an old device.
        const size = Number(response.headers.get('content-length')) || 0;
        if (size > 0 && size <= DIRECT_DOWNLOAD_MAX_BYTES) {
          try {
            showToast(`جارٍ تحميل سورة ${surah.name}…`);
            const blob = new Blob([await response.blob()], { type: 'audio/mpeg' });
            const objectUrl = URL.createObjectURL(blob);
            const saveLink = document.createElement('a');
            saveLink.href = objectUrl;
            saveLink.download = filename;
            saveLink.style.display = 'none';
            document.body.appendChild(saveLink);
            saveLink.click();
            saveLink.remove();
            setTimeout(() => URL.revokeObjectURL(objectUrl), 120000);
            showToast(`تم تنزيل سورة ${surah.name} بصوت ${reciter.name_ar}.`);
            return;
          } catch (error) {
            console.info('Direct save failed; using a normal download link.', error);
          }
        } else if (typeof window.showSaveFilePicker === 'function') {
          let handle = null;
          try {
            handle = await window.showSaveFilePicker({
              suggestedName: filename,
              types: [{ description: 'ملف صوتي MP3', accept: { 'audio/mpeg': ['.mp3'] } }]
            });
          } catch (error) {
            try { await response.body.cancel(); } catch (_) {}
            if (((v1) => v1 == null ? undefined : v1.name)(error) === 'AbortError') return;
            console.info('Save dialog was unavailable; using a normal download link.', error);
          }
          if (handle) {
            try {
              const writable = await handle.createWritable();
              await response.body.pipeTo(writable);
              showToast(`تم تنزيل سورة ${surah.name} بصوت ${reciter.name_ar}.`);
              return;
            } catch (error) {
              console.info('Streaming save failed; using a normal download link.', error);
            }
          }
        } else {
          try { await response.body.cancel(); } catch (_) {}
        }
      }
      // Cross-origin download headers vary by audio host. Let the browser handle
      // the remote file natively instead of buffering it in JavaScript memory.
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      showToast(`أُرسل طلب تحميل سورة ${surah.name} بصوت ${reciter.name_ar}. إذا فتح المتصفح مشغل الصوت بدل الحفظ، استخدم قائمة المشغل واختر تنزيل.`);
    } finally {
      button.disabled = false;
      button.classList.remove('loading');
    }
  }

  async function playAyah(ayahId) {
    hideReaderMessage();
    state.isFullSurahPlaying = false;
    if (!((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.word_file)(v1.timing))(getReciter())) {
      // Translated editions are full-surah files with no per-ayah timings.
      showToast('هذا التسجيل سورة كاملة (تلاوة وترجمة منطوقة). سيبدأ من أول السورة.');
      return playSurah();
    }
    if (state.translationPlaying || state.translationAyah) stopTranslationAudio();
    state.translationSession = state.translationAudioOn;
    const rows = state.chapterRows.length ? state.chapterRows : await ensureChapterTiming();
    const row = rows.find(item => item.ayahId === Number(ayahId));
    if (!row) {
      const reciter = getReciter();
      state.translationSession = false;
      showReaderMessage(`توقيت الآية ${toArabicDigits(ayahId)} غير موجود في ملف هذا التسجيل (${((v1) => v1 == null ? undefined : v1.name_ar)(reciter) || ''}). جرّب قارئًا آخر أو استمع إلى السورة كاملة.`);
      setActiveVerse(ayahId, true);
      return;
    }
    state.lastPlayAttempt = { kind: 'ayah', surahId: state.activeSurah, ayahId: Number(ayahId) };
    try {
      await ensureAudioSource(state.activeSurah);
      state.clipEnd = row.end / 1000;
      setActiveVerse(ayahId, true);
      audio.currentTime = Math.max(0, row.start / 1000);
      await audio.play();
      updatePlayButton();
      updatePlayerLabels();
    } catch (error) {
      state.clipEnd = null;
      showAudioError(`تعذّر تشغيل الآية: ${error.message} تحقق من اتصال الإنترنت أو جرّب قارئًا آخر.`, { kind: 'ayah', surahId: state.activeSurah, ayahId: Number(ayahId) });
      updatePlayButton();
    }
  }

  async function playRelativeAyah(direction) {
    const surah = getSurah(state.activeSurah);
    if (!surah) return;
    const rows = state.chapterRows.length ? state.chapterRows : await ensureChapterTiming();
    const currentIndex = surah.array.findIndex(verse => Number(verse.id) === state.activeAyah);
    const nextVerse = surah.array[currentIndex + direction];
    if (nextVerse) {
      const nextRow = rows.find(row => row.ayahId === Number(nextVerse.id));
      if (nextRow) return playAyah(nextVerse.id);
      // When a reciter lacks timing for one or more verses, move to the next timed verse.
      const candidate = direction > 0
        ? rows.find(row => row.ayahId > state.activeAyah)
        : [...rows].reverse().find(row => row.ayahId < state.activeAyah);
      if (candidate) return playAyah(candidate.ayahId);
      showToast('لا يتوفر توقيت للآية التالية مع هذا القارئ.');
      return;
    }
    if (direction > 0 && state.activeSurah < 114) {
      await openSurah(state.activeSurah + 1, 1, true);
      await playAyah(1);
    } else if (direction < 0 && state.activeSurah > 1) {
      const previousSurah = getSurah(state.activeSurah - 1);
      await openSurah(state.activeSurah - 1, previousSurah.array.length, true);
      await playAyah(previousSurah.array.length);
    }
  }

  function updatePlayerLabels() {
    const reciter = getReciter();
    const surah = getSurah(state.activeSurah);
    $('#player-reciter').textContent = ((v1) => v1 == null ? undefined : v1.name_ar)(reciter) || 'اختر قارئًا';
    $('#player-surah').textContent = surah ? `سورة ${surah.name} · الآية ${toArabicDigits(state.activeAyah)}` : 'جاهز للاستماع';
    $('#player-avatar').textContent = reciterInitial(reciter);
    const albumSurahName = $('#album-surah-name');
    const albumReciterName = $('#album-reciter-name');
    if (albumSurahName) albumSurahName.textContent = surah ? `سورة ${surah.name}` : '—';
    if (albumReciterName) albumReciterName.textContent = ((v1) => v1 == null ? undefined : v1.name_ar)(reciter) || '—';
    if ($('#record-disc')) $('#record-disc').classList.toggle('spinning', !audio.paused && !audio.ended);
    updatePlayerStudioSelection();
    updateDashboardProgress();
    const currentName = $('#reciter-current-name');
    const currentEn = $('#reciter-current-en');
    const currentAvatar = $('#reciter-current-avatar');
    if (currentName) currentName.textContent = ((v1) => v1 == null ? undefined : v1.name_ar)(reciter) || 'اختر قارئًا';
    if (currentEn) currentEn.textContent = ((v1) => v1 == null ? undefined : v1.name_en)(reciter) || 'Hafs an Asim';
    if (currentAvatar) {
      currentAvatar.textContent = reciterInitial(reciter);
      currentAvatar.style.setProperty('--hue', String(reciterHue(reciter)));
    }
    $$('#reciter-grid .reciter-chip').forEach(chip => {
      const active = chip.dataset.reciter === ((v1) => v1 == null ? undefined : v1.id)(reciter);
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-pressed', String(active));
      const check = $('.check', chip);
      if (active && !check) chip.insertAdjacentHTML('beforeend', '<svg class="check" aria-hidden="true"><use href="#i-check"/></svg>');
      if (!active && check) check.remove();
    });
  }

  function updatePlayButton() {
    const button = $('#player-toggle');
    const use = $('use', button);
    const playing = isAnythingPlaying();
    use.setAttribute('href', playing ? '#i-pause' : '#i-play');
    button.setAttribute('aria-label', playing ? 'إيقاف مؤقت' : 'تشغيل');
    const albumButton = $('#album-play-toggle');
    if (albumButton) {
      const albumUse = $('use', albumButton);
      if (albumUse) albumUse.setAttribute('href', playing ? '#i-pause' : '#i-play');
      albumButton.setAttribute('aria-label', playing ? 'إيقاف مؤقت' : 'تشغيل');
    }
    const studioLabel = $('#studio-ayah-label');
    if (studioLabel) studioLabel.textContent = `الآية ${dashboardNumber(state.activeAyah)} · ${playing ? 'تُتلى الآن' : 'جاهز للاستماع'}`;
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '٠:٠٠';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
    return `${toArabicDigits(mins)}:${toArabicDigits(secs)}`;
  }

  function paintActiveWord(timeSeconds) {
    $$('.quran-word.word-active').forEach(word => word.classList.remove('word-active'));
    $$('.quran-word.ayah-word-active').forEach(word => word.classList.remove('ayah-word-active'));
    const timeMs = Math.max(0, Number(timeSeconds) || 0) * 1000;
    let activeRow = null;
    for (const row of state.chapterRows) {
      if (row.start <= timeMs) activeRow = row;
      else break;
    }
    if (!activeRow) return;
    const selector = `.quran-word[data-surah="${state.activeSurah}"][data-ayah="${activeRow.ayahId}"]`;
    const words = $$(selector);
    if (!words.length) return;
    const word = activeRow.words.find(item => item.start <= timeMs && timeMs <= item.end);
    const target = word ? words.find(item => Number(item.dataset.word) === Number(word.index)) : null;
    if (target && target.dataset.sync === 'word') {
      target.classList.add('word-active');
      state.activeWordKey = `${state.activeSurah}:${activeRow.ayahId}:${word.index}`;
    } else if (!activeRow.words.length) {
      // If the timing row has no word-level entries, mark the verse only as a transparent fallback.
      words.forEach(token => token.classList.add('ayah-word-active'));
      state.activeWordKey = `${state.activeSurah}:${activeRow.ayahId}`;
    } else {
      // Do not guess a word during silent gaps or when an index is absent.
      state.activeWordKey = null;
    }
  }

  function pageContainsWord(pageData, surahId, ayahId, oneBasedWordIndex) {
    const verse = ((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.find(item => Number(item.surah_number) === Number(surahId) && Number(item.ayah_number) === Number(ayahId)))(v1.verses))(pageData);
    return Boolean(((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.some(item => Number(item.word_index) === Number(oneBasedWordIndex) - 1))(v1.words))(verse));
  }

  async function syncPageToActiveWord(surahId, ayahId, wordIndex) {
    if (pageContainsWord(state.currentPageLayout, surahId, ayahId, wordIndex)) return;
    const key = `${surahId}:${ayahId}:${wordIndex}`;
    if (state.pageSyncPending === key) return;
    state.pageSyncPending = key;
    try {
      const loadedPages = Array.from(state.pageLayouts.entries()).sort((a, b) => a[0] - b[0]);
      for (const [pageNumber, promise] of loadedPages) {
        const pageData = await promise;
        if (pageContainsWord(pageData, surahId, ayahId, wordIndex)) {
          if (state.pageIndex !== pageNumber - 1) {
            state.pageIndex = pageNumber - 1;
            renderReader();
          }
          return;
        }
      }
      const versePage = pageIndexForVerse(surahId, ayahId) + 1;
      for (const pageNumber of [versePage + 1, versePage + 2]) {
        if (pageNumber > 604) continue;
        const pageData = await loadMushafPage(pageNumber);
        if (pageContainsWord(pageData, surahId, ayahId, wordIndex)) {
          if (state.pageIndex !== pageNumber - 1) {
            state.pageIndex = pageNumber - 1;
            renderReader();
          }
          return;
        }
      }
    } catch (error) {
      console.info('Unable to resolve page boundary for the active word.', error);
    } finally {
      if (state.pageSyncPending === key) state.pageSyncPending = null;
    }
  }

  function paintRangeFill(input) {
    if (!input) return;
    const min = Number(input.min || 0);
    const max = Number(input.max) || 1000;
    const ratio = Math.max(0, Math.min(1, (Number(input.value) - min) / (max - min || 1)));
    const percent = `${(ratio * 100).toFixed(1)}%`;
    const direction = getComputedStyle(input).direction === 'rtl' ? '270deg' : '90deg';
    input.style.background = `linear-gradient(${direction}, var(--accent) 0%, var(--accent) ${percent}, rgba(255, 255, 255, .14) ${percent}, rgba(255, 255, 255, .14) 100%)`;
  }

  function updateProgress() {
    const duration = audio.duration;
    const current = audio.currentTime || 0;
    $('#current-time').textContent = formatTime(current);
    $('#total-time').textContent = formatTime(duration);
    if (!state.isSeeking && Number.isFinite(duration) && duration > 0) {
      const progressValue = String(Math.round((current / duration) * 1000));
      $('#audio-progress').value = progressValue;
      const studioProgress = $('#studio-progress');
      if (studioProgress) studioProgress.value = progressValue;
    }
    const studioCurrent = $('#studio-current-time');
    const studioDuration = $('#studio-duration');
    const studioProgressControl = $('#studio-progress');
    if (studioCurrent) studioCurrent.textContent = formatTime(current);
    if (studioDuration) studioDuration.textContent = formatTime(duration);
    if (studioProgressControl) studioProgressControl.disabled = !(Number.isFinite(duration) && duration > 0);
    paintRangeFill($('#audio-progress'));
    paintRangeFill(studioProgressControl);
    if (state.clipEnd && current >= state.clipEnd - 0.035) {
      audio.pause();
      state.clipEnd = null;
      if (state.pageRepeat) { advancePageRepeat(); return; }
      // A clipped single-verse playback must not advance the active-verse
      // highlight into the next verse - not on this final tick, and not on any
      // stray timeupdate that fires after the pause. The guard is cleared when
      // playback resumes or the user seeks.
      state.clipJustEndedAyah = state.activeAyah;
      updatePlayButton();
      if (state.translationSession && state.translationAudioOn) { playTranslationClip(state.activeAyah); return; }
      return;
    }
    if (state.chapterRows.length) {
      const timeMs = current * 1000;
      let active = null;
      for (const row of state.chapterRows) {
        if (row.start <= timeMs) active = row;
        else break;
      }
      if (active) {
        const holdClippedVerse = state.clipJustEndedAyah && audio.paused && active.ayahId !== state.clipJustEndedAyah;
        if (!holdClippedVerse) {
          markListenedVerse(state.activeSurah, active.ayahId);
          if (active.ayahId !== state.activeAyah) {
            setActiveVerse(active.ayahId, false);
            updatePlayerLabels();
          }
          const activeWord = active.words.find(item => item.start <= timeMs && timeMs <= item.end);
          if (activeWord && state.pageMapOfficial) {
            syncPageToActiveWord(state.activeSurah, active.ayahId, activeWord.index);
          } else {
            const versePage = pageIndexForVerse(state.activeSurah, active.ayahId);
            if (versePage !== state.pageIndex && !state.pageSyncPending) {
              state.pageIndex = versePage;
              renderReader();
            }
          }
          paintActiveWord(current);
        }
      }
    }
  }

  async function togglePlayback() {
    if (state.translationAyah && audio.paused && translationAudio.getAttribute('src') && !translationAudio.ended) {
      // Paused between the Arabic verse and its spoken translation.
      if (translationAudio.paused) {
        try { await translationAudio.play(); state.translationPlaying = true; }
        catch (error) { showToast('تعذّر استئناف صوت الترجمة.'); }
      } else {
        translationAudio.pause();
        state.translationPlaying = false;
      }
      updatePlayButton();
      return;
    }
    if (audio.paused || audio.ended) {
      if (!state.currentSource) return playSurah();
      try {
        await audio.play();
        updatePlayButton();
      } catch (error) {
        showAudioError(`تعذّر استئناف الصوت: ${error.message}`, { kind: 'position', time: audio.currentTime || 0 });
      }
    } else {
      audio.pause();
      updatePlayButton();
    }
  }

  function toggleBookmark(ayahId) {
    const key = { s: state.activeSurah, a: Number(ayahId) };
    const exists = isBookmarked(key.s, key.a);
    state.bookmarks = exists
      ? state.bookmarks.filter(item => !(Number(item.s) === key.s && Number(item.a) === key.a))
      : [...state.bookmarks, key];
    writeStorage(STORAGE.bookmarks, state.bookmarks);
    updateBookmarkCount();
    updateDashboardProgress();
    const button = $(`[data-bookmark-verse="${key.a}"]`);
    if (button) {
      button.classList.toggle('saved', !exists);
      button.title = exists ? 'احفظ الآية' : 'إزالة من المحفوظات';
    }
    if (state.libraryMode === 'bookmarks') renderSurahList();
    showToast(exists ? 'أزيلت الآية من المحفوظات' : 'حُفظت الآية في المحفوظات');
  }

  async function shareVerse(ayahId) {
    const surah = getSurah(state.activeSurah);
    const verse = getVerse(state.activeSurah, ayahId);
    if (!surah || !verse) return;
    const text = `${verse.ar}\n\n[${surah.name} : ${toArabicDigits(ayahId)}]`;
    try {
      if (navigator.share) await navigator.share({ title: `سورة ${surah.name}`, text });
      else if (((v1) => v1 == null ? undefined : v1.writeText)(navigator.clipboard)) {
        await navigator.clipboard.writeText(text);
        showToast('نُسخت الآية إلى الحافظة');
      } else {
        showToast('ميزة المشاركة غير متاحة في هذا المتصفح.');
      }
    } catch (error) {
      if (error.name !== 'AbortError') showToast('تعذرت مشاركة الآية.');
    }
  }

  function setLibraryMode(mode) {
    state.libraryMode = mode;
    $$('.library-tab').forEach(tab => {
      const active = tab.dataset.library === mode;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    $('#surah-search').placeholder = mode === 'bookmarks' ? 'ابحث في المحفوظات...' : 'ابحث عن سورة أو آية...';
    renderSurahList();
  }

  function scrollToReader() {
    ((v1) => v1 == null ? undefined : v1.scrollIntoView({ behavior: 'smooth', block: 'start' }))($('#reader'));
  }

  const TAFSIR_SOURCES = ['التفسير الميسر', 'تفسير ابن كثير', 'تفسير السعدي', 'تفسير القرطبي', 'تفسير الطبري'];
  function dashboardNumber(value) { return toArabicDigits(value); }
  function renderDailyVerse() {
    if (!state.flatVerses.length) return;
    const day = Math.floor(Date.now() / 86400000);
    const entry = state.flatVerses[((day % state.flatVerses.length) + state.flatVerses.length) % state.flatVerses.length];
    state.dailyVerse = { s: Number(entry.surah.id), a: Number(entry.verse.id) };
    $('#daily-verse-text').textContent = entry.verse.ar;
    $('#daily-verse-reference').textContent = `سورة ${entry.surah.name} · الآية ${dashboardNumber(entry.verse.id)}`;
  }
  async function playDailyVerse() {
    const target = state.dailyVerse;
    if (!target) return;
    if (state.pageRepeat) stopPageRepeat();
    await openSurah(target.s, target.a, false);
    await playAyah(target.a);
  }
  async function openDailyVerseInReader() {
    const target = state.dailyVerse;
    if (!target) return;
    await openSurah(target.s, target.a, false);
    setNavState('reader');
    let attempts = 0;
    const reveal = () => {
      const units = $$(`.ayah-unit[data-surah="${target.s}"][data-ayah="${target.a}"]`);
      if (units.length) {
        units.forEach(unit => unit.classList.add('daily-target-highlight'));
        units[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => units.forEach(unit => unit.classList.remove('daily-target-highlight')), 3200);
      } else if (++attempts < 25) setTimeout(reveal, 120);
    };
    setTimeout(reveal, 160);
  }

  function markListenedVerse(surahId, ayahId) {
    if (audio.paused || !getVerse(surahId, ayahId)) return;
    const key = `${Number(surahId)}:${Number(ayahId)}`;
    if (state.lastCountedListenKey === key) return;
    state.lastCountedListenKey = key;
    if (!state.heardAyahs.has(key)) {
      state.heardAyahs.add(key);
      writeStorage(STORAGE.heardAyahs, [...state.heardAyahs]);
    }
    state.lastListened = { s: Number(surahId), a: Number(ayahId), reciter: ((v1) => v1 == null ? undefined : v1.name_ar)(getReciter()) || '', at: Date.now() };
    writeStorage(STORAGE.lastListened, state.lastListened);
    updateDashboardProgress();
  }
  function markCompletedUntimedSurah() {
    const surah = getSurah(state.activeSurah);
    if (!surah || state.chapterRows.length) return;
    for (const verse of surah.array || []) state.heardAyahs.add(`${state.activeSurah}:${Number(verse.id)}`);
    writeStorage(STORAGE.heardAyahs, [...state.heardAyahs]);
    const lastVerse = ((v1) => v1 == null ? undefined : v1[surah.array.length - 1])(surah.array);
    if (lastVerse) {
      state.lastListened = { s: state.activeSurah, a: Number(lastVerse.id), reciter: ((v1) => v1 == null ? undefined : v1.name_ar)(getReciter()) || '', at: Date.now() };
      writeStorage(STORAGE.lastListened, state.lastListened);
    }
    updateDashboardProgress();
  }
  function updateDashboardProgress() {
    const confirmedPages = Object.keys(state.readPageRecords || {}).length;
    const percent = Math.min(100, Math.max(0, Math.round((confirmedPages / 604) * 100)));
    const latest = state.lastConfirmedRead;
    const lastReadSurah = latest ? getSurah(latest.s) : null;
    const lastReadAyah = Number(((v1) => v1 == null ? undefined : v1.a)(latest) || 1);
    $('#progress-percentage').textContent = `${dashboardNumber(percent)}٪`;
    $('#progress-position').textContent = `${dashboardNumber(confirmedPages)} صفحة مؤكدة من ٦٠٤`;
    $('#progress-ring-value').textContent = `${dashboardNumber(percent)}٪`;
    $('#progress-ring').style.setProperty('--progress', `${percent}%`);
    $('#progress-last-read').textContent = latest && lastReadSurah ? `${lastReadSurah.name} · ${dashboardNumber(lastReadAyah)}` : 'لم تؤكد قراءة صفحة بعد';
    const homeLastRead = $('#dashboard-last-read');
    if (homeLastRead) homeLastRead.textContent = latest && lastReadSurah ? `سورة ${lastReadSurah.name} · الآية ${dashboardNumber(lastReadAyah)}` : 'ابدأ رحلتك من سورة الفاتحة';
    $('#listened-count').textContent = dashboardNumber(state.heardAyahs.size);
    $('#bookmark-total').textContent = dashboardNumber(state.bookmarks.length);
    $('#progress-reciter').textContent = ((v1) => v1 == null ? undefined : v1.name_ar)(getReciter()) || '—';
    const last = state.lastListened;
    const listenedSurah = last ? getSurah(last.s) : null;
    $('#last-listened-surah').textContent = listenedSurah ? `سورة ${listenedSurah.name}` : 'لم تبدأ الاستماع بعد';
    const lastVerse = last ? getVerse(last.s, last.a) : null;
    const versePreview = ((v1) => v1 == null ? undefined : v1.ar)(lastVerse) ? `${lastVerse.ar.slice(0, 54)}${lastVerse.ar.length > 54 ? '…' : ''}` : '';
    $('#last-listened-ayah').textContent = last ? `الآية ${dashboardNumber(last.a)} · ${versePreview} · ${last.reciter || ((v1) => v1 == null ? undefined : v1.name_ar)(getReciter()) || ''}` : 'ابدأ الاستماع لتظهر هنا';
    const offlineRecord = readStorage('mishkat.mushaf-layout-cache.v3', null);
    $('#offline-pages-count').textContent = ((v1) => v1 == null ? undefined : v1.complete)(offlineRecord) ? '٦٠٤ / ٦٠٤' : `${dashboardNumber(((v1) => v1 == null ? undefined : v1.pages)(offlineRecord) || 0)} / ٦٠٤`;
    updateOfflineDownloadUI(offlineRecord);
    const activeSurah = getSurah(state.activeSurah);
    if (activeSurah) {
      const albumSurahName = $('#album-surah-name');
      const albumReciterName = $('#album-reciter-name');
      if (albumSurahName) albumSurahName.textContent = `سورة ${activeSurah.name}`;
      if (albumReciterName) albumReciterName.textContent = ((v1) => v1 == null ? undefined : v1.name_ar)(getReciter()) || '—';
    }
    updatePlayerStudioSelection();
  }
  function renderSurahInformation(surahId = state.activeSurah) {
    const surah = getSurah(surahId);
    if (!surah) return;
    $('#dashboard-surah-select').value = String(surah.id);
    $('#surah-info-name').textContent = surah.name;
    $('#surah-info-subtitle').textContent = `السورة رقم ${dashboardNumber(surah.id)} في ترتيب المصحف`;
    const type = String(surah.type || '').includes('مدنية') || String(surah.type_en || '').toLowerCase().includes('medina') ? 'مدنية' : 'مكية';
    const page = pageIndexForVerse(Number(surah.id), 1) + 1;
    const items = [
      ['نوع السورة', type], ['عدد الآيات', dashboardNumber(((v1) => v1 == null ? undefined : v1.length)(surah.array) || 0)],
      ['عدد الكلمات', dashboardNumber(surah.words || 0)], ['عدد الحروف', dashboardNumber(surah.letters || 0)],
      ['ترتيب المصحف', dashboardNumber(surah.id)], ['صفحة البداية', dashboardNumber(page)]
    ];
    $('#surah-info-grid').innerHTML = items.map(([label, value]) => `<div class="surah-info-cell"><span>${escapeHTML(label)}</span><strong>${escapeHTML(value)}</strong></div>`).join('');
  }
  function renderStudioLists() {
    renderStudioReciterList(((v1) => v1 == null ? undefined : v1.value)($('#studio-reciter-search')) || '');
    renderStudioSurahList(((v1) => v1 == null ? undefined : v1.value)($('#studio-surah-search')) || '');
  }
  function renderStudioReciterList(query = '') {
    const host = $('#studio-reciter-list');
    if (!host) return;
    const q = normalizeArabic(query);
    const items = state.reciters.filter(reciter => !q || normalizeArabic(`${reciter.name_ar} ${reciter.name_en || ''}`).includes(q));
    $('#studio-reciter-count').textContent = `${dashboardNumber(items.length)} قارئ`;
    host.innerHTML = items.map(reciter => `<button class="studio-list-item studio-reciter-item ${reciter.id === state.reciterId ? 'active' : ''}" data-studio-reciter="${escapeHTML(reciter.id)}" aria-pressed="${reciter.id === state.reciterId}"><span class="studio-item-avatar">${escapeHTML(reciterInitial(reciter))}</span><span class="studio-item-copy"><strong>${escapeHTML(reciter.name_ar)}</strong><small>${reciter.translation ? 'تلاوة مع ترجمة' : (((v1) => v1 == null ? undefined : v1.word_file)(reciter.timing) ? 'تزامن الكلمات متاح' : 'تلاوة كاملة')}</small></span>${reciter.id === state.reciterId ? '<span class="studio-item-check">✓</span>' : ''}</button>`).join('') || '<p class="dashboard-note">لا يوجد قارئ بهذا الاسم.</p>';
  }
  function renderStudioSurahList(query = '') {
    const host = $('#studio-surah-list');
    if (!host) return;
    const q = normalizeArabic(query);
    const windowed = !q && !state.showAllStudioSurahs;
    state.studioWindowCenter = state.activeSurah;
    const items = state.quran.filter(surah => windowed ? inSurahWindow(surah) : (!q || normalizeArabic(`${surah.name} ${surah.name_en || ''} ${surah.name_translation || ''} ${surah.id}`).includes(q)));
    const more = windowed ? `<button class="studio-list-item studio-surah-item" data-studio-show-all type="button"><span class="studio-item-copy"><strong>عرض كل السور (${dashboardNumber(state.quran.length)})</strong></span></button>` : '';
    host.innerHTML = items.map(surah => `<button class="studio-list-item studio-surah-item ${Number(surah.id) === state.activeSurah ? 'active' : ''}" data-studio-surah="${surah.id}" aria-pressed="${Number(surah.id) === state.activeSurah}"><span class="studio-surah-number">${dashboardNumber(surah.id)}</span><span class="studio-item-copy"><strong>${escapeHTML(surah.name)}</strong><small>${escapeHTML(String(surah.type || ''))} · ${dashboardNumber(((v1) => v1 == null ? undefined : v1.length)(surah.array) || 0)} آية</small></span>${Number(surah.id) === state.activeSurah ? '<span class="studio-item-check">✓</span>' : ''}</button>`).join('') + more || '<p class="dashboard-note">لا توجد سورة بهذا الاسم.</p>';
  }
  function updatePlayerStudioSelection() {
    if (!state.showAllStudioSurahs && !(((v1) => v1 == null ? undefined : v1.value)($('#studio-surah-search')) || '') && state.studioWindowCenter !== state.activeSurah) renderStudioSurahList('');
    const reciter = getReciter();
    const surah = getSurah(state.activeSurah);
    $$('[data-studio-reciter]').forEach(item => {
      const active = item.dataset.studioReciter === ((v1) => v1 == null ? undefined : v1.id)(reciter);
      item.classList.toggle('active', active); item.setAttribute('aria-pressed', String(active));
    });
    $$('[data-studio-surah]').forEach(item => {
      const active = Number(item.dataset.studioSurah) === state.activeSurah;
      item.classList.toggle('active', active); item.setAttribute('aria-pressed', String(active));
    });
    const ayah = $('#studio-ayah-label');
    if (ayah) ayah.textContent = `الآية ${dashboardNumber(state.activeAyah)} · ${audio.paused ? 'جاهز للاستماع' : 'تُتلى الآن'}`;
    const name = $('#album-surah-name'); if (name && surah) name.textContent = `سورة ${surah.name}`;
    const artist = $('#album-reciter-name'); if (artist) artist.textContent = ((v1) => v1 == null ? undefined : v1.name_ar)(reciter) || '—';
  }
  async function selectStudioSurah(surahId) {
    const id = Number(surahId);
    if (!getSurah(id)) return;
    await openSurah(id, 1, false);
    await ensureChapterTiming();
    updatePlayerLabels();
    showToast(`تم اختيار سورة ${getSurah(id).name}. اضغط تشغيل لبدء التلاوة.`);
  }
  function selectStudioReciter(reciterId) {
    const select = $('#reciter-select');
    if (!select || !state.reciters.some(reciter => reciter.id === reciterId)) return;
    if (select.value !== reciterId) { select.value = reciterId; select.dispatchEvent(new Event('change', { bubbles: true })); }
  }

  function initializeDashboardControls() {
    const options = state.quran.map(surah => `<option value="${surah.id}">${dashboardNumber(surah.id)} · ${escapeHTML(surah.name)}</option>`).join('');
    $('#dashboard-surah-select').innerHTML = options;
    $('#tafsir-surah-select').innerHTML = options;
    $('#dashboard-date').textContent = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
    renderStudioLists();
    renderDailyVerse();
    renderSurahInformation(state.activeSurah);
    updateDashboardProgress();
    updatePlayerModeButtons();
  }
  function updatePlayerModeButtons() {
    const repeat = $('#album-repeat');
    const autoNext = $('#album-auto-next');
    if (repeat) { repeat.classList.toggle('active', state.playerRepeat); repeat.setAttribute('aria-pressed', String(state.playerRepeat)); }
    if (autoNext) { autoNext.classList.toggle('active', state.playerAutoNext); autoNext.setAttribute('aria-pressed', String(state.playerAutoNext)); }
  }
  function showWelcome() {
    if (document.body.classList.contains('player-standalone')) { location.href = 'index.html'; return; }
    showDashboardView('progress');
    document.body.classList.remove('reader-mode');
    $$('.nav-link[data-nav]').forEach(link => link.classList.toggle('active', link.dataset.nav === 'home'));
    ((v1) => v1 == null ? undefined : v1.scrollIntoView({ behavior: 'smooth', block: 'start' }))($('#home-dashboard'));
  }
  function showDashboardView(name, target = null) {
    if (name === 'player' && !document.body.classList.contains('player-standalone')) {
      const surah = Number(((v1) => v1 == null ? undefined : v1.s)(target) || state.activeSurah || 1);
      const ayah = Number(((v1) => v1 == null ? undefined : v1.a)(target) || state.activeAyah || 1);
      writeStorage('mishkat.playerLaunchTarget.v1', { s: surah, a: ayah, at: Date.now() });
      location.href = 'player.html';
      return;
    }
    const titles = { progress: 'تقدّمي', surah: 'بيانات السور', player: 'مشغل السور', tafsir: 'التفسير', hadith: 'الأحاديث' };
    document.body.classList.remove('welcome-mode', 'feature-mode');
    $$('.dashboard-tab').forEach(button => {
      const active = button.dataset.dashboardView === name;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    $$('.dashboard-view').forEach(panel => {
      const active = panel.dataset.viewPanel === name;
      panel.classList.toggle('active', active);
      panel.hidden = !active;
    });
    const title = $('#dashboard-view-title');
    if (title) title.textContent = titles[name] || 'تقدّمي';
    if (name === 'progress') updateDashboardProgress();
    if (name === 'surah') renderSurahInformation(Number($('#dashboard-surah-select').value || state.activeSurah));
    if (name === 'player') { renderStudioLists(); updatePlayerLabels(); updateDashboardProgress(); }
    if (name === 'tafsir') {
      syncTafsirSelection();
      loadTafsirForSurah(Number(((v1) => v1 == null ? undefined : v1.s)(target) || $('#tafsir-surah-select').value || state.activeSurah)).then(() => {
        if (((v1) => v1 == null ? undefined : v1.a)(target)) { $('#tafsir-ayah-number').value = String(target.a); renderSelectedTafsir(); }
      });
    }
    if (name === 'hadith') loadHadithCollection().catch(error => { $('#hadith-list').innerHTML = `<p class="dashboard-note">${escapeHTML(error.message)} يمكن تنزيل المجموعة محلياً عبر أدوات المشروع.</p>`; });
    if (!document.body.classList.contains('player-standalone')) {
      $$('.nav-link[data-nav]').forEach(link => link.classList.toggle('active', link.dataset.nav === 'home'));
    }
    if (document.body.classList.contains('player-standalone')) window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  async function loadTafsirForSurah(surahId) {
    const sid = Number(surahId);
    if (!getSurah(sid)) return;
    try {
      let data = state.tafsirCache.get(sid);
      if (!data) {
        let pending = state.tafsirPending.get(sid);
        if (!pending) {
          pending = (async () => {
            const response = await fetch(`data/tafsir/${String(sid).padStart(3, '0')}.json`, { cache: 'default' });
            if (!response.ok) throw new Error(`تعذر تحميل تفسير السورة (${response.status})`);
            const parsed = await response.json();
            if (Number(parsed.number) !== sid || !Array.isArray(parsed.ayahs)) throw new Error('ملف التفسير لا يطابق السورة المطلوبة.');
            return parsed;
          })();
          state.tafsirPending.set(sid, pending);
        }
        try { data = await pending; }
        finally { state.tafsirPending.delete(sid); }
        state.tafsirCache.set(sid, data);
        while (state.tafsirCache.size > 2) state.tafsirCache.delete(state.tafsirCache.keys().next().value);
      }
      if (Number($('#tafsir-surah-select').value) !== sid) return;
      const ayahInput = $('#tafsir-ayah-number');
      const keepAyah = Number(ayahInput.value || state.activeAyah);
      ayahInput.max = String(getSurah(sid).array.length);
      ayahInput.value = String(getVerse(sid, keepAyah) ? keepAyah : 1);
      renderSelectedTafsir();
    } catch (error) {
      $('#tafsir-text').textContent = `${error.message} تحقق من وجود ملفات التفسير محلياً.`;
    }
  }
  function syncTafsirSelection() {
    const sid = Number(state.activeSurah || 1);
    if (getSurah(sid)) $('#tafsir-surah-select').value = String(sid);
  }
  function renderSelectedTafsir() {
    const sid = Number($('#tafsir-surah-select').value || state.activeSurah);
    const aid = Number($('#tafsir-ayah-number').value || 1);
    const source = $('#tafsir-source-select').value || TAFSIR_SOURCES[0];
    const verse = getVerse(sid, aid);
    $('#tafsir-verse-text').textContent = ((v1) => v1 == null ? undefined : v1.ar)(verse) || '';
    $('#tafsir-source-label').textContent = source;
    const surahTafsir = state.tafsirCache.get(sid);
    const entry = ((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.find(item => Number(item.ayah_number) === aid))(v1.ayahs))(surahTafsir);
    const tafsir = ((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : ((v3) => v3 == null ? undefined : v3.text)(v2.find(item => item.type === source)))(v1.tafsir))(entry) || '';
    $('#tafsir-text').textContent = tafsir.trim() || 'لا يتوفر نص مستقل لهذا الموضع في ملف المصدر؛ قد يكون الشرح متصلاً بالآية السابقة.';
  }
  const HADITH_COLLECTIONS = {
    nawawi: { name: 'الأربعون النووية', edition: 'ara-nawawi', file: 'ara-nawawi.min.json', min: 42 },
    bukhari: { name: 'صحيح البخاري', edition: 'ara-bukhari', file: 'ara-bukhari.min.json', min: 1000 },
    muslim: { name: 'صحيح مسلم', edition: 'ara-muslim', file: 'ara-muslim.min.json', min: 1000 },
    abudawud: { name: 'سنن أبي داود', edition: 'ara-abudawud', file: 'ara-abudawud.min.json', min: 1000 },
    tirmidhi: { name: 'جامع الترمذي', edition: 'ara-tirmidhi', file: 'ara-tirmidhi.min.json', min: 1000 },
    nasai: { name: 'سنن النسائي', edition: 'ara-nasai', file: 'ara-nasai.min.json', min: 1000 },
    ibnmajah: { name: 'سنن ابن ماجه', edition: 'ara-ibnmajah', file: 'ara-ibnmajah.min.json', min: 1000 }
  };
  function validateHadithEdition(data, config) {
    if (!data || !Array.isArray(data.hadiths)) throw new Error('صيغة مجموعة الأحاديث غير صحيحة.');
    const entries = data.hadiths.filter(item => item && typeof item.text === 'string' && item.text.trim());
    if (entries.length < config.min) throw new Error(`مجموعة ${config.name} ناقصة: ${entries.length} حديثاً فقط.`);
    return entries;
  }
  async function loadHadithCollection(collectionId = ((v1) => v1 == null ? undefined : v1.value)($('#hadith-collection')) || state.hadithCollectionId) {
    const config = HADITH_COLLECTIONS[collectionId] || HADITH_COLLECTIONS.nawawi;
    state.hadithCollectionId = collectionId;
    state.hadithCollectionName = config.name;
    if (state.hadithCollectionCache.has(collectionId)) {
      state.hadiths = state.hadithCollectionCache.get(collectionId);
      state.selectedHadith = Math.min(state.selectedHadith, Math.max(0, state.hadiths.length - 1));
      $('#hadith-heading-title').textContent = config.name;
      return renderHadithList();
    }
    $('#hadith-list').innerHTML = '<p class="dashboard-note">يتم تحميل نصوص المجموعة…</p>';
    $('#hadith-text').textContent = 'جارٍ تجهيز نصوص الكتاب المختار.';
    const localPath = `data/hadith/${config.file}`;
    const remoteUrls = []; // hadith texts are hosted with the site (data/hadith) and pinned by SHA-256
    let data = null;
    try {
      const localResponse = await fetch(localPath, { cache: 'default' });
      if (localResponse.ok) {
        const candidate = await localResponse.json();
        try { validateHadithEdition(candidate, config); data = candidate; } catch (_) { /* placeholder or missing local edition: use cached/download route */ }
      }
    } catch (_) { /* absent local data: try previously cached or remote edition */ }
    if (!data) {
      let cache = null;
      try { if ('caches' in window) cache = await caches.open('mishkat-hadith-local-v2'); } catch (_) {}
      let lastError = null;
      for (const url of remoteUrls) {
        try {
          let response = cache ? await cache.match(url) : null;
          if (!response) response = await fetch(url, { mode: 'cors', cache: 'force-cache' });
          if (!response.ok) throw new Error(`تعذر تحميل ${config.name} (${response.status}).`);
          const candidate = await response.clone().json();
          validateHadithEdition(candidate, config);
          data = candidate;
          try { if (cache) await cache.put(url, response.clone()); } catch (_) {}
          break;
        } catch (error) { lastError = error; }
      }
      if (!data) throw lastError || new Error(`تعذر الوصول إلى نصوص ${config.name}.`);
    }
    state.hadiths = validateHadithEdition(data, config).map((item, index) => ({
      number: Number(item.hadithnumber || item.arabicnumber || index + 1),
      text: String(item.text || '').replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]*>/g, '').trim(),
      reference: `${config.name} · رقم ${((v1) => v1 == null ? undefined : v1.hadith)(item.reference) || item.hadithnumber || item.arabicnumber || index + 1}`
    }));
    state.hadithCollectionCache.clear();
    state.hadithCollectionCache.set(collectionId, state.hadiths);
    state.selectedHadith = 0;
    renderHadithList();
  }
  function renderHadithList(query = ((v1) => v1 == null ? undefined : v1.value)($('#hadith-search')) || '') {
    const q = normalizeArabic(query);
    const matches = state.hadiths.map((hadith, index) => ({ ...hadith, index })).filter(h => !q || normalizeArabic(h.text).includes(q) || String(h.number).includes(q));
    $('#hadith-list').innerHTML = matches.map(h => `<button class="hadith-item ${h.index === state.selectedHadith ? 'active' : ''}" data-hadith-index="${h.index}">الحديث ${dashboardNumber(h.number)}</button>`).join('') || '<p class="dashboard-note">لا توجد نتائج مطابقة.</p>';
    const selected = state.hadiths[state.selectedHadith];
    $('#hadith-heading-title').textContent = state.hadithCollectionName || 'مكتبة الأحاديث';
    if (selected) {
      $('#hadith-title').textContent = `الحديث ${dashboardNumber(selected.number)}`;
      $('#hadith-text').textContent = selected.text;
      $('#hadith-reference').textContent = selected.reference;
    }
  }
  async function openTafsirAt(surahId, ayahId) {
    showDashboardView('tafsir', { s: Number(surahId), a: Number(ayahId) });
  }

  function openSurahInPlayer() {
    showDashboardView('player', { s: state.activeSurah, a: state.activeAyah });
  }
  async function changePlayerSurah(direction) {
    const next = Math.min(114, Math.max(1, state.activeSurah + direction));
    if (next === state.activeSurah) { showToast(direction > 0 ? 'أنت عند آخر سورة في المصحف.' : 'أنت عند أول سورة في المصحف.'); return; }
    await openSurah(next, 1, false);
    await playSurah();
    updateDashboardProgress();
  }
  function showAyahSelectionMenu(selection) {
    if (matchMedia('(hover: none) and (pointer: coarse)').matches) return;
    const menu = $('#ayah-selection-menu');
    if (!selection || selection.isCollapsed || !$('#quran-content').contains(selection.anchorNode) || !$('#quran-content').contains(selection.focusNode)) { menu.hidden = true; return; }
    let range;
    try { range = selection.getRangeAt(0); } catch (_) { menu.hidden = true; return; }
    const selectedUnits = $$('.ayah-unit').filter(unit => {
      try { return range.intersectsNode(unit); } catch (_) { return false; }
    });
    if (!selectedUnits.length) { menu.hidden = true; return; }
    const first = selectedUnits[0];
    const sid = first.dataset.surah, aid = first.dataset.ayah;
    const sameVerse = selectedUnits.every(unit => unit.dataset.surah === sid && unit.dataset.ayah === aid);
    if (!sameVerse) { menu.hidden = true; return; }
    const rect = range.getBoundingClientRect();
    menu.hidden = false;
    const width = menu.offsetWidth || 260;
    menu.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, rect.left + rect.width / 2 - width / 2))}px`;
    menu.style.top = `${Math.max(8, rect.top - 52)}px`;
    menu.dataset.surah = sid;
    menu.dataset.ayah = aid;
  }
  function setNavState(name) {
    const standalone = document.body.classList.contains('player-standalone');
    if (name === 'home') { showWelcome(); return; }
    if (name === 'reader') {
      if (standalone) { location.href = 'index.html#reader'; return; }
      document.body.classList.remove('welcome-mode', 'feature-mode');
      $$('.nav-link[data-nav]').forEach(link => link.classList.toggle('active', link.dataset.nav === 'reader'));
      setLibraryMode('surahs'); setLibraryOpen(false); scrollToReader();
    } else if (name === 'listen') {
      if (standalone) showDashboardView('player');
      else showDashboardView('player');
    } else if (name === 'saved') {
      if (standalone) { location.href = 'index.html#reader'; return; }
      document.body.classList.remove('welcome-mode', 'feature-mode');
      $$('.nav-link[data-nav]').forEach(link => link.classList.toggle('active', link.dataset.nav === 'saved'));
      setLibraryMode('bookmarks'); scrollToReader();
      if (window.matchMedia('(max-width: 860px)').matches) setLibraryOpen(true);
    }
  }
  function openProgressShareDialog() {
    $('#progress-share-dialog').hidden = false;
    document.body.classList.add('dialog-open');
    $('#progress-share-name').value = '';
    setTimeout(() => $('#progress-share-name').focus(), 30);
  }
  function closeProgressShareDialog() {
    $('#progress-share-dialog').hidden = true;
    document.body.classList.remove('dialog-open');
  }
  async function generateProgressShareImage() {
    const name = $('#progress-share-name').value.trim();
    if (!name) { $('#progress-share-name').focus(); showToast('اكتب الاسم الذي سيظهر على البطاقة أولاً.'); return; }
    const pages = Object.keys(state.readPageRecords || {}).length;
    const percent = Math.round((pages / 604) * 100);
    const latest = state.lastConfirmedRead;
    const lastSurah = latest ? ((v1) => v1 == null ? undefined : v1.name)(getSurah(latest.s)) : 'لم تبدأ بعد';
    try {
      if (((v1) => v1 == null ? undefined : v1.ready)(document.fonts)) await document.fonts.ready;
      const canvas = document.createElement('canvas'); canvas.width = 1200; canvas.height = 1500;
      const ctx = canvas.getContext('2d');
      const bg = ctx.createLinearGradient(0,0,1200,1500); bg.addColorStop(0,'#101718'); bg.addColorStop(.55,'#080b0c'); bg.addColorStop(1,'#14201e');
      ctx.fillStyle = bg; ctx.fillRect(0,0,1200,1500);
      ctx.strokeStyle = 'rgba(229,203,146,.12)'; ctx.lineWidth = 2;
      for(let i=0;i<9;i++){ctx.beginPath();ctx.arc(600,620,130+i*52,0,Math.PI*2);ctx.stroke();}
      ctx.strokeStyle='rgba(229,203,146,.32)'; ctx.lineWidth=2; ctx.strokeRect(54,54,1092,1392);
      ctx.direction='rtl'; ctx.textAlign='right';
      ctx.fillStyle='#e5cb92'; ctx.font='30px "Readex Pro", sans-serif'; ctx.fillText('رِحْلَتِي مَعَ الْقُرْآن',1060,160);
      ctx.fillStyle='#f2ecdf'; ctx.font='74px "Amiri", serif'; ctx.fillText('مشكاة',1060,285);
      ctx.fillStyle='rgba(242,236,223,.72)'; ctx.font='34px "Readex Pro", sans-serif'; ctx.fillText(`هذه رحلة ${name} مع كتاب الله`,1060,365);
      ctx.textAlign='center'; ctx.fillStyle='#e5cb92'; ctx.font='116px "Readex Pro", sans-serif'; ctx.fillText(`${toArabicDigits(percent)}٪`,600,690);
      ctx.fillStyle='rgba(242,236,223,.76)'; ctx.font='32px "Readex Pro", sans-serif'; ctx.fillText('من صفحات المصحف التي أكدت قراءتها',600,755);
      const x=170, y=850, w=860, h=18; ctx.fillStyle='rgba(255,255,255,.13)'; ctx.fillRect(x,y,w,h); ctx.fillStyle='#d9bd7b'; ctx.fillRect(x,y,w*(percent/100),h);
      ctx.direction='rtl'; ctx.textAlign='right'; ctx.fillStyle='#f2ecdf'; ctx.font='34px "Readex Pro", sans-serif'; ctx.fillText(`الصفحات المقروءة: ${toArabicDigits(pages)} من ٦٠٤`,1060,980);
      ctx.fillStyle='rgba(242,236,223,.78)'; ctx.font='29px "Readex Pro", sans-serif'; ctx.fillText(`آخر موضع مؤكد: ${lastSurah}${latest ? ` · الآية ${dashboardNumber(latest.a)}` : ''}`,1060,1050);
      ctx.fillText(`آيات استمعت إليها: ${dashboardNumber(state.heardAyahs.size)}`,1060,1120);
      ctx.fillText(`العلامات المرجعية: ${dashboardNumber(state.bookmarks.length)}`,1060,1190);
      ctx.textAlign='center'; ctx.fillStyle='rgba(229,203,146,.5)'; ctx.font='26px "Amiri", serif'; ctx.fillText('اللَّهُمَّ اجْعَلِ الْقُرْآنَ نُورَ قُلُوبِنَا',600,1325);
      ctx.textAlign='right'; ctx.direction='rtl'; ctx.fillStyle='rgba(242,236,223,.38)'; ctx.font='18px "Readex Pro", sans-serif'; ctx.fillText('مشكاة  ·  quran-meshkah.pages.dev',1090,1400);
      const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
      if (!blob) throw new Error('لم يتمكن المتصفح من إنشاء الصورة.');
      const url=URL.createObjectURL(blob), link=document.createElement('a'); link.href=url; link.download='mishkat-reading-progress.png'; document.body.appendChild(link); link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(url),1500);
      closeProgressShareDialog(); showToast('تم إنشاء بطاقة تقدّمك وحفظها كصورة PNG.');
    } catch(error) { showToast(`تعذر إنشاء الصورة: ${error.message}`); }
  }

  function openSearch() {
    $('#search-overlay').hidden = false;
    document.body.classList.add('dialog-open');
    $('#global-search').value = '';
    $('#search-results').innerHTML = '<div class="search-empty">ابدأ بكتابة كلمة للبحث في آيات القرآن الكريم.</div>';
    setTimeout(() => $('#global-search').focus(), 40);
  }
  function closeSearch() {
    $('#search-overlay').hidden = true;
    document.body.classList.toggle('dialog-open', !$('#reciter-dialog').hidden || !$('#page-index-dialog').hidden);
    $('#search-open').focus();
  }

  // Search index: the normalized text of every verse is prepared once (lazily,
  // on the first search) instead of re-normalizing all 6,236 verses per keystroke.
  let searchIndex = null;
  function getSearchIndex() {
    if (searchIndex) return searchIndex;
    searchIndex = [];
    for (const surah of state.quran) {
      const surahText = normalizeArabic(`${surah.name} ${surah.name_en} ${surah.name_translation}`);
      for (const verse of surah.array) {
        searchIndex.push({ surah, verse, surahText, ar: normalizeArabic(verse.ar), en: normalizeArabic(verse.en || '') });
      }
    }
    return searchIndex;
  }

  function runSearch(query) {
    const normalized = normalizeArabic(query);
    const results = $('#search-results');
    if (normalized.length < 2) {
      results.innerHTML = '<div class="search-empty">اكتب حرفين على الأقل لبدء البحث.</div>';
      return;
    }
    const matches = [];
    for (const entry of getSearchIndex()) {
      const arabicMatch = entry.ar.includes(normalized);
      const englishMatch = entry.en.includes(normalized);
      const surahMatch = entry.surahText.includes(normalized);
      if (arabicMatch || englishMatch || (surahMatch && entry.verse.id === 1)) {
        matches.push({ surah: entry.surah, verse: entry.verse, reason: arabicMatch ? 'مطابقة في النص العربي' : englishMatch ? 'مطابقة في الترجمة' : 'اسم السورة' });
        if (matches.length >= 90) break;
      }
    }
    if (!matches.length) {
      results.innerHTML = '<div class="search-empty">لم نعثر على نتائج مطابقة. جرّب كلمة أخرى.</div>';
      return;
    }
    results.innerHTML = matches.map(({ surah, verse, reason }) => `
      <button class="search-result" data-go-verse="${surah.id}:${verse.id}">
        <div class="search-result-head"><strong>سورة ${escapeHTML(surah.name)} · الآية ${toArabicDigits(verse.id)}</strong><span>${reason}</span></div>
        <p lang="ar" dir="rtl">${escapeHTML(verse.ar)}</p>
        <small>${escapeHTML((verse.en || '').slice(0, 155))}</small>
      </button>`).join('');
  }

  function applyTheme(theme) {
    const light = theme === 'light';
    document.body.classList.toggle('light-theme', light);
    $('use', $('#theme-toggle')).setAttribute('href', light ? '#i-sun' : '#i-moon');
    $('#theme-toggle').title = light ? 'المظهر الفاتح' : 'المظهر الداكن';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', light ? '#f4f1e9' : '#08090a');
    writeStorage(STORAGE.theme, light ? 'light' : 'dark');
  }

  function applyFontSize(size, notify = true) {
    const requested = Number(size);
    const safeSize = Number.isFinite(requested) ? requested : DEFAULT_QURAN_FONT_SIZE;
    const next = Math.min(4.2, Math.max(1.4, safeSize));
    state.fontSize = Number(next.toFixed(2));
    const zoom = Number((state.fontSize / DEFAULT_QURAN_FONT_SIZE).toFixed(3));
    document.documentElement.style.setProperty('--quran-zoom', String(zoom));
    writeStorage(STORAGE.font, state.fontSize);
    if (notify) showToast(`حجم خط المصحف: ${toArabicDigits(Math.round(zoom * 100))}٪`);
  }

  // A quiet offline notice: the site keeps working from whatever the browser
  // saved, so the visitor should know why some things are missing.
  function paintOfflineNotice() {
    const offline = !navigator.onLine;
    document.body.classList.toggle('is-offline', offline);
    let bar = document.getElementById('offline-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'offline-bar';
      bar.className = 'offline-bar';
      bar.setAttribute('role', 'status');
      // Inside the header, so the strip sits under the navigation and never
      // floats over a card or the mushaf page.
      (document.getElementById('topbar') || document.body).appendChild(bar);
    }
    bar.textContent = 'أنت أوفلاين — بتشوف المحتوى المحفوظ على جهازك.';
    if (!offline) return;
    if (!state.flatVerses.length) {
      const verse = document.getElementById('daily-verse-text');
      if (verse) verse.textContent = 'آية اليوم محتاجة اتصال بالنت — هتظهر أول ما الاتصال يرجع.';
      const reference = document.getElementById('daily-verse-reference');
      if (reference) reference.textContent = 'بلا اتصال';
    }
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('service-worker.js').catch(error => console.info('Service worker not registered:', error));
      // Ask the worker to save the big offline data files only after the page has settled.
      const askForDataPrecache = () => setTimeout(() => {
        navigator.serviceWorker.ready.then(reg => reg.active && reg.active.postMessage({ type: 'precache-data' })).catch(() => {});
      }, IS_LITE ? 15000 : 8000);
      if (document.readyState === 'complete') askForDataPrecache(); else window.addEventListener('load', askForDataPrecache, { once: true });
    }
  }

  // Events: library and verse controls.
  $('#surah-list').addEventListener('click', async event => {
    if (event.target.closest('[data-show-all-surahs]')) { state.showAllSurahs = true; renderSurahList(); return; }
    const surahButton = event.target.closest('[data-open-surah]');
    if (surahButton) {
      if (state.pageRepeat) stopPageRepeat();
      await openSurah(Number(surahButton.dataset.openSurah), 1, true);
      setLibraryOpen(false);
      setNavState('reader');
      return;
    }
    const verseButton = event.target.closest('[data-open-verse]');
    if (verseButton) {
      if (state.pageRepeat) stopPageRepeat();
      const [surahId, ayahId] = verseButton.dataset.openVerse.split(':').map(Number);
      await openSurah(surahId, ayahId, true);
      setLibraryOpen(false);
      setNavState('reader');
    }
  });
  $('#surah-search').addEventListener('input', () => renderSurahList());
  $$('.library-tab').forEach(tab => tab.addEventListener('click', () => { if (tab.dataset.library === 'verse-search') { openSearch(); return; } setLibraryMode(tab.dataset.library); }));

  $('#quran-content').addEventListener('click', async event => {
    const word = event.target.closest('.quran-word');
    const unit = event.target.closest('.ayah-unit');
    if (!unit) return;
    const surahId = Number(unit.dataset.surah), ayahId = Number(unit.dataset.ayah);
    if (surahId !== state.activeSurah) await openSurah(surahId, ayahId, false);
    setActiveVerse(ayahId, false);
    if (word) {
      state.isFullSurahPlaying = false;
      // Translated editions are full-surah files with no per-ayah timings.
      if (!((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.word_file)(v1.timing))(getReciter())) {
        showToast('هذا التسجيل سورة كاملة (تلاوة وترجمة منطوقة). سيبدأ من أول السورة.');
        return playSurah();
      }
      // With translated audio on, tapping a verse plays that verse followed by its
      // spoken translation instead of starting free continuous playback.
      if (state.translationAudioOn) return playAyah(ayahId);
      state.translationSession = false;
      stopTranslationAudio();
      if (!state.timings.has(state.reciterId)) await ensureChapterTiming();
      const row = getTimingRow(surahId, ayahId);
      const wordIndex = Number(word.dataset.word);
      const part = ((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.find(item => item.index === wordIndex))(v1.words))(row);
      if (part && word.dataset.sync === 'word') {
        try {
          await ensureAudioSource(surahId);
          state.clipEnd = null;
          audio.currentTime = part.start / 1000;
          await audio.play();
        } catch (error) { showToast('لم أستطع الانتقال إلى هذه الكلمة؛ تحقق من اتصال الصوت.'); }
      } else {
        showToast('لا يتوفر توقيت كلمة موثوق لهذا الموضع مع القارئ الحالي.');
      }
    }
  });

  $('#play-surah').addEventListener('click', playSurah);
  $('#previous-page').addEventListener('click', () => goToPage(state.pageIndex));
  $('#next-page').addEventListener('click', () => goToPage(state.pageIndex + 2));
  $('#repeat-page').addEventListener('click', togglePageRepeat);
  setupDownloadDialog();
  ((v1) => v1 == null ? undefined : v1.addEventListener('click', () => {
    if (offlineDownloadState.running) {
      offlineDownloadState.paused = !offlineDownloadState.paused;
      showToast(offlineDownloadState.paused ? 'توقف الحفظ مؤقتًا؛ سيُستأنف من حيث توقف.' : 'استؤنف حفظ صفحات المصحف.');
      updateDashboardProgress();
      return;
    }
    if (!navigator.onLine) { showToast('لا يوجد اتصال بالإنترنت حاليًا.'); return; }
    offlineDownloadState.running = true;
    offlineDownloadState.paused = false;
    updateDashboardProgress();
    precacheAllMushafPages().finally(() => {
      offlineDownloadState.running = false;
      offlineDownloadState.paused = false;
      updateDashboardProgress();
    });
  }))($('#offline-download-toggle'));
  $('#page-number-input').addEventListener('change', event => { const n = Number(event.target.value); if (Number.isFinite(n)) goToPage(n); });
  $('#page-number-input').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); $('#page-number-input').blur(); } });
  $('#player-toggle').addEventListener('click', togglePlayback);
  $('#previous-ayah').addEventListener('click', () => playRelativeAyah(-1));
  $('#next-ayah').addEventListener('click', () => playRelativeAyah(1));
  audio.addEventListener('timeupdate', updateProgress);
  audio.addEventListener('loadedmetadata', updateProgress);
  audio.addEventListener('durationchange', updateProgress);
  audio.addEventListener('play', () => { state.clipJustEndedAyah = null; updatePlayButton(); updatePlayerLabels(); markListenedVerse(state.activeSurah,state.activeAyah); });
  audio.addEventListener('pause', () => { updatePlayButton(); updatePlayerLabels(); });
  audio.addEventListener('ended', async () => {
    state.clipEnd = null;
    if (state.pageRepeat) { advancePageRepeat(); return; }
    if (state.isFullSurahPlaying) {
      markCompletedUntimedSurah();
      state.isFullSurahPlaying = false;
      if (state.playerRepeat) { await playSurah(); return; }
      if (state.playerAutoNext && state.activeSurah < 114) { await openSurah(state.activeSurah + 1, 1, false); await playSurah(); return; }
    }
    updatePlayButton(); updateProgress();
  });
  audio.addEventListener('error', () => {
    state.isFullSurahPlaying = false;
    clearAudioStallWatch();
    if (state.currentSource) showAudioError('تعذّر تحميل الصوت من خادم هذا القارئ؛ قد يكون الخادم متوقفًا مؤقتًا أو الرابط لا يعمل حاليًا.', { kind: 'position', time: audio.currentTime || 0 });
    updatePlayButton();
  });
  // Translated-audio clip: when it ends, the next verse starts; when it fails,
  // we keep going but stop the option after three failures in a row.
  translationAudio.addEventListener('ended', () => {
    state.translationPlaying = false;
    state.translationAyah = null;
    const content = $('#quran-content');
    if (content) content.classList.remove('translation-speaking');
    updatePlayButton();
    if (state.translationSession) continueTranslatedSession();
  });
  translationAudio.addEventListener('error', () => {
    if (!translationAudio.getAttribute('src')) return;
    state.translationPlaying = false;
    state.translationAyah = null;
    const content = $('#quran-content');
    if (content) content.classList.remove('translation-speaking');
    updatePlayButton();
    state.translationErrors += 1;
    if (state.translationErrors >= 3) {
      setTranslationAudioEnabled(false);
      showToast('تعذّر تشغيل صوت الترجمة أكثر من مرة؛ تم إيقاف الخيار. جرّب لغة أخرى أو تحقق من الاتصال.');
      return;
    }
    showToast('تعذّر تشغيل صوت الترجمة لهذه الآية؛ نكمل بالآية التالية.');
    if (state.translationSession) continueTranslatedSession();
  });
  audio.addEventListener('volumechange', () => { translationAudio.volume = audio.volume; });
  audio.addEventListener('ratechange', () => { translationAudio.playbackRate = audio.playbackRate || 1; });
  audio.addEventListener('timeupdate', () => saveAudioSessionThrottled(false));
  audio.addEventListener('play', () => { if (state.audioErrorPending) { state.audioErrorPending = false; hideReaderMessage(); } saveAudioSessionThrottled(true); });
  audio.addEventListener('pause', () => { clearAudioStallWatch(); saveAudioSessionThrottled(true); });
  audio.addEventListener('ended', () => saveAudioSessionThrottled(true));
  audio.addEventListener('ratechange', () => saveAudioSessionThrottled(true));
  audio.addEventListener('waiting', () => { if (!audio.paused && !audio.ended) armAudioStallWatch(); });
  audio.addEventListener('stalled', () => { if (!audio.paused && !audio.ended) armAudioStallWatch(); });
  audio.addEventListener('playing', clearAudioStallWatch);
  audio.addEventListener('timeupdate', clearAudioStallWatch);
  window.addEventListener('pagehide', () => saveAudioSessionThrottled(true));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveAudioSessionThrottled(true); });
  $('#audio-progress').addEventListener('input', () => {
    state.isSeeking = true;
    $('#current-time').textContent = formatTime((Number($('#audio-progress').value) / 1000) * (audio.duration || 0));
    paintRangeFill($('#audio-progress'));
  });
  $('#audio-progress').addEventListener('change', () => {
    if (Number.isFinite(audio.duration) && audio.duration > 0) audio.currentTime = (Number($('#audio-progress').value) / 1000) * audio.duration;
    state.clipJustEndedAyah = null;
    state.isSeeking = false;
  });
  $('#playback-speed').addEventListener('change', event => { audio.playbackRate = Number(event.target.value) || 1; savePrefs(); });

  $('#reciter-select').addEventListener('change', async event => {
    const currentAyah = state.activeAyah;
    const retryAfterError = state.audioErrorPending && state.lastPlayAttempt;
    state.audioErrorPending = false;
    hideReaderMessage();
    state.isFullSurahPlaying = false;
    state.reciterId = event.target.value;
    savePrefs();
    if (state.pageRepeat) stopPageRepeat();
    state.translationSession = false;
    stopTranslationAudio();
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    state.currentSource = null;
    state.clipEnd = null;
    state.chapterRows = [];
    updatePlayerLabels();
    updatePlayButton();
    showToast(`تم اختيار ${((v1) => v1 == null ? undefined : v1.name_ar)(getReciter()) || 'القارئ'}`);
    // Load only the chosen reciter's timing data when needed, without downloading audio.
    if (((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.word_file)(v1.timing))(getReciter())) await ensureChapterTiming();
    else { state.chapterRows = []; hideReaderMessage(); }
    setActiveVerse(currentAyah, false);
    renderReader();
    updateDashboardProgress();
    if (retryAfterError) retryLastPlayback();
  });

  $('#translation-toggle').addEventListener('click', () => {
    state.translationVisible = !state.translationVisible;
    $('#quran-content').classList.toggle('show-translation', state.translationVisible);
    $('#translation-toggle').setAttribute('aria-pressed', String(state.translationVisible));
    savePrefs();
    if (state.translationVisible) refreshTranslationText();
  });
  ((v1) => v1 == null ? undefined : v1.addEventListener('click', () => setTranslationAudioEnabled(!state.translationAudioOn)))($('#translation-audio-toggle'));
  ((v1) => v1 == null ? undefined : v1.addEventListener('change', event => setTranslationLang(event.target.value)))($('#translation-audio-lang'));
  $('#font-larger').addEventListener('click', () => applyFontSize(state.fontSize + .15));
  $('#font-reset').addEventListener('click', () => applyFontSize(DEFAULT_QURAN_FONT_SIZE));
  $('#font-smaller').addEventListener('click', () => applyFontSize(state.fontSize - .15));
  $('#theme-toggle').addEventListener('click', () => applyTheme(document.body.classList.contains('light-theme') ? 'dark' : 'light'));
  $('#search-open').addEventListener('click', openSearch);
  $('#search-close').addEventListener('click', closeSearch);
  $('[data-close-search]').addEventListener('click', closeSearch);
  let searchDebounceTimer = 0;
  $('#global-search').addEventListener('input', event => {
    // Wait for a short pause in typing so slow phones are not re-scanning on every letter.
    const value = event.target.value;
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => runSearch(value), 200);
  });
  $('#search-results').addEventListener('click', async event => {
    const result = event.target.closest('[data-go-verse]');
    if (!result) return;
    const [surahId, ayahId] = result.dataset.goVerse.split(':').map(Number);
    closeSearch();
    if (state.pageRepeat) stopPageRepeat();
    await openSurah(surahId, ayahId, true);
    setNavState('reader');
  });

  $$('.nav-link[data-nav]').forEach(link => link.addEventListener('click', () => setNavState(link.dataset.nav)));

  // Library drawer.
  $('#mobile-menu').addEventListener('click', () => setLibraryOpen(!document.body.classList.contains('library-open')));
  $('#library-close').addEventListener('click', () => setLibraryOpen(false));
  $('#library-scrim').addEventListener('click', () => setLibraryOpen(false));

  // Reciter picker.
  $('#reciter-picker-open').addEventListener('click', openReciterDialog);
  $('#reciter-dialog-close').addEventListener('click', closeReciterDialog);
  $$('[data-close-reciter]').forEach(element => element.addEventListener('click', closeReciterDialog));
  $('#reciter-grid').addEventListener('click', event => {
    const chip = event.target.closest('[data-reciter]');
    if (chip) chooseReciter(chip.dataset.reciter);
  });

  // Page index.
  $('#page-index-btn').addEventListener('click', openPageIndex);
  $('#page-index-close').addEventListener('click', closePageIndex);
  $$('[data-close-page-index]').forEach(element => element.addEventListener('click', closePageIndex));
  $('#page-index-search').addEventListener('input', event => filterPageIndex(event.target.value));
  $('#page-index-grid').addEventListener('click', async event => {
    const button = event.target.closest('.page-btn');
    if (!button) return;
    if (state.pageRepeat) stopPageRepeat();
    await choosePage(Number(button.dataset.page));
    setNavState('reader');
  });

  // Immersive mushaf mode.
  $('#focus-mode-btn').addEventListener('click', openMushafFullScreen);
  $('#focus-page-btn').addEventListener('click', openMushafFullScreen);
  $('#focus-exit').addEventListener('click', () => setFocusMode(false));
  $('#focus-prev').addEventListener('click', () => { if (state.pageIndex > 0) goToPage(state.pageIndex, false); });
  $('#focus-next').addEventListener('click', () => { if (state.pageIndex + 1 < (state.pageStarts.length || 604)) goToPage(state.pageIndex + 2, false); });
  $('#focus-page-input').addEventListener('change', event => {
    const page = Number(event.target.value);
    if (Number.isFinite(page)) goToPage(page, false);
    else updateFocusBar();
  });
  $('#focus-page-input').addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); event.target.blur(); }
  });
  $('#focus-zoom-in').addEventListener('click', () => applyFontSize(state.fontSize + .15));
  $('#focus-zoom-reset').addEventListener('click', () => applyFontSize(DEFAULT_QURAN_FONT_SIZE));
  $('#focus-zoom-out').addEventListener('click', () => applyFontSize(state.fontSize - .15));
  $('#focus-page-index').addEventListener('click', openPageIndex);
  $('#focus-fullscreen').addEventListener('click', toggleBrowserFullscreen);
  document.addEventListener('fullscreenchange', updateFocusBar);

  // Dashboard navigation and live panels.
  $$('.dashboard-tab').forEach(button => button.addEventListener('click', () => showDashboardView(button.dataset.dashboardView)));
  $$('[data-open-reader]').forEach(button => button.addEventListener('click', () => setNavState('reader')));
  $('#confirm-page-read').addEventListener('click', markCurrentPageRead);
  ((v1) => v1 == null ? undefined : v1.addEventListener('click', () => { toggleBookmark(state.activeAyah); updateBookmarkVerseButton(); }))($('#bookmark-verse-toggle'));
  $('#dashboard-continue').addEventListener('click', async () => { const lv=readStorage(STORAGE.lastView,null); const saved=getVerse(((v1) => v1 == null ? undefined : v1.s)(lv),((v1) => v1 == null ? undefined : v1.a)(lv))?lv:(state.lastConfirmedRead||{s:1,a:1}); await openSurah(saved.s,saved.a,true); setNavState('reader'); });
  $('#hero-browse').addEventListener('click', () => { setNavState('reader'); });
  $('#daily-ayah-play').addEventListener('click', () => playDailyVerse());
  $('#daily-ayah-open').addEventListener('click', openDailyVerseInReader);
  $('#dashboard-surah-select').addEventListener('change', event => renderSurahInformation(Number(event.target.value)));
  $('#surah-info-open').addEventListener('click', async () => { const sid=Number($('#dashboard-surah-select').value); await openSurah(sid,1,true); setNavState('reader'); });
  ((v1) => v1 == null ? undefined : v1.addEventListener('click', () => changePlayerSurah(-1)))($('#album-prev-surah'));
  ((v1) => v1 == null ? undefined : v1.addEventListener('click', () => changePlayerSurah(1)))($('#album-next-surah'));
  ((v1) => v1 == null ? undefined : v1.addEventListener('click', togglePlayback))($('#album-play-toggle'));
  ((v1) => v1 == null ? undefined : v1.addEventListener('click', () => { setNavState('reader'); scrollToReader(); }))($('#album-open-mushaf'));
  ((v1) => v1 == null ? undefined : v1.addEventListener('click', () => { state.playerRepeat=!state.playerRepeat; if(state.playerRepeat) state.playerAutoNext=false; updatePlayerModeButtons(); }))($('#album-repeat'));
  ((v1) => v1 == null ? undefined : v1.addEventListener('click', () => { state.playerAutoNext=!state.playerAutoNext; if(state.playerAutoNext) state.playerRepeat=false; updatePlayerModeButtons(); }))($('#album-auto-next'));
  ((v1) => v1 == null ? undefined : v1.addEventListener('click', event => { if (event.target.closest('[data-studio-show-all]')) { state.showAllStudioSurahs = true; renderStudioSurahList(''); return; } const item=event.target.closest('[data-studio-surah]'); if(item) selectStudioSurah(item.dataset.studioSurah); }))($('#studio-surah-list'));
  ((v1) => v1 == null ? undefined : v1.addEventListener('click', event => { const item=event.target.closest('[data-studio-reciter]'); if(item) selectStudioReciter(item.dataset.studioReciter); }))($('#studio-reciter-list'));
  ((v1) => v1 == null ? undefined : v1.addEventListener('input', event => renderStudioSurahList(event.target.value)))($('#studio-surah-search'));
  ((v1) => v1 == null ? undefined : v1.addEventListener('input', event => renderStudioReciterList(event.target.value)))($('#studio-reciter-search'));
  ((v1) => v1 == null ? undefined : v1.addEventListener('input', () => { state.isSeeking=true; const d=audio.duration||0; $('#studio-current-time').textContent=formatTime((Number($('#studio-progress').value)/1000)*d); paintRangeFill($('#studio-progress')); }))($('#studio-progress'));
  ((v1) => v1 == null ? undefined : v1.addEventListener('change', () => { if(Number.isFinite(audio.duration)&&audio.duration>0) audio.currentTime=(Number($('#studio-progress').value)/1000)*audio.duration; state.isSeeking=false; }))($('#studio-progress'));
  ((v1) => v1 == null ? undefined : v1.addEventListener('input', event => { audio.volume=Math.max(0,Math.min(1,Number(event.target.value))); writeStorage(STORAGE.audioVolume,audio.volume); $('#studio-mute').textContent=audio.volume===0?'◖×':'◖))'; paintRangeFill(event.target); }))($('#studio-volume'));
  ((v1) => v1 == null ? undefined : v1.addEventListener('click', () => { if(audio.volume>0){state.previousVolume=audio.volume;audio.volume=0;}else audio.volume=state.previousVolume||0.85; $('#studio-volume').value=String(audio.volume); writeStorage(STORAGE.audioVolume,audio.volume); $('#studio-mute').textContent=audio.volume===0?'◖×':'◖))'; }))($('#studio-mute'));
  ((v1) => v1 == null ? undefined : v1.addEventListener('change', event => { audio.playbackRate=Number(event.target.value)||1; savePrefs(); $('#playback-speed').value=event.target.value; }))($('#studio-speed'));
  $('#open-in-surah-player').addEventListener('click', openSurahInPlayer);
  $('#tafsir-surah-select').addEventListener('change', event => loadTafsirForSurah(Number(event.target.value)));
  $('#tafsir-ayah-number').addEventListener('change', () => { const max=((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.length)(v1.array))(getSurah(Number($('#tafsir-surah-select').value)))||1; const value=Math.max(1,Math.min(max,Number($('#tafsir-ayah-number').value)||1)); $('#tafsir-ayah-number').value=String(value); renderSelectedTafsir(); });
  $('#tafsir-ayah-number').addEventListener('keydown', event => { if(event.key==='Enter'){event.preventDefault();$('#tafsir-ayah-number').dispatchEvent(new Event('change'));} });
  $('#tafsir-source-select').addEventListener('change', renderSelectedTafsir);
  $('#tafsir-read-ayah').addEventListener('click', async () => { const sid=Number($('#tafsir-surah-select').value), aid=Number($('#tafsir-ayah-number').value); await openSurah(sid,aid,false); await playAyah(aid); });
  $('#hadith-collection').addEventListener('change', event => { state.hadithCollectionCache.clear(); state.hadiths=[]; state.selectedHadith=0; loadHadithCollection(event.target.value).catch(error => { $('#hadith-list').innerHTML = `<p class="dashboard-note">${escapeHTML(error.message)} يمكن تنزيل المجموعة محلياً عبر أدوات المشروع.</p>`; }); });
  $('#hadith-search').addEventListener('input', event => renderHadithList(event.target.value));
  $('#hadith-list').addEventListener('click', event => { const item=event.target.closest('[data-hadith-index]'); if(!item)return; state.selectedHadith=Number(item.dataset.hadithIndex); renderHadithList(); });
  $('#share-progress-open').addEventListener('click', openProgressShareDialog);
  $('#progress-share-close').addEventListener('click', closeProgressShareDialog);
  $('#progress-share-cancel').addEventListener('click', closeProgressShareDialog);
  $$('[data-close-progress-share]').forEach(item=>item.addEventListener('click',closeProgressShareDialog));
  $('#progress-share-generate').addEventListener('click', generateProgressShareImage);

  // Desktop-only verse selection actions. Copy always uses the full local verse text with its diacritics.
  document.addEventListener('selectionchange', () => showAyahSelectionMenu(window.getSelection()));
  document.addEventListener('mouseup', () => setTimeout(() => showAyahSelectionMenu(window.getSelection()), 0));
  document.addEventListener('mousedown', event => { if(!event.target.closest('#ayah-selection-menu')) $('#ayah-selection-menu').hidden=true; });
  $('#selection-copy').addEventListener('click', async () => {
    const menu=$('#ayah-selection-menu'), sid=Number(menu.dataset.surah), aid=Number(menu.dataset.ayah), verse=getVerse(sid,aid);
    if(!verse)return;
    try {
      let copied = false;
      if (((v1) => v1 == null ? undefined : v1.writeText)(navigator.clipboard)) { await navigator.clipboard.writeText(verse.ar); copied = true; }
      else {
        const input = document.createElement('textarea');
        input.value = verse.ar; input.setAttribute('readonly', '');
        input.style.position = 'fixed'; input.style.opacity = '0';
        document.body.appendChild(input); input.select();
        copied = document.execCommand('copy'); input.remove();
      }
      if (!copied) throw new Error('Clipboard unavailable');
      showToast('تم نسخ الآية كاملة بالتشكيل.');
    } catch (_) { showToast('تعذر النسخ؛ تحقق من صلاحية الحافظة في المتصفح.'); }
    menu.hidden=true; ((v1) => v1 == null ? undefined : v1.removeAllRanges())(window.getSelection());
  });
  $('#selection-play').addEventListener('click', async () => { const menu=$('#ayah-selection-menu'),sid=Number(menu.dataset.surah),aid=Number(menu.dataset.ayah); menu.hidden=true; if(sid!==state.activeSurah)await openSurah(sid,aid,false); await playAyah(aid); ((v1) => v1 == null ? undefined : v1.removeAllRanges())(window.getSelection()); });
  $('#selection-tafsir').addEventListener('click', async () => { const menu=$('#ayah-selection-menu'),sid=Number(menu.dataset.surah),aid=Number(menu.dataset.ayah); menu.hidden=true; await openTafsirAt(sid,aid); ((v1) => v1 == null ? undefined : v1.removeAllRanges())(window.getSelection()); });

  // Top bar surface while scrolling.
  const topbar = $('#topbar');
  const onScroll = () => ((v1) => v1 == null ? undefined : v1.classList.toggle('scrolled', window.scrollY > 12))(topbar);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Keyboard: close the topmost layer, open search.
  document.addEventListener('keydown', event => {
    const target = event.target;
    const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
    if (event.key === 'Escape') {
      if (!$('#search-overlay').hidden) { closeSearch(); return; }
      if (!$('#download-dialog').hidden) { closeDownloadDialog(); return; }
      if (!$('#reciter-dialog').hidden) { closeReciterDialog(); return; }
      if (!$('#page-index-dialog').hidden) { closePageIndex(); return; }
      if (state.focusMode) { setFocusMode(false); return; }
      if (document.body.classList.contains('library-open')) { setLibraryOpen(false); return; }
      if (document.fullscreenElement) ((v1) => v1 == null ? undefined : v1().catch(() => {}))(document.exitFullscreen);
    }
    if ((event.key === '/' && !typing) || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) {
      event.preventDefault();
      openSearch();
    }
  });


  // ------------------------------------------------------------------
  // First-visit onboarding tour: points at real controls, runs once only.
  // ------------------------------------------------------------------
  const TOUR_DONE_KEY = 'mishkat.tutorialDone.v1';

  function hasPriorSiteUsage() {
    try {
      if (readStorage(STORAGE.lastView, null) || readStorage(STORAGE.lastRead, null)) return true;
      if (readStorage(STORAGE.lastListened, null)) return true;
      if (Object.keys(state.readPageRecords || {}).length) return true;
      if ((state.bookmarks || []).length) return true;
      if (state.heardAyahs && state.heardAyahs.size) return true;
    } catch (_) { /* storage unavailable */ }
    return false;
  }

  function startOnboardingTour() {
    if (document.body.classList.contains('player-standalone')) return;
    if (readStorage(TOUR_DONE_KEY, false)) return;
    // Never show twice: mark as done the moment the tour starts.
    writeStorage(TOUR_DONE_KEY, true);
    // Visitors who already used the site before this tour existed are not
    // first-time visitors; their saved reading/listening state proves it.
    if (hasPriorSiteUsage()) return;

    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

    const catchLayer = document.createElement('div');
    catchLayer.className = 'tour-catch';
    const spotlight = document.createElement('div');
    spotlight.className = 'tour-spotlight';
    spotlight.hidden = true;
    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'tour-skip';
    skipBtn.textContent = 'تخطى';
    const card = document.createElement('div');
    card.className = 'tour-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-live', 'polite');
    card.innerHTML = `
      <span class="eyebrow tour-card-eyebrow">جولة مشكاة</span>
      <h2 class="tour-card-title"></h2>
      <p class="tour-card-body"></p>
      <div class="tour-card-footer">
        <span class="tour-card-counter"></span>
        <button type="button" class="btn btn-primary tour-card-next">التالي</button>
      </div>`;
    document.body.append(catchLayer, spotlight, card, skipBtn);

    const titleEl = card.querySelector('.tour-card-title');
    const bodyEl = card.querySelector('.tour-card-body');
    const counterEl = card.querySelector('.tour-card-counter');
    const nextBtn = card.querySelector('.tour-card-next');

    let active = true;
    let stepToken = 0;
    let currentTarget = null;
    let currentStep = 0;

    const steps = [
      {
        title: 'التشغيل بالضغط على الآية',
        body: 'اضغط على أي كلمة أو آية في المصحف لتشغيل تلاوتها مباشرة. هذه أول آية من سورة الفاتحة؛ جرّب الضغط عليها بعد انتهاء الجولة.',
        locate: async () => {
          setNavState('reader');
          await openSurah(1, 1, false);
          await wait(420);
          return $('#quran-content .quran-word[data-surah="1"][data-ayah="1"]') || $('#quran-content .quran-word');
        }
      },
      {
        title: 'هنا التفسير',
        body: 'من تبويب «التفسير» اختر السورة والآية واقرأ معناها من التفسير الميسر وابن كثير والسعدي والقرطبي والطبري.',
        locate: async () => {
          showWelcome();
          showDashboardView('tafsir');
          await wait(250);
          return $('[data-dashboard-view="tafsir"]');
        }
      },
      {
        title: 'هنا الأحاديث',
        body: 'من تبويب «الأحاديث» تقرأ الأربعون النووية وصحيح البخاري وصحيح مسلم وغيرها، مع بحث داخل كل كتاب.',
        locate: async () => {
          showDashboardView('hadith');
          await wait(250);
          return $('[data-dashboard-view="hadith"]');
        }
      },
      {
        title: 'وهنا البحث',
        body: 'زر «بحث» في الأعلى يفتح البحث في القرآن كاملاً: اكتب أي كلمة من آية لتصل إليها فورًا، وتجد تبويب «البحث عن آية» أيضًا داخل فهرس المصحف.',
        locate: async () => {
          showWelcome();
          await wait(150);
          return $('#search-open');
        }
      },
      {
        title: 'مشكاة بين يديك',
        body: 'انتهت الجولة. تصفّح المصحف، استمع بصوت قارئك المفضل، وأكد قراءة صفحاتك لتتابع تقدمك. بالتوفيق في رحلتك مع القرآن.',
        locate: async () => null
      }
    ];

    function positionTour() {
      if (!active) return;
      const pad = 8;
      let rect = null;
      if (currentTarget && document.contains(currentTarget)) {
        rect = currentTarget.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) rect = null;
      }
      if (rect) {
        spotlight.hidden = false;
        spotlight.style.top = `${rect.top - pad}px`;
        spotlight.style.left = `${rect.left - pad}px`;
        spotlight.style.width = `${rect.width + pad * 2}px`;
        spotlight.style.height = `${rect.height + pad * 2}px`;
      } else {
        spotlight.hidden = true;
      }
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const cardRect = card.getBoundingClientRect();
      let top;
      if (rect) {
        const below = rect.bottom + pad + 14;
        top = (below + cardRect.height <= vh - 12) ? below : Math.max(12, rect.top - pad - 14 - cardRect.height);
      } else {
        top = Math.max(12, (vh - cardRect.height) / 2);
      }
      const centered = rect ? rect.left + rect.width / 2 - cardRect.width / 2 : (vw - cardRect.width) / 2;
      const left = Math.min(Math.max(16, centered), Math.max(16, vw - cardRect.width - 16));
      card.style.top = `${top}px`;
      card.style.left = `${left}px`;
      requestAnimationFrame(positionTour);
    }

    async function showStep(index) {
      const token = ++stepToken;
      currentStep = index;
      const step = steps[index];
      titleEl.textContent = step.title;
      bodyEl.textContent = step.body;
      counterEl.textContent = `${toArabicDigits(index + 1)} من ${toArabicDigits(steps.length)}`;
      nextBtn.textContent = index === steps.length - 1 ? 'ابدأ الآن' : 'التالي';
      nextBtn.disabled = true;
      let target = null;
      try { target = await step.locate(); } catch (_) { target = null; }
      if (!active || token !== stepToken) return;
      currentTarget = target || null;
      if (currentTarget) {
        try { currentTarget.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); } catch (_) { /* older browsers */ }
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      nextBtn.disabled = false;
    }

    function endTour() {
      if (!active) return;
      active = false;
      stepToken += 1;
      document.removeEventListener('keydown', onKeydown, true);
      catchLayer.remove();
      spotlight.remove();
      card.remove();
      skipBtn.remove();
      showWelcome();
    }

    function onKeydown(event) {
      if (event.key === 'Escape') { event.preventDefault(); endTour(); }
    }

    nextBtn.addEventListener('click', () => {
      if (!active) return;
      if (currentStep >= steps.length - 1) endTour();
      else showStep(currentStep + 1);
    });
    skipBtn.addEventListener('click', endTour);
    document.addEventListener('keydown', onKeydown, true);

    requestAnimationFrame(positionTour);
    showStep(0);
  }

  initialize();
})();
