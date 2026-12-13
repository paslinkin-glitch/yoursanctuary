/* Yoursanctuary — service worker (sanctuary-shell-v191). */
'use strict';

const VERSION = '191';
const CACHE = 'sanctuary-shell-v' + VERSION;
const CACHE_PREFIX = 'sanctuary-shell-';
const NETWORK_TIMEOUT_MS = 4200;

/* Every shell file carries the same version marker as index.html. The whole
   list is mandatory: a partial shell must not activate. */
const SHELL = [
  './index.html?v=191',
  './landing.html?v=191',
  './style.css?v=191',
  './app.js?v=191',
  './diagnostics.js?v=191',
  './brand-video.js?v=191',
  './player.js?v=191',
  './buffer.js?v=191',
  './audio.js?v=191',
  './videos-data.js?v=191',
  './videos-pexels.js?v=191',
  './videos-unified.js?v=191',
  './manifest.json?v=191',
  './assets/sanctuary-mark.svg?v=191',
  './fonts/cormorant-garamond-cyrillic.woff2',
  './fonts/cormorant-garamond-latin.woff2',
  './fonts/manrope-cyrillic.woff2',
  './fonts/manrope-latin.woff2',
  './icon-192.png?v=191',
  './icon-512.png?v=191',
  './icon-512-maskable.png?v=191',
  './apple-touch-icon.png',
  './favicon.ico', './assets/brand-icon.svg?v=191', './favicon-48.png?v=191'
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

  /* _audio_src/ is conversion material for the cloud workflow: it is never
     part of the shell, never precached and never stashed. */
  if (url.pathname.indexOf('/_audio_src/') !== -1) return;

  let range = '';
  try {
    range = request.headers.get('range') || '';
  } catch (_) {
    range = '';
  }
  if (range) return;
  /* Moving image is never a shell asset. It always comes straight from the network. */
  if (/\.(mp4|m4v|webm|m4a|mp3|aac)(?:\?|$)/i.test(url.pathname)) return;
  if (request.destination === 'video' || request.destination === 'audio') return;

  /* HTML is always Network-First: a release is visible on the next visit,
     while the versioned shell stays as the offline fallback. */
  if (isHtmlRequest(request, url)) {
    event.respondWith(fetchNavigation(request).then(function(response) {
      if (!response.ok) throw new Error('navigation');
      return response;
    }).catch(function() {
      const isApp = url.searchParams.has('app') || url.pathname.endsWith('/index.html');
      return matchInCurrentCache(isApp ? './index.html?v=191' : './landing.html?v=191', false).then(function(hit) {
        return hit || offlineFallback();
      });
    }));
    return;
  }

  /* Fonts, icons and photographs use exact URL matches in the versioned
     cache. A new release installs a fresh copy before deleting the old cache. HTML, scripts and styles stay network-first. */
  if (/\/fonts\//.test(url.pathname) || /\.(woff2|png|ico|jpe?g|webp)$/i.test(url.pathname)) {
    event.respondWith(cacheFirst(event, request));
    return;
  }

  event.respondWith(networkFirst(event, request));
});

function isHtmlRequest(request, url) {
  return request.mode === 'navigate' ||
    request.destination === 'document' ||
    /\.html?$/i.test(url.pathname);
}

function fetchNavigation(request) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  return new Promise(function(resolve, reject) {
    const timer = setTimeout(function() {
      if (controller) controller.abort();
      reject(new Error('navigation timeout'));
    }, NETWORK_TIMEOUT_MS);
    fetch(request, controller ? {cache:'no-store', signal:controller.signal} : {cache:'no-store'}).then(function(response) {
      clearTimeout(timer);
      resolve(response);
    }, function(error) {
      clearTimeout(timer);
      reject(error);
    });
  });
}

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

function cachedFallback(request) {
  return matchInCurrentCache(request, false).then(function (hit) {
    if (hit) return hit;
    if (request.mode !== 'navigate') return Response.error();
    return matchInCurrentCache('./index.html?v=191', false).then(function (shell) {
      return shell || offlineFallback();
    });
  });
}

function networkFirst(event, request) {
  return new Promise(function (resolve) {
    let settled = false;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      if (controller) controller.abort();
      cachedFallback(request).then(resolve);
    }, NETWORK_TIMEOUT_MS);

    fetch(request, controller ? { signal: controller.signal, cache: 'no-store' } : { cache: 'no-store' }).then(function (response) {
      if (settled) return;
      if (response && response.status >= 500) {
        settled = true;
        clearTimeout(timer);
        cachedFallback(request).then(resolve);
        return;
      }
      settled = true;
      clearTimeout(timer);
      if (isCacheable(response)) event.waitUntil(stash(request, response.clone()));
      resolve(response);
    }).catch(function () {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cachedFallback(request).then(resolve);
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
