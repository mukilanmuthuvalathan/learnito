self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      let hadStalePageCache = false;
      try {
        const cacheNames = await caches.keys();
        for (const name of cacheNames) {
          if (
            name === 'study-notes-pages' ||
            name === 'study-notes-pages-v2' ||
            name === 'study-notes-pages-v3'
          ) {
            hadStalePageCache = true;
            await caches.delete(name);
          } else if (name.includes('workbox-precache')) {
            const cache = await caches.open(name);
            const keys = await cache.keys();
            const htmlKeys = keys.filter((req) => {
              const pathname = new URL(req.url).pathname;
              return /\.html$/i.test(pathname) || pathname === '/';
            });
            if (htmlKeys.length > 0) {
              hadStalePageCache = true;
              await Promise.all(htmlKeys.map((req) => cache.delete(req)));
            }
          }
        }
      } catch {
        // Ignore cache cleanup errors.
      }

      await self.clients.claim();

      try {
        const windowClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true
        });
        for (const client of windowClients) {
          client.postMessage({ type: 'LEARNITO_SW_ACTIVATED' });
          if (hadStalePageCache && 'navigate' in client && client.url) {
            try {
              await client.navigate(client.url);
            } catch {
              // Ignore navigation errors on restricted contexts.
            }
          }
        }
      } catch {
        // Ignore client match errors.
      }
    })()
  );
});
