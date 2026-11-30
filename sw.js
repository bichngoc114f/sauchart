// Service worker chỉ để nhận thông báo đẩy (Web Push). KHÔNG có fetch handler và KHÔNG cache gì,
// để app luôn lấy bản mới nhất từ mạng.
// VERSION 2 (lưu lịch sử thông báo vào IndexedDB 'sauchart-push' / store 'lichsu')
const VERSION = 2;
const DB_TEN = 'sauchart-push', STORE = 'lichsu', TOI_DA = 200;

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()); });

function moDB() {
  return new Promise((ok, loi) => {
    const rq = indexedDB.open(DB_TEN, 1);
    rq.onupgradeneeded = () => {
      const db = rq.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
    };
    rq.onsuccess = () => ok(rq.result);
    rq.onerror = () => loi(rq.error);
  });
}
// Ghi 1 bản ghi rồi cắt còn tối đa TOI_DA bản gần nhất. Không bao giờ ném lỗi (iOS vẫn phải hiện thông báo).
async function ghiLichSu(rec) {
  try {
    const db = await moDB();
    await new Promise((ok, loi) => {
      const tx = db.transaction(STORE, 'readwrite');
      const st = tx.objectStore(STORE);
      st.add(rec);
      const dem = st.count();
      dem.onsuccess = () => {
        let thua = dem.result - TOI_DA;
        if (thua <= 0) return;
        const cur = st.openCursor();
        cur.onsuccess = () => {
          const c = cur.result;
          if (c && thua > 0) { c.delete(); thua--; c.continue(); }
        };
      };
      tx.oncomplete = ok;
      tx.onerror = tx.onabort = () => loi(tx.error);
    });
    db.close();
  } catch (e) {}
}

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) {
    try { d = { body: event.data.text() }; } catch (e2) { d = {}; }
  }
  if (!d || typeof d !== 'object') d = {};
  const title = d.title || 'Sâu Chart';
  const body = d.body || '';
  event.waitUntil((async () => {
    await ghiLichSu({ t: d.t || Date.now(), title, body, loai: d.loai || 'khac', daDoc: false });
    await self.registration.showNotification(title, {
      body,
      icon: 'icon-180.png',
      badge: 'icon-180.png',
    });
  })());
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
