/* 마케톡 service worker: works offline after the first visit, picks up new deploys when online. */
const CACHE = 'marketok-v4';
const CORE = ['/', '/qa/', '/manifest.webmanifest', '/icon.svg', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png'];
const FONT_HOSTS = /(^|\.)fonts\.googleapis\.com$|(^|\.)fonts\.gstatic\.com$|(^|\.)cdn\.jsdelivr\.net$/;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) return;

  // The page itself: network first so a new deploy shows up, cached copy when offline.
  // The app, the presenter page (/demo), the app inside it and the Q&A page (/qa) each keep their own cached copy.
  if (req.mode === 'navigate') {
    const page = url.pathname === '/demo/app.html' ? '/demo/app.html' : /^\/demo(\/|$)/.test(url.pathname) ? '/demo/' : /^\/qa(\/|$)/.test(url.pathname) ? '/qa/' : '/';
    e.respondWith(
      fetch(req)
        .then(res => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(page, copy)); }
          return res;
        })
        .catch(() => caches.match(page))
    );
    return;
  }

  // Own files and web fonts: serve from cache at once, refresh it in the background.
  if (url.origin !== self.location.origin && !FONT_HOSTS.test(url.hostname)) return;
  e.respondWith(
    caches.match(req).then(hit => {
      const net = fetch(req)
        .then(res => {
          if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
          return res;
        })
        .catch(() => hit);
      return hit || net;
    })
  );
});
