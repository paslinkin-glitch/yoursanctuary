/* Temporary cleanup worker for the retired main-domain app shell. */
'use strict';

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return caches.delete(key);
      }));
    }).then(function () {
      return self.registration.unregister();
    }).then(function () {
      return self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    }).then(function (clients) {
      clients.forEach(function (client) {
        if (!client || typeof client.navigate !== 'function') return;
        try {
          var navigation = client.navigate(client.url);
          if (navigation && typeof navigation.catch === 'function') navigation.catch(function () {});
        } catch (_) {}
      });
    }).catch(function () {})
  );
});
