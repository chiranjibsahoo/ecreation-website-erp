// Ecreation SecureComm Service Worker v1.6.0 — Background & Lock-Screen Web Push Notifications + Auto-OTA Cache
const PWA_CACHE = 'ecreation-securecomm-pwa-v1.6.0';
const PRECACHE_ASSETS = [
  '/messenger-manifest.webmanifest',
  '/icons/messenger-192.png',
  '/icons/messenger-512.png',
  '/sounds/hanuman-tone.wav'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(PWA_CACHE).then((cache) => cache.addAll(PRECACHE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('ecreation-securecomm-pwa-') && k !== PWA_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Ecreation SecureComm',
    body: 'New encrypted message received — tap to open.',
    url: '/messenger',
    tag: 'ecreation-msg'
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    try {
      if (event.data) {
        payload.body = event.data.text();
      }
    } catch {
      // ignore
    }
  }

  const isGpsAlert = payload.tag === 'ecreation-gps-alert';

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: '/icons/messenger-192.png',
        badge: '/icons/messenger-192.png',
        tag: payload.tag || 'ecreation-msg',
        renotify: true,
        silent: false,
        requireInteraction: isGpsAlert,
        vibrate: isGpsAlert ? [500, 150, 500, 150, 500, 150, 500] : [250, 100, 250],
        data: { url: payload.url || '/messenger' }
      }),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes('/messenger')) {
            client.postMessage({
              type: 'SECURECOMM_PUSH_RECEIVED',
              title: payload.title,
              body: payload.body,
              tag: payload.tag
            });
          }
        }
      })
    ])
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/messenger';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes('/messenger') && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
