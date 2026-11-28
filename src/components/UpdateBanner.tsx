import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

const CHECK_EVERY_MS = 60 * 60 * 1000

/** Tells the learner a new build is ready and reloads into it on request. */
export function UpdateBanner() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>()
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (reg) setRegistration(reg)
    },
  })

  // Installed PWAs are often resumed rather than relaunched, so look for a new
  // build hourly and whenever the app comes back to the foreground.
  useEffect(() => {
    if (!registration) return
    const check = () => {
      if (navigator.onLine && !registration.installing) void registration.update().catch(() => {})
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') check()
    }
    const timer = window.setInterval(check, CHECK_EVERY_MS)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [registration])

  if (!needRefresh) return null

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[90] flex justify-center px-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))]">
      <div
        role="status"
        className="pointer-events-auto flex w-full max-w-md animate-pop-in items-center gap-2 rounded-2xl border-[3px] border-ink bg-paper py-2 pr-2 pl-4 shadow-chunky-sm"
      >
        <p className="flex-1 text-sm font-extrabold leading-tight">A new version of Mandarina is ready.</p>
        <button
          type="button"
          className="min-h-10 cursor-pointer rounded-xl px-3 text-sm font-bold underline underline-offset-2"
          onClick={() => setNeedRefresh(false)}
        >
          Later
        </button>
        <button
          type="button"
          className="cta-stripes min-h-10 cursor-pointer rounded-xl border-[2.5px] border-ink px-3 text-sm font-extrabold shadow-chunky-sm"
          onClick={() => void updateServiceWorker(true)}
        >
          Reload
        </button>
      </div>
    </div>
  )
}
