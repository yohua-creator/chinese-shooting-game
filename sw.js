// 離線快取：讓遊戲在網路不穩或沒有網路時也能開、也能寫字
// 更新遊戲檔案時，把 VERSION 加 1，玩家下次開啟就會換成新版
const VERSION = 'v7';
const SHELL = `zizi-shell-${VERSION}`;
const DATA = 'zizi-data-v1'; // 筆劃資料、注音查詢結果（不隨版本清除）
const STROKE_CDN = 'https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/';
const MOEDICT = 'https://www.moedict.tw/';

const SHELL_FILES = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest',
  'js/data.js', 'js/bpmf-table.js', 'js/bpmf.js', 'js/storage.js', 'js/audio.js', 'js/lookup.js', 'js/strokes.js', 'js/game.js', 'js/treasure.js', 'js/rewards.js', 'js/main.js',
  'fonts/BpmfHuninn-Regular.ttf',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
// 內建字表的字：安裝時先把筆劃資料抓下來（失敗不影響安裝）
const BUILTIN_CHARS = '一二三十山水火木日月土石人大小口手目耳牙頭心足毛上下中左右天地先生好我你花草田米白雨風雲馬牛羊魚鳥';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL);
    await shell.addAll(SHELL_FILES);
    const data = await caches.open(DATA);
    await Promise.allSettled([...BUILTIN_CHARS].map(async c => {
      const url = STROKE_CDN + encodeURIComponent(c) + '.json';
      if (await data.match(url)) return;
      const res = await fetch(url);
      if (res.ok) await data.put(url, res);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('zizi-shell-') && k !== SHELL).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// 網路優先，失敗才用快取（遊戲檔案、萌典）
async function networkFirst(req, cacheName, timeoutMs) {
  const cache = await caches.open(cacheName);
  try {
    const res = await Promise.race([
      fetch(req),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
    ]);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') { const page = await cache.match('index.html'); if (page) return page; }
    throw e;
  }
}

// 快取優先（筆劃資料是固定版本，不會變）
async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok) cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = req.url;
  if (url.startsWith(STROKE_CDN)) { event.respondWith(cacheFirst(req, DATA)); return; }
  if (url.startsWith(MOEDICT)) { event.respondWith(networkFirst(req, DATA, 6000)); return; }
  if (new URL(url).origin === self.location.origin) event.respondWith(networkFirst(req, SHELL, 4000));
});
