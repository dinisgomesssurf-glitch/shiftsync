// Adding ShiftSync to a phone's home screen. Android offers a real "install"
// prompt that we can open from a button; on iPhone people have to do it by hand.
import { useSyncExternalStore } from 'react'

let promptEvent = null, installed = false
const listeners = new Set()
const changed = () => listeners.forEach(cb => cb())

/** 'ios' | 'android' | null (a computer, or a browser inside another app, which can't do it). */
export function phoneKind(ua = navigator.userAgent, touchPoints = navigator.maxTouchPoints) {
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return /Safari\//.test(ua) ? 'ios' : null
  if (/Android/.test(ua)) return /; wv\)/.test(ua) ? null : 'android'
  return null
}

const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => {
    if (phoneKind() !== 'android') return // leave the browser's own button alone on computers
    e.preventDefault(); promptEvent = e; changed()
  })
  window.addEventListener('appinstalled', () => { installed = true; promptEvent = null; changed() })
}

const subscribe = cb => { listeners.add(cb); return () => listeners.delete(cb) }
const snapshot = () => (installed || standalone() ? null : promptEvent ? 'prompt' : phoneKind())

/** How this phone can add the app: 'prompt' (one tap), 'ios' or 'android' (show steps), or null. */
export const useInstallWay = () => useSyncExternalStore(subscribe, snapshot)

/** Opens Android's own dialog. True if they said yes. Each prompt works once. */
export async function openInstallPrompt() {
  const e = promptEvent
  if (!e) return false
  promptEvent = null
  await e.prompt()
  const { outcome } = await e.userChoice
  changed()
  return outcome === 'accepted'
}
