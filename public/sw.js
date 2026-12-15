// The old Nuxt 2 app registered a service worker at this address and cached its pages. This replacement removes itself
// and its caches the next time a browser checks for an update, so nobody keeps being served the old app.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.registration.unregister()
    for (const key of await caches.keys()) await caches.delete(key)
    for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url)
  })())
})
