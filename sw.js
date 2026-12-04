/* Yoursanctuary — service worker (sanctuary-shell-v73). */
'use strict';

const VERSION = '73';
const CACHE = 'sanctuary-shell-v' + VERSION;
const CACHE_PREFIX = 'sanctuary-shell-';

/* Every shell file carries the same version marker as index.html. */
const SHELL = [
  './index.html?v=73',
  './style.css?v=73',
  './app.js?v=73',
  './player.js?v=73',
  './mist.js?v=73',
  './rain.js?v=73',
  './audio.js?v=73',
  './videos-data.js?v=73',
  './videos-pexels.js?v=73',
  './videos-unified.js?v=73',
  './manifest.json?v=73',
  './assets/entry-bay.jpg?v=73',
  './assets/entry-bay-4k.webp?v=73',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png',
  './apple-touch-icon.png',
  './favicon.ico'
];

function isCacheable(response) {
  return Boolean(response) && response.status === 200 && response.type === 'basic';
}

function openCache() {
  return caches.open(CACHE);
}

function stash(request, response) {
  return openCache().then(function (cache) {
    return cache.put(request, response);
  }).catch(function () {});
}

function matchInCurrentCache(request, ignoreSearch) {
  return openCache().then(function (cache) {
    return cache.match(request, { ignoreSearch: ignoreSearch !== false });
  }).catch(function () {
    return null;
  });
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    openCache().then(function (cache) {
      return Promise.all(SHELL.map(function (url) {
        return fetch(url, { cache: 'reload' }).then(function (response) {
          if (!isCacheable(response)) throw new Error('shell ' + url);
          return cache.put(url, response);
        });
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key === CACHE || key.indexOf(CACHE_PREFIX) !== 0) return null;
        return caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('message', function (event) {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch (_) {
    return;
  }

  if (!url || url.origin !== self.location.origin) return;

  let range = '';
  try {
    range = request.headers.get('range') || '';
  } catch (_) {
    range = '';
  }
  if (range) return;
  if (request.destination === 'video' || request.destination === 'audio') return;

  /* Fonts, icons and photographs keep their version marker in the URL, so an
     exact match is safe: a new release installs a new copy before the old
     cache is deleted. HTML, scripts and styles stay network-first. */
  if (/\/fonts\//.test(url.pathname) || /\.(woff2|png|ico|jpe?g|webp)$/i.test(url.pathname)) {
    event.respondWith(cacheFirst(event, request));
    return;
  }

  event.respondWith(networkFirst(event, request));
});

function cacheFirst(event, request) {
  return matchInCurrentCache(request, false).then(function (hit) {
    if (hit) return hit;
    return fetch(request).then(function (response) {
      if (isCacheable(response)) event.waitUntil(stash(request, response.clone()));
      return response;
    }).catch(function () {
      return matchInCurrentCache(request, false).then(function (fallback) {
        return fallback || Response.error();
      });
    });
  });
}

function networkFirst(event, request) {
  return fetch(request).then(function (response) {
    if (request.mode === 'navigate' && response.status >= 500) {
      return navigationFallback(request, response);
    }
    if (isCacheable(response)) event.waitUntil(stash(request, response.clone()));
    return response;
  }).catch(function () {
    if (request.mode === 'navigate') return navigationFallback(request);
    return matchInCurrentCache(request, true).then(function (hit) {
      return hit || Response.error();
    });
  });
}

function navigationFallback(request, response) {
  return matchInCurrentCache(request, true).then(function (hit) {
    if (hit) return hit;
    return matchInCurrentCache('./index.html', true).then(function (shell) {
      return shell || response || offlineFallback();
    });
  });
}

function offlineFallback() {
  const html = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Yoursanctuary</title><style>html,body{height:100%;margin:0;background:#161715;color:#F1EDE3;' +
    'font-family:system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;display:grid;place-items:center;text-align:center;padding:24px}' +
    'p{max-width:30ch;line-height:1.6;opacity:.72}</style>' +
    '<p>The sanctuary is resting offline.<br>Open it again when the connection returns.</p>';
  return new Response(html, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8' }
  });
}
