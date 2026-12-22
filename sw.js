// عامل الخدمة: يحفظ ملفات الغلاف للعمل دون اتصال، ويستقبل إشعارات Firebase
const CACHE = 'dar-shell-v5';
const SHELL = ['./', 'index.html', 'admin.html', 'start.html', 'app.js', 'firebase-config.js', 'manifest.webmanifest', 'admin.webmanifest', 'icons/icon-192.png', 'icons/logo-t.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon.png'];
try {
  importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js', 'https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js', 'firebase-config.js');
  if (self.FIREBASE_CONFIG && self.FIREBASE_CONFIG.apiKey) { firebase.initializeApp(self.FIREBASE_CONFIG); firebase.messaging(); }
} catch (e) {}
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'dar-html').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('notificationclick', e => {
  const link = e.notification.data && e.notification.data.darLink;
  if (!link) return;   // إشعارات FCM يعالجها Firebase نفسه
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { for (const c of cs) { if ('focus' in c) return c.focus(); } return self.clients.openWindow(link); }));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;   // لا نتدخل في طلبات السيرفر
  e.respondWith(fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); } return res; })
    .catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || caches.match('index.html'))));
});
