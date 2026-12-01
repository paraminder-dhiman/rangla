import { prefs } from './storage'

const system = window.matchMedia('(prefers-color-scheme: dark)')

// Sets data-theme on the page · the colours themselves live in tokens.css
export function applyTheme(): void {
  const choice = prefs.settings.theme
  const dark = choice === 'dark' || (choice === 'system' && system.matches)
  const root = document.documentElement
  root.dataset.theme = dark ? 'dark' : 'light'
  root.style.colorScheme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#212f3a' : '#EFEBE3')
}

system.addEventListener('change', applyTheme)
