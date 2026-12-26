// Lets the app open without internet. Online, files always come from the network first,
// so a new version is never held back; the saved copy is used only when the network fails.
const CACHE = 'word-sprint';
const FILES = [
  './', 'css/style.css', 'data/words.json', 'favicon.svg', 'site.webmanifest', 'images/icon-192.png',
  'fonts/nunito-latin.woff2', 'fonts/nunito-latin-ext.woff2',
  'js/app.js', 'js/dom.js', 'js/session.js', 'js/storage.js', 'js/srs.js', 'js/speech.js',
  'js/home.js', 'js/answers.js', 'js/lesson.js', 'js/quiz.js', 'js/feedback.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const saved = await cache.match(request, { ignoreSearch: true });
    if (saved) return saved;
    if (request.mode === 'navigate') return cache.match('./');
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method === 'GET' && new URL(request.url).origin === self.location.origin) event.respondWith(networkFirst(request));
});
