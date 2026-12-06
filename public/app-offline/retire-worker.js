// Installed shortcuts can still request the old worker after a site update.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(retire()));

async function retire() {
  const prefix = 'aim4price-' + RETIRED_APP + '-offline-shell-';
  const root = new URL(self.registration.scope);
  const cacheNames = await caches.keys();
  await Promise.all(cacheNames.filter(name => name.startsWith(prefix)).map(name => caches.delete(name)));
  try {
    const subscription = await self.registration.pushManager?.getSubscription();
    await subscription?.unsubscribe();
  } finally {
    await self.clients.claim();
    const windows = await self.clients.matchAll({ type: 'window' });
    await self.registration.unregister();
    const path = root.pathname.replace(/\/$/, '');
    await Promise.allSettled(windows.filter(client => {
      const url = new URL(client.url);
      return url.origin === root.origin && (url.pathname === path || url.pathname.startsWith(path + '/'));
    }).map(client => client.navigate(client.url)));
  }
}
