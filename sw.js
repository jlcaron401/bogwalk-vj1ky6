// Offline cache: the app, the map data and every map tile, so the app works on the property with no service.
// Bump VERSION whenever any file changes so phones pick up the new copy next time they open it online.
// Tiles already on the phone are reused from the old cache, so an update only downloads what changed.
// build_walk_app.py writes a new TILES_REV into precache.js whenever it rebuilds the tiles, which forces a fresh download.
importScripts('precache.js');
const VERSION = 'bogwalk-2026-12-12b';
const CORE = self.CORE;
const LEGACY_REV = 'nh6-2026-11-24';                     // caches made before the marker existed hold this tile set
const TILES_REV = self.TILES_REV || LEGACY_REV;
const REV_KEY = '__tiles_rev__';

async function reusable() {                               // older app caches holding this same tile set
  const out = [];
  for (const k of await caches.keys()) {
    if (k === VERSION || !k.startsWith('bogwalk-')) continue;
    const c = await caches.open(k), m = await c.match(REV_KEY);
    if ((m ? await m.text() : LEGACY_REV) === TILES_REV) out.push(c);
  }
  return out;
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })));   // skip the browser's HTTP cache so updates land
    const old = await reusable(), tiles = self.TILES || [];
    for (let i = 0; i < tiles.length; i += 40) {                     // small batches; a failed tile is fetched again later
      await Promise.all(tiles.slice(i, i + 40).map(async (t) => {
        try {
          for (const o of old) { const r = await o.match(t); if (r) { await c.put(t, r); return; } }
          await c.add(t);
        } catch (err) { /* fetched on demand later */ }
      }));
    }
    await c.put(REV_KEY, new Response(TILES_REV));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    } catch (err) {
      if (req.mode === 'navigate') { const idx = (await c.match('index.html')) || (await c.match('./')); if (idx) return idx; }
      throw err;
    }
  })());
});
