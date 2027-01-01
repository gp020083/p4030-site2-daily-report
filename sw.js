const CACHE_VERSION = 'p4030-s2-v20270101022202';
const CORE_CACHE = `${CACHE_VERSION}-core`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;
const MAX_MEDIA_ITEMS = 15;

const CORE_PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './pile-map.html',
  './site2-schedules.json',
  './site2-hpile-stock.json',
  './site2-pipe-piles.json',
  './docs/site2-docs-manifest.json',
  './docs/site2-pile-records-links.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CORE_CACHE).then(async (cache) => {
      await Promise.allSettled(
        CORE_PRECACHE_URLS.map((url) =>
          fetch(url, { cache: 'no-cache' })
            .then((res) => (res.ok ? cache.put(url, res) : null))
            .catch(() => null)
        )
      );
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => !k.startsWith(CACHE_VERSION))
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

async function trimRuntimeCache(cache) {
  const keys = await cache.keys();
  const mediaKeys = keys.filter((req) => {
    const p = new URL(req.url).pathname.toLowerCase();
    return p.endsWith('.pdf') || p.endsWith('.webp');
  });
  if (mediaKeys.length <= MAX_MEDIA_ITEMS) return;
  const excess = mediaKeys.length - MAX_MEDIA_ITEMS;
  for (let i = 0; i < excess; i++) {
    await cache.delete(mediaKeys[i]);
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return;

  const lowerPath = url.pathname.toLowerCase();

  // Hashed Vite assets: Cache-First
  if (lowerPath.includes('/assets/')) {
    event.respondWith(
      caches.open(CORE_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  // PDFs and aerial imagery: On-demand cache with bounded eviction
  if (lowerPath.endsWith('.pdf') || lowerPath.endsWith('.webp')) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) {
          fetch(req)
            .then((res) => {
              if (res.ok) cache.put(req, res);
            })
            .catch(() => null);
          return cached;
        }
        const res = await fetch(req);
        if (res.ok) {
          await cache.put(req, res.clone());
          trimRuntimeCache(cache).catch(() => null);
        }
        return res;
      })
    );
    return;
  }

  // HTML & JSON: Network-First with offline fallback
  if (req.mode === 'navigate' || lowerPath.endsWith('.html') || lowerPath.endsWith('.json')) {
    event.respondWith(
      caches.open(CORE_CACHE).then(async (cache) => {
        try {
          const res = await fetch(req);
          if (res.ok) cache.put(req, res.clone());
          return res;
        } catch {
          const cached = await cache.match(req, { ignoreSearch: true });
          if (cached) return cached;
          if (req.mode === 'navigate') {
            const fallback = await cache.match('./index.html');
            if (fallback) return fallback;
          }
          throw new Error('Offline and not cached');
        }
      })
    );
  }
});
