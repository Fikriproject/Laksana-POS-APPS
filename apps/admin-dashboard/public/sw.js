/**
 * Laksana POS - Service Worker (PWA Controlled Update)
 * Mengunci versi aplikasi per perangkat sampai user mengklik Update di halaman Update Sistem.
 */

const RAW_CACHE_NAME = '__CACHE_NAME__';
const CACHE_NAME = RAW_CACHE_NAME.startsWith('__') ? 'laksana-pos-dev' : RAW_CACHE_NAME;

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/manifest.json',
  '/favicon.svg',
  '/pwa-icons/icon.svg',
  '/pwa-icons/icon-192.png',
  '/pwa-icons/icon-512.png',
  '/pwa-icons/icon-maskable-192.png',
  '/pwa-icons/icon-maskable-512.png'
];

const BUILD_ASSETS = /*__BUILD_ASSETS_START__*/[]/*__BUILD_ASSETS_END__*/;

const PRECACHE_ASSETS = Array.from(new Set([...CORE_ASSETS, ...BUILD_ASSETS]));

// Install Event: Pre-cache seluruh aset versi baru di latar belakang,
// tetapi JANGAN mengambil alih aplikasi yang sedang aktif dipakai user!
self.addEventListener('install', (event) => {
  const isFirstInstall = !self.registration.active;
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      const requests = PRECACHE_ASSETS.map((assetUrl) => new Request(assetUrl, { cache: 'reload' }));
      return cache.addAll(requests).catch((err) => {
        console.warn('[SW] Beberapa aset gagal di-precache:', err);
      });
    }).then(() => {
      // Hanya auto-skipWaiting jika ini instalasi pertama (belum ada SW aktif sama sekali)
      if (isFirstInstall) {
        return self.skipWaiting();
      }
    })
  );
});

// Activate Event: Hapus cache versi lama & klaim client setelah user menyetujui update
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== CACHE_NAME && name.startsWith('laksana-pos-')) {
            console.log('[SW] Menghapus cache versi lama:', name);
            return caches.delete(name);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch Event Strategy
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // 1. Skip non-GET requests (POST/PUT/DELETE transaksi tetap langsung ke server)
  if (request.method !== 'GET') {
    return;
  }

  // 2. API, version.json, releases.json, & sw.js: Selalu Network-Only agar pengecekan update & data database akurat
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/version.json' ||
    url.pathname === '/releases.json' ||
    url.pathname === '/sw.js'
  ) {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).catch(() => {
        if (url.pathname.startsWith('/api/')) {
          return new Response(
            JSON.stringify({
              error: 'Perangkat sedang offline. Periksa koneksi internet atau WiFi toko Anda.',
              offline: true
            }),
            {
              status: 503,
              statusText: 'Service Unavailable (Offline)',
              headers: { 'Content-Type': 'application/json' }
            }
          );
        }
        return new Response('', { status: 503 });
      })
    );
    return;
  }

  // 3. Navigation / HTML Page Requests: Cache-First agar versi aplikasi di perangkat TERKUNCI
  // sampai user mengklik Update secara manual di halaman Update Sistem.
  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cachedIndex = (await cache.match('/index.html')) || (await cache.match('/'));
        if (cachedIndex) {
          return cachedIndex;
        }
        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.status === 200) {
          cache.put('/index.html', networkResponse.clone());
        }
        return networkResponse;
      }).catch(async () => {
        const cached = (await caches.match('/index.html')) || (await caches.match('/'));
        return cached || new Response('Offline', { status: 503 });
      })
    );
    return;
  }

  // 4. Static Assets (JS, CSS, Images, Fonts, Manifest): Cache-First tanpa mengubah versi aktif di background
  const isStaticAsset =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/pwa-icons/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.json' ||
    url.pathname === '/manifest.webmanifest' ||
    request.destination === 'style' ||
    request.destination === 'script' ||
    request.destination === 'image' ||
    request.destination === 'font' ||
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com');

  if (isStaticAsset) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cachedResponse = await cache.match(request);
        if (cachedResponse) {
          return cachedResponse;
        }
        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.status === 200) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      })
    );
    return;
  }

  // Default: Network with Cache Fallback
  event.respondWith(
    fetch(request).catch(() => caches.match(request))
  );
});

// Dengarkan pesan SKIP_WAITING saat user mengklik tombol "Update Perangkat"
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
