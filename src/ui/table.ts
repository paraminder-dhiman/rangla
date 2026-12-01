import { COLOURS, isWild, type Card, type Colour } from '../engine/cards'
import type { Action } from '../engine/moves'
import type { GameEvent } from '../engine/state'
import type { PlayerView } from '../engine/view'
import type { GameHost, HostUpdate, MatchInfo } from '../game/host'
import { bloom, burst, flyFrom, ghost, pulse, shake, stamp } from './anim'
import { backHTML, cardHTML, cardName, COLOUR_NAME, SHAPE, shapeHTML } from './cards'
import { $, el, esc } from './dom'
import type { Screen } from './screens'

const ICON_SKIP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M9 5v14M15 5v14"/></svg>'
const ICON_DIRECTION = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4"/></svg>'
const ORDER: Record<string, number> = { marigold: 0, rani: 1, teal: 2, indigo: 3 }
const KIND_ORDER: Record<Card['kind'], number> = { number: 0, skip: 1, reverse: 2, draw2: 3, wild: 4, wild4: 5 }

interface Snapshot {
  cards: Map<number, DOMRect>
  seats: Map<string, DOMRect>
  draw?: DOMRect
  discard?: DOMRect
}

export class TableScreen implements Screen {
  root: HTMLElement
  private view: PlayerView | null = null
  private match: MatchInfo | null = null
  private deadline: number | null = null
  private disconnect: () => void
  private resultsTimer: ReturnType<typeof setTimeout> | null = null
  private toastTimer: ReturnType<typeof setTimeout> | null = null
  private picking = false
  private readonly host: GameHost
  private readonly me: string
  private readonly onLeave: () => void
  private readonly onResize = () => this.layoutHand()

  constructor(host: GameHost, me: string, onLeave: () => void) {
    this.host = host
    this.me = me
    this.onLeave = onLeave
    this.root = el(`
      <main class="screen table">
        <header class="table__top">
          <button class="icon-btn" data-act="leave" aria-label="Leave game">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
          <span class="table__meta" data-meta></span>
        </header>
        <section class="seats" data-seats></section>
        <section class="centre">
          <div class="piles">
            <button class="pile pile--draw" data-act="draw" aria-label="Draw a card"></button>
            <div class="pile pile--discard" data-discard></div>
          </div>
          <p class="status" data-status></p>
          <p class="toast" data-toast aria-live="polite"></p>
        </section>
        <section class="me" data-me>
          <div class="me__head" data-me-head></div>
          <div class="hand" data-hand></div>
          <div class="actions" data-actions></div>
        </section>
      </main>
    `)

    this.root.addEventListener('click', (event) => this.onClick(event))
    window.addEventListener('resize', this.onResize)
    this.disconnect = host.connect(me, (update) => this.update(update))
  }

  dispose(): void {
    this.disconnect()
    window.removeEventListener('resize', this.onResize)
    if (this.resultsTimer) clearTimeout(this.resultsTimer)
    if (this.toastTimer) clearTimeout(this.toastTimer)
  }

  private update(update: HostUpdate): void {
    const before = this.snapshot()
    this.view = update.view
    this.match = update.match
    this.deadline = update.deadline
    this.render()

    const events = update.view.events
    if (update.fresh || events.some((e) => e.type === 'start')) requestAnimationFrame(() => requestAnimationFrame(() => this.deal()))
    else this.animate(events, before)

    this.root.querySelector('.overlay--results')?.remove()
    if (this.resultsTimer) clearTimeout(this.resultsTimer)
    if (update.view.winner) this.resultsTimer = setTimeout(() => this.showResults(), 1300)
  }

  private name(id: string): string {
    if (id === this.me) return 'You'
    return this.view?.players.find((p) => p.id === id)?.name ?? 'Someone'
  }

  // ─── Rendering ────────────────────────────────────────────────

