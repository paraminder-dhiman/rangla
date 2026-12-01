import { Capacitor } from '@capacitor/core'

// Where the web version lives · links shared from the Android and iPhone apps point here
export const WEB_HOME = 'https://paraminder-dhiman.github.io/rangla/'

export const isNative = Capacitor.isNativePlatform()

// The base for room links · the app's own address (https://localhost) means nothing to a friend
export function shareBase(): string {
  return isNative || !location.protocol.startsWith('http') ? WEB_HOME : location.href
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
