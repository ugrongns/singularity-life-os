// Singularity Life OS — Progressive Web App Service Worker (v4.5)
// Online-only Next.js App Router güvenlik kuralı:
// - HTML belgeleri, RSC payload'ları (?_rsc / RSC: 1) ve /_next/ chunk'ları ASLA SW önbelleğinden servis edilmez.
// - Böylece yeni Vercel dağıtımları sonrası "e[a] is not a function" ve "React #306" sürüm kayması hataları engellenir.
const CACHE_NAME = 'singularity-cache-v12';
const PRECACHE_ASSETS = [
  '/manifest.json',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/favicon.ico'
];

// 1. Install Event: Yalnızca değişmeyen PWA kabuk ikon/manifest varlıklarını önbellekle
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS).catch((err) => {
        console.warn('[Service Worker] Pre-cache partial failure:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

// 2. Activate Event: Tüm eski sürümlerin (v11 ve öncesi) HTML/RSC/JS önbelleklerini temizle
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== CACHE_NAME) {
            return caches.delete(name);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// 3. Fetch Event: Yalnızca statik public varlıkları önbellekle; Next.js runtime/RSC/HTML doğrudan ağdan gelsin
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  const isLocalhost = url.hostname === 'localhost' || url.hostname === '127.0.0.1';

  // Geliştirme / localhost ortamında müdahale etme
  if (isLocalhost) {
    return;
  }

  // Dış kaynak (kitap kapağı CDN'leri vb.) isteklerine müdahale etme
  if (url.origin !== self.location.origin) {
    return;
  }

  // Next.js derleme chunk'ları (/_next/static, /_next/data, /_next/image) ve RSC / Router prefetch istekleri:
  // Tarayıcının kendi HTTP önbelleğine ve canlı ağa bırak; SW önbelleğine alma.
  if (
    url.pathname.startsWith('/_next/') ||
    url.searchParams.has('_rsc') ||
    request.headers.get('RSC') === '1' ||
    request.headers.has('Next-Router-Prefetch') ||
    request.headers.has('Next-Router-State-Tree')
  ) {
    return;
  }

  // Kendi veritabanımızdan sunulan immutable kitap kapaklarında Service Worker katmanını atla
  if (url.pathname.startsWith('/api/library/cover/')) {
    return;
  }

  // API istekleri doğrudan ağa gitsin (offline ise kontrollü 503 JSON dön)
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

  // HTML Sayfaları: Yalnızca Ağ (Network-Only) — eski dağıtımın chunk hash'lerini barındıran HTML'i asla önbellekleme
  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(
      fetch(request).catch(() => {
        return new Response(
          `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Çevrimdışı | Singularity Life OS</title></head><body style="font-family:system-ui,-apple-system,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;background:#0f172a;color:#f8fafc;"><h1 style="font-size:22px;margin:0 0 8px;">İnternet Bağlantısı Yok</h1><p style="font-size:14px;color:#94a3b8;max-width:360px;margin:0 0 20px;">Singularity Life OS çevrimiçi çalışır. Bağlantınızı kontrol edip sayfayı yeniden yükleyin.</p><button onclick="location.reload()" style="padding:10px 20px;border-radius:10px;border:none;background:#10b981;color:#fff;font-weight:700;cursor:pointer;">Yeniden Dene</button></body></html>`,
          { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      })
    );
    return;
  }

  // Yalnızca bilinen statik public varlıkları (ikonlar, manifest) önbellekten destekle
  if (PRECACHE_ASSETS.includes(url.pathname)) {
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
  }
});