  private render(): void {
    const view = this.view!
    const myTurn = view.turn === this.me && !view.winner
    const meIndex = view.players.findIndex((p) => p.id === this.me)
    const others = [...view.players.slice(meIndex + 1), ...view.players.slice(0, meIndex)]

    $(this.root, '[data-meta]').textContent =
      view.rules.mode === 'points' && this.match
        ? `Round ${this.match.round} · to ${view.rules.targetScore}`
        : 'Solo game'

    $(this.root, '[data-seats]').innerHTML = others
      .map((p) => {
        const isTurn = p.id === view.turn && !view.winner
        const catchable = view.catchable === p.id
        return `
        <button class="seat ${isTurn ? 'is-turn' : ''} ${catchable ? 'is-catchable' : ''}" data-seat="${p.id}"
          aria-label="${esc(p.name)} · ${p.count} cards${catchable ? ' · tap to catch' : ''}">
          <span class="seat__avatar">${esc(p.name.slice(0, 1).toUpperCase())}</span>
          <span class="seat__name">${esc(p.name)}</span>
          <span class="seat__count">${p.count}</span>
          ${p.calledLast && p.count === 1 ? '<span class="seat__badge">Last card</span>' : ''}
          ${catchable ? '<span class="seat__catch">Catch</span>' : ''}
        </button>`
      })
      .join('')

    const drawPile = $(this.root, '.pile--draw')
    drawPile.innerHTML = `${backHTML()}<span class="pile__count">${view.drawCount}</span>`
    drawPile.classList.toggle('is-live', myTurn && view.drawnCardId === null)

    $(this.root, '[data-discard]').innerHTML = [...view.under, view.top]
      .map((card, i, all) => {
        const tilt = ((card.id * 37) % 13) - 6
        const top = i === all.length - 1
        return `<div class="pile__card ${top ? 'is-top' : ''}" style="transform: rotate(${top ? 0 : tilt}deg)">${cardHTML(card)}</div>`
      })
      .join('')

    $(this.root, '[data-status]').innerHTML = this.statusHTML(view, myTurn)

    const me = view.players[meIndex]
    $(this.root, '[data-me-head]').innerHTML = `
      <span class="me__name ${myTurn ? 'is-turn' : ''}">${esc(me.name)}</span>
      ${me.calledLast && me.count === 1 ? '<span class="seat__badge">Last card</span>' : ''}
      ${view.catchable === this.me ? '<span class="me__warn">Call it before someone catches you</span>' : ''}
      ${myTurn && this.deadline ? `<span class="timer"><span style="animation-duration: ${Math.max(0, this.deadline - Date.now())}ms"></span></span>` : ''}
    `

    const hand = [...view.hand].sort(sortCards)
    $(this.root, '[data-hand]').innerHTML = hand
      .map((card) => {
        const playable = view.playable.includes(card.id)
        return `<button class="hand__card ${playable ? 'is-playable' : ''}" data-card="${card.id}" aria-label="${cardName(card)}${playable ? ' · playable' : ''}">${cardHTML(card)}</button>`
      })
      .join('')
    this.layoutHand()

    $(this.root, '[data-actions]').innerHTML = this.actionsHTML(view, myTurn)
  }

  private statusHTML(view: PlayerView, myTurn: boolean): string {
    const colour = view.currentColour
    const dir = `<span class="status__dir ${view.direction === -1 ? 'is-reversed' : ''}" aria-label="${view.direction === 1 ? 'Clockwise' : 'Anticlockwise'}">${ICON_DIRECTION}</span>`
    let text: string

    if (view.winner) text = view.winner === this.me ? 'You win' : `${esc(this.name(view.winner))} wins`
    else if (myTurn && view.canChallenge) text = `Challenge the +4, or draw ${view.pendingDraw}`
    else if (myTurn && view.pendingDraw > 0) text = `Stack, or draw ${view.pendingDraw}`
    else if (myTurn && view.drawnCardId !== null) text = 'Play the card you drew, or pass'
    else if (myTurn) text = 'Your turn'
    else text = `${esc(this.name(view.turn))}'s turn`

    const pending = view.pendingDraw > 0 && !myTurn ? `<span class="status__pending">+${view.pendingDraw}</span>` : ''
    return `${shapeHTML(colour)}<span class="status__colour colour-${colour}">${COLOUR_NAME[colour]}</span><span class="status__sep">·</span><span>${text}</span>${pending}${dir}`
  }

