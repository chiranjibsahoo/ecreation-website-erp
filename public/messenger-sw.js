// Ecreation SecureComm Service Worker — Background & Lock-Screen Web Push Notifications
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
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
    })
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
