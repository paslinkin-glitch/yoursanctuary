/* Yoursanctuary — service worker (sanctuary-shell-v33). */
'use strict';

const CACHE = 'sanctuary-shell-v33';
var SHELL = [
  './index.html?v=33',
  './style.css?v=33',
  './app.js?v=33',
  './player.js?v=33',
  './mist.js?v=33',
  './audio.js?v=33',
  './videos-data.js?v=33',
  './videos-pexels.js?v=33',
  './manifest.json?v=33',
  './assets/entry-bay.jpg?v=33',
  './assets/entry-bay-4k.webp?v=33',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png',
  './apple-touch-icon.png',
  './favicon.ico'
];

var STORAGE_HOST = 's3.twcstorage.ru';
var STORAGE_RE = /(^|\.)twcstorage\.ru$/i;

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return cache.addAll(SHELL).catch(function () {});
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key === CACHE ? null : caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  var url;
  try {
    url = new URL(request.url);
  } catch (_) {
    return;
  }

  if (url.hostname === STORAGE_HOST || STORAGE_RE.test(url.hostname)) return;
  if (request.headers.get('range')) return;
  if (url.origin !== self.location.origin) return;

  if (/\/fonts\//.test(url.pathname) || /\.(woff2|png|ico|jpe?g|webp)$/i.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  event.respondWith(networkFirst(request));
});

function cacheFirst(request) {
  return caches.match(request, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    return fetch(request).then(function (response) {
      if (response && response.status === 200 && response.type === 'basic') {
        var copy = response.clone();
        caches.open(CACHE).then(function (cache) {
          cache.put(request, copy).catch(function () {});
        });
      }
      return response;
    });
  });
}

function networkFirst(request) {
  return fetch(request).then(function (response) {
    if (response && response.status === 200 && response.type === 'basic') {
      var copy = response.clone();
      caches.open(CACHE).then(function (cache) {
        cache.put(request, copy).catch(function () {});
      });
    }
    return response;
  }).catch(function () {
    return caches.match(request, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      if (request.mode === 'navigate') return caches.match('./index.html', { ignoreSearch: true });
      return Response.error();
    });
  });
}