  private actionsHTML(view: PlayerView, myTurn: boolean): string {
    const me = view.players.find((p) => p.id === this.me)!
    let main = `<button class="btn" data-act="draw" ${myTurn ? '' : 'aria-disabled="true"'}>Draw</button>`
    if (myTurn && view.drawnCardId !== null) main = '<button class="btn" data-act="pass">Pass</button>'
    else if (myTurn && view.pendingDraw > 0) main = `<button class="btn" data-act="draw">Draw ${view.pendingDraw}</button>`

    const canCall = !view.winner && me.count <= 2 && !me.calledLast && view.rules.lastCardPenalty
    const call = `<button class="btn btn--primary" data-act="last" ${canCall ? '' : 'aria-disabled="true"'}>Last card</button>`
    const challenge = view.canChallenge ? '<button class="btn btn--accent" data-act="challenge">Challenge</button>' : ''
    return `${main}${challenge}${call}`
  }

  // Cards overlap more as the hand grows, so they always fit the width
  private layoutHand(): void {
    const hand = this.root.querySelector<HTMLElement>('[data-hand]')
    if (!hand) return
    const count = hand.children.length
    const width = hand.clientWidth
    if (width === 0) {
      requestAnimationFrame(() => this.layoutHand())
      return
    }
    const cardWidth = parseFloat(getComputedStyle(this.root).getPropertyValue('--card-w')) || 80
    const step = count > 1 ? Math.max(12, Math.min(cardWidth * 0.62, (width - cardWidth) / (count - 1))) : cardWidth
    hand.style.setProperty('--overlap', `${Math.min(0, step - cardWidth - 4)}px`)
  }

  // ─── Input ────────────────────────────────────────────────────

  private onClick(event: Event): void {
    const target = event.target as HTMLElement
    if (this.picking || !this.view) return

    const cardButton = target.closest<HTMLElement>('[data-card]')
    if (cardButton && cardButton.closest('[data-hand]')) return void this.tapCard(Number(cardButton.dataset.card), cardButton)

    const seat = target.closest<HTMLElement>('[data-seat]')
    if (seat) {
      if (this.view.catchable === seat.dataset.seat) this.send({ type: 'catch' })
      return
    }

    const act = target.closest<HTMLElement>('[data-act]')
    if (!act) return
    if (act.getAttribute('aria-disabled') === 'true') return void shake(act)

    switch (act.dataset.act) {
      case 'draw':
        return void this.send({ type: 'draw' })
      case 'pass':
        return void this.send({ type: 'pass' })
      case 'last':
        return void this.send({ type: 'callLast' })
      case 'challenge':
        return void this.send({ type: 'challenge' })
      case 'leave':
        return void this.confirmLeave()
    }
  }

  private async tapCard(cardId: number, button: HTMLElement): Promise<void> {
    const view = this.view!
    const card = view.hand.find((c) => c.id === cardId)
    if (!card) return
    if (!view.playable.includes(cardId)) return void shake(button)

    const action: Action = { type: 'play', cardId }
    if (isWild(card)) {
      const colour = await this.pickColour()
      if (!colour) return
      action.colour = colour
    }
    if (view.rules.sevenZero && card.kind === 'number' && card.value === 7 && view.hand.length > 1) {
      const target = await this.pickPlayer()
      if (!target) return
      action.target = target
    }
    this.send(action)
  }

  private send(action: Action): void {
    const result = this.host.dispatch(this.me, action)
    if (!result.ok) this.toast(result.reason)
  }

  private pickColour(): Promise<Colour | null> {
    return this.overlay<Colour>(
      'Pick a colour',
      `<div class="colours">${COLOURS.map(
        (c) => `<button class="colour-pick colour-pick--${c}" data-value="${c}"><span class="glyph glyph--${c} shape-${SHAPE[c]}"></span>${COLOUR_NAME[c]}</button>`,
      ).join('')}</div>`,
    )
  }

  private pickPlayer(): Promise<string | null> {
    const others = this.view!.players.filter((p) => p.id !== this.me)
    return this.overlay<string>(
      'Swap hands with',
      `<div class="choices">${others
        .map((p) => `<button class="choice" data-value="${p.id}"><span>${esc(p.name)}</span><span class="choice__meta">${p.count} cards</span></button>`)
        .join('')}</div>`,
    )
  }

