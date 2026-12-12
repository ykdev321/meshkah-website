// Mishkat v8.7 — pinned text. The Quran text, mushaf page layouts, tafsir and hadith are served from a permanent
// cache (PINNED_CACHE) only after their SHA-256 matches data/integrity/manifest.json, and are never refreshed or edited.
// The manifest itself is pinned by MANIFEST_SHA256 below (written by tools/build-integrity.py).
const CACHE_NAME = 'mishkat-app-v8-7-0-pinned';
const PINNED_CACHE = 'mishkat-pinned-v1';
const MANIFEST_SHA256 = 'e5163b26e798428dfb983b427edcba48dd2e6d709dd55c8ba44b5d5ef746de35';
const MANIFEST_PATH = 'data/integrity/manifest.json';
const APP_FILES = [
  './','./index.html','./player.html','./about.html','./privacy.html','./hadith.html','./tafsir.html','./assets/styles.css','./assets/app.js','./assets/i18n.js','./assets/i18n.css','./assets/i18n-names.js','./assets/i18n-dict-ui.js','./assets/i18n-dict-dyn.js','./assets/i18n-dict-surah.js','./assets/audio-continuity.js','./assets/about.js','./assets/hadith.js','./assets/tafsir.js','./assets/pinned-data.js','./assets/lite-detect.js','./assets/qr.js','./assets/invite.js','./assets/invite.css','./assets/ward.js','./assets/ward-intro.js','./assets/ward-pick.js','./assets/ward.css','./ward.html',
  './assets/fonts/readex-pro-ar.woff2','./assets/fonts/readex-pro-latin.woff2','./assets/fonts/amiri-400-ar.woff2','./assets/fonts/amiri-700-ar.woff2','./assets/fonts/noto-naskh-arabic-ar.woff2',
  './manifest.webmanifest','./icons/favicon.svg','./icons/logo-mishkat.png','./icons/logo-mishkat-256.png','./icons/og-cover.jpg'
];
const BASE = new URL(self.registration.scope);
const JSON_TYPE = 'application/json; charset=utf-8';
const PROTECTED_RE = /^data\/(quran\.json|verse-to-page\.json|pages\/page-\d{3}\.json|tafsir\/[\w.-]+\.json|hadith\/(ara-[\w.-]+\.min\.json|nawawi40\.json)|translations\/[\w.-]+\/\d{3}\.json|integrity\/chunks\.json)$/;
function relOf(rawUrl){
  const u=new URL(rawUrl);
  if(u.origin!==self.location.origin||!u.pathname.startsWith(BASE.pathname))return null;
  return u.pathname.slice(BASE.pathname.length);
}
function keyUrl(rel){return new URL(rel,BASE).href}
async function sha256Hex(buf){
  const digest=await crypto.subtle.digest('SHA-256',buf);
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
function mk(buf,hash){
  const headers={'Content-Type':JSON_TYPE};
  if(hash)headers['X-Mishkat-Sha256']=hash;
  return new Response(buf,{status:200,headers});
}
class IntegrityError extends Error{}
let manifestPromise=null;
function getManifest(){
  if(!manifestPromise)manifestPromise=loadManifest().catch(error=>{manifestPromise=null;throw error});
  return manifestPromise;
}
async function loadManifest(){
  if(!MANIFEST_SHA256)throw new IntegrityError('manifest pin missing');
  const cache=await caches.open(PINNED_CACHE),key=keyUrl(MANIFEST_PATH);
  const hit=await cache.match(key);
  if(hit){
    const buf=await hit.arrayBuffer();
    if(await sha256Hex(buf)===MANIFEST_SHA256)return {json:JSON.parse(new TextDecoder().decode(buf)),buf};
    await cache.delete(key);
  }
  let lastError;
  for(const mode of ['no-cache','reload']){
    try{
      const response=await fetch(key,{cache:mode});
      if(!response.ok)throw new Error(`manifest HTTP ${response.status}`);
      const buf=await response.arrayBuffer();
      if(await sha256Hex(buf)!==MANIFEST_SHA256)throw new IntegrityError('manifest hash mismatch');
      await cache.put(key,mk(buf.slice(0),MANIFEST_SHA256));
      return {json:JSON.parse(new TextDecoder().decode(buf)),buf};
    }catch(error){lastError=error}
  }
  throw lastError;
}
async function legacyCopy(key,entry){
  // Copies saved by older versions of the site are reused only when their bytes match the pinned hash.
  const names=await caches.keys();
  for(const name of names){
    if(name===PINNED_CACHE||!(name.startsWith('mishkat-app-')||name==='mishkat-tafsir-v1'||name==='mishkat-hadith-local-v2'))continue;
    try{
      const cache=await caches.open(name),hit=await cache.match(key);
      if(!hit)continue;
      const buf=await hit.arrayBuffer();
      if(buf.byteLength===entry.size&&await sha256Hex(buf)===entry.sha256)return buf;
    }catch(_){}
  }
  return null;
}
const inflight=new Map();
async function pinnedBytes(rel,entry,allowLegacy){
  const cache=await caches.open(PINNED_CACHE),key=keyUrl(rel);
  const hit=await cache.match(key);
  if(hit){
    const buf=await hit.arrayBuffer();
    if(buf.byteLength===entry.size&&await sha256Hex(buf)===entry.sha256)return buf;
    await cache.delete(key); // damaged copy: drop it and fetch a verified one
  }
  if(allowLegacy){
    const old=await legacyCopy(key,entry);
    if(old){try{await cache.put(key,mk(old.slice(0),entry.sha256))}catch(_){}return old}
  }
  let lastError=new IntegrityError('integrity check failed');
  for(const mode of ['no-cache','reload']){
    let response;
    try{response=await fetch(key,{cache:mode})}catch(error){throw error}
    if(!response.ok){lastError=new Error(`HTTP ${response.status}`);continue}
    const buf=await response.arrayBuffer();
    if(buf.byteLength===entry.size&&await sha256Hex(buf)===entry.sha256){
      try{await cache.put(key,mk(buf.slice(0),entry.sha256))}catch(_){}
      return buf;
    }
    lastError=new IntegrityError(`hash mismatch for ${rel}`);
  }
  throw lastError;
}
function pinnedBytesOnce(rel,entry){
  if(!inflight.has(rel)){
    const job=pinnedBytes(rel,entry,true).finally(()=>inflight.delete(rel));
    inflight.set(rel,job);
  }
  return inflight.get(rel).then(buf=>buf.slice(0));
}
async function handleProtected(request,rel){
  let manifest;
  try{manifest=await getManifest()}
  catch(error){return new Response('pinned manifest unavailable',{status:503})}
  const entry=manifest.json.files[rel];
  if(!entry)return fetch(request);
  try{return mk(await pinnedBytesOnce(rel,entry),entry.sha256)}
  catch(error){
    if(error instanceof IntegrityError)return new Response('integrity check failed',{status:502});
    throw error;
  }
}
async function migrateLegacy(){
  const {json}=await getManifest();
  const pinned=await caches.open(PINNED_CACHE);
  for(const name of await caches.keys()){
    if(name===PINNED_CACHE||!(name.startsWith('mishkat-app-')||name==='mishkat-tafsir-v1'||name==='mishkat-hadith-local-v2'))continue;
    const cache=await caches.open(name);
    for(const request of await cache.keys()){
      const rel=relOf(request.url);
      if(!rel||!PROTECTED_RE.test(rel))continue;
      const entry=json.files[rel];
      if(!entry||await pinned.match(keyUrl(rel)))continue;
      try{
        const buf=await (await cache.match(request)).arrayBuffer();
        if(buf.byteLength===entry.size&&await sha256Hex(buf)===entry.sha256)await pinned.put(keyUrl(rel),mk(buf.slice(0),entry.sha256));
      }catch(_){}
    }
  }
}
// Large offline data is saved later, when the page asks for it after it has settled,
// so the first visit on a weak phone is not slowed down by the install step.
const DATA_FILES = ['./data/quran.json','./data/reciters.json','./data/verse-to-page.json','./data/tafsir/index.json','./data/hadith/ara-nawawi.min.json'];
self.addEventListener('install', event => {
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_NAME);
    for(const file of APP_FILES){try{await cache.add(file)}catch(error){console.warn(`Could not cache ${file}:`,error)}}
  })());
  self.skipWaiting();
});
self.addEventListener('message', event => {
  if(!event.data||event.data.type!=='precache-data')return;
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_NAME);
    let manifest=null;
    try{manifest=(await getManifest()).json}catch(error){console.warn('Pinned manifest unavailable:',error)}
    for(const file of DATA_FILES){
      try{
        const rel=file.replace(/^\.\//,'');
        const entry=manifest&&manifest.files[rel];
        if(entry){await pinnedBytesOnce(rel,entry);continue}
        if(!(await cache.match(file)))await cache.add(file);
      }catch(error){console.warn(`Could not cache ${file}:`,error)}
    }
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async()=>{
    let migrated=false;
    try{await migrateLegacy();migrated=true}catch(error){console.warn('Pinned migration skipped:',error)}
    const keys=await caches.keys();
    // Old shell caches are removed only after their verified text copies were adopted by the pinned cache.
    await Promise.all(keys.filter(key => (migrated&&key.startsWith('mishkat-app-')&&key!==CACHE_NAME) || key === 'mishkat-quran-v3' || key === 'mishkat-hadith-local-v1').map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin)return;
  if(request.headers.has('range'))return;
  const rel=relOf(request.url);
  if(rel===MANIFEST_PATH){
    event.respondWith((async()=>{
      try{const {buf}=await getManifest();return mk(buf.slice(0),MANIFEST_SHA256)}
      catch(error){return new Response('pinned manifest unavailable',{status:503})}
    })());
    return;
  }
  if(rel&&PROTECTED_RE.test(rel)){event.respondWith(handleProtected(request,rel));return}
  if(rel&&rel.startsWith('data/chunks/'))return;
  if(url.pathname.includes('/data/')){
    // Quran, reciter and page-index data are corrected rarely but must not stay
    // stale: serve the saved copy at once, then refresh it in the background so
    // a correction reaches returning visitors without a cache-name bump.
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE_NAME),cached=await cache.match(request);
      const refresh=(async()=>{
        try{
          const response=await fetch(request);
          if(response.ok){try{await cache.put(request,response.clone())}catch(_){}}
          return response;
        }catch(error){ if(cached)return cached; throw error; }
      })();
      if(cached){event.waitUntil(refresh);return cached;}
      return refresh;
    })());
    return;
  }
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE_NAME);
    try{const response=await fetch(request);if(response.ok){try{await cache.put(request,response.clone())}catch(_){}}return response}
    catch(error){const cached=await cache.match(request);if(cached)return cached;throw error}
  })());
});
