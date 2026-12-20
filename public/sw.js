/**
 * Service Worker：静态资源缓存优先，页面导航网络优先（失败回退缓存）。
 * 带哈希的 /assets/* 永不变化，直接长期缓存；index.html 更新能即时生效。
 */
const CACHE = 'bulletswarm-v2';
const MAX_ENTRIES = 80;

const scopeUrl = (path) => new URL(path, self.location.href).href;
const ROOT = scopeUrl('./');

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([ROOT, scopeUrl('./manifest.webmanifest'), scopeUrl('./icon.svg')]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      // 导航请求绕过 HTTP 缓存重新验证，避免部署后仍拿到旧 index.html 引用旧资源
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(CACHE).then((cache) => cache.put(ROOT, copy));
          }
          return res;
        })
        .catch(() => caches.match(ROOT).then((hit) => hit || Response.error()))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          void caches.open(CACHE).then(async (cache) => {
            await cache.put(req, copy);
            const keys = await cache.keys();
            // 超限时淘汰最旧的条目，避免历次部署的旧哈希产物无限堆积
            for (let i = 0; i < keys.length - MAX_ENTRIES; i++) await cache.delete(keys[i]);
          });
        }
        return res;
      });
    })
  );
});
