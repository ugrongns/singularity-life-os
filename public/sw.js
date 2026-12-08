// Singularity Life OS — Progressive Web App Service Worker (v4.3)
const CACHE_NAME = 'singularity-cache-v10';
const PRECACHE_ASSETS = [
  '/',
  '/budget',
  '/vehicles',
  '/library',
  '/health',
  '/vault',
  '/wellness',
  '/shopping',
  '/settings',
  '/manifest.json',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/favicon.ico'
];

// 1. Install Event: Core assets önbellekleme
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[Service Worker] Pre-caching offline pages and assets');
      return cache.addAll(PRECACHE_ASSETS).catch((err) => {
        console.warn('[Service Worker] Pre-cache partial failure:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

// 2. Activate Event: Eski önbellekleri temizle
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== CACHE_NAME) {
            console.log('[Service Worker] Removing old cache:', name);
            return caches.delete(name);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// 3. Fetch Event: Network-first with Cache fallback for pages, Stale-while-revalidate for assets
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const isLocalhost = url.hostname === 'localhost' || url.hostname === '127.0.0.1';

  // Geliştirme / localhost ortamında statik paket ve sayfa önbelleklemesini devre dışı bırak
  if (isLocalhost) {
    return;
  }

  // Dış kaynak (kitap kapağı CDN'leri vb.) isteklerine müdahale etme;
  // opaque/CORS başlık farklılıklarının görsel yüklemeyi düşürmesini engelle
  if (url.origin !== self.location.origin) {
    return;
  }

  // Kendi veritabanımızdan sunulan immutable kitap kapaklarında Service Worker katmanını atla;
  // tarayıcının doğrudan yerel HTTP disk önbelleğini (max-age=31536000, immutable) kullanmasını sağla
  if (url.pathname.startsWith('/api/library/cover/')) {
    return;
  }

  // API istekleri doğrudan ağa gitsin (offline ise cache kontrolü yapılabilir)
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(request).catch(() => {
        return new Response(
          JSON.stringify({
            success: false,
            error: 'Sunucuya bağlanılamadı veya ağ bağlantısı koptu. Lütfen internet bağlantınızı ve gerekiyorsa VPN durumunuzu kontrol edin.'
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );
    return;
  }

  // HTML Sayfaları: Network-First, hata durumunda Cache Fallback
  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        })
        .catch(async () => {
          const cachedResponse = await caches.match(request);
          if (cachedResponse) return cachedResponse;
          const fallback = await caches.match('/');
          return fallback || new Response('Çevrimdışı mod', { headers: { 'Content-Type': 'text/html' } });
        })
    );
    return;
  }

  // Statik Varlıklar (Görseller, CSS, JS): Stale-While-Revalidate
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      const fetchPromise = fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        })
        .catch(() => cachedResponse || Response.error());

      return cachedResponse || fetchPromise;
    })
  );
});
