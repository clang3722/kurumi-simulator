/* sw.js — Service Worker：离线缓存静态资源（仅缓存同源应用壳，真实行情接口不缓存） */
const CACHE = 'kurumi-v1.1.0';
const ASSETS = [
  './', './index.html', './manifest.json', './icon.svg', './css/style.css',
  './js/util.js', './js/rng.js', './js/data.js', './js/clock.js', './js/agents.js',
  './js/events.js', './js/orderbook.js', './js/world.js', './js/meta.js', './js/play.js', './js/guide.js', './js/trade.js',
  './js/predict.js', './js/tools.js', './js/engine.js', './js/realdata.js', './js/ai.js', './js/store.js',
  './js/ui.js', './js/ui2.js', './js/app.js', './js/worker.js',
];

self.addEventListener('install', function (ev) {
  ev.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(ASSETS.map(function (u) {
        return cache.add(new Request(u, { cache: 'reload' })).catch(function () { /* 单个资源失败不阻断安装 */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (ev) {
  const req = ev.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  // 第三方接口（真实行情、AI API）不经过缓存，避免伪造/过期数据
  if (url.origin !== self.location.origin) return;
  // 网络优先：在线时总是拿最新版本；离线或网络失败时回退缓存
  ev.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        if (req.mode === 'navigate') return caches.match('./index.html');
        return new Response('离线且未缓存', { status: 503, statusText: 'Offline' });
      });
    })
  );
});
