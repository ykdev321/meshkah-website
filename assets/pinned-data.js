/* Mishkat pinned text — slow background filling of the permanent text cache.
 *
 * The Quran text, mushaf page layouts, tafsir and hadith are static files that never change.
 * The service worker already pins any of them the first time it is read (after a SHA-256 check).
 * This module also fills the rest of the permanent cache in the background, in very small
 * pieces: about 1 MB every 10 minutes while the site is open (data/chunks/ holds 1 MB slices).
 *
 * Progress is saved in IndexedDB after every chunk, in the same transaction as the chunk itself.
 * If the page is closed in the middle of a download, nothing half-written is kept and the next
 * visit continues from the last saved chunk. Each chunk is checked against its SHA-256, and the
 * finished file is checked against the pinned manifest before it enters the permanent cache.
 *
 * All the knobs are in CONFIG below (the only place to change the pace).
 */
(() => {
  'use strict';

  const CONFIG = Object.freeze({
    intervalMinutes: 10,     // wait between two ticks (user's choice: 1 MB every 10 minutes)
    bytesPerTick: 1048576,   // how much text one tick may download (1 MB); small files share a tick
    maxChunksPerTick: 200,   // safety cap on how many chunk requests one tick may make
    startDelayMs: 8000,      // wait after page load before the first check
    checkEveryMs: 60000,     // how often an open page checks whether the next chunk is due
    // Fill order: first the Quran text, then the page layouts, then hadith, then tafsir.
    order: [/^data\/quran\.json$/, /^data\/verse-to-page\.json$/, /^data\/pages\//, /^data\/hadith\//, /^data\/translations\//, /^data\/tafsir\//]
  });

  const PINNED_CACHE = 'mishkat-pinned-v1';
  const DB_NAME = 'mishkat-pinned-progress';
  const MANIFEST_PATH = 'data/integrity/manifest.json';
  const CHUNKS_PATH = 'data/integrity/chunks.json';

  if (!('serviceWorker' in navigator) || !('indexedDB' in window) || !((v1) => v1 == null ? undefined : v1.subtle)(window.crypto) || !('caches' in window)) return;

  const abs = rel => new URL(rel, document.baseURI).href;
  const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
  const sha256 = async buf => hex(await crypto.subtle.digest('SHA-256', buf));
  const log = (...args) => console.info('[pinned]', ...args);

  let dbPromise = null;
  function openDb() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          db.createObjectStore('progress', { keyPath: 'path' });
          db.createObjectStore('chunks');
          db.createObjectStore('meta');
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => { dbPromise = null; reject(request.error); };
      });
    }
    return dbPromise;
  }
  const wrap = request => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  async function dbGet(store, key) { const db = await openDb(); return wrap(db.transaction(store).objectStore(store).get(key)); }
  async function dbAll(store) { const db = await openDb(); return wrap(db.transaction(store).objectStore(store).getAll()); }
  async function dbTx(stores, fn) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, 'readwrite');
      let result;
      try { result = fn(...stores.map(name => tx.objectStore(name))); } catch (error) { try { tx.abort(); } catch (_) {} reject(error); return; }
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('transaction aborted'));
    });
  }

  let docsPromise = null;
  function loadDocs() {
    // Both documents go through the service worker, which only returns bytes matching the pinned hash.
    if (!docsPromise) {
      docsPromise = (async () => {
        if (!navigator.serviceWorker.controller) throw new Error('service worker not controlling this page yet');
        const [m, c] = await Promise.all([fetch(abs(MANIFEST_PATH)), fetch(abs(CHUNKS_PATH))]);
        if (!m.ok || !c.ok) throw new Error(`integrity documents unavailable (${m.status}/${c.status})`);
        const manifest = await m.json();
        const chunks = await c.json();
        const expected = ((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2.sha256)(v1[CHUNKS_PATH]))(manifest.files);
        if (!expected || chunks.version !== 1) throw new Error('integrity documents inconsistent');
        return { manifest, chunks };
      })().catch(error => { docsPromise = null; throw error; });
    }
    return docsPromise;
  }

  function orderedPaths(chunksDoc) {
    const rank = path => { const i = CONFIG.order.findIndex(re => re.test(path)); return i < 0 ? CONFIG.order.length : i; };
    return Object.keys(chunksDoc.files).sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1));
  }

  async function isPinned(cache, path, entry) {
    const hit = await cache.match(abs(path));
    return Boolean(hit && hit.headers.get('x-mishkat-sha256') === entry.sha256);
  }

  async function clearProgress(path) {
    await dbTx(['progress', 'chunks'], (progress, chunks) => {
      progress.delete(path);
      chunks.delete(IDBKeyRange.bound(`${path}#`, `${path}#\uffff`));
    });
  }

  async function finalize(cache, path, entry) {
    const progress = await dbGet('progress', path);
    const count = entry.chunks.length;
    const parts = [];
    let total = 0;
    for (let i = 0; i < count; i++) {
      const part = await dbGet('chunks', `${path}#${i}`);
      if (!(part instanceof ArrayBuffer)) { log('missing saved chunk, restarting', path, i); await clearProgress(path); return false; }
      parts.push(new Uint8Array(part)); total += part.byteLength;
    }
    const whole = new Uint8Array(total);
    let at = 0;
    for (const part of parts) { whole.set(part, at); at += part.length; }
    if (total !== entry.size || await sha256(whole.buffer) !== entry.sha256) {
      log('assembled file failed the SHA-256 check, discarded', path);
      await clearProgress(path);
      const failures = (Number(await dbGet('meta', 'integrityFailures')) || 0) + 1;
      await dbTx(['meta'], meta => meta.put(failures, 'integrityFailures'));
      return false;
    }
    await cache.put(abs(path), new Response(whole.buffer, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Mishkat-Sha256': entry.sha256 } }));
    await clearProgress(path);
    log('pinned', path, `${entry.size} bytes`, progress ? '' : '(no saved progress)');
    return true;
  }

  async function fetchChunk(path, entry, index, chunkBytes) {
    const id = entry.id;
    const url = abs(`data/chunks/${id}/${String(index).padStart(5, '0')}.bin`);
    const wanted = Math.min(chunkBytes, entry.size - index * chunkBytes);
    let lastError;
    for (const cacheMode of ['no-store', 'reload']) {
      try {
        const response = await fetch(url, { cache: cacheMode });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const buf = await response.arrayBuffer();
        if (buf.byteLength !== wanted) throw new Error(`chunk size ${buf.byteLength} != ${wanted}`);
        if (await sha256(buf) !== entry.chunks[index]) throw new Error('chunk SHA-256 mismatch');
        return buf;
      } catch (error) { lastError = error; }
    }
    throw lastError;
  }

  let running = false;
  async function tick(options = {}) {
    const force = options === true || Boolean(options.force);
    if (running) return { skipped: 'busy' };
    if (((v1) => v1 == null ? undefined : v1.saveData)(navigator.connection) && !force) return { skipped: 'data-saver' };
    running = true;
    try {
      const work = async () => {
        const { manifest, chunks } = await loadDocs();
        const cache = await caches.open(PINNED_CACHE);
        const chunkBytes = chunks.chunkBytes;
        // 1) Any file whose last chunk was saved but not yet assembled is finished first (no download needed).
        const progressRows = await dbAll('progress');
        for (const row of progressRows) {
          const entry = chunks.files[row.path];
          if (!entry || row.sha256 !== entry.sha256) { await clearProgress(row.path); continue; }
          if (await isPinned(cache, row.path, entry)) { await clearProgress(row.path); continue; }
          if (row.next >= entry.chunks.length) await finalize(cache, row.path, entry);
        }
        // 2) Is the next chunk due?
        const last = Number(await dbGet('meta', 'lastChunkAt')) || 0;
        const now = Date.now();
        const due = force || !last || last > now + 3600000 || now - last >= CONFIG.intervalMinutes * 60000;
        if (!due) return { skipped: 'not-due', nextDueAt: last + CONFIG.intervalMinutes * 60000 };
        // 3) Fill this tick's byte budget, moving on to the next file whenever one is finished.
        const pending = [];
        for (const path of orderedPaths(chunks)) {
          const entry = chunks.files[path];
          if (((v1) => v1 == null ? undefined : v1.sha256)(manifest.files[path]) !== entry.sha256) continue;
          if (await isPinned(cache, path, entry)) continue;
          pending.push(path);
        }
        if (!pending.length) return { done: true };
        const budget = CONFIG.bytesPerTick;
        let fetched = 0, filesDone = 0, requests = 0, lastTarget = null, lastRow = null, lastOf = 0;
        for (const target of pending) {
          if (fetched >= budget || requests >= CONFIG.maxChunksPerTick) break;
          const entry = chunks.files[target];
          let row = await dbGet('progress', target);
          if (!row || row.sha256 !== entry.sha256 || row.next > entry.chunks.length) row = { path: target, sha256: entry.sha256, next: 0 };
          while (row.next < entry.chunks.length && fetched < budget && requests < CONFIG.maxChunksPerTick) {
            const index = row.next;
            const buf = await fetchChunk(target, entry, index, chunkBytes);
            const savedAt = Date.now();
            const nextRow = { path: target, sha256: entry.sha256, next: index + 1 };
            // One transaction: the chunk and the progress pointer are saved together or not at all.
            await dbTx(['progress', 'chunks', 'meta'], (progress, store, meta) => {
              store.put(buf, `${target}#${index}`);
              progress.put(nextRow);
              meta.put(savedAt, 'lastChunkAt');
            });
            row = nextRow; fetched += buf.byteLength; requests++; lastTarget = target;
          }
          lastTarget = target; lastRow = row; lastOf = entry.chunks.length;
          if (row.next >= entry.chunks.length && await finalize(cache, target, entry)) filesDone++;
        }
        return { bytes: fetched, filesDone, pendingBefore: pending.length, path: lastTarget, chunk: lastRow ? lastRow.next : 0, of: lastOf };
      };
      if (((v1) => v1 == null ? undefined : v1.request)(navigator.locks)) {
        const out = await navigator.locks.request('mishkat-pinned-tick', { ifAvailable: true }, lock => lock ? work() : { skipped: 'other-tab' });
        return out;
      }
      return await work();
    } catch (error) {
      log('tick failed (will retry later):', ((v1) => v1 == null ? undefined : v1.message)(error) || error);
      return { error: String(((v1) => v1 == null ? undefined : v1.message)(error) || error) };
    } finally { running = false; }
  }

  async function persistenceState() {
    try { return Boolean(await ((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2())(v1.persisted))(navigator.storage)); } catch (_) { return false; }
  }

  async function status() {
    const { manifest, chunks } = await loadDocs();
    const cache = await caches.open(PINNED_CACHE);
    let pinnedFiles = 0, pinnedBytes = 0, totalBytes = 0, remainingChunks = 0, remainingBytes = 0;
    const progress = new Map((await dbAll('progress')).map(r => [r.path, r]));
    for (const path of Object.keys(chunks.files)) {
      const entry = chunks.files[path];
      totalBytes += entry.size;
      if (await isPinned(cache, path, entry)) { pinnedFiles++; pinnedBytes += entry.size; }
      else {
        remainingChunks += entry.chunks.length - Math.min(entry.chunks.length, ((v1) => v1 == null ? undefined : v1.next)(progress.get(path)) || 0);
        const saved = Math.min(entry.chunks.length, ((v1) => v1 == null ? undefined : v1.next)(progress.get(path)) || 0) * chunks.chunkBytes;
        remainingBytes += Math.max(0, entry.size - saved);
      }
    }
    const last = Number(await dbGet('meta', 'lastChunkAt')) || 0;
    return {
      files: Object.keys(chunks.files).length, pinnedFiles, pinnedBytes, totalBytes,
      remainingChunks, remainingBytes, intervalMinutes: CONFIG.intervalMinutes, bytesPerTick: CONFIG.bytesPerTick,
      etaDays: Math.round(remainingBytes / CONFIG.bytesPerTick * CONFIG.intervalMinutes / 1440 * 10) / 10,
      lastChunkAt: last, nextDueAt: last ? last + CONFIG.intervalMinutes * 60000 : 0,
      persisted: await persistenceState()
    };
  }

  window.MishkatPinned = Object.freeze({ tick, status, config: CONFIG });

  function start() {
    // Ask the browser to keep this cache and not evict it. Best effort: the browser may refuse,
    // and the visitor can still clear site data at any time.
    ((v1) => v1 == null ? undefined : ((v2) => v2 == null ? undefined : v2().then(ok => log('persistent storage', ok ? 'granted' : 'not granted')).catch(() => {}))(v1.persist))(navigator.storage);
    const run = () => { if (navigator.serviceWorker.controller) tick(); };
    setTimeout(() => {
      navigator.serviceWorker.ready.then(run).catch(() => {});
      setInterval(run, CONFIG.checkEveryMs);
    }, CONFIG.startDelayMs);
  }
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
})();
