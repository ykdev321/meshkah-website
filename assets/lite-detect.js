/* Lite Mode runtime detection.
   The inline head script turns Lite Mode on from quick device signals, but some
   browsers hide or round those signals (for example Brave can mask
   hardwareConcurrency/deviceMemory), and a 4 GB / 4-thread laptop sits exactly
   on the old thresholds. So when the user has not chosen a preference and Lite
   Mode is still off, measure the real frame speed for the first seconds and
   switch Lite Mode on if the device is clearly struggling.
   The user's explicit choice (?lite=1 / ?lite=0, saved in localStorage) always wins. */
(function () {
  'use strict';
  try {
    const KEY = 'mishkat.lite.v1';
    const saved = localStorage.getItem(KEY);
    if (saved === '1' || saved === '0') return; // explicit choice, never overridden
    const root = document.documentElement;
    if (root.classList.contains('lite')) return; // device signals already turned it on
    if (!window.requestAnimationFrame) return;
    let frames = 0, slow = 0, start = 0, last = 0;
    function finish(now) {
      const fps = frames / ((now - start) / 1000);
      // Clearly struggling: under ~30 fps on average AND repeated frames above 100 ms.
      if (fps < 30 && slow >= 2) root.classList.add('lite');
    }
    function tick(now) {
      if (!start) { start = now; last = now; requestAnimationFrame(tick); return; }
      const delta = now - last;
      last = now;
      frames++;
      if (delta > 100) slow++;
      if (now - start < 2500) requestAnimationFrame(tick);
      else finish(now);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => requestAnimationFrame(tick));
    else requestAnimationFrame(tick);
  } catch (_) { /* detection is optional */ }
})();
