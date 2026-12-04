import { festivalToday } from './festivals'
import { prefs } from './storage'

const system = window.matchMedia('(prefers-color-scheme: dark)')

// Sets data-theme on the page · the colours themselves live in tokens.css
export function applyTheme(): void {
  const choice = prefs.settings.theme
  const dark = choice === 'dark' || (choice === 'system' && system.matches)
  const root = document.documentElement
  root.dataset.theme = dark ? 'dark' : 'light'
  root.style.colorScheme = dark ? 'dark' : 'light'
  // Comfort settings live on the root so every screen can size itself from them
  root.dataset.cards = prefs.settings.cardSize
  root.dataset.text = prefs.settings.textSize
  root.dataset.handed = prefs.settings.leftHanded ? 'left' : 'right'
  // Animations off stops every bit of motion, CSS included
  root.dataset.motion = prefs.settings.animations ? 'on' : 'off'
  // Festival decorations around Diwali and Holi
  root.dataset.festival = prefs.settings.festivals ? (festivalToday() ?? '') : ''
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#212f3a' : '#EFEBE3')
}

system.addEventListener('change', applyTheme)
