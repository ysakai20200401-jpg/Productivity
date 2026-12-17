/* オフラインでも開けるように、アプリの部品を端末に置いておく */
const CACHE = 'bukkowasu-v59';
const FILES = ['./', 'index.html', 'css/style.css', 'js/fx.js', 'js/games.js', 'js/app.js', 'js/desktop.js', 'js/pwa.js', 'js/quotes.js', 'js/ignite.js', 'js/parallel.js', 'js/carry.js', 'js/wake-time.js', 'js/converge.js', 'js/arcade.js', 'js/wake.js', 'js/plan.js', 'js/dash.js',
  'manifest.webmanifest', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// 通信できれば最新を取って保存、できなければ保存分（フォントも含む）
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok || r.type === 'opaque') { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((m) => m || caches.match('index.html'))));
});
