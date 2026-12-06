// Offline app shell: China networks are flaky, so the plan must open with no signal.
const CACHE = 'sh-trip-v27';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'lib.js', 'files.js', 'travel.js', 'tips.js', 'report-pdf.js', 'images/mascot.svg', 'metro-shanghai.json', 'config.js', 'manifest.webmanifest', 'icon.svg',
  // Bundled sample photos: precached so every day's plan shows pictures offline in China.
  'images/airport.webp', 'images/anfu.webp', 'images/bund.webp', 'images/bundnight.webp', 'images/coffee.webp', 'images/disney.webp', 'images/hotel.webp', 'images/hunan.webp', 'images/lamb.webp', 'images/lujiazui.webp', 'images/maglev.webp', 'images/metro.webp', 'images/miniso.webp', 'images/noodles.webp', 'images/northbund.webp', 'images/roastery.webp', 'images/rockbund.webp', 'images/suki.webp', 'images/wukang.webp', 'images/xlb.webp', 'images/yuyuan.webp'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.url.includes('/rest/v1/')) return; // database calls always go to network
  // Network first for app files (so updates show), cache fallback offline; photos are cached as they load.
  e.respondWith(fetch(req).then((res) => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true })));
});
