/* ============================================================
   Mishkat — a one-time explainer for «الورد اليومي».
   Shown once per browser (localStorage, no cookies, no tracking),
   anchored to the ward button, dismissible with the X, «تمام» or Esc.
   It never changes the page layout: it is a fixed card next to the button.
   ============================================================ */
(function () {
  'use strict';

  const KEY = 'mishkat.ward.intro.v1';
  try { if (localStorage.getItem(KEY)) return; } catch (_) { return; }

  const pick = () => ['.nav-link-ward', '.ward-cta']
    .map((sel) => document.querySelector(sel))
    .find((el) => el && el.getBoundingClientRect().width > 0);
  const target = pick();
  if (!target) return;

  const card = document.createElement('div');
  card.className = 'ward-intro';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'تعريف بالورد اليومي');
  card.innerHTML =
    '<button class="ward-intro-close" type="button" aria-label="إغلاق">×</button>' +
    '<span class="ward-intro-eyebrow">جديد في مشكاة</span>' +
    '<strong>الورد اليومي</strong>' +
    '<p>حدّد وردك كل يوم، اختار خطة ختمة، وخُد تذكير في الوقت اللي يناسبك.</p>' +
    '<div class="ward-intro-actions">' +
    '<a href="ward.html">افتح الورد</a>' +
    '<button type="button" data-done>تمام</button>' +
    '</div>';

  function place() {
    // On phones the ward button can sit far above the reader, so the card docks
    // above the player bar instead of chasing an off-screen anchor.
    if (window.innerWidth <= 900) {
      const dock = document.querySelector('.player-dock');
      const lift = dock ? Math.round(window.innerHeight - dock.getBoundingClientRect().top) + 14 : 96;
      card.style.left = '12px';
      card.style.right = '12px';
      card.style.width = 'auto';
      card.style.top = 'auto';
      card.style.bottom = lift + 'px';
      return;
    }
    card.style.bottom = 'auto';
    card.style.right = 'auto';
    const r = target.getBoundingClientRect();
    const width = Math.min(292, window.innerWidth - 24);
    let left = r.left + r.width / 2 - width / 2;
    left = Math.max(12, Math.min(window.innerWidth - width - 12, left));
    let top = r.bottom + 10;
    const height = card.offsetHeight || 150;
    if (top + height > window.innerHeight - 12) top = Math.max(12, r.top - height - 10);
    card.style.width = width + 'px';
    card.style.left = Math.round(left) + 'px';
    card.style.top = Math.round(top) + 'px';
  }

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    try { localStorage.setItem(KEY, '1'); } catch (_) {}
    card.classList.remove('is-open');
    window.removeEventListener('resize', place);
    window.removeEventListener('scroll', place, true);
    document.removeEventListener('keydown', onKey);
    setTimeout(() => card.remove(), 240);
  }
  function onKey(event) { if (event.key === 'Escape') close(); }

  // The home page runs its own guided tour on a first visit; wait for it to end
  // so two onboarding cards never compete for the same screen.
  function start() {
    document.body.appendChild(card);
    place();
    requestAnimationFrame(() => card.classList.add('is-open'));
    card.querySelector('.ward-intro-close').addEventListener('click', close);
    card.querySelector('[data-done]').addEventListener('click', close);
    card.querySelector('a').addEventListener('click', () => {
      try { localStorage.setItem(KEY, '1'); } catch (_) {}
    });
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
  }

  const tourOpen = () => !!document.querySelector('.tour-card');
  // Give the home tour time to appear before deciding, then wait it out.
  setTimeout(() => {
    if (!tourOpen()) { start(); return; }
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (!tourOpen()) { clearInterval(timer); start(); }
      else if (tries > 90) clearInterval(timer);
    }, 800);
  }, 1800);
})();
