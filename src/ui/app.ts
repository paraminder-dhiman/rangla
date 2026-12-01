import type { Seat } from '../engine/state'
import { GameHost } from '../game/host'
import { homeScreen, soloSetupScreen, type Screen } from './screens'
import { loadPrefs } from './storage'
import { TableScreen } from './table'

const BOT_NAMES = ['Aarav', 'Meera', 'Kabir', 'Zoya', 'Dev', 'Isha', 'Neel', 'Tara', 'Rohan']

// Swaps one screen for the next and tidies up after the old one
export function startApp(root: HTMLElement): void {
  const prefs = loadPrefs()
  let current: Screen | null = null
  let host: GameHost | null = null

  const show = (screen: Screen) => {
    current?.dispose?.()
    root.replaceChildren(screen.root)
    current = screen
    window.scrollTo(0, 0)
  }

  const home = () => {
    host?.destroy()
    host = null
    show(homeScreen(prefs, { solo: setup }))
  }

  const setup = () => show(soloSetupScreen(prefs, { back: home, start: play }))

  const play = () => {
    const seats: Seat[] = [
      { id: 'me', name: prefs.name },
      ...BOT_NAMES.slice(0, prefs.botCount).map((name, i) => ({ id: `bot${i + 1}`, name, isBot: true })),
    ]
    host?.destroy()
    host = new GameHost(seats, { ...prefs.rules })
    show(new TableScreen(host, 'me', home))
  }

  home()
}
