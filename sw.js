'use strict';
const scope = new URL(self.registration.scope);
const prefix = 'taper-shell:' + scope.pathname + ':';
const cache = prefix + 'build-10';
const files = [
  '.',
  'index.html',
  'app.css',
  'layouts.css',
  'keypad.js',
  'app.js',
  'icons.js',
  'program.js',
  'calendar.js',
  'tracker.js',
  'progression.js',
  'log-data.js',
  'archive.js',
  'digit-model.js',
  'ink.js',
  'demos.js',
  'demos.css',
  'manifest.webmanifest',
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
  'barlow.woff2',
  'dmsans.woff2',
  'notices.txt',
];
const assets = files.map((path) => new URL(path, scope).href);
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const c = await caches.open(cache);
      await c.addAll(assets.map((url) => new Request(url, { cache: 'reload' })));
      await self.skipWaiting();
    })()
  )
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key.startsWith(prefix) && key !== cache).map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  )
);
self.addEventListener('fetch', (event) => {
  const r = event.request;
  if (r.method !== 'GET' || !r.url.startsWith(scope.href)) return;
  const key = r.url.split('?')[0];
  if (!assets.includes(key)) return;
  event.respondWith(
    (async () => {
      const c = await caches.open(cache);
      const asset = await c.match(key);
      if (asset) return asset;
      const response = await fetch(r);
      if (response.ok) await c.put(key, response.clone());
      return response;
    })()
  );
});
