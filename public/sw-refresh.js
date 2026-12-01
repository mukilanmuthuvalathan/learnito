self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      let hadLegacyHtmlCache = false;
      try {
        const cacheNames = await caches.keys();
        for (const name of cacheNames) {
          if (name === 'study-notes-pages') {
            hadLegacyHtmlCache = true;
            await caches.delete(name);
          } else if (name.includes('workbox-precache')) {
            const cache = await caches.open(name);
            const keys = await cache.keys();
            const htmlKeys = keys.filter((req) => {
              const pathname = new URL(req.url).pathname;
              return /\.html$/i.test(pathname) || pathname === '/';
            });
            if (htmlKeys.length > 0) {
              hadLegacyHtmlCache = true;
              await Promise.all(htmlKeys.map((req) => cache.delete(req)));
            }
          }
        }
      } catch {
        // Ignore cache cleanup errors.
      }

      await self.clients.claim();

      if (!hadLegacyHtmlCache) return;

      try {
        const windowClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true
        });
        for (const client of windowClients) {
          if ('navigate' in client && client.url) {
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
