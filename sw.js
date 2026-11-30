// Service worker chỉ để nhận thông báo đẩy (Web Push). KHÔNG có fetch handler và KHÔNG cache gì,
// để app luôn lấy bản mới nhất từ mạng.
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()); });

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) {
    try { d = { body: event.data.text() }; } catch (e2) { d = {}; }
  }
  const title = d.title || 'Sâu Chart';
  event.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: 'icon-180.png',
    badge: 'icon-180.png',
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) { if ('focus' in c) return c.focus(); }
      return self.clients.openWindow('./');
    })
  );
});
