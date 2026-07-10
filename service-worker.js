/**
 * service-worker.js — LockVault PWA Service Worker
 *
 * Strategy: Cache-First for static assets.
 * All network requests fall through to the network if not cached,
 * so the app works completely offline after first load.
 *
 * Future-ready: Background sync stub for optional cloud sync.
 */

const CACHE_NAME    = 'lockvault-v1';
const CACHE_VERSION = 1;

const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/css/variables.css',
  '/css/style.css',
  '/css/components.css',
  '/css/responsive.css',
  '/js/app.js',
  '/js/auth.js',
  '/js/crypto.js',
  '/js/storage.js',
  '/js/generator.js',
  '/js/search.js',
  '/js/export.js',
  '/js/import.js',
  '/js/settings.js',
  '/js/utils.js',
  '/js/ui.js',
  '/js/validation.js',
  '/manifest.json',
];

// ── Install ──────────────────────────────────────

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  // Activate immediately
  self.skipWaiting();
});

// ── Activate ─────────────────────────────────────

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      )
    )
  );
  // Take control of all clients immediately
  self.clients.claim();
});

// ── Fetch — Cache First ──────────────────────────

self.addEventListener('fetch', (event) => {
  // Only handle GET requests to same origin
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // Skip cross-origin requests (e.g. Google Fonts for favicons)
  if (url.origin !== self.location.origin) {
    event.respondWith(
      fetch(event.request).catch(() => new Response('', { status: 408 }))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;

      // Not in cache — fetch and cache it
      return fetch(event.request).then((networkResponse) => {
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type === 'opaque') {
          return networkResponse;
        }

        // Clone the response (it can only be consumed once)
        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseToCache);
        });

        return networkResponse;
      }).catch(() => {
        // Offline fallback — serve index.html for navigation requests
        if (event.request.mode === 'navigate') {
          return caches.match('/index.html');
        }
        return new Response('Offline', { status: 503 });
      });
    })
  );
});

// ── Background Sync (stub for future cloud sync) ─

self.addEventListener('sync', (event) => {
  if (event.tag === 'vault-sync') {
    // Future: sync encrypted vault to cloud backend
    event.waitUntil(Promise.resolve());
  }
});

// ── Push Notifications (stub) ────────────────────

self.addEventListener('push', (event) => {
  // Future: handle push notifications for security alerts
  const data = event.data?.json() ?? {};
  const title   = data.title   ?? 'LockVault';
  const options = {
    body: data.body ?? 'New notification.',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
  };
  event.waitUntil(self.registration.showNotification(title, options));
});
