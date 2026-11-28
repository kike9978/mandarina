/* Review reminders, imported into the generated service worker (vite.config.ts).
 * Reads what src/learning/reminders.ts saves in the app's IndexedDB:
 *   settings['review-reminders']      -> JSON { on, dueAt: ISO[] }
 *   settings['review-reminders-sent'] -> 'YYYY-MM-DD' of the last reminder
 * Periodic Background Sync only fires in Chrome on Android for installed apps.
 */
const REMINDER_KEY = 'review-reminders'
const SENT_KEY = 'review-reminders-sent'

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('mandarina')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    // The app has never run here: nothing to read.
    req.onupgradeneeded = () => {
      req.transaction.abort()
    }
  })
}

function getSetting(db, key) {
  return new Promise((resolve, reject) => {
    const req = db.transaction('settings').objectStore('settings').get(key)
    req.onsuccess = () => resolve(req.result ? req.result.value : undefined)
    req.onerror = () => reject(req.error)
  })
}

function putSetting(db, key, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('settings', 'readwrite')
    tx.objectStore('settings').put({ key, value })
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

const today = () => new Date().toLocaleDateString('en-CA')

async function checkReviews() {
  const db = await openDb()
  try {
    const raw = await getSetting(db, REMINDER_KEY)
    if (!raw) return
    const state = JSON.parse(raw)
    if (!state.on) return
    const now = new Date().toISOString()
    const count = (state.dueAt || []).filter((d) => d <= now).length

    if (self.navigator.setAppBadge) {
      try {
        if (count > 0) await self.navigator.setAppBadge(count)
        else await self.navigator.clearAppBadge()
      } catch {
        /* badging not allowed */
      }
    }

    if (count <= 0 || Notification.permission !== 'granted') return
    if ((await getSetting(db, SENT_KEY)) === today()) return
    // Learner already has the app open: the home screen shows the count.
    const open = await self.clients.matchAll({ type: 'window' })
    if (open.some((c) => c.visibilityState === 'visible')) return

    await self.registration.showNotification('Mandarina', {
      body:
        count === 1
          ? '1 word is ready for review. A quick round keeps it fresh!'
          : `${count} words are ready for review. A quick round keeps them fresh!`,
      icon: '/pwa-192x192.png',
      badge: '/pwa-64x64.png',
      tag: 'review-reminder',
      data: { url: '/' },
    })
    await putSetting(db, SENT_KEY, today())
  } finally {
    db.close()
  }
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'review-reminders') event.waitUntil(checkReviews())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/'
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const win = wins.find((c) => 'focus' in c)
      if (win) return win.focus()
      return self.clients.openWindow(url)
    })(),
  )
})
