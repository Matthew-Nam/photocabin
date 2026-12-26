// 캐시 이름에 버전을 둔다: 파일을 바꾸면 이 값을 올릴 것 (이전 캐시는 activate 때 삭제됨)
const CACHE = 'photocabin-v6-sweet-14';
const STATIC_FILES = [
  './',
  './index.html',
  './start-bg.jpg',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-180.png',
  './frames-v6/frame-compose.js',
  './frames-v6/qr.js',
  './frames-v6/filters.js',
  './frames-v6/event.json',
  './frames-v6/layout.json',
  './frames-v6/verses.json',
  './frames-v6/backgrounds.json',
  './frames-v6/fonts/GowunBatang-Regular.woff2',
  './frames-v6/fonts/GowunBatang-Bold.woff2',
  './frames-v6/fonts/DancingScript-Bold.woff2',
  './frames-v6/fonts/Tinos-Regular.woff2',
  './frames-v6/fonts/Tinos-Italic.woff2',
  './frames-v6/fonts/Tinos-Bold.woff2',
  './frames-v6/fonts/Pretendard-Regular.woff2',
  './frames-v6/fonts/Pretendard-SemiBold.woff2',
  './frames-v6/frames/pol1_white.jpg',
  './frames-v6/frames/pol2_black.jpg',
  './frames-v6/frames/pol3_mocha.jpg',
  './frames-v6/frames/pol4_mustard.jpg',
  './frames-v6/frames/grid1_pink.jpg',
  './frames-v6/frames/grid2_red.jpg',
  './frames-v6/frames/grid1_pink_over.png',
  './frames-v6/frames/grid2_red_over.png',
  './frames-v6/frames/film1_lavender.jpg',
  './frames-v6/frames/film2_warm.jpg',
  './frames-v6/frames/film3_sage.jpg',
  './frames-v6/frames/film4_gray.jpg'
];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(STATIC_FILES)));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

// 네트워크 우선(GitHub Pages 변경을 빨리 반영), 오프라인이면 캐시.
// index.html 이 app.js?v=6 처럼 쿼리를 붙여 요청하므로 캐시 조회는 쿼리를 무시한다 (v5 의 오프라인 첫 실행 문제 수정).
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then(response => {
        const copy = response.clone();
        caches.open(CACHE).then(cache => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true })
        .then(cached => cached || caches.match('./index.html')))
  );
});
