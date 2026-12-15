/// <reference lib="webworker" />

import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision?: string | null }>
}

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

self.addEventListener('push', (event) => {
  const data = event.data?.json() as { title?: string; body?: string; url?: string } | undefined
  event.waitUntil(self.registration.showNotification(data?.title || 'ZyklusTracker', {
    body: data?.body || 'Du hast eine Erinnerung.',
    icon: '/pwa-icon-512.png',
    badge: '/favicon.svg',
    data: { url: data?.url || '/' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const data = event.notification.data as { url?: string } | null
  const target = new URL(data?.url || '/', self.location.origin).href
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const existing = clients.find((client) => client.url === target)
    if (existing) {
      await existing.focus()
      return
    }
    await self.clients.openWindow(target)
  })())
})