  private confirmLeave(): void {
    void this.overlay<string>(
      'Leave this game?',
      `<p class="overlay__text">This game won't be saved.</p>
       <div class="overlay__row"><button class="btn btn--primary" data-value="leave">Leave</button></div>`,
    ).then((value) => {
      if (value === 'leave') this.onLeave()
    })
  }

  // A sheet that resolves with the chosen value, or null if dismissed
  private overlay<T extends string>(title: string, body: string): Promise<T | null> {
    this.picking = true
    const sheet = el(`
      <div class="overlay" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="sheet">
          <h2 class="sheet__title">${esc(title)}</h2>
          ${body}
          <button class="btn btn--ghost" data-value="">Cancel</button>
        </div>
      </div>`)
    this.root.append(sheet)

    return new Promise((resolve) => {
      sheet.addEventListener('click', (event) => {
        const hit = (event.target as HTMLElement).closest<HTMLElement>('[data-value]')
        if (!hit && event.target !== sheet) return
        this.picking = false
        sheet.remove()
        resolve(hit && hit.dataset.value ? (hit.dataset.value as T) : null)
      })
    })
  }

  private showResults(): void {
    const view = this.view!
    const match = this.match!
    const points = view.rules.mode === 'points'
    const matchOver = match.matchWinner !== null
    const winnerName = view.winner === this.me ? 'You' : this.name(view.winner!)

    const title = points && matchOver
      ? `${winnerName} ${view.winner === this.me ? 'win' : 'wins'} the match`
      : `${winnerName} ${view.winner === this.me ? 'win' : 'wins'}${points ? ' the round' : ''}`

    const scores = points
      ? `<ol class="scores">${[...view.players]
          .sort((a, b) => match.scores[b.id] - match.scores[a.id])
          .map((p) => `<li class="${p.id === view.winner ? 'is-winner' : ''}"><span>${esc(p.id === this.me ? 'You' : p.name)}</span><span>${match.scores[p.id]}${p.id === view.winner ? ` <em>+${match.lastRoundPoints}</em>` : ''}</span></li>`)
          .join('')}</ol>`
      : ''

    const next = points && !matchOver
      ? '<button class="btn btn--primary" data-result="next">Next round</button>'
      : '<button class="btn btn--primary" data-result="again">Play again</button>'

    const sheet = el(`
      <div class="overlay overlay--results" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="sheet">
          <h2 class="sheet__title sheet__title--big">${esc(title)}</h2>
          ${scores}
          ${next}
          <button class="btn btn--ghost" data-result="home">Home</button>
        </div>
      </div>`)

    sheet.addEventListener('click', (event) => {
      const choice = (event.target as HTMLElement).closest<HTMLElement>('[data-result]')?.dataset.result
      if (choice === 'next') this.host.nextRound()
      if (choice === 'again') this.host.newMatch()
      if (choice === 'home') this.onLeave()
    })
    this.root.append(sheet)
  }

  // ─── Animation ────────────────────────────────────────────────

  private snapshot(): Snapshot {
    const cards = new Map<number, DOMRect>()
    const seats = new Map<string, DOMRect>()
    this.root.querySelectorAll<HTMLElement>('[data-hand] [data-card]').forEach((b) => cards.set(Number(b.dataset.card), b.getBoundingClientRect()))
    this.root.querySelectorAll<HTMLElement>('[data-seat]').forEach((s) => seats.set(s.dataset.seat!, s.getBoundingClientRect()))
    seats.set(this.me, $(this.root, '[data-hand]').getBoundingClientRect())
    return {
      cards,
      seats,
      draw: this.root.querySelector('.pile--draw .card')?.getBoundingClientRect(),
      discard: this.root.querySelector('.pile--discard .is-top')?.getBoundingClientRect(),
    }
  }

  private deal(): void {
    const from = this.root.querySelector('.pile--draw .card')?.getBoundingClientRect()
    this.root.querySelectorAll<HTMLElement>('[data-hand] [data-card]').forEach((b, i) => flyFrom(b, from, i * 70, 380))
  }

