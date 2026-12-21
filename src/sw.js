// Offline support: every file of the build, replaced only when its hash changes.
// vite.config.mjs fills in the file list.
const FILES = __FILES__;
const CACHE = 'opencaster-app', MEDIA = 'opencaster-media';
const key = (name) => new URL(`${name}?v=${FILES[name]}`, registration.scope).href;

addEventListener('install', (event) => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  for (const name of Object.keys(FILES)) {
    if (await cache.match(key(name))) continue;
    const res = await fetch(new URL(name, registration.scope), { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    await cache.put(key(name), res);
  }
})()));

addEventListener('activate', (event) => event.waitUntil((async () => {
  const cache = await caches.open(CACHE), keep = new Set(Object.keys(FILES).map(key));
  for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
  await clients.claim();
})()));

addEventListener('message', (e) => { if (e.data === 'update') skipWaiting(); });

addEventListener('fetch', (event) => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET' || !url.href.startsWith(registration.scope)) return;
  const name = decodeURIComponent(url.href.slice(registration.scope.length).split(/[?#]/)[0]) || 'index.html';
  if (Object.hasOwn(FILES, name)) {
    event.respondWith(caches.open(CACHE).then((c) => c.match(key(name))).then((r) => r ?? fetch(request)));
  } else if (name.startsWith('media/') && (name.endsWith('/') || name.endsWith('/spellbook.json'))) {
    // What a mounted media folder holds, so an installed app still knows its spells offline.
    event.respondWith((async () => {
      const cache = await caches.open(MEDIA);
      try {
        const res = await fetch(request);
        if (res.status >= 500) throw new Error(`HTTP ${res.status}`);     // a proxy whose server is down
        if (res.ok) await cache.put(request.url, res.clone()); else await cache.delete(request.url);
        return res;
      } catch {
        const hit = await cache.match(request.url);
        return hit ?? new Response(null, { status: 504 });
      }
    })());
  }
});
