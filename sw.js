// sw.js
const CACHE_NAME = 'e-bill-dynamic-v111';
// كاش مستقل لملفات التعرف على الأرقام (OCR) حتى لا يُحذف عند تحديث نسخة التطبيق
const OCR_CACHE = 'ocr-assets-v1';
const OCR_HOSTS = ['cdn.jsdelivr.net', 'tessdata.projectnaptha.com'];

const urlsToCache = [
  './',
  'index.html',
  'manifest.json'
];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(urlsToCache))
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames =>
      Promise.all(
        cacheNames
          .filter(name => name !== CACHE_NAME && name !== OCR_CACHE)
          .map(name => caches.delete(name))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch { return; }

  // ملفات OCR (مكتبة Tesseract + ملفات WASM + بيانات اللغة): Cache First
  // تُحمَّل مرة واحدة من الإنترنت ثم تعمل بدون اتصال
  if (OCR_HOSTS.includes(url.hostname)) {
    event.respondWith(
      caches.open(OCR_CACHE).then(async cache => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const res = await fetch(req);
        // الاستجابات من نطاق آخر عبر importScripts تكون opaque وهي صالحة للتخزين
        if (res && (res.ok || res.type === 'opaque')) {
          cache.put(req, res.clone());
        }
        return res;
      })
    );
    return;
  }

  // Network First: دائماً نحاول الشبكة أولاً، والكاش فقط عند انقطاع الإنترنت
  event.respondWith(
    fetch(req)
      .then(networkResponse => {
        // إذا نجح الطلب، نحدّث الكاش ونرجع الاستجابة الجديدة
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          !req.url.startsWith('chrome-extension')
        ) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(req, responseToCache));
        }
        return networkResponse;
      })
      .catch(() => {
        // إذا انقطع الإنترنت، نرجع النسخة المخزنة
        return caches.match(req);
      })
  );
});