  private animate(events: GameEvent[], before: Snapshot): void {
    const notes: string[] = []
    const lastPlay = [...events].reverse().find((e) => e.type === 'play')
    const seatEl = (id: string) =>
      id === this.me ? this.root.querySelector<HTMLElement>('[data-me]') : this.root.querySelector<HTMLElement>(`[data-seat="${id}"]`)
    let drawDelay = 0

    for (const event of events) {
      switch (event.type) {
        case 'play': {
          if (event !== lastPlay) break
          const top = this.root.querySelector<HTMLElement>('.pile--discard .is-top')
          if (!top) break
          const from = event.playerId === this.me ? before.cards.get(event.card.id) : before.seats.get(event.playerId)
          flyFrom(top, from)
          bloom(top.querySelector('.card')!)
          if (event.jumpIn) notes.push(`${this.name(event.playerId)} jumped in`)
          break
        }
        case 'draw': {
          if (event.playerId === this.me) {
            for (const card of event.cards) {
              const button = this.root.querySelector<HTMLElement>(`[data-hand] [data-card="${card.id}"]`)
              if (button) flyFrom(button, before.draw, drawDelay, 360)
              drawDelay += 70
            }
          } else {
            const to = seatEl(event.playerId)?.getBoundingClientRect()
            for (let i = 0; i < Math.min(event.count, 6); i++) {
              ghost(before.draw, to, drawDelay)
              drawDelay += 70
            }
          }
          if (event.reason === 'penalty' && event.count >= 2) {
            notes.push(`${this.name(event.playerId)} ${event.playerId === this.me ? 'draw' : 'draws'} ${event.count}`)
          }
          break
        }
        case 'skip':
          stamp(seatEl(event.playerId), ICON_SKIP)
          if (event.playerId === this.me) notes.push('You were skipped')
          break
        case 'reverse': {
          const dir = this.root.querySelector<HTMLElement>('.status__dir')
          if (dir) pulse(dir)
          notes.push('Reverse')
          break
        }
        case 'stack':
          notes.push(`Stacked to +${event.total}`)
          break
        case 'colour':
          if (event.playerId !== this.me) notes.push(`${this.name(event.playerId)} picked ${COLOUR_NAME[event.colour].toLowerCase()}`)
          break
        case 'call':
          pulse(seatEl(event.playerId))
          if (event.playerId !== this.me) notes.push(`${this.name(event.playerId)} · last card`)
          break
        case 'catch':
          shake(seatEl(event.playerId))
          notes.push(`${this.name(event.byId)} caught ${event.playerId === this.me ? 'you' : this.name(event.playerId)} · +2`)
          break
        case 'challenge':
          notes.push(
            event.guilty
              ? `Caught bluffing · ${this.name(event.offenderId)} ${event.offenderId === this.me ? 'draw' : 'draws'}`
              : `The +4 was fair · ${this.name(event.challengerId)} ${event.challengerId === this.me ? 'draw' : 'draws'} 6`,
          )
          break
        case 'swap':
          notes.push(`${this.name(event.playerId)} swapped hands with ${event.withId === this.me ? 'you' : this.name(event.withId)}`)
          break
        case 'rotate':
          notes.push('Every hand moved on')
          break
        case 'reshuffle':
          notes.push('Reshuffled the pile')
          break
        case 'win':
          setTimeout(() => burst(this.root.querySelector('.pile--discard')?.getBoundingClientRect()), 350)
          break
        case 'start':
        case 'pass':
          break
      }
    }

    if (notes.length) this.toast(notes.slice(-2).join(' · '))
  }

  private toast(text: string): void {
    const toast = $(this.root, '[data-toast]')
    toast.textContent = text
    toast.classList.remove('is-shown')
    void toast.offsetWidth
    toast.classList.add('is-shown')
    if (this.toastTimer) clearTimeout(this.toastTimer)
    this.toastTimer = setTimeout(() => toast.classList.remove('is-shown'), 2200)
  }
}

function sortCards(a: Card, b: Card): number {
  const colour = (c: Card) => (c.colour ? ORDER[c.colour] : 9)
  return colour(a) - colour(b) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.value ?? 0) - (b.value ?? 0) || a.id - b.id
}
