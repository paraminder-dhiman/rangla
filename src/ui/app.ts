import { buildDeck } from '../engine/cards'
import type { Seat } from '../engine/state'
import { GameHost, type HostSnapshot } from '../game/host'
import { land } from './anim'
import { audio } from './audio'
import { pickAvatars } from './avatar'
import { cardHTML } from './cards'
import { openMotionPanel } from './motion'
import { homeScreen, settingsScreen, soloSetupScreen, type Screen } from './screens'
import { clearSavedGame, loadSavedGame, prefs, saveGame } from './storage'
import { speedFactor, TableScreen } from './table'
import { applyTheme } from './theme'

const BOT_NAMES = ['Aarav', 'Meera', 'Kabir', 'Zoya', 'Dev', 'Isha', 'Neel', 'Tara', 'Rohan']

// Swaps one screen for the next and tidies up after the old one
export function startApp(root: HTMLElement): void {
  applyTheme()
  let current: Screen | null = null
  let host: GameHost | null = null

  // Sound can only start after the first tap or key press
  const unlock = () => audio.unlock()
  window.addEventListener('pointerdown', unlock, { once: true })
  window.addEventListener('keydown', unlock, { once: true })

  const show = (screen: Screen) => {
    current?.dispose?.()
    root.replaceChildren(screen.root)
    current = screen
    window.scrollTo(0, 0)
  }

  const hostOptions = () => ({ botSpeed: speedFactor(), onSave: (snapshot: HostSnapshot | null) => (snapshot ? saveGame(snapshot) : clearSavedGame()) })

  const home = () => {
    host?.destroy()
    host = null
    const saved = loadSavedGame<HostSnapshot>()
    show(
      homeScreen({
        solo: setup,
        resume: saved?.version === 1 ? () => resume(saved) : null,
        settings: () => show(settingsScreen({ back: home })),
        tune,
      }),
    )
  }

  const setup = () => show(soloSetupScreen({ back: home, start: play }))

  const play = () => {
    const avatars = pickAvatars(prefs.botCount, [prefs.avatar])
    const seats: Seat[] = [
      { id: 'me', name: prefs.name, avatar: prefs.avatar },
      ...BOT_NAMES.slice(0, prefs.botCount).map((name, i) => ({ id: `bot${i + 1}`, name, avatar: avatars[i], isBot: true })),
    ]
    host?.destroy()
    clearSavedGame()
    host = new GameHost(seats, { ...prefs.rules }, hostOptions())
    show(new TableScreen(host, 'me', home))
  }

  const resume = (snapshot: HostSnapshot) => {
    host?.destroy()
    try {
      host = GameHost.restore(snapshot, hostOptions())
      show(new TableScreen(host, 'me', home))
    } catch {
      clearSavedGame()
      home()
    }
  }

  // The hidden motion panel · previews a card landing on a small stage
  const tune = () => {
    const deck = buildDeck()
    const sample = () => deck[Math.floor(Math.random() * 100)]
    openMotionPanel((stage) => {
      stage.innerHTML = `<div class="tuner__card">${cardHTML(sample())}</div>`
      const card = stage.firstElementChild as HTMLElement
      const r = stage.getBoundingClientRect()
      land(card, new DOMRect(r.left - 140, r.top + 90, 60, 84))
    }, cardHTML(sample()))
  }

  window.addEventListener('keydown', (event) => {
    if (event.shiftKey && event.key.toLowerCase() === 'm' && !(event.target as HTMLElement).closest('input, select, textarea')) tune()
  })

  home()
}
