import type { PlayerView } from '../engine/view'
import { el, esc } from './dom'
import { prefs, savePrefs } from './storage'

// The guided first game · short tips that point at the right thing as each moment comes up
// Nothing is scripted · the tips follow the game, so they arrive in whatever order it plays out

interface Tip {
  key: string
  title: string
  text: string
  target: string | null
}

export class Coach {
  private shown = new Set<string>()
  private current: HTMLElement | null = null
  private currentKey: string | null = null
  private turnWhenShown: string | null = null
  private done = false
  private count = 0

  update(view: PlayerView, root: HTMLElement, me: string): void {
    if (this.done) return
    // A tip about your move goes away once you've made it
    if (this.current && this.turnWhenShown === me && view.turn !== me && this.currentKey !== 'hand') this.hide()
    if (this.current || view.winner) return
    const tip = this.next(view, me)
    if (!tip) return
    // Wait a beat for cards to land before pointing at them
    setTimeout(() => {
      if (!this.current && !this.done) this.show(tip, root, view.turn)
    }, 500)
  }

  private next(view: PlayerView, me: string): Tip | null {
    const mine = view.turn === me
    const first = view.players.find((p) => p.id !== me)
    const playable = view.hand.filter((c) => view.playable.includes(c.id))
    const card = (id: number) => `[data-hand] .hand__card[data-card="${id}"]`
    const want = (key: string) => !this.shown.has(key)

    if (want('hand')) return { key: 'hand', title: 'This is your hand', text: 'Bright cards match the pile and can be played. Dim ones can’t right now.', target: '[data-hand]' }
    if (!mine) {
      if (want('bots') && this.shown.has('match')) return { key: 'bots', title: `${esc(first?.name ?? 'The bot')} plays next`, text: 'Bots take their turns on their own. Watch the pile to see what they play.', target: '.seats' }
      return null
    }
    if (view.drawnCardId === null && playable.length === 0 && want('draw')) return { key: 'draw', title: 'Nothing matches', text: 'Tap Draw to take a card. If it fits, you can play it straight away.', target: '[data-act="draw"]' }
    const me_ = view.players.find((p) => p.id === me)!
    if (me_.count === 2 && playable.length > 0 && !me_.calledLast && want('last')) return { key: 'last', title: 'Two cards left', text: 'Tap Last card before you play. Forget, and someone can catch you for 2 extra cards.', target: '[data-act="last"]' }
    const wild = playable.find((c) => c.kind === 'wild' || c.kind === 'wild4')
    if (wild && want('wild')) return { key: 'wild', title: wild.kind === 'wild4' ? 'Wild +4' : 'Wild cards', text: wild.kind === 'wild4' ? 'Goes on anything. You pick the colour and the next player draws 4.' : 'Goes on anything, and you pick the next colour.', target: card(wild.id) }
    const action = playable.find((c) => c.kind === 'skip' || c.kind === 'reverse' || c.kind === 'draw2')
    if (action && want('action')) {
      const words = { skip: ['Skip', 'The next player misses their turn.'], reverse: ['Reverse', 'Play changes direction. With two players it works like a skip.'], draw2: ['+2', 'The next player draws 2 and misses their turn.'] }[action.kind as 'skip' | 'reverse' | 'draw2']
      return { key: 'action', title: words[0], text: words[1], target: card(action.id) }
    }
    if (playable.length > 0 && want('match')) return { key: 'match', title: 'Match the pile', text: 'A card matches by colour, number or symbol. Tap it once to lift it, then tap again to play.', target: card(playable[0].id) }
    return null
  }

  private show(tip: Tip, root: HTMLElement, turn: string): void {
    this.count++
    this.shown.add(tip.key)
    this.currentKey = tip.key
    this.turnWhenShown = turn
    const target = tip.target ? root.querySelector<HTMLElement>(tip.target) : null
    const box = target?.getBoundingClientRect()

    const layer = el(`
      <div class="coach-layer" role="dialog" aria-label="${esc(tip.title)}">
        ${box ? `<div class="coach-ring" style="left:${box.left - 6}px;top:${box.top - 6}px;width:${box.width + 12}px;height:${box.height + 12}px"></div>` : '<div class="coach-dim"></div>'}
        <div class="coach">
          <span class="coach__step">TIP ${this.count}</span>
          <strong>${tip.title}</strong>
          <span>${tip.text}</span>
          <div class="coach__row">
            <button class="coach__skip" data-coach="skip">Skip tutorial</button>
            <button class="btn btn--primary" data-coach="ok">Got it</button>
          </div>
        </div>
      </div>`)
    const card = layer.querySelector<HTMLElement>('.coach')!
    // Above the spotlight when it's low on the screen, below it when it's high
    if (box) {
      if (box.top > window.innerHeight / 2) card.style.bottom = `${window.innerHeight - box.top + 18}px`
      else card.style.top = `${box.bottom + 18}px`
    } else {
      card.style.top = '30%'
    }
    layer.addEventListener('click', (event) => {
      const act = (event.target as HTMLElement).closest<HTMLElement>('[data-coach]')?.dataset.coach
      if (act === 'ok') this.hide()
      if (act === 'skip') this.stop()
    })
    document.body.append(layer)
    this.current = layer
  }

  private hide(): void {
    this.current?.remove()
    this.current = null
    this.currentKey = null
  }

  // The end of the guided game
  finish(): void {
    if (this.done) return
    this.hide()
    this.done = true
    prefs.settings.tutorialDone = true
    savePrefs()
    const layer = el(`
      <div class="coach-layer" role="dialog" aria-label="Tutorial done">
        <div class="coach-dim"></div>
        <div class="coach" style="top:28%">
          <span class="coach__step">ALL DONE</span>
          <strong>That’s the game</strong>
          <span>Solo games let you add more bots and switch on house rules like Holi, Jodi and Rangoli runs. How to play has every rule.</span>
          <div class="coach__row"><button class="btn btn--primary" data-coach="ok">Got it</button></div>
        </div>
      </div>`)
    layer.addEventListener('click', (event) => {
      if ((event.target as HTMLElement).closest('[data-coach]')) layer.remove()
    })
    document.body.append(layer)
  }

  private stop(): void {
    this.hide()
    this.done = true
    prefs.settings.tutorialDone = true
    savePrefs()
  }

  close(): void {
    this.hide()
    document.querySelectorAll('.coach-layer').forEach((l) => l.remove())
  }
}
