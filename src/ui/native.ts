import { Capacitor } from '@capacitor/core'

// Where the web version lives · links shared from the Android and iPhone apps point here
export const WEB_HOME = 'https://paraminder-dhiman.github.io/rangla/'

export const isNative = Capacitor.isNativePlatform()

// The base for room links · the app's own address (https://localhost) means nothing to a friend
export function shareBase(): string {
  return isNative || !location.protocol.startsWith('http') ? WEB_HOME : location.href
}

// Links that leave the game open in the phone's browser · inside the app, a new tab would have nowhere to go
if (isNative) {
  document.addEventListener('click', (event) => {
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[target="_blank"]')
    if (!link) return
    event.preventDefault()
    window.location.href = link.href
  })
}

// Android's back button does what the on-screen back or close would · on the home screen it leaves the app
export async function setupBackButton(root: HTMLElement): Promise<void> {
  if (Capacitor.getPlatform() !== 'android') return
  const { App } = await import('@capacitor/app')
  void App.addListener('backButton', () => {
    const sheet = document.querySelector<HTMLElement>('.overlay:not(.overlay--results)')
    if (sheet) {
      const close = sheet.querySelector<HTMLElement>('[data-close]')
      if (close) close.click()
      else window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      return
    }
    if (document.querySelector('.overlay--results, .tuner')) return
    const back = root.querySelector<HTMLElement>('[data-act="back"], [data-act="leave"]')
    if (back) back.click()
    else void App.exitApp()
  })
}

// Keeps the website up to date offline and installable · the apps already carry their own copy
export async function registerServiceWorker(): Promise<void> {
  if (isNative || !('serviceWorker' in navigator) || import.meta.env.DEV) return
  const { registerSW } = await import('virtual:pwa-register')
  registerSW({ immediate: true })
}

// A short buzz · the Haptics plugin in the apps, the Vibration API on Android browsers (iPhone browsers have neither)
export async function buzz(): Promise<void> {
  if (isNative) {
    const { Haptics, ImpactStyle } = await import('@capacitor/haptics')
    void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => undefined)
  } else {
    navigator.vibrate?.(30)
  }
}

// Keeps the screen on during a game · the apps already stay awake the whole time they're open
let wakeLock: { release(): Promise<void> } | null = null
let wanted = false

export function keepAwake(on: boolean): void {
  wanted = on
  if (isNative) return
  const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } }
  if (on && !wakeLock && nav.wakeLock && document.visibilityState === 'visible') {
    nav.wakeLock.request('screen').then((lock) => {
      wakeLock = lock
      if (!wanted) void release()
    }).catch(() => undefined)
  }
  if (!on) void release()
}

async function release(): Promise<void> {
  const lock = wakeLock
  wakeLock = null
  await lock?.release().catch(() => undefined)
}

// The browser drops the lock when the tab is hidden · take it again on the way back
document.addEventListener('visibilitychange', () => {
  wakeLock = null
  if (wanted) keepAwake(true)
})
