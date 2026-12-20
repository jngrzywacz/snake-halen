// Keeps the whole game on the phone so it works with no internet.
// It opens from the saved copy at once and refreshes that copy in the background,
// so a new version shows up the next time the game is opened.
const CACHE = 'snake-halen-v3';
const FILES = [
  './', 'style.css', 'game.js', 'audio.js', 'nokia.js', 'draw.js', 'main.js', 'manifest.webmanifest', 'phone.webp', 'phone3210.webp',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable.png',
];

self.addEventListener('install', (event) => {
  const requests = FILES.map((f) => new Request(f, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(requests)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('snake-halen-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const key = request.mode === 'navigate' ? './' : request;
  const fresh = caches.open(CACHE).then((cache) =>
    fetch(request, { cache: 'no-cache' }).then((response) => {
      if (response.ok) return cache.put(key, response.clone()).then(() => response);
      return response;
    })
  );
  event.respondWith(caches.match(key, { ignoreSearch: true }).then((saved) => saved || fresh));
  event.waitUntil(fresh.catch(() => {}));
});
