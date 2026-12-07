/* ============================================================
   Mishkat — «ادعُ صديقًا» invite sheet
   A self-contained module: it owns its markup behaviour, its QR code
   (assets/qr.js, written in-house) and its motion. It does not touch
   the reader, the player or any stored reading state.

   Entry points: the top-bar button, the dashboard button, or ?invite=1
   (?invite=qr opens the full-screen code straight away).
   ============================================================ */
(function () {
  'use strict';

  const LANG = (window.MESHKAH_LANG === 'en' || document.documentElement.lang === 'en') ? 'en' : 'ar';
  const THEME_KEY = 'mishkat.invite.theme.v1';

  const STRINGS = {
    ar: {
      title: 'ادعُ صديقًا إلى مشكاة',
      subtitle: 'شارك الخير… ولك أجر من قرأ',
      hint: 'امسح الكود أو ابعت الرابط اللي بيريحك',
      qrButton: 'رمز QR',
      shareButton: 'شارك الدعوة',
      copyButton: 'نسخ رابط الدعوة',
      copied: 'تم النسخ',
      bubbleAfterCopy: 'الرابط في الحافظة… باقي تبعته لصاحبك',
      reminderTitle: 'الرابط لسه مستني',
      reminderBubble: 'أنا مش هزهق… بس صاحبك ممكن',
      later: 'بعدين',
      sendNow: 'هبعته دلوقتي',
      shareTitle: 'مشاركة الدعوة',
      shareSub: 'اختار فين تبعتها',
      whatsapp: 'واتساب',
      telegram: 'تلجرام',
      messages: 'رسائل',
      copyLink: 'نسخ الرابط',
      more: 'المزيد',
      successTitle: 'الدعوة وصلت',
      successSub: 'جزاك الله خيرًا، ولك أجر من قرأ',
      done: 'تم',
      qrFullTitle: 'رمز QR',
      qrFullHint: 'ارفع سطوع الشاشة عشان يمسح بسرعة',
      cardScan: 'امسح للانضمام',
      cardCode: 'MShK 1448',
      cardSub: 'القرآن الكريم',
      shareMessage: 'مشكاة — مصحف إلكتروني للقرآن الكريم. اقرأ واستمع في مساحة هادئة:\n',
      copiedLive: 'تم نسخ رابط الدعوة',
      copyFailed: 'المتصفح منع النسخ. امسك الرابط من الشريط وانسخه.',
      themeLabel: 'ثيم الكارت',
      openLabel: 'ادعُ صديقًا',
      closeLabel: 'إغلاق نافذة الدعوة',
      closeQrLabel: 'إغلاق رمز QR',
      copyTease: 'نسخت تاني؟ اللينك مش هيهرب.',
      themeTease: 'الثمانية كلهم؟ اختار واحدة بقى.',
      closeTease: 'قفلت المشاركة… والأجر لسه مستني.',
      hadith: 'إِنَّ الدَّالَّ عَلَى الْخَيْرِ كَفَاعِلِهِ',
      hadithSrc: 'رواه الترمذي'
    },
    en: {
      title: 'Invite a friend to Mishkat',
      subtitle: 'Share the good… and the reward of whoever recites',
      hint: 'Scan the code, or send the link whichever suits you',
      qrButton: 'QR code',
      shareButton: 'Share the invite',
      copyButton: 'Copy invite link',
      copied: 'Copied',
      bubbleAfterCopy: 'The link is in your clipboard… it just needs sending',
      reminderTitle: 'The link is still waiting',
      reminderBubble: "I won't get tired… your friend might",
      later: 'Later',
      sendNow: 'Send it now',
      shareTitle: 'Share the invite',
      shareSub: 'Pick where to send it',
      whatsapp: 'WhatsApp',
      telegram: 'Telegram',
      messages: 'Messages',
      copyLink: 'Copy link',
      more: 'More',
      successTitle: 'Invite sent',
      successSub: 'May Allah reward you, and reward whoever recites',
      done: 'Done',
      qrFullTitle: 'QR code',
      qrFullHint: 'Raise your screen brightness so it scans fast',
      cardScan: 'Scan to join',
      cardCode: 'MShK 1448',
      cardSub: 'The Holy Quran',
      shareMessage: 'Mishkat — an electronic mushaf of the Holy Quran. Read and listen in a quiet space:\n',
      copiedLive: 'Invite link copied',
      copyFailed: 'The browser blocked copying. Select the link and copy it by hand.',
      themeLabel: 'Card theme',
      openLabel: 'Invite a friend',
      closeLabel: 'Close the invite sheet',
      closeQrLabel: 'Close the QR code',
      copyTease: 'Copied again? The link is not going anywhere.',
      themeTease: 'All eight of them? Pick one already.',
      closeTease: 'You closed the invite… the reward is still waiting.',
      hadith: 'The one who guides to good is like the one who does it.',
      hadithSrc: 'Tirmidhi'
    }
  };
  const T = STRINGS[LANG];

  // Card themes: the friend sees the card, so its colours live here rather
  // than in the site tokens. Emerald is the default (the royal green).
  const THEMES = [
    { id: 'emerald', ar: 'زمردي', en: 'Emerald', sw: '#17654b', bg: '#0e4633', border: 'rgba(214,236,222,.34)', ink: '#f3ecd8', pattern: 'rgba(233,243,232,.30)', arch: 'rgba(243,236,216,.46)', panel: '#f5efdb', module: '#0a2b20' },
    { id: 'gold', ar: 'ذهبي', en: 'Gold', sw: '#7a5a26', bg: '#4b3512', border: 'rgba(246,230,196,.34)', ink: '#f8ecd0', pattern: 'rgba(248,236,208,.26)', arch: 'rgba(248,236,208,.42)', panel: '#f8f1dc', module: '#3b2a10' },
    { id: 'lapis', ar: 'لازوردي', en: 'Lapis', sw: '#243f77', bg: '#172a52', border: 'rgba(214,226,255,.32)', ink: '#eaf0ff', pattern: 'rgba(234,240,255,.26)', arch: 'rgba(234,240,255,.42)', panel: '#eff3fc', module: '#14224a' },
    { id: 'ivory', ar: 'عاجي', en: 'Ivory', sw: '#e7dcc4', bg: '#e9dfc9', border: 'rgba(74,59,34,.26)', ink: '#3d3018', pattern: 'rgba(61,48,24,.18)', arch: 'rgba(61,48,24,.34)', panel: '#fcf7ec', module: '#3d3018' },
    { id: 'bronze', ar: 'نحاسي', en: 'Bronze', sw: '#8a5327', bg: '#6d3f1d', border: 'rgba(248,228,204,.30)', ink: '#f9e9d4', pattern: 'rgba(249,233,212,.24)', arch: 'rgba(249,233,212,.40)', panel: '#fbf0df', module: '#4a2c14' },
    { id: 'terracotta', ar: 'طيني', en: 'Terracotta', sw: '#9a4a32', bg: '#7d3a26', border: 'rgba(251,231,219,.28)', ink: '#fbeade', pattern: 'rgba(251,234,222,.24)', arch: 'rgba(251,234,222,.40)', panel: '#fcefe4', module: '#5e2c1d' },
    { id: 'slate', ar: 'حجري', en: 'Slate', sw: '#39414a', bg: '#262b31', border: 'rgba(226,233,240,.26)', ink: '#e9eef3', pattern: 'rgba(233,238,243,.20)', arch: 'rgba(233,238,243,.36)', panel: '#eef2f5', module: '#1a1e23' },
    { id: 'teal', ar: 'فيروزي', en: 'Teal', sw: '#12574f', bg: '#0c4038', border: 'rgba(206,246,238,.28)', ink: '#e6fbf6', pattern: 'rgba(230,251,246,.24)', arch: 'rgba(230,251,246,.40)', panel: '#eafaf6', module: '#0a3733' }
  ];

  const INVITE_URL = location.origin + '/';
  const SHARE_TEXT = T.shareMessage + INVITE_URL;

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  let layer, sheet, card, qrPanel, qrSvg, qrFull, qrFullSvg, share, companion, bubble, lamp, live, shareOpenBtn, headTitle, headSub;
  let hadithEl, peekEl, peekBubble;
  let hadithTimers = [];
  let peekTimer = 0;
  let peekUsed = false;
  let teaseTimer = 0;
  let openAt = 0;
  let copyCount = 0;
  let shared = false;
  let copiedOnce = false;
  let reminderShown = false;
  let themeTeased = false;
  const seenThemes = {};
  let lastFocus = null;
  let mode = 'card';
  let reminderTimer = 0;
  let closeTimer = 0;
  let opened = false;

  function themeById(id) { return THEMES.filter(t => t.id === id)[0] || THEMES[0]; }

  function readTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved && THEMES.some(t => t.id === saved)) return saved;
    } catch (_) {}
    return THEMES[0].id;
  }

  function saveTheme(id) {
    try { localStorage.setItem(THEME_KEY, id); } catch (_) {}
  }

  function applyTheme(id) {
    const theme = themeById(id);
    card.style.backgroundColor = theme.bg;
    card.style.borderColor = theme.border;
    card.style.color = theme.ink;
    $$('.invite-card-pattern, .invite-card-arch', card).forEach(svg => { svg.style.color = svg.classList.contains('invite-card-pattern') ? theme.pattern : theme.arch; });
    qrPanel.style.backgroundColor = theme.panel;
    if (qrFull) qrFull.style.setProperty('--invite-panel', theme.panel);
    $$('.invite-qr-panel').forEach(panel => {
      panel.style.backgroundColor = theme.panel;
      $$('svg', panel).forEach(svg => { svg.style.color = theme.module; });
    });
    $$('.invite-swatch').forEach(btn => btn.setAttribute('aria-checked', String(btn.dataset.theme === theme.id)));
  }

  // The code is drawn in horizontal bands so it can appear band by band
  // instead of popping in finished. The geometry matches MishkatQR.toPath.
  function qrBands(result, count) {
    const size = result.size, radius = 0.13, scale = 1;
    const per = Math.ceil(size / count);
    let out = '';
    for (let b = 0; b < count; b++) {
      let d = '';
      for (let r = b * per; r < Math.min(size, (b + 1) * per); r++) {
        for (let c = 0; c < size; c++) {
          if (!result.modules[r][c]) continue;
          const x = c * scale, y = r * scale;
          d += 'M' + (x + radius) + ' ' + y + 'h' + (scale - radius * 2) +
               'a' + radius + ' ' + radius + ' 0 0 1 ' + radius + ' ' + radius +
               'v' + (scale - radius * 2) + 'a' + radius + ' ' + radius + ' 0 0 1 -' + radius + ' ' + radius +
               'h-' + (scale - radius * 2) + 'a' + radius + ' ' + radius + ' 0 0 1 -' + radius + ' -' + radius +
               'v-' + (scale - radius * 2) + 'a' + radius + ' ' + radius + ' 0 0 1 ' + radius + ' -' + radius + 'z';
        }
      }
      if (d) out += '<g style="--i:' + b + '"><path d="' + d + '"></path></g>';
    }
    return out;
  }

  function buildQr() {
    if (!window.MishkatQR) return null;
    let result;
    try {
      result = window.MishkatQR.encode(INVITE_URL, { ecc: 'M' });
    } catch (error) {
      return null;
    }
    const markup = qrBands(result, 10);
    [qrSvg, qrFullSvg].forEach(svg => {
      if (!svg) return;
      svg.setAttribute('viewBox', '0 0 ' + result.size + ' ' + result.size);
      svg.setAttribute('aria-label', LANG === 'en' ? 'Invite QR code' : 'رمز QR للدعوة');
      svg.innerHTML = markup;
    });
    return result;
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  let toastTimer = 0;

  function say(message) {
    if (!live) return;
    live.textContent = message;
  }

  // The site's own toast, used only when something needs a visible word.
  function toast(message) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function setMode(next) {
    mode = next;
    sheet.setAttribute('data-mode', next);
    if (next === 'card') {
      headTitle.textContent = T.title;
      headSub.textContent = T.subtitle;
      headSub.hidden = false;
    } else if (next === 'reminder') {
      headTitle.textContent = T.reminderTitle;
      headSub.textContent = T.subtitle;
      headSub.hidden = true;
      showCompanion(T.reminderBubble);
    } else if (next === 'success') {
      headTitle.textContent = T.successTitle;
      headSub.textContent = T.successSub;
      headSub.hidden = false;
      showSuccessCompanion();
    }
  }

  function showCompanion(text) {
    bubble.textContent = text;
    companion.classList.add('show');
    bubble.classList.add('show');
    lamp.classList.add('show');
  }

  function hideCompanion() {
    companion.classList.remove('show');
    bubble.classList.remove('show');
    lamp.classList.remove('show', 'is-lit');
  }

  // A one-off lamp line: it shows, then steps back so it never nags.
  function showTease(text) {
    if (!opened || mode === 'success') return;
    showCompanion(text);
    clearTimeout(teaseTimer);
    teaseTimer = setTimeout(() => { if (mode !== 'reminder') hideCompanion(); }, 3200);
  }

  // Success: the lamp stays on stage and warms up while the hadith shows
  // under it for a few seconds, then fades quietly.
  function showSuccessCompanion() {
    companion.classList.add('show');
    bubble.classList.remove('show');
    lamp.classList.add('show');
    requestAnimationFrame(() => lamp.classList.add('is-lit'));
    if (!hadithEl) return;
    hadithEl.classList.remove('fade');
    hadithEl.classList.add('show');
    hadithTimers.forEach(clearTimeout);
    hadithTimers = [
      setTimeout(() => hadithEl.classList.add('fade'), 4000),
      setTimeout(() => hadithEl.classList.remove('show', 'fade'), 4900)
    ];
  }

  function resetHadith() {
    hadithTimers.forEach(clearTimeout);
    hadithTimers = [];
    if (hadithEl) hadithEl.classList.remove('show', 'fade');
  }

  // After closing without sending, the lamp peeks up from the bottom edge
  // with one line, then slips away. It never blocks the page.
  function buildPeek() {
    if (peekEl) return;
    peekEl = document.createElement('div');
    peekEl.className = 'invite-peek';
    peekEl.setAttribute('aria-live', 'polite');
    const lampHtml = lamp ? lamp.innerHTML.replace(/invite-lamp-gold/g, 'invite-peek-gold').replace(/invite-lamp-flame/g, 'invite-peek-flame') : '';
    peekEl.innerHTML = '<p class="invite-peek-bubble"></p><div class="invite-peek-lamp">' + lampHtml + '</div>';
    document.body.appendChild(peekEl);
    peekBubble = $('.invite-peek-bubble', peekEl);
  }

  function peekTease(text) {
    if (peekUsed) return;
    peekUsed = true;
    buildPeek();
    if (!peekEl) return;
    // Float above whatever sits at the bottom of the screen (the player dock),
    // so the toast never covers a control that is in use.
    let lift = 0;
    $$('.player-dock, .recitation-bar, .focus-bar, .page-actions').forEach(el => {
      const rect = el.getBoundingClientRect();
      if (!rect.height || rect.bottom <= 0 || rect.top >= window.innerHeight) return;
      const visible = window.innerHeight - Math.max(rect.top, 0);
      if (visible > lift) lift = visible;
    });
    peekEl.style.bottom = Math.round(lift + 18) + 'px';
    peekBubble.textContent = text;
    peekEl.classList.add('show');
    clearTimeout(peekTimer);
    peekTimer = setTimeout(() => {
      if (!peekEl) return;
      peekEl.classList.remove('show');
      // once the toast has slipped away it leaves nothing behind: no lamp,
      // no bubble, no element on the page at all
      setTimeout(() => {
        if (!peekEl) return;
        peekEl.remove();
        peekEl = null;
        peekBubble = null;
      }, 540);
    }, 4600);
  }

  function focusable() {
    return $$('button, [href], input, [tabindex]:not([tabindex="-1"])', sheet).filter(el => !el.disabled && el.offsetParent !== null);
  }

  function open(which) {
    if (opened) { if (which === 'qr') openQrFull(); return; }
    opened = true;
    openAt = Date.now();
    copyCount = 0;
    shared = false;
    copiedOnce = false;
    reminderShown = false;
    themeTeased = false;
    Object.keys(seenThemes).forEach(key => { delete seenThemes[key]; });
    clearTimeout(teaseTimer);
    lastFocus = document.activeElement;
    layer.hidden = false;
    document.body.classList.add('dialog-open');
    setMode('card');
    hideCompanion();
    resetHadith();
    requestAnimationFrame(() => {
      layer.classList.add('open');
      // Focus the dialog itself, not a control: no ring flashes on the close
      // button, and a screen reader still lands inside the sheet.
      setTimeout(() => { try { sheet.focus({ preventScroll: true }); } catch (_) {} }, 320);
    });
    if (which === 'qr') setTimeout(openQrFull, 260);
  }

  function close() {
    if (!opened) return;
    // Closing before sharing or copying turns into the reminder once, so the
    // invite is never dropped by a stray tap.
    if (mode === 'card' && !shared && !copiedOnce && !reminderShown) {
      reminderShown = true;
      clearTimeout(reminderTimer);
      clearTimeout(teaseTimer);
      hideCompanion();
      setMode('reminder');
      return;
    }
    const teaseOnClose = mode !== 'success' && (Date.now() - openAt) > 2200;
    clearTimeout(reminderTimer);
    clearTimeout(teaseTimer);
    closeShare(true);
    closeQrFull(true);
    opened = false;
    layer.classList.add('closing');
    layer.classList.remove('open');
    resetHadith();
    if (teaseOnClose) peekTease(T.closeTease);
    closeTimer = setTimeout(() => {
      layer.classList.remove('closing');
      layer.hidden = true;
      const others = $$('.modal-layer:not([hidden]), #search-overlay:not([hidden]), .library-panel.open').length;
      if (!others) document.body.classList.remove('dialog-open');
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    }, 300);
  }

  function onCopied() {
    copiedOnce = true;
    say(T.copiedLive);
    showCompanion(T.bubbleAfterCopy);
    clearTimeout(reminderTimer);
    reminderTimer = setTimeout(() => {
      if (!opened || mode !== 'card') return;
      hideCompanion();
      reminderShown = true;
      setMode('reminder');
    }, 3800);
  }

  // The primary button: the phone's own share sheet when it exists, and our
  // own list of places when it does not.
  async function openShareOrNative() {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'مشكاة', text: T.shareMessage.trim(), url: INVITE_URL });
        markShared();
        return;
      } catch (error) {
        if (error && error.name === 'AbortError') return;
      }
    }
    openShare();
  }

  function markShared() {
    shared = true;
    closeShare(true);
    setTimeout(() => { if (opened) setMode('success'); }, 220);
  }

  function openQrFull() {
    if (!qrFull) return;
    qrFull.hidden = false;
    requestAnimationFrame(() => qrFull.classList.add('open'));
    setTimeout(() => { try { qrFull.focus({ preventScroll: true }); } catch (_) {} }, 240);
  }

  function closeQrFull(immediate) {
    if (!qrFull || qrFull.hidden) return;
    qrFull.classList.remove('open');
    if (immediate) { qrFull.hidden = true; return; }
    setTimeout(() => { qrFull.hidden = true; }, 260);
  }

  function openShare() {
    if (!share) return;
    share.hidden = false;
    requestAnimationFrame(() => share.classList.add('open'));
    setTimeout(() => { try { share.focus({ preventScroll: true }); } catch (_) {} }, 220);
  }

  function closeShare(immediate) {
    if (!share || share.hidden) return;
    share.classList.remove('open');
    if (immediate) { share.hidden = true; return; }
    setTimeout(() => { share.hidden = true; }, 380);
  }

  function launch(url, external) {
    if (external) {
      const win = window.open(url, '_blank', 'noopener');
      if (!win) location.href = url;
      return;
    }
    location.href = url;
  }

  async function shareTo(target) {
    const message = SHARE_TEXT;
    if (target === 'copy') {
      const ok = await copyText(message);
      if (!ok) { say(T.copyFailed); toast(T.copyFailed); closeShare(); return; }
      copyCount++;
      closeShare();
      setTimeout(() => {
        if (!opened) return;
        setMode('card');
        onCopied();
        if (copyCount === 2 || copyCount === 3) showTease(T.copyTease);
      }, 220);
      return;
    }
    if (target === 'whatsapp') {
      launch('https://wa.me/?text=' + encodeURIComponent(message), true);
    } else if (target === 'telegram') {
      launch('https://t.me/share/url?url=' + encodeURIComponent(INVITE_URL) + '&text=' + encodeURIComponent(T.shareMessage.trim()), true);
    } else if (target === 'messages') {
      launch('sms:?&body=' + encodeURIComponent(message), false);
    } else if (target === 'more') {
      if (navigator.share) {
        try {
          await navigator.share({ title: 'مشكاة', text: T.shareMessage.trim(), url: INVITE_URL });
        } catch (error) {
          closeShare();
          return;
        }
      } else {
        const ok = await copyText(message);
        if (!ok) { say(T.copyFailed); toast(T.copyFailed); closeShare(); return; }
        copyCount++;
        closeShare();
        setTimeout(() => {
          if (!opened) return;
          setMode('card');
          onCopied();
        }, 220);
        return;
      }
    }
    markShared();
  }

  function wire() {
    $$('[data-invite-open]').forEach(btn => btn.addEventListener('click', event => {
      event.preventDefault();
      open(btn.dataset.inviteOpen === 'qr' ? 'qr' : 'card');
    }));
    $('.invite-close', sheet).addEventListener('click', close);
    $('.invite-scrim', layer).addEventListener('click', () => {
      if (share && !share.hidden) { closeShare(); return; }
      if (qrFull && !qrFull.hidden) { closeQrFull(); return; }
      close();
    });
    shareOpenBtn.addEventListener('click', openShareOrNative);
    $('#invite-qr-open').addEventListener('click', openQrFull);
    $('#invite-send-now').addEventListener('click', openShareOrNative);
    $('#invite-later').addEventListener('click', close);
    $('#invite-done').addEventListener('click', close);
    $('.invite-close', qrFull).addEventListener('click', () => closeQrFull());
    $('#invite-qr-full-copy').addEventListener('click', async () => {
      const ok = await copyText(SHARE_TEXT);
      say(ok ? T.copiedLive : T.copyFailed);
    });
    $$('.invite-share-row', share).forEach(row => row.addEventListener('click', () => shareTo(row.dataset.share)));
    $('.invite-share-scrim', share) && $('.invite-share-scrim', share).addEventListener('click', () => closeShare());
    $$('.invite-swatch').forEach(btn => btn.addEventListener('click', () => {
      applyTheme(btn.dataset.theme);
      saveTheme(btn.dataset.theme);
      seenThemes[btn.dataset.theme] = true;
      if (!themeTeased && Object.keys(seenThemes).length >= THEMES.length) {
        themeTeased = true;
        showTease(T.themeTease);
      }
    }));
    document.addEventListener('keydown', event => {
      if (!opened) return;
      if (event.key === 'Escape') {
        if (share && !share.hidden) { closeShare(); return; }
        if (qrFull && !qrFull.hidden) { closeQrFull(); return; }
        close();
        return;
      }
      if (event.key !== 'Tab') return;
      const scope = (qrFull && !qrFull.hidden) ? qrFull : sheet;
      const items = $$('button, [href], input, [tabindex]:not([tabindex="-1"])', scope).filter(el => !el.disabled && el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    document.addEventListener('click', event => {
      if (!opened) return;
      if (event.target.closest('[data-invite-open]')) return;
    });
  }

  function fillStaticText() {
    headTitle.textContent = T.title;
    headSub.textContent = T.subtitle;
    $('.invite-hint').textContent = T.hint;
    $('#invite-qr-open span').textContent = T.qrButton;
    $('#invite-share-open span').textContent = T.shareButton;
    $('#invite-send-now span').textContent = T.sendNow;
    $('#invite-later').textContent = T.later;
    $('#invite-done').textContent = T.done;
    $('.invite-share-head h3').textContent = T.shareTitle;
    $('.invite-share-head p').textContent = T.shareSub;
    const shareLabels = { whatsapp: T.whatsapp, telegram: T.telegram, messages: T.messages, copy: T.copyLink, more: T.more };
    $$('.invite-share-row', share).forEach(row => {
      row.querySelector('strong').textContent = shareLabels[row.dataset.share] || row.dataset.share;
    });
    $('.invite-qr-full-head h3').textContent = T.qrFullTitle;
    $('.invite-qr-full-hint').textContent = T.qrFullHint;
    $('#invite-qr-full-copy span').textContent = T.copyButton;
    $('.invite-card-sub').textContent = T.cardSub;
    $('.invite-card-foot span:first-child').textContent = T.cardCode;
    $('.invite-card-foot span:last-child').textContent = T.cardScan;
    $('.invite-qr-full-foot span:first-child').textContent = location.host;
    $('.invite-qr-full-foot span:last-child').textContent = T.cardCode;
    $('.invite-themes').setAttribute('aria-label', T.themeLabel);
    if (hadithEl) {
      $('.invite-hadith-text', hadithEl).textContent = T.hadith;
      $('.invite-hadith-src', hadithEl).textContent = T.hadithSrc;
    }
    $$('[data-invite-open]').forEach(btn => {
      btn.setAttribute('aria-label', T.openLabel);
      const span = btn.querySelector('span');
      if (span) span.textContent = T.openLabel;
    });
    $('.invite-close', sheet).setAttribute('aria-label', T.closeLabel);
    $('.invite-close', qrFull).setAttribute('aria-label', T.closeQrLabel);
    $$('.invite-swatch').forEach(btn => {
      const theme = themeById(btn.dataset.theme);
      btn.setAttribute('aria-label', LANG === 'en' ? theme.en : theme.ar);
      btn.title = LANG === 'en' ? theme.en : theme.ar;
    });
  }

  function init() {
    layer = $('#invite-layer');
    if (!layer) return;
    sheet = $('.invite-sheet', layer);
    card = $('.invite-card', layer);
    qrPanel = $('.invite-qr-panel', card);
    qrSvg = $('svg', qrPanel);
    qrFull = $('#invite-qr-full');
    qrFullSvg = $('#invite-qr-full .invite-qr-panel svg');
    share = $('#invite-share');
    companion = $('.invite-companion', layer);
    bubble = $('.invite-bubble', layer);
    lamp = $('.invite-lamp', layer);
    live = $('#invite-live');
    shareOpenBtn = $('#invite-share-open');
    hadithEl = $('.invite-hadith', layer);
    headTitle = $('.invite-head h2');
    headSub = $('.invite-head p');

    fillStaticText();
    buildQr();
    applyTheme(readTheme());
    wire();

    const params = new URLSearchParams(location.search);
    const invite = params.get('invite');
    if (invite) {
      try { localStorage.setItem('mishkat.tutorialDone.v1', 'true'); } catch (_) {}
      const start = () => open(invite === 'qr' ? 'qr' : 'card');
      if (document.readyState === 'complete') setTimeout(start, 260);
      else window.addEventListener('load', () => setTimeout(start, 260), { once: true });
    }
    window.MishkatInvite = { open: open, close: close };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
