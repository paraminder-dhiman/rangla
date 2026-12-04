import { Coach } from './coach'
import { dailyStreak, dailyToday, recordDaily } from './progress'
import { shareDaily } from './daily'
import { activeRangla, openTableRules, ruleEntry } from './howto'
import { markTip, recordRound, recordRun, tipSeen } from './progress'
import { cardLabel, COLOURS, isWild, type Card, type Colour } from '../engine/cards'
import { comboOrder, comboPossible, type Action } from '../engine/moves'
import type { GameEvent } from '../engine/state'
import type { PlayerView } from '../engine/view'
import type { HostUpdate, MatchInfo } from '../game/host'
import type { TableLink } from '../game/link'
import { banner, burst, dimSeat, flyFrom, ghost, land, pulse, shake } from './anim'
import { motion } from './motion'
import { buzz, keepAwake } from './native'
import { reactionHTML } from './reactions'
import { PHRASES, REACTION_COOLDOWN, REACTION_TEXT, REACTIONS, type Reaction } from '../game/reactions'
import { HEART, SUPPORT_URL } from './screens'
import { audio } from './audio'
import { avatarHTML } from './avatar'
import { backHTML, cardHTML, COLOUR_NAME, shapeHTML } from './cards'
import { $, el, esc, reducedMotion } from './dom'
import { GEAR, settingsPanel, type Screen } from './screens'
import { prefs, savePrefs } from './storage'

// Two arcs either side of the piles · up on the left and down on the right is clockwise, and it flips when play reverses
const DIRECTION_RING = `<svg viewBox="0 0 200 100" preserveAspectRatio="none" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path vector-effect="non-scaling-stroke" d="M16 78 Q 0 50 16 22" /><path vector-effect="non-scaling-stroke" d="M9 26 L 16 22 L 19 30" />
  <path vector-effect="non-scaling-stroke" d="M184 22 Q 200 50 184 78" /><path vector-effect="non-scaling-stroke" d="M191 74 L 184 78 L 181 70" />
</svg>`
const ICON_REACT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><circle cx="9" cy="10" r=".6" fill="currentColor"/><circle cx="15" cy="10" r=".6" fill="currentColor"/></svg>'
const ICON_SORT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h10M4 12h7M4 17h4M17 5v14M14 16l3 3 3-3"/></svg>'
// Gap between the cards of a run or a pair landing on the pile
const COMBO_STEP = 120
const RULES_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M9 8.5h6M9 12h6M9 15.5h3.5"/></svg>'
const BOT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9.5 13h.01M14.5 13h.01"/></svg>'
const GIFT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M12 5v14M8 8l4 4 4-4"/></svg>'
const SPARK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/></svg>'
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
const ICON_CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
const COLOUR_ORDER: Record<string, number> = { marigold: 0, rani: 1, teal: 2, indigo: 3 }
const KIND_ORDER: Record<Card['kind'], number> = { number: 0, skip: 1, reverse: 2, draw2: 3, wild: 4, wild4: 5, holi: 6 }
// How far a press has to move before it counts as a drag rather than a tap
const DRAG_START = 10
// How far a dragged card turns in 3D, in degrees
const MAX_TURN = 40

interface Drag {
  kind: 'card' | 'pile'
  cardId: number | null
  pointerId: number
  startX: number
  startY: number
  lastX: number
  source: HTMLElement
  ghost: HTMLElement | null
  offsetX: number
  offsetY: number
  tilt: number
  tiltX: number
  // Where the pointer wants the card, and where the card actually is · it eases toward the pointer every frame
  targetX: number
  targetY: number
  x: number
  y: number
  frame: number
}

const TITLE = 'Rangla'

interface Snapshot {
  cards: Map<number, DOMRect>
  seats: Map<string, DOMRect>
  draw?: DOMRect
}

export class TableScreen implements Screen {
  root: HTMLElement
  private view: PlayerView | null = null
  private match: MatchInfo | null = null
  private deadline: number | null = null
  private log: string[] = []
  private lastTurn: string | null = null
  // Tap twice to play · the card lifted by the first tap, and whether the last tap was a finger
  private selected: number | null = null
  // More cards lifted after the first, for a Rangoli run or a pair
  private extra: number[] = []
  private touch = false
  private stopReactions: (() => void) | null = null
  // Drag and drop · a press becomes a drag once it moves far enough, otherwise it stays a tap
  private drag: Drag | null = null
  private suppressClick = false
  private dropOrigin: { cardId: number | null; rect: DOMRect } | null = null
  private reactedAt = 0
  private disconnect: () => void
  private resultsTimer: ReturnType<typeof setTimeout> | null = null
  private toastTimer: ReturnType<typeof setTimeout> | null = null
  private picking = false
  private dealing = false
  private stopNotices: (() => void) | null = null
  private readonly link: TableLink
  private readonly me: string
  private readonly onLeave: () => void
  private readonly onResize = () => {
    this.placeActions()
    this.layoutHand()
    this.holiHints()
  }
  // The hand you held as Daya knocked you out · shown until the drawing has played out
  private outHold: { hand: Card[]; until: number } | null = null
  // The card a Holi pass just gave you · it stays lifted and glowing for a moment
  private gift: { cardId: number; from: string; lands: number; until: number } | null = null
  private giftTimer: ReturnType<typeof setTimeout> | null = null
  private readonly onSettings = () => {
    if (this.view) this.render()
  }
  private readonly onKey = (event: KeyboardEvent) => this.keyboard(event)
  private readonly onVisible = () => {
    if (!document.hidden) document.title = TITLE
  }

  // Solo games allow a few personal shortcuts, like auto-calling your last card
  private readonly solo: boolean

  // The daily deal's date, when this is today's deal
  private readonly daily: string | null
  // The guided first game
  private readonly coach: Coach | null
  // Turns you've taken this round · the daily deal's score
  private myTurns = 0
  private turnBefore: string | null = null

  constructor(link: TableLink, me: string, onLeave: () => void, options: { solo?: boolean; daily?: string; tutorial?: boolean } = {}) {
    this.solo = !!options.solo
    this.daily = options.daily ?? null
    this.coach = options.tutorial ? new Coach() : null
    this.link = link
    this.me = me
    this.onLeave = onLeave
    this.root = el(`
      <main class="screen table">
        <header class="table__top">
          <button class="icon-btn" data-act="leave" aria-label="Leave game">${ICON_CLOSE}</button>
          <span class="table__meta" data-meta></span>
          <button class="icon-btn" data-act="settings" aria-label="Settings">${GEAR}</button>
        </header>
        <div class="arena" data-arena>
          <section class="seats" data-seats></section>
          <section class="centre">
            <div class="piles">
              <div class="direction" data-direction>${DIRECTION_RING}</div>
              <button class="pile pile--draw" data-act="draw" aria-label="Draw a card"></button>
              <div class="pile pile--discard" data-discard role="button" tabindex="0" aria-label="Last cards played"></div>
            </div>
            <p class="status" data-status></p>
            <p class="toast" data-toast aria-live="polite"></p>
          </section>
        </div>
        <aside class="log" aria-label="Recent moves">
          <h2 class="log__title">Recent moves</h2>
          <ol class="log__list" data-log></ol>
        </aside>
        <section class="me" data-me>
          <div class="me__head" data-me-head></div>
          <div class="hand" data-hand></div>
          <div class="actions" data-actions></div>
        </section>
      </main>
    `)

    this.root.addEventListener('click', (event) => this.onClick(event))
    this.root.addEventListener('pointerdown', (event) => {
      this.touch = event.pointerType === 'touch'
      this.pressStart(event)
    })
    this.root.addEventListener('pointermove', (event) => this.pressMove(event))
    this.root.addEventListener('pointerup', (event) => this.pressEnd(event, false))
    this.root.addEventListener('pointercancel', (event) => this.pressEnd(event, true))
    keepAwake(true)
    window.addEventListener('resize', this.onResize)
    window.addEventListener('rangla-settings', this.onSettings)
    this.placeActions()
    window.addEventListener('keydown', this.onKey)
    document.addEventListener('visibilitychange', this.onVisible)
    this.stopNotices = link.onNotice?.((text) => this.toast(text)) ?? null
    this.stopReactions = link.onReaction?.((from, reaction) => this.showReaction(from, reaction)) ?? null
    this.disconnect = link.connect(me, (update) => this.update(update))
  }

  dispose(): void {
    keepAwake(false)
    this.disconnect()
    this.stopNotices?.()
    this.stopReactions?.()
    window.removeEventListener('resize', this.onResize)
    window.removeEventListener('rangla-settings', this.onSettings)
    window.removeEventListener('keydown', this.onKey)
    document.querySelector('.holi-hints')?.remove()
    if (this.giftTimer) clearTimeout(this.giftTimer)
    this.coach?.close()
    document.removeEventListener('visibilitychange', this.onVisible)
    document.title = TITLE
    if (this.resultsTimer) clearTimeout(this.resultsTimer)
    if (this.toastTimer) clearTimeout(this.toastTimer)
  }

  private update(update: HostUpdate): void {
    const before = this.snapshot()
    // Knocked out by Daya · keep showing the hand as it grows to the limit, then let it go
    const outEvent = update.view.events.find((e) => e.type === 'out' && e.playerId === this.me)
    if (outEvent && this.view && !reducedMotion()) {
      const drawn = update.view.events.flatMap((e) => (e.type === 'draw' && e.playerId === this.me ? e.cards : []))
      const held = [...this.view.hand, ...drawn.filter((c) => !this.view!.hand.some((h) => h.id === c.id))]
      this.outHold = { hand: held, until: Date.now() + drawn.length * 70 + motion.flyDuration + 500 }
      setTimeout(() => {
        this.outHold = null
        if (this.view) this.render()
      }, this.outHold.until - Date.now())
    }
    this.view = update.view
    this.match = update.match
    this.deadline = update.deadline

    const events = update.view.events
    // A turn of yours ends when play moves on from you
    if (this.turnBefore === this.me && update.view.turn !== this.me) this.myTurns++
    if (events.some((e) => e.type === 'start')) this.myTurns = 0
    this.turnBefore = update.view.turn
    this.record(events)
    if (events.some((e) => e.type === 'start')) this.log = []
    for (const event of events) {
      const line = this.describe(event)
      if (line) this.log.unshift(line)
    }
    this.log = this.log.slice(0, 40)

    this.render()

    // Deal at the start of a round · a game picked up halfway through just appears
    const starting = events.some((e) => e.type === 'start') || (update.fresh && update.view.seq <= 1)
    if (starting) requestAnimationFrame(() => requestAnimationFrame(() => this.deal()))
    else this.animate(events, before)

    this.turnAlert(update.view)
    if (this.coach) this.coach.update(update.view, this.root, this.me)
    else this.tip(update.view)

    this.root.querySelector('.overlay--results')?.remove()
    if (this.resultsTimer) clearTimeout(this.resultsTimer)
    if (update.view.winner) this.resultsTimer = setTimeout(() => this.showResults(), 1400)
  }

  // Who plays after the current player · knocked out players are stepped over
  private nextUp(view: PlayerView): string | null {
    if (view.winner || view.holi) return null
    const count = view.players.length
    let index = view.players.findIndex((p) => p.id === view.turn)
    for (let i = 0; i < count; i++) {
      index = (((index + view.direction) % count) + count) % count
      if (!view.players[index].out) break
    }
    const id = view.players[index].id
    return id === view.turn ? null : id
  }

  // The last few cards played, with who played them and what they did
  private history: { card: Card; playerId: string; note: string }[] = []

  private record(events: GameEvent[]): void {
    for (const event of events) {
      if (event.type === 'start') this.history = []
      if (event.type === 'play') this.history.unshift({ card: event.card, playerId: event.playerId, note: '' })
      const latest = this.history[0]
      if (!latest) continue
      if (event.type === 'colour' && event.playerId === latest.playerId) latest.note = `picked ${COLOUR_NAME[event.colour]}`
      if (event.type === 'skip') latest.note = `skipped ${this.name(event.playerId) === 'You' ? 'you' : this.name(event.playerId)}`
      if (event.type === 'win' && !this.counted) {
        this.counted = true
        const view = this.view!
        if (this.daily) recordDaily({ date: this.daily, won: event.playerId === this.me, turns: this.myTurns })
        if (this.coach) {
          this.coach.finish()
          continue
        }
        const winner = view.players.find((p) => p.id === event.playerId)
        const mine = view.players.find((p) => p.id === this.me)
        recordRound(!!winner && (winner.id === this.me || (view.jodi && winner.team === mine?.team)), view.jodi)
      }
      if (event.type === 'start') this.counted = false
      if (event.type === 'combo' && event.kind === 'run' && event.playerId === this.me) recordRun()
    }
    this.history = this.history.slice(0, 5)
  }
  private counted = false

  private openHistory(): void {
    if (!this.history.length) return
    const view = this.view!
    const sheet = el(`
      <div class="overlay" role="dialog" aria-modal="true" aria-label="Last cards played">
        <div class="sheet">
          <h2 class="sheet__title">Last ${this.history.length === 1 ? 'card' : `${this.history.length} cards`}</h2>
          <div class="history">${this.history
            .map((h) => {
              const who = view.players.find((p) => p.id === h.playerId)
              return `<div class="history__row"><span class="history__card">${cardHTML(h.card)}</span>${avatarHTML(who?.avatar ?? '')}<span class="history__who">${esc(this.name(h.playerId))}${h.note ? `<span>${esc(h.note)}</span>` : ''}</span></div>`
            })
            .join('')}</div>
          <button class="btn btn--primary" data-done>Close</button>
        </div>
      </div>`)
    sheet.addEventListener('click', (event) => {
      const target = event.target as HTMLElement
      if (target === sheet || target.closest('[data-done]')) sheet.remove()
    })
    this.root.append(sheet)
  }

  // A one-time note the first time you sit at a table with a Rangla rule you haven't seen yet
  private tip(view: PlayerView): void {
    if (this.root.querySelector('.tip') || view.winner) return
    const fresh = activeRangla(view.rules, view.jodi).find((r) => !tipSeen(r.key))
    if (!fresh) return
    const entry = ruleEntry(fresh.key, view.rules)
    if (!entry) return
    const tip = el(`<div class="tip" role="status"><span class="tip__new">NEW</span><span class="tip__text"><strong>${esc(entry.title)} is on at this table</strong>${esc(entry.text)}</span><button class="tip__ok" data-tip="${fresh.key}">Got it</button></div>`)
    // Just under the status line, clear of your hand
    $(this.root, '.centre').append(tip)
    const place = () => {
      const status = $(this.root, '[data-status]').getBoundingClientRect()
      const parent = (tip.offsetParent ?? this.root).getBoundingClientRect()
      tip.style.top = `${status.bottom - parent.top + 10}px`
    }
    place()
    // Once the deal settles the status line may have moved
    setTimeout(place, 600)
  }

  // A Holi card is out and you still have to pick a card to pass
  private passing(view: PlayerView): boolean {
    return !!view.holi && !view.winner && view.holi.waiting.includes(this.me)
  }

  // Picking a card to slide to your Jodi partner
  private jodiPicking = false

  // Cards you can tap right now · playable cards, or any card while passing for Holi or to your partner
  private tappable(view: PlayerView, cardId: number): boolean {
    return this.passing(view) || this.jodiPicking ? view.hand.some((c) => c.id === cardId) : view.playable.includes(cardId)
  }

  // Jodi numbers as players see them · Jodi 1, Jodi 2 and so on
  private jodiNumber(view: PlayerView, team: number): number {
    return [...new Set(view.players.map((p) => p.team))].sort((a, b) => a - b).indexOf(team) + 1
  }

  private partnerOf(view: PlayerView, id: string): string | null {
    const team = view.players.find((p) => p.id === id)?.team
    return view.players.find((p) => p.id !== id && p.team === team)?.id ?? null
  }

  private name(id: string): string {
    if (id === this.me) return 'You'
    return this.view?.players.find((p) => p.id === id)?.name ?? 'Someone'
  }

  // ─── Rendering ────────────────────────────────────────────────

  private render(): void {
    const view = this.view!
    const myTurn = view.turn === this.me && !view.winner && !view.holi
    const passing = this.passing(view)
    const meIndex = view.players.findIndex((p) => p.id === this.me)
    const others = [...view.players.slice(meIndex + 1), ...view.players.slice(0, meIndex)]

    // The whole screen says whose turn it is · a frame in the current colour when it's yours
    this.root.classList.toggle('is-my-turn', myTurn)
    this.root.dataset.colour = view.currentColour
    if (!view.hand.some((c) => c.id === this.selected && this.tappable(view, c.id))) this.selected = null
    this.extra = this.selected === null || this.passing(view) || view.turn !== this.me ? [] : this.extra.filter((id) => view.hand.some((c) => c.id === id))

    const direction = $(this.root, '[data-direction]')
    if (direction.classList.contains('is-reversed') !== (view.direction === -1)) {
      direction.classList.toggle('is-reversed', view.direction === -1)
      direction.setAttribute('aria-label', view.direction === 1 ? 'Play goes clockwise' : 'Play goes anticlockwise')
      if (!reducedMotion() && this.lastTurn !== null) direction.animate([{ rotate: '-120deg', opacity: 0 }, { rotate: '0deg' }], { duration: 600, easing: motion.ease })
    }

      view.rules.mode === 'points' && this.match
        ? `${this.link.label} · round ${this.match.round} · to ${view.rules.targetScore}`
        : this.link.label

    // Seats sit on an arc from your left, over the top, to your right · the order play moves in
    const seats = $(this.root, '[data-seats]')
    seats.classList.toggle('seats--crowded', others.length >= 6)
    const myTeam = view.players[meIndex].team
    const next = this.nextUp(view)
    seats.innerHTML = others
      .map((p, i) => {
        // Evenly spaced across the width, lifted onto an arc so the middle seats sit highest
        const x = others.length === 1 ? 50 : 7 + (86 * i) / (others.length - 1)
        const y = 62 - 52 * Math.sqrt(Math.max(0, 1 - ((x - 50) / 48) ** 2))
        const isTurn = p.id === view.turn && !view.winner && !view.holi
        const catchable = view.catchable === p.id
        const fan = Array.from({ length: Math.min(p.count, 8) }, () => '<i></i>').join('')
        const partner = view.jodi && p.team === myTeam
        const jodi = view.jodi
          ? `<span class="jodi-tag ${partner ? 'is-partner' : ''}">${partner ? 'Your jodi' : `Jodi ${this.jodiNumber(view, p.team)}`}</span>`
          : ''
        return `
        <button class="seat ${isTurn ? 'is-turn' : ''} ${catchable ? 'is-catchable' : ''} ${partner ? 'is-partner' : ''} ${p.out ? 'is-out' : ''} ${p.away ? 'is-away' : ''}" data-seat="${p.id}"
          style="--x: ${x.toFixed(1)}%; --y: ${y.toFixed(1)}%"
          aria-label="${esc(p.name)} · ${p.out ? 'out' : `${p.count} cards`}${p.away ? ' · away, a bot is playing' : ''}${partner ? ' · your jodi' : ''}${next === p.id ? ' · next' : ''}${catchable ? ' · tap to catch' : ''}">
          <span class="seat__avatar">${next === p.id ? '<span class="next-tag" aria-hidden="true">NEXT</span>' : ''}${avatarHTML(p.avatar)}${isTurn && this.deadline ? `<svg class="seat__ring" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.5" pathLength="100" style="animation-duration: ${Math.max(0, this.deadline - Date.now())}ms"/></svg>` : ''}</span>
          <span class="seat__info">
            <span class="seat__name">${esc(p.name)}</span>
            <span class="seat__count">${p.out ? 'Out' : p.count}</span>
          </span>
          <span class="seat__fan" aria-hidden="true">${fan}</span>
          ${p.away ? `<span class="away-tag">${BOT}Away</span>` : ''}
          ${jodi}
          ${p.calledLast && p.count === 1 ? '<span class="seat__badge">Last card</span>' : ''}
          ${catchable ? '<span class="seat__catch">Catch</span>' : ''}
        </button>`
      })
      .join('')

    // What's switched on at this table · tap for the rules
    const rules = activeRangla(view.rules, view.jodi)
    $(this.root, '[data-meta]').innerHTML = `<button class="rules-chip" data-act="rules" aria-label="Rules at this table">${RULES_ICON}<span>${rules.length ? rules.map((r) => r.short).join(' · ') : 'Classic rules'}</span></button>`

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
    const calledBadge = me.calledLast && me.count === 1
    // Jodi pass · once a round on your turn, slide a card to your partner
    if (!view.canJodiPass) this.jodiPicking = false
    const partner = view.jodi ? view.players.find((p) => p.id !== this.me && p.team === me.team) : null
    const jodiPill =
      view.canJodiPass && partner
        ? `<button class="power power--jodi ${this.jodiPicking ? 'is-on' : ''}" data-act="jodipass" aria-pressed="${this.jodiPicking}">${GIFT}${this.jodiPicking ? 'Pick a card · cancel' : `Pass to ${esc(partner.name)}`}</button>`
        : ''
    $(this.root, '[data-me-head]').innerHTML = `
      <span class="me__avatar ${calledBadge ? 'is-called' : ''}">${next === this.me ? '<span class="next-tag" aria-hidden="true">NEXT</span>' : ''}${avatarHTML(me.avatar)}${calledBadge ? '<span class="me__last">LAST</span>' : ''}</span>
      <span class="me__name ${myTurn ? 'is-turn' : ''}">${esc(me.name)}</span>
      ${me.out && !this.outHold ? '' : `<span class="seat__count me__count" aria-label="${this.outHold?.hand.length ?? me.count} cards">${this.outHold?.hand.length ?? me.count}</span>`}
      ${myTurn && !jodiPill ? `<span class="turn-pill turn-pill--${view.currentColour}">Your turn</span>` : ''}
      ${jodiPill}
      ${view.catchable === this.me ? '<span class="me__warn">Call it before someone catches you</span>' : ''}
      ${me.away ? '<button class="me__away" data-act="back">A bot is playing for you · tap to take back</button>' : ''}
      ${me.out && !this.outHold ? '<span class="me__warn">You\'re out · Daya</span>' : ''}
      ${(myTurn || passing) && this.deadline ? `<span class="timer"><span style="animation-duration: ${Math.max(0, this.deadline - Date.now())}ms"></span></span>` : '<span class="me__spacer"></span>'}
      ${this.link.react ? `<button class="icon-btn icon-btn--small" data-act="react" aria-label="Send a reaction" aria-keyshortcuts="R" title="Reactions (R)">${ICON_REACT}</button>` : ''}
      <button class="icon-btn icon-btn--small" data-act="sort" aria-label="Sort by ${prefs.settings.handSort === 'colour' ? 'number' : 'colour'}" title="Sort by ${prefs.settings.handSort === 'colour' ? 'number' : 'colour'}">${ICON_SORT}</button>
    `

    const held = this.outHold && Date.now() < this.outHold.until ? this.outHold.hand : null
    const hand = [...(held ?? view.hand)].sort(prefs.settings.handSort === 'number' ? sortByNumber : sortByColour)
    const handEl = $(this.root, '[data-hand]')
    handEl.classList.toggle('is-waiting', !myTurn && !passing)
    handEl.classList.toggle('is-passing', passing)
    handEl.innerHTML = hand
      .map((card, i) => {
        const playable = this.tappable(view, card.id)
        const key = i < 9 ? String(i + 1) : i === 9 ? '0' : ''
        const selected = card.id === this.selected || this.extra.includes(card.id)
        const dragged = this.drag?.ghost && this.drag.cardId === card.id
        const gift = this.gift && this.gift.cardId === card.id && Date.now() < this.gift.until ? this.gift : null
        // Still in the air · the card shows once it lands
        const landing = gift && Date.now() < gift.lands
        // The card you picked for Holi waits, lifted, until everyone has picked
        const picked = view.holi?.picked === card.id
        return `<button ${landing ? 'style="opacity: 0"' : ''} class="hand__card ${playable ? 'is-playable' : ''} ${selected ? 'is-selected' : ''} ${dragged ? 'is-dragged' : ''} ${gift && !landing ? 'is-gift' : ''} ${picked ? 'is-picked' : ''}" data-card="${card.id}" aria-label="${cardLabel(card)}${playable ? ' · playable' : ''}${gift ? ` · from ${esc(this.name(gift.from))}` : ''}" ${key ? `aria-keyshortcuts="${key}"` : ''}>${cardHTML(card)}${key ? `<span class="hand__key">${key}</span>` : ''}${gift && !landing ? `<span class="gift-tag">From ${esc(this.name(gift.from))}</span>` : ''}${picked ? `<span class="gift-tag gift-tag--to">To ${esc(this.name(this.neighbour(view, 1)))}</span>` : ''}</button>`
      })
      .join('')
    this.layoutHand()

    $(this.root, '[data-actions]').innerHTML = this.actionsHTML(view, myTurn)

    $(this.root, '[data-log]').innerHTML = this.log.map((line) => `<li>${esc(line)}</li>`).join('')
    this.holiHints()
  }

  // The seat next to you in the direction of play, or the one before you · knocked out players are stepped over
  private neighbour(view: PlayerView, steps: 1 | -1): string {
    const count = view.players.length
    let index = view.players.findIndex((p) => p.id === this.me)
    for (let i = 0; i < count; i++) {
      index = (((index + view.direction * steps) % count) + count) % count
      if (!view.players[index].out) break
    }
    return view.players[index].id
  }

  // While you pick a Holi card · tags on who gets your card and who passes to you, and an arrow from a lifted card
  private holiHints(): void {
    document.querySelector('.holi-hints')?.remove()
    const view = this.view
    if (!view || !this.passing(view)) return
    const to = this.neighbour(view, 1)
    const from = this.neighbour(view, -1)
    const layer = el('<div class="holi-hints" aria-hidden="true"></div>')
    const tag = (id: string, text: string, kind: string) => {
      const avatar = this.seatEl(id)?.querySelector('.seat__avatar')?.getBoundingClientRect()
      if (!avatar) return
      const t = el(`<span class="holi-tag holi-tag--${kind}">${text}</span>`)
      t.style.left = `${avatar.left + avatar.width / 2}px`
      t.style.top = `${avatar.top - 6}px`
      layer.append(t)
    }
    if (to === from) tag(to, 'Swaps a card with you', 'to')
    else {
      tag(to, 'Gets your card', 'to')
      tag(from, 'Passes to you', 'from')
    }

    const lifted = this.selected !== null ? this.root.querySelector<HTMLElement>(`[data-hand] [data-card="${this.selected}"] .card`) : null
    const target = this.seatEl(to)?.querySelector('.seat__avatar')
    if (lifted && target) {
      const a = lifted.getBoundingClientRect()
      const b = target.getBoundingClientRect()
      const sx = a.left + a.width / 2
      const sy = a.top - 10
      const ex = b.left + b.width / 2
      const ey = b.bottom + 34
      const bend = sx < window.innerWidth / 2 ? 80 : -80
      layer.insertAdjacentHTML(
        'beforeend',
        `<svg class="holi-arrow" width="${window.innerWidth}" height="${window.innerHeight}"><defs><marker id="holi-head" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10z" fill="var(--marigold)"/></marker></defs><path d="M${sx} ${sy} Q${(sx + ex) / 2 + bend} ${(sy + ey) / 2} ${ex} ${ey}" fill="none" stroke="var(--marigold)" stroke-width="4" stroke-linecap="round" stroke-dasharray="2 10" marker-end="url(#holi-head)"/></svg>`,
      )
    }
    document.body.append(layer)
  }

  // Daya · you reached the limit · a clear note on why, and that the round carries on
  private showOut(count: number): void {
    const view = this.view
    if (!view || view.winner) return
    const me = view.players.find((p) => p.id === this.me)
    const partnerIn = view.jodi && view.players.some((p) => p.id !== this.me && p.team === me?.team && !p.out)
    const sheet = el(`
      <div class="overlay" role="dialog" aria-modal="true" aria-label="You're out">
        <div class="sheet out-sheet">
          <span class="out-sheet__count">${count}</span>
          <h2 class="sheet__title">You’re out · Daya</h2>
          <p class="overlay__text">You reached ${count} cards, the Daya limit at this table. Your cards went back into the deck.</p>
          <p class="overlay__text">${partnerIn ? 'Your partner is still in · they can still win it for your jodi.' : 'The round carries on with the others · watch who wins.'}</p>
          <button class="btn btn--primary" data-done>Keep watching</button>
        </div>
      </div>`)
    sheet.addEventListener('click', (event) => {
      const target = event.target as HTMLElement
      if (target === sheet || target.closest('[data-done]')) sheet.remove()
    })
    this.root.append(sheet)
  }

  // A Jodi pass · your card flies face up to your partner, or theirs lands in your hand with a tag
  private jodiPassed(event: Extract<GameEvent, { type: 'jodiPass' }>, before: Snapshot): void {
    const duration = motion.flyDuration * 1.8
    if (event.from === this.me) {
      const rect = before.cards.get(event.card.id)
      const to = this.seatEl(event.to)?.querySelector('.seat__avatar')?.getBoundingClientRect()
      ghost(rect, to, 0, { html: cardHTML(event.card), endScale: to && rect ? to.width / rect.width : 0.35, fade: false, duration, arc: 40 })
      return
    }
    if (event.to !== this.me) return
    const from = before.seats.get(event.from)
    const button = this.root.querySelector<HTMLElement>(`[data-hand] [data-card="${event.card.id}"]`)
    const flight = reducedMotion() || !from || !button ? 0 : duration
    if (flight && from && button) {
      const to = button.getBoundingClientRect()
      ghost(new DOMRect(from.left, from.top, from.width, from.width * 1.5), to, 0, { endScale: to.width / from.width, fade: false, duration, arc: 40 })
    }
    this.gift = { cardId: event.card.id, from: event.from, lands: Date.now() + flight, until: Date.now() + flight + 2500 }
    if (this.giftTimer) clearTimeout(this.giftTimer)
    this.render()
    setTimeout(() => this.view && this.render(), flight)
    this.giftTimer = setTimeout(() => {
      this.gift = null
      if (this.view) this.render()
    }, flight + 2500)
  }

  // Cards move round the table at once · yours face up to the next seat, the rest face down, and the one you get turns over as it lands
  private holiPass(moves: Extract<GameEvent, { type: 'holiPass' }>['moves'], before: Snapshot): void {
    const duration = motion.flyDuration * 2.2
    for (const move of moves) {
      const fromAvatar = before.seats.get(move.from)
      const toAvatar = this.seatEl(move.to)?.querySelector('.seat__avatar')?.getBoundingClientRect()
      if (move.from === this.me) {
        const rect = before.cards.get(move.card.id)
        ghost(rect, toAvatar, 0, { html: cardHTML(move.card), endScale: toAvatar && rect ? toAvatar.width / rect.width : 0.35, fade: false, duration, arc: 40 })
      } else if (move.to === this.me) {
        const button = this.root.querySelector<HTMLElement>(`[data-hand] [data-card="${move.card.id}"]`)
        if (!button || !fromAvatar || reducedMotion()) continue
        const to = button.getBoundingClientRect()
        const start = new DOMRect(fromAvatar.left, fromAvatar.top, fromAvatar.width, fromAvatar.width * 1.5)
        ghost(start, to, 120, { endScale: to.width / start.width, fade: false, duration, arc: 40 })
      } else {
        ghost(fromAvatar, toAvatar, 80, { endScale: 1, fade: false, duration, arc: 30 })
      }
    }

    // The card you got stays lifted with a tag for two seconds once it lands
    const got = moves.find((m) => m.to === this.me)
    if (!got) return
    const flight = reducedMotion() ? 0 : 120 + duration
    this.gift = { cardId: got.card.id, from: got.from, lands: Date.now() + flight, until: Date.now() + flight + 2000 }
    if (this.giftTimer) clearTimeout(this.giftTimer)
    this.render()
    setTimeout(() => {
      if (!this.view) return
      this.render()
      // It lands face down and turns over, like the deal
      this.root.querySelector<HTMLElement>(`[data-hand] [data-card="${got.card.id}"] .card`)?.animate([{ transform: 'rotateY(90deg)' }, {}], { duration: 220, easing: motion.ease })
    }, flight)
    this.giftTimer = setTimeout(() => {
      this.gift = null
      if (this.view) this.render()
    }, flight + 2000)
  }

  private statusHTML(view: PlayerView, myTurn: boolean): string {
    const colour = view.currentColour
    let text: string

    const holi = view.holi
    if (this.jodiPicking && !view.winner) {
      const mate = view.players.find((p) => p.id !== this.me && p.team === view.players.find((q) => q.id === this.me)!.team)
      text = `Pick a card to pass to ${esc(mate?.name ?? 'your partner')}`
    } else if (view.winner) text = this.winText(view)
    else if (holi && this.passing(view)) {
      const meAt = view.players.findIndex((p) => p.id === this.me)
      let next = meAt
      for (let i = 0; i < view.players.length; i++) {
        next = (((next + view.direction) % view.players.length) + view.players.length) % view.players.length
        if (!view.players[next].out) break
      }
      const to = view.players[next].id
      text = `Holi · pick a card to pass to ${to === this.me ? 'you' : esc(this.name(to))}`
    } else if (holi) text = `Holi · waiting for ${holi.waiting.length === 1 ? esc(this.name(holi.waiting[0])) : `${holi.waiting.length} players`}<span class="dots" aria-hidden="true"></span>`
    else if (myTurn && view.canChallenge) text = `Challenge the +4, or draw ${view.pendingDraw}`
    else if (myTurn && view.pendingDraw > 0) text = `Stack, or draw ${view.pendingDraw}`
    else if (myTurn && view.drawnCardId !== null) text = 'Play the card you drew, or pass'
    else if (myTurn) text = 'Your turn'
    else text = `${esc(this.name(view.turn))}'s turn<span class="dots" aria-hidden="true"></span>`

    const pending = view.pendingDraw > 0 && !myTurn ? `<span class="status__pending">+${view.pendingDraw}</span>` : ''
    return `${shapeHTML(colour)}<span class="status__colour colour-${colour}">${COLOUR_NAME[colour]}</span><span class="status__sep">·</span><span>${text}</span>${pending}`
  }

  private actionsHTML(view: PlayerView, myTurn: boolean): string {
    $(this.root, '[data-actions]').classList.toggle('is-single', !this.callShown(view))
    const me = view.players.find((p) => p.id === this.me)!
    let main = `<button class="btn" data-act="draw" aria-keyshortcuts="D" ${myTurn ? '' : 'aria-disabled="true"'}>Draw</button>`
    if (myTurn && view.drawnCardId !== null) main = '<button class="btn" data-act="pass" aria-keyshortcuts="Space">Pass</button>'
    else if (myTurn && view.pendingDraw > 0) main = `<button class="btn" data-act="draw" aria-keyshortcuts="D">Draw ${view.pendingDraw}</button>`

    const canCall = !view.winner && me.count <= 2 && !me.calledLast && view.rules.lastCardPenalty
    // The reminder glows when you're about to go down to one card, and glows harder if you already did
    const remind =
      canCall && ((myTurn && me.count === 2 && view.playable.length > 0) || view.catchable === this.me)
        ? view.catchable === this.me ? 'is-urgent' : 'is-reminding'
        : ''
    // Last card only takes up room once it can matter · until then Draw fills the row
    const called = me.calledLast && me.count <= 2
    const call = !this.callShown(view)
      ? ''
      : called
        ? `<button class="btn btn--called" aria-disabled="true">${CHECK}Called</button>`
        : `<button class="btn btn--primary ${remind}" data-act="last" aria-keyshortcuts="L" ${canCall ? '' : 'aria-disabled="true"'}>Last card</button>`
    const challenge = view.canChallenge ? '<button class="btn btn--accent" data-act="challenge" aria-keyshortcuts="C">Challenge</button>' : ''

    // Two or more cards lifted · the main button plays them all, or says what the run still needs
    if (myTurn && this.selected !== null && this.extra.length > 0) {
      const ready = this.comboReady(view)
      const count = this.extra.length + 1
      const label = ready ? `Play ${count} cards` : count === 2 ? 'Add 1 more for a run' : "These don't go together"
      main = `<button class="btn btn--accent" data-act="combo" aria-keyshortcuts="Enter" ${ready ? '' : 'aria-disabled="true"'}>${label}</button>`
    }
    return `${main}${challenge}${call}`
  }

  private callShown(view: PlayerView): boolean {
    const me = view.players.find((p) => p.id === this.me)!
    return view.rules.lastCardPenalty && !view.winner && !me.out && (me.count <= 2 || view.catchable === this.me)
  }

  // On a phone the buttons sit under your hand, where thumbs are · on PC they move up under the piles
  private placeActions(): void {
    const actions = $(this.root, '[data-actions]')
    const wide = window.matchMedia('(min-width: 900px) and (min-height: 560px)').matches
    const home = wide ? $(this.root, '.centre') : $(this.root, '[data-me]')
    if (actions.parentElement === home) return
    if (wide) home.insertBefore(actions, $(this.root, '[data-toast]'))
    else home.append(actions)
  }

  // Cards overlap more as the hand grows, so they always fit the width
  // Fits the hand to the screen · one row while every card shows a comfortable strip, then two rows,
  // and if even two rows get too tight the cards step down a size until the hand shrinks again
  private layoutHand(): void {
    const hand = this.root.querySelector<HTMLElement>('[data-hand]')
    if (!hand) return
    const cards = [...hand.querySelectorAll<HTMLElement>('.hand__card')]
    hand.querySelector('.hand__break')?.remove()
    const count = cards.length
    const style = getComputedStyle(hand)
    // The content width, less a pixel so rounding never pushes a card onto a new line
    const width = hand.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 1
    if (hand.clientWidth === 0) {
      requestAnimationFrame(() => this.layoutHand())
      return
    }
    const wide = window.matchMedia('(min-width: 900px) and (min-height: 560px)').matches
    const comfortable = wide ? 34 : 28
    const sizes = ['normal', 'large', 'xl'] as const
    const chosen = sizes.indexOf(prefs.settings.cardSize)
    const stepFor = (cardWidth: number, n: number) => (n > 1 ? Math.floor(Math.min(cardWidth * (wide ? 0.82 : 0.7), (width - 2 - cardWidth) / (n - 1)) * 10) / 10 : cardWidth)

    let rows = 1
    let step = 0
    let cardWidth = 80
    for (let size = chosen; size >= 0; size--) {
      hand.dataset.fit = sizes[size]
      cardWidth = cards[0]?.offsetWidth || 80
      step = stepFor(cardWidth, count)
      rows = 1
      if (step >= comfortable) break
      step = stepFor(cardWidth, Math.ceil(count / 2))
      rows = 2
      if (step >= comfortable) break
    }

    // The back row is the first half of the sorted hand · the front row overlaps its lower part
    hand.classList.toggle('is-two', rows === 2)
    if (rows === 2) cards[Math.ceil(count / 2)]?.before(Object.assign(document.createElement('span'), { className: 'hand__break' }))
    hand.style.setProperty('--overlap', `${Math.min(0, Math.max(12, step) - cardWidth)}px`)
  }

  // ─── Input ────────────────────────────────────────────────────

  private onClick(event: Event): void {
    audio.unlock()
    // The click that ends a drag is not a tap
    if (this.suppressClick) {
      this.suppressClick = false
      return
    }
    const target = event.target as HTMLElement
    if (this.picking || !this.view) return
    const reaction = target.closest<HTMLElement>('[data-reaction]')?.dataset.reaction
    if (reaction) return this.sendReaction(reaction as Reaction)
    if (!target.closest('.tray')) this.closeTray()
    const quickAct = target.closest<HTMLElement>('[data-act="leave"], [data-act="settings"], [data-act="react"]')?.dataset.act
    if (quickAct) return this.act(quickAct)
    if (this.dealing) return

    const cardButton = target.closest<HTMLElement>('[data-card]')
    if (cardButton && cardButton.closest('[data-hand]')) return void this.tapCard(Number(cardButton.dataset.card), cardButton, this.touch)
    const tipOk = target.closest<HTMLElement>('[data-tip]')
    if (tipOk) {
      markTip(tipOk.dataset.tip!)
      tipOk.closest('.tip')?.remove()
      if (this.view) this.tip(this.view)
      return
    }
    if (target.closest('[data-act="rules"]') && this.view) return openTableRules(this.view.rules, this.view.jodi)
    if (target.closest('[data-act="back"]')) return void this.link.dispatch(this.me, { type: 'back' })
    if (target.closest('[data-act="jodipass"]') && this.view) {
      this.jodiPicking = !this.jodiPicking
      this.select(null)
      return this.render()
    }
    if (target.closest('[data-discard]') && !this.suppressClick) return this.openHistory()

    // The combo button plays the lifted cards, so it runs before a tap elsewhere puts them down
    const combo = target.closest<HTMLElement>('[data-act="combo"]')
    if (combo) return combo.getAttribute('aria-disabled') === 'true' ? void shake(combo) : void this.playCombo()
    if (this.selected !== null) this.select(null)

    const seat = target.closest<HTMLElement>('[data-seat]')
    if (seat) {
      if (this.view.catchable === seat.dataset.seat) this.send({ type: 'catch' })
      return
    }

    const act = target.closest<HTMLElement>('[data-act]')
    if (!act) return
    if (act.getAttribute('aria-disabled') === 'true') return void shake(act)
    this.act(act.dataset.act ?? '')
  }

  private act(name: string): void {
    switch (name) {
      case 'draw':
        return void this.send({ type: 'draw' })
      case 'pass':
        return void this.send({ type: 'pass' })
      case 'last':
        return void this.send({ type: 'callLast' })
      case 'challenge':
        return void this.send({ type: 'challenge' })
      case 'combo':
        return void this.playCombo()
      case 'leave':
        return void this.confirmLeave()
      case 'settings':
        return void this.openSettings()
      case 'react':
        return this.toggleTray()
      case 'sort':
        prefs.settings.handSort = prefs.settings.handSort === 'colour' ? 'number' : 'colour'
        savePrefs()
        this.render()
        return
    }
  }

  // PC shortcuts · 1–9 and 0 play cards, D draws, Space passes, L calls last card, C challenges
  private keyboard(event: KeyboardEvent): void {
    if (!this.view || this.picking || this.dealing || event.ctrlKey || event.metaKey || event.altKey) return
    if ((event.target as HTMLElement).closest('input, select, textarea')) return
    const key = event.key.toLowerCase()

    if (/^[0-9]$/.test(key)) {
      const index = key === '0' ? 9 : Number(key) - 1
      const button = this.root.querySelectorAll<HTMLElement>('[data-hand] .hand__card')[index]
      if (button) void this.tapCard(Number(button.dataset.card), button, false)
      return
    }

    if (key === 'enter' && this.extra.length > 0) {
      event.preventDefault()
      return void this.playCombo()
    }
    if (key === 'escape' && this.selected !== null) return this.select(null)

    const map: Record<string, string> = { d: 'draw', ' ': 'pass', l: 'last', c: 'challenge', r: 'react' }
    const name = map[key]
    if (!name) return
    event.preventDefault()
    if (name === 'react') return this.toggleTray()
    if (name === 'pass' && this.view.drawnCardId === null) return
    if (name === 'draw' && this.view.drawnCardId !== null) return
    audio.unlock()
    this.act(name)
  }

  private async tapCard(cardId: number, button: HTMLElement, touch: boolean): Promise<void> {
    const view = this.view!
    const card = view.hand.find((c) => c.id === cardId)
    if (!card) return

    // Runs and pairs · with a card lifted, tapping another that fits adds it, and tapping a lifted one puts it back
    const combos = (view.rules.rangoli || view.rules.pairs) && view.turn === this.me && !view.holi && view.drawnCardId === null
    if (combos && this.selected !== null && cardId !== this.selected) {
      if (this.extra.includes(cardId)) return this.select(this.selected, this.extra.filter((id) => id !== cardId))
      if (this.canAdd(view, cardId)) return this.select(this.selected, [...this.extra, cardId])
    }
    if (combos && this.selected === cardId && this.extra.length > 0) {
      // Putting back the first card · the next one leads, if it can be played
      const [lead, ...rest] = this.extra
      return this.tappable(view, lead) ? this.select(lead, rest) : this.select(null)
    }

    if (this.jodiPicking) {
      this.jodiPicking = false
      return this.send({ type: 'jodiPass', cardId })
    }

    if (!this.tappable(view, cardId)) {
      this.select(null)
      return void shake(button)
    }
    // On a touch screen the first tap only lifts the card, so a stray tap never plays it · the fast table skips this
    // With runs or pairs on, a card that could lead one lifts first everywhere, so more can be added
    const lift = (touch && prefs.settings.tapTwice && !view.rules.fastTable) || (combos && comboPossible(card, view.hand, view.rules))
    if (lift && this.selected !== cardId) return this.select(cardId)
    this.select(null)

    if (this.passing(view)) return this.send({ type: 'holiPass', cardId })

    const action = await this.playAction(cardId)
    if (action) this.send(action)
  }

  private selection(view: PlayerView): Card[] {
    return [this.selected!, ...this.extra].map((id) => view.hand.find((c) => c.id === id)).filter((c): c is Card => !!c)
  }

  // Can this card join the lifted ones · a twin for a pair, or the next number up or down for a run
  private canAdd(view: PlayerView, cardId: number): boolean {
    const card = view.hand.find((c) => c.id === cardId)
    const chosen = this.selection(view)
    if (!card || isWild(card) || !chosen.length) return false
    const rules = view.rules
    const first = chosen[0]
    if (rules.pairs && chosen.length === 1 && card.kind === first.kind && card.colour === first.colour && card.value === first.value) return true
    if (!rules.rangoli || card.kind !== 'number' || chosen.some((c) => c.kind !== 'number' || c.colour !== card.colour)) return false
    const values = chosen.map((c) => c.value!)
    return card.value === Math.min(...values) - 1 || card.value === Math.max(...values) + 1
  }

  private comboReady(view: PlayerView): boolean {
    return comboOrder(this.selection(view), view.rules, (c) => view.playable.includes(c.id)) !== null
  }

  private async playCombo(): Promise<void> {
    const view = this.view!
    const order = comboOrder(this.selection(view), view.rules, (c) => view.playable.includes(c.id))
    if (!order) return
    const action: Action = { type: 'playMany', cardIds: order.map((c) => c.id) }
    const last = order[order.length - 1]
    if (view.rules.sevenZero && last.kind === 'number' && last.value === 7 && view.hand.length > order.length) {
      const target = await this.pickPlayer()
      if (!target) return
      action.target = target
    }
    this.select(null)
    this.send(action)
  }

  // Builds the play · asks for a colour on wilds and who to swap with on 7s · null if the player backs out
  private async playAction(cardId: number): Promise<Action | null> {
    const view = this.view!
    const card = view.hand.find((c) => c.id === cardId)
    if (!card) return null
    const action: Action = { type: 'play', cardId }
    if (isWild(card)) {
      const colour = await this.pickColour()
      if (!colour) return null
      action.colour = colour
    }
    if (view.rules.sevenZero && card.kind === 'number' && card.value === 7 && view.hand.length > 1) {
      const target = await this.pickPlayer()
      if (!target) return null
      action.target = target
    }
    return action
  }

  // ─── Reactions ───────────────────────────────────────────────

  private toggleTray(): void {
    if (this.root.querySelector('.tray')) return this.closeTray()
    if (!this.link.react) return
    const faces = REACTIONS.filter((r) => !PHRASES.includes(r))
    const tray = el(`
      <div class="tray" role="menu" aria-label="Reactions">
        <div class="tray__faces">${faces.map((r) => `<button class="tray__face" role="menuitem" data-reaction="${r}">${reactionHTML(r)}</button>`).join('')}</div>
        <div class="tray__phrases">${PHRASES.map((r) => `<button class="tray__phrase" role="menuitem" data-reaction="${r}">${reactionHTML(r)}</button>`).join('')}</div>
      </div>`)
    $(this.root, '[data-me]').append(tray)
    if (Date.now() - this.reactedAt < REACTION_COOLDOWN) tray.classList.add('is-cooling')
  }

  private closeTray(): void {
    this.root.querySelector('.tray')?.remove()
  }

  private sendReaction(reaction: Reaction): void {
    this.closeTray()
    if (Date.now() - this.reactedAt < REACTION_COOLDOWN) return
    this.reactedAt = Date.now()
    this.link.react?.(this.me, reaction)
  }

  // A reaction rises from the sender's avatar and fades out
  private showReaction(from: string, reaction: Reaction): void {
    if (!prefs.settings.showReactions) return
    const anchor = from === this.me
      ? this.root.querySelector('.me__avatar')
      : this.root.querySelector(`[data-seat="${from}"] .seat__avatar`)
    const box = anchor?.getBoundingClientRect()
    if (!box) return

    const bubble = el(`<div class="reaction-float" aria-live="polite" aria-label="${esc(this.name(from))}: ${REACTION_TEXT[reaction]}">${reactionHTML(reaction)}</div>`)
    bubble.style.top = `${box.top}px`
    this.root.append(bubble)
    // Kept fully on screen, even when the avatar sits at the very edge
    const half = bubble.offsetWidth / 2 + 8
    bubble.style.left = `${Math.min(window.innerWidth - half, Math.max(half, box.left + box.width / 2))}px`
    audio.play('pop')

    const rise = from === this.me ? -70 : 46
    const still = reducedMotion()
    bubble.animate(
      still
        ? [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
        : [
            { transform: 'translate(-50%, -50%) scale(0.4)', opacity: 0 },
            { transform: `translate(-50%, calc(-50% + ${rise * 0.4}px)) scale(1.1)`, opacity: 1, offset: 0.15 },
            { transform: `translate(-50%, calc(-50% + ${rise * 0.8}px)) scale(1)`, opacity: 1, offset: 0.8 },
            { transform: `translate(-50%, calc(-50% + ${rise}px)) scale(0.95)`, opacity: 0 },
          ],
      { duration: 2200, easing: 'ease-out', fill: 'forwards' },
    ).onfinish = () => bubble.remove()
  }

  private select(cardId: number | null, extra: number[] = []): void {
    this.selected = cardId
    this.extra = cardId === null ? [] : extra
    for (const button of this.root.querySelectorAll<HTMLElement>('[data-hand] .hand__card')) {
      const id = Number(button.dataset.card)
      const on = id === cardId || this.extra.includes(id)
      // A small tip and settle as the card lifts, like the drag tilt
      if (on && !button.classList.contains('is-selected') && !reducedMotion()) {
        button.querySelector('.card')?.animate(
          [{ transform: 'perspective(700px) rotateX(0deg) scale(1)' }, { transform: 'perspective(700px) rotateX(16deg) rotateY(-5deg) scale(1.06)', offset: 0.45 }, { transform: 'perspective(700px) rotateX(7deg) scale(1.03)' }],
          { duration: 360, easing: motion.ease },
        )
      }
      button.classList.toggle('is-selected', on)
    }
    const view = this.view
    if (view) $(this.root, '[data-actions]').innerHTML = this.actionsHTML(view, view.turn === this.me && !view.winner && !view.holi)
    // Wait for the card to finish lifting before the arrow points from it
    setTimeout(() => this.holiHints(), 180)
  }

  private send(action: Action): void {
    const result = this.link.dispatch(this.me, action)
    if (!result.ok) return this.toast(result.reason)
    // Auto-call · solo games only, once a play leaves you holding one card
    if (this.solo && prefs.settings.autoCall && (action.type === 'play' || action.type === 'playMany')) {
      setTimeout(() => {
        const me = this.view?.players.find((p) => p.id === this.me)
        if (me && me.count === 1 && !me.calledLast && !this.view?.winner) this.link.dispatch(this.me, { type: 'callLast' })
      }, 0)
    }
  }

  private pickColour(): Promise<Colour | null> {
    return this.overlay<Colour>(
      'Pick a colour',
      `<div class="colours">${COLOURS.map(
        (c, i) => `<button class="colour-pick" data-value="${c}" aria-keyshortcuts="${i + 1}">${shapeHTML(c)}${COLOUR_NAME[c]}</button>`,
      ).join('')}</div>`,
    )
  }

  private pickPlayer(): Promise<string | null> {
    const others = this.view!.players.filter((p) => p.id !== this.me)
    return this.overlay<string>(
      'Swap hands with',
      `<div class="choices">${others
        .map((p) => `<button class="choice" data-value="${p.id}"><span class="choice__who">${avatarHTML(p.avatar)}${esc(p.name)}</span><span class="choice__meta">${p.count} cards</span></button>`)
        .join('')}</div>`,
    )
  }

  private confirmLeave(): void {
    const note = !this.link.online
      ? 'You can continue it later from the home screen.'
      : this.link.canControl
        ? 'This ends the room for everyone.'
        : 'You can rejoin with the same code while the game is still on.'
    void this.overlay<string>(
      'Leave this game?',
      `<p class="overlay__text">${note}</p>
       <div class="overlay__row"><button class="btn btn--primary" data-value="leave">Leave</button></div>`,
    ).then((value) => {
      if (value === 'leave') this.onLeave()
    })
  }

  private openSettings(): void {
    this.picking = true
    const sheet = el(`
      <div class="overlay" role="dialog" aria-modal="true" aria-label="Settings">
        <div class="sheet sheet--tall">
          <h2 class="sheet__title">Settings</h2>
          <button class="btn btn--ghost" data-close>Done</button>
        </div>
      </div>`)
    const panel = settingsPanel()
    sheet.querySelector('.sheet__title')!.after(panel)
    const close = () => {
      this.picking = false
      sheet.remove()
      this.link.setBotSpeed?.(speedFactor())
      this.render()
    }
    sheet.addEventListener('click', (event) => {
      if (event.target === sheet || (event.target as HTMLElement).closest('[data-close]')) close()
    })
    this.root.append(sheet)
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
      const finish = (value: string | null) => {
        this.picking = false
        sheet.remove()
        window.removeEventListener('keydown', keys, true)
        resolve(value ? (value as T) : null)
      }
      // Number keys pick an option, Escape cancels
      const keys = (event: KeyboardEvent) => {
        if (event.key === 'Escape') return finish(null)
        const options = [...sheet.querySelectorAll<HTMLElement>('[data-value]')].filter((b) => b.dataset.value)
        const pick = options[Number(event.key) - 1]
        if (pick) {
          event.stopPropagation()
          finish(pick.dataset.value!)
        }
      }
      window.addEventListener('keydown', keys, true)
      sheet.addEventListener('click', (event) => {
        const hit = (event.target as HTMLElement).closest<HTMLElement>('[data-value]')
        if (!hit && event.target !== sheet) return
        finish(hit?.dataset.value ?? null)
      })
    })
  }

  private showResults(): void {
    const view = this.view!
    const match = this.match!
    const points = view.rules.mode === 'points'
    const matchOver = match.matchWinner !== null
    const title = this.winText(view, points ? (matchOver ? 'match' : 'round') : null)
    const winTeam = view.players.find((p) => p.id === view.winner)!.team

    // In Jodi each row is a pair · both partners share one score
    const rows = view.jodi
      ? [...new Set(view.players.map((p) => p.team))].map((team) => {
          const pair = view.players.filter((p) => p.team === team)
          return {
            win: team === winTeam,
            score: match.scores[pair[0].id] ?? 0,
            who: `<span class="duo">${pair.map((p) => avatarHTML(p.avatar)).join('')}</span>${esc(pair.map((p) => (p.id === this.me ? 'You' : p.name)).join(' and '))}`,
          }
        })
      : view.players.map((p) => ({ win: p.id === view.winner, score: match.scores[p.id] ?? 0, who: `${avatarHTML(p.avatar)}${esc(p.id === this.me ? 'You' : p.name)}` }))

    const scores = points
      ? `<ol class="scores">${rows
          .sort((a, b) => b.score - a.score)
          .map((r) => `<li class="${r.win ? 'is-winner' : ''}"><span class="choice__who">${r.who}</span><span>${r.score}${r.win ? ` <em>+${match.lastRoundPoints}</em>` : ''}</span></li>`)
          .join('')}</ol>`
      : ''

    // A Jodi win shows both partners, and how the round ended
    const winners = view.jodi ? view.players.filter((p) => p.team === winTeam) : []
    const duo = winners.length ? `<div class="result-duo">${winners.map((p) => avatarHTML(p.avatar)).join('')}</div>` : ''
    const how = this.winHow(view)

    let next = points && !matchOver
      ? '<button class="btn btn--primary" data-result="next">Next round</button>'
      : '<button class="btn btn--primary" data-result="again">Play again</button>'
    if (this.link.toLobby) next += '<button class="btn" data-result="lobby">Back to the lobby</button>'
    if (!this.link.canControl) next = '<p class="waiting">Waiting for the host</p>'

    // The daily deal · one counted try, so the result and a way to share it replace Play again
    const daily = this.daily ? dailyToday() : null
    if (this.daily) {
      next = daily
        ? `<p class="daily-result">${daily.won ? `Won in ${daily.turns} ${daily.turns === 1 ? 'turn' : 'turns'}` : 'Not today · try again tomorrow'} · ${dailyStreak()}-day streak</p><button class="btn btn--primary" data-result="share">Share</button>`
        : ''
    }

    const sheet = el(`
      <div class="overlay overlay--results" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="sheet">
          ${duo}
          ${view.grand ? `<span class="grand-tag">${SPARK}Grand finish · points ×2</span>` : ''}
          <h2 class="sheet__title sheet__title--big">${esc(title)}</h2>
          ${how ? `<p class="result-how">${esc(how)}</p>` : ''}
          ${scores}
          ${next}
          <button class="btn btn--ghost" data-result="home">${this.link.online ? 'Leave room' : 'Home'}</button>
          <a class="support support--results" href="${SUPPORT_URL}" target="_blank" rel="noopener">${HEART}Enjoying Rangla? Support it</a>
        </div>
      </div>`)

    sheet.addEventListener('click', (event) => {
      const choice = (event.target as HTMLElement).closest<HTMLElement>('[data-result]')?.dataset.result
      if (choice === 'next') this.link.nextRound()
      if (choice === 'again') this.link.newMatch()
      if (choice === 'lobby') this.link.toLobby?.()
      if (choice === 'home') this.onLeave()
      if (choice === 'share' && daily) void shareDaily(daily, dailyStreak()).then((note) => note && this.toast(note))
    })
    this.root.append(sheet)
  }

  // "You win", "Meera wins the round", "You and Meera won the match"
  private winText(view: PlayerView, what: 'round' | 'match' | null = null): string {
    const winner = view.winner!
    const suffix = what ? ` the ${what}` : ''
    if (view.jodi) {
      const partner = this.partnerOf(view, winner)
      const names = [winner, partner].filter((id): id is string => !!id)
      names.sort((a, b) => (a === this.me ? -1 : b === this.me ? 1 : 0))
      return `${names.map((id) => this.name(id)).join(' and ')} won${suffix}`
    }
    return `${this.name(winner)} ${winner === this.me ? 'win' : 'wins'}${suffix}`
  }

  // One line on how the round ended · who went out, and what the others were left holding
  private winHow(view: PlayerView): string | null {
    const winner = view.players.find((p) => p.id === view.winner)
    if (!winner) return null
    const knockedOut = winner.count > 0
    if (!view.jodi) return knockedOut ? 'Everyone else was knocked out by Daya' : null
    const others = view.players.filter((p) => p.team !== winner.team)
    const left = others.reduce((sum, p) => sum + p.count, 0)
    const went = knockedOut ? 'The other jodis were knocked out by Daya' : `${this.name(winner.id)} played ${winner.id === this.me ? 'your' : 'their'} last card`
    return knockedOut ? went : `${went} · ${others.length > 2 ? 'the others' : `Jodi ${this.jodiNumber(view, others[0].team)}`} had ${left} ${left === 1 ? 'card' : 'cards'} left`
  }

  // ─── Turn alert ───────────────────────────────────────────────

  private turnAlert(view: PlayerView): void {
    const turn = view.winner ? null : view.turn
    const becameMine = turn === this.me && this.lastTurn !== this.me && this.lastTurn !== null
    this.lastTurn = turn
    if (!becameMine || !prefs.settings.turnAlert) return

    audio.play('turn')
    pulse(this.root.querySelector<HTMLElement>('.me__name'))
    if (document.hidden) document.title = `● Your turn · ${TITLE}`
    void buzz()
  }

  // ─── Animation and the move log ───────────────────────────────

  private snapshot(): Snapshot {
    const cards = new Map<number, DOMRect>()
    const seats = new Map<string, DOMRect>()
    this.root.querySelectorAll<HTMLElement>('[data-hand] .hand__card').forEach((b) => cards.set(Number(b.dataset.card), b.getBoundingClientRect()))
    this.root.querySelectorAll<HTMLElement>('[data-seat]').forEach((s) => seats.set(s.dataset.seat!, s.querySelector('.seat__avatar')!.getBoundingClientRect()))
    seats.set(this.me, $(this.root, '[data-hand]').getBoundingClientRect())
    let draw = this.root.querySelector('.pile--draw .card')?.getBoundingClientRect()
    // A dropped card lands from where it was let go, not from its old spot in the hand
    if (this.dropOrigin) {
      if (this.dropOrigin.cardId === null) draw = this.dropOrigin.rect
      else cards.set(this.dropOrigin.cardId, this.dropOrigin.rect)
      this.dropOrigin = null
    }
    return { cards, seats, draw }
  }

  // ─── Drag and drop ───────────────────────────────────────────

  private pressStart(event: PointerEvent): void {
    if (event.button !== 0 || this.picking || this.dealing || !this.view || this.drag) return
    const target = event.target as HTMLElement
    const card = target.closest<HTMLElement>('[data-hand] .hand__card')
    const pile = target.closest<HTMLElement>('.pile--draw')
    const source = card ?? pile
    if (!source) return
    this.drag = {
      kind: card ? 'card' : 'pile',
      cardId: card ? Number(card.dataset.card) : null,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      source,
      ghost: null,
      offsetX: 0,
      offsetY: 0,
      tilt: 0,
      tiltX: 0,
      targetX: 0,
      targetY: 0,
      x: 0,
      y: 0,
      frame: 0,
    }
  }

  private pressMove(event: PointerEvent): void {
    const drag = this.drag
    if (!drag || event.pointerId !== drag.pointerId) return
    if (!drag.ghost) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_START) return
      this.beginDrag(drag, event)
      if (!drag.ghost) return
    }
    event.preventDefault()
    drag.targetX = event.clientX - drag.offsetX
    drag.targetY = event.clientY - drag.offsetY
    this.markDropTarget(this.dropTarget(drag, event.clientX, event.clientY))
  }

  private beginDrag(drag: Drag, event: PointerEvent): void {
    const visual = drag.source.querySelector<HTMLElement>('.card')
    if (!visual) return
    const rect = visual.getBoundingClientRect()
    drag.offsetX = event.clientX - rect.left
    drag.offsetY = event.clientY - rect.top
    // The lifted card · lift (scale) wraps tilt (3D turn), with a soft shadow on the table beneath it
    const ghost = el(`<div class="drag-ghost"><div class="drag-lift"><div class="drag-tilt">${drag.kind === 'card' ? visual.outerHTML : backHTML()}<span class="drag-sheen"></span></div></div><div class="drag-shadow"></div></div>`)
    ghost.style.width = `${rect.width}px`
    ghost.style.setProperty('--ghost-w', `${rect.width}px`)
    drag.x = drag.targetX = rect.left
    drag.y = drag.targetY = rect.top
    drag.targetX = event.clientX - drag.offsetX
    drag.targetY = event.clientY - drag.offsetY
    ghost.style.transform = `translate(${rect.left}px, ${rect.top}px)`
    document.body.append(ghost)
    drag.ghost = ghost
    // The card lifts off the table · a gentle grow and a softening shadow
    if (!reducedMotion()) ghost.firstElementChild!.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }], { duration: 180, easing: motion.ease, fill: 'forwards' })
    const tilt = ghost.querySelector<HTMLElement>('.drag-tilt')!
    const sheen = ghost.querySelector<HTMLElement>('.drag-sheen')!
    const shadow = ghost.querySelector<HTMLElement>('.drag-shadow')!
    shadow.style.width = `${rect.width}px`
    shadow.style.height = `${rect.height}px`
    const follow = () => {
      const still = reducedMotion()
      drag.x += (drag.targetX - drag.x) * (still ? 1 : 0.32)
      drag.y += (drag.targetY - drag.y) * (still ? 1 : 0.32)
      // The card turns in 3D with the movement · the leading edge dips away, and it levels out when you hold still
      const turnY = still ? 0 : Math.max(-MAX_TURN, Math.min(MAX_TURN, (drag.targetX - drag.x) * 1.1))
      const turnX = still ? 0 : Math.max(-MAX_TURN * 0.85, Math.min(MAX_TURN * 0.85, -(drag.targetY - drag.y) * 1.0))
      drag.tilt += (turnY - drag.tilt) * 0.2
      drag.tiltX += (turnX - drag.tiltX) * 0.2
      ghost.style.transform = `translate(${drag.x.toFixed(1)}px, ${drag.y.toFixed(1)}px)`
      tilt.style.transform = `perspective(600px) rotateX(${drag.tiltX.toFixed(2)}deg) rotateY(${drag.tilt.toFixed(2)}deg)`
      // A faint sheen slides across the face as it turns, and the shadow shifts away from the tilt
      sheen.style.setProperty('--sheen', `${(-drag.tilt * 2.2).toFixed(1)}%`)
      shadow.style.transform = `translate(${(10 - drag.tilt * 0.35).toFixed(1)}px, ${(20 + drag.tiltX * 0.3).toFixed(1)}px)`
      drag.frame = requestAnimationFrame(follow)
    }
    drag.frame = requestAnimationFrame(follow)
    drag.source.classList.add('is-dragged')
    this.select(null)
    this.closeTray()
    try {
      this.root.setPointerCapture(drag.pointerId)
    } catch {
      // Some browsers refuse capture on synthetic events · the drag still works without it
    }
  }

  // Where a drop would go · your card onto the middle of the table, or the draw pile into your hand
  private dropTarget(drag: Drag, x: number, y: number): 'pile' | 'hand' | null {
    if (drag.kind === 'card') {
      const pile = this.root.querySelector('[data-discard]')?.getBoundingClientRect()
      if (!pile) return null
      const cx = pile.left + pile.width / 2
      const cy = pile.top + pile.height / 2
      const reach = Math.max(pile.width * 1.6, Math.min(window.innerWidth, window.innerHeight) * 0.28)
      return Math.hypot(x - cx, y - cy) < reach ? 'pile' : null
    }
    const hand = this.root.querySelector('[data-hand]')?.getBoundingClientRect()
    return hand && y > hand.top - 40 ? 'hand' : null
  }

  private markDropTarget(target: 'pile' | 'hand' | null): void {
    this.root.querySelector('[data-discard]')?.classList.toggle('is-drop-target', target === 'pile')
    this.root.querySelector('[data-hand]')?.classList.toggle('is-drop-target', target === 'hand')
  }

  private pressEnd(event: PointerEvent, cancelled: boolean): void {
    const drag = this.drag
    if (!drag || event.pointerId !== drag.pointerId) return
    this.drag = null
    if (!drag.ghost) return // never moved far enough · the normal click handles it as a tap

    this.suppressClick = true
    setTimeout(() => (this.suppressClick = false), 0)
    this.markDropTarget(null)
    const ghost = drag.ghost
    const target = cancelled ? null : this.dropTarget(drag, event.clientX, event.clientY)
    const view = this.view

    const settle = () => {
      ghost.remove()
      this.root.querySelectorAll('.is-dragged').forEach((e) => e.classList.remove('is-dragged'))
    }

    cancelAnimationFrame(drag.frame)

    if (view && target === 'pile' && drag.cardId !== null && this.passing(view)) {
      this.send({ type: 'holiPass', cardId: drag.cardId })
    } else if (view && target === 'pile' && drag.cardId !== null && view.playable.includes(drag.cardId)) {
      void this.dropOnPile(drag, ghost, settle)
      return
    }
    if (view && target === 'hand' && drag.kind === 'pile' && view.turn === this.me && view.drawnCardId === null && !view.winner) {
      // The back straightens up as it reaches your hand, then the drawn cards fly in from there
      const rect = ghost.firstElementChild!.getBoundingClientRect()
      this.glide(ghost, rect.left, rect.top, 0, 1, 140).then(() => {
        this.dropOrigin = { cardId: null, rect: ghost.firstElementChild!.getBoundingClientRect() }
        settle()
        this.act('draw')
        setTimeout(() => (this.dropOrigin = null), 2000)
      })
      return
    }

    // Not a valid drop · the card glides back to where it came from
    if (target === 'pile' && drag.cardId !== null) this.toast("That card doesn't match")
    this.glideHome(drag, ghost, settle)
  }

  private glideHome(drag: Drag, ghost: HTMLElement, settle: () => void): void {
    const home = this.root.querySelector<HTMLElement>(
      drag.cardId !== null ? `[data-hand] [data-card="${drag.cardId}"] .card` : '.pile--draw .card',
    )?.getBoundingClientRect()
    if (!home) return settle()
    void this.glide(ghost, home.left, home.top, 0, 1, motion.flyDuration).then(settle)
  }

  // Your card settles onto the pile · it straightens and shrinks to the pile's size on the way, so nothing jumps
  private async dropOnPile(drag: Drag, ghost: HTMLElement, settle: () => void): Promise<void> {
    // The card waits under the colour or swap picker while you choose
    ghost.style.zIndex = '19'
    const action = await this.playAction(drag.cardId!)
    ghost.style.zIndex = ''
    if (!action) return this.glideHome(drag, ghost, settle)
    const top = this.root.querySelector<HTMLElement>('[data-discard] .is-top .card')?.getBoundingClientRect()
    const own = ghost.firstElementChild!.getBoundingClientRect()
    if (top) await this.glide(ghost, top.left, top.top, 0, top.width / (own.width / 1.06), motion.flyDuration * 0.8)
    this.dropOrigin = { cardId: drag.cardId, rect: top ?? ghost.firstElementChild!.getBoundingClientRect() }
    settle()
    this.send(action)
    setTimeout(() => (this.dropOrigin = null), 2000)
  }

  // Moves the dragged card somewhere with the game's own easing
  private glide(ghost: HTMLElement, left: number, top: number, _rotate: number, scale: number, duration: number): Promise<void> {
    if (reducedMotion()) return Promise.resolve()
    const lift = ghost.querySelector<HTMLElement>('.drag-lift')!
    const tilt = ghost.querySelector<HTMLElement>('.drag-tilt')!
    const shadow = ghost.querySelector<HTMLElement>('.drag-shadow')!
    const from = ghost.style.transform
    const to = `translate(${left}px, ${top}px)`
    ghost.style.transform = to
    const tiltFrom = tilt.style.transform || 'perspective(600px) rotateX(0deg) rotateY(0deg)'
    const flat = 'perspective(600px) rotateX(0deg) rotateY(0deg)'
    tilt.style.transform = flat
    lift.getAnimations().forEach((a) => a.cancel())
    const options = { duration, easing: motion.ease }
    return Promise.all([
      ghost.animate([{ transform: from }, { transform: to }], options).finished,
      tilt.animate([{ transform: tiltFrom }, { transform: flat }], options).finished,
      lift.animate([{ transform: 'scale(1.06)' }, { transform: `scale(${scale})` }], { ...options, fill: 'forwards' }).finished,
      shadow.animate([{ opacity: 1 }, { opacity: 0 }], { ...options, fill: 'forwards' }).finished,
    ]).then(() => undefined, () => undefined)
  }


  // Your cards leave the pile face down one at a time and turn over as they land
  private deal(): void {
    const from = this.root.querySelector('.pile--draw .card')?.getBoundingClientRect()
    if (!this.view || !from || reducedMotion()) return

    const mine = [...this.root.querySelectorAll<HTMLElement>('[data-hand] .hand__card')]
    this.dealing = true
    for (const button of mine) button.style.opacity = '0'

    mine.forEach((button, i) => {
      const delay = i * DEAL_STEP
      const to = button.getBoundingClientRect()
      ghost(from, to, delay, { endScale: to.width / from.width, fade: false })
      setTimeout(() => audio.play('deal'), delay)
      setTimeout(() => {
        button.style.opacity = ''
        const resting = getComputedStyle(button).transform
        button.animate([{ transform: `${resting === 'none' ? '' : resting} rotateY(90deg)` }, {}], { duration: 220, easing: motion.ease })
      }, delay + motion.flyDuration)
    })
    setTimeout(() => {
      this.dealing = false
      for (const button of mine) button.style.opacity = ''
    }, mine.length * DEAL_STEP + motion.flyDuration + 80)
  }

  private seatEl(id: string): HTMLElement | null {
    return id === this.me ? this.root.querySelector<HTMLElement>('[data-me]') : this.root.querySelector<HTMLElement>(`[data-seat="${id}"]`)
  }

  private animate(events: GameEvent[], before: Snapshot): void {
    const notes: string[] = []
    const sounds = new Set<Parameters<typeof audio.play>[0]>()
    const lastPlay = [...events].reverse().find((e) => e.type === 'play')
    const comboPlays = events.some((e) => e.type === 'combo') ? events.filter((e) => e.type === 'play') : []
    let drawDelay = 0

    for (const event of events) {
      switch (event.type) {
        case 'play': {
          sounds.add('play')
          const from = event.playerId === this.me ? before.cards.get(event.card.id) : before.seats.get(event.playerId)
          // A run or a pair · the earlier cards fly in one after another, and the last one lands on top
          const order = comboPlays.indexOf(event)
          if (comboPlays.length > 1 && order < comboPlays.length - 1) {
            const pile = this.root.querySelector('.pile--discard')?.getBoundingClientRect()
            if (pile && from) ghost(from, pile, order * COMBO_STEP, { html: cardHTML(event.card), endScale: pile.width / from.width, fade: false })
            break
          }
          if (event !== lastPlay) break
          const top = this.root.querySelector<HTMLElement>('.pile--discard .is-top')
          if (!top) break
          if (comboPlays.length > 1 && !reducedMotion()) {
            const wait = (comboPlays.length - 1) * COMBO_STEP
            top.style.opacity = '0'
            setTimeout(() => {
              top.style.opacity = ''
              land(top, from)
            }, wait)
            break
          }
          land(top, from)
          if (event.jumpIn) notes.push(`${this.name(event.playerId)} jumped in`)
          break
        }
        case 'draw': {
          sounds.add('draw')
          if (event.playerId === this.me) {
            const handBox = this.root.querySelector('[data-hand]')?.getBoundingClientRect()
            for (const card of event.cards) {
              const button = this.root.querySelector<HTMLElement>(`[data-hand] [data-card="${card.id}"]`)
              if (button) flyFrom(button, before.draw, drawDelay)
              // Knocked out without the held hand (motion off) · fly to where the hand was
              else if (handBox && before.draw && !this.outHold) ghost(before.draw, new DOMRect(handBox.left + handBox.width / 2 - before.draw.width / 2, handBox.top, before.draw.width, before.draw.height), drawDelay, { endScale: 1, fade: false })
              drawDelay += 70
            }
          } else {
            const to = this.seatEl(event.playerId)?.querySelector('.seat__avatar')?.getBoundingClientRect()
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
        case 'out': {
          // Daya · the cards go back into the deck once the drawing has played out
          const wait = event.playerId === this.me && this.outHold ? Math.max(0, this.outHold.until - Date.now()) : reducedMotion() ? 0 : drawDelay + motion.flyDuration
          const draw = this.root.querySelector('.pile--draw')?.getBoundingClientRect()
          const from = event.playerId === this.me ? this.root.querySelector('[data-hand]')?.getBoundingClientRect() : this.seatEl(event.playerId)?.querySelector('.seat__avatar')?.getBoundingClientRect()
          if (from && draw && !reducedMotion()) {
            const start = event.playerId === this.me ? new DOMRect(from.left + from.width / 2 - draw.width / 2, from.top, draw.width, draw.height) : from
            for (let i = 0; i < 8; i++) ghost(start, draw, wait + 120 + i * 45, { endScale: draw.width / start.width, fade: false })
          }
          if (event.playerId === this.me) setTimeout(() => this.showOut(event.count), wait + 700)
          else setTimeout(() => this.seatEl(event.playerId)?.animate([{ scale: 1 }, { scale: 1.08 }, { scale: 1 }], { duration: 420, easing: motion.ease }), wait)
          break
        }
        case 'skip':
          if (event.playerId === this.me) {
            banner(this.root.querySelector<HTMLElement>('[data-arena]')!, 'Your turn was skipped')
            sounds.add('skip')
          } else {
            dimSeat(this.seatEl(event.playerId))
          }
          break
        case 'reverse':
          pulse(this.root.querySelector<HTMLElement>('.status__dir'))
          notes.push('Reverse')
          break
        case 'stack':
          notes.push(`Stacked to +${event.total}`)
          break
        case 'colour':
          if (event.playerId !== this.me) notes.push(`${this.name(event.playerId)} picked ${COLOUR_NAME[event.colour]}`)
          break
        case 'call':
          sounds.add('call')
          pulse(this.seatEl(event.playerId))
          if (event.playerId !== this.me) notes.push(`${this.name(event.playerId)} · last card`)
          break
        case 'catch':
          sounds.add('catch')
          shake(this.seatEl(event.playerId))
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
        case 'holiPass':
          sounds.add('deal')
          this.holiPass(event.moves, before)
          break
        case 'jodiPass':
          sounds.add('deal')
          this.jodiPassed(event, before)
          break
        case 'reshuffle':
          notes.push('Reshuffled the pile')
          break
        case 'win':
          sounds.add('win')
          setTimeout(() => burst(this.root.querySelector('.pile--discard')?.getBoundingClientRect()), 400)
          break
        case 'start':
        case 'pass':
          break
      }
    }

    for (const sound of sounds) audio.play(sound)
    if (notes.length) this.toast(notes.slice(-2).join(' · '))
  }

  private describe(event: GameEvent): string | null {
    const who = (id: string) => this.name(id)
    const you = (id: string) => id === this.me
    switch (event.type) {
      case 'start':
        return 'New round'
      case 'play':
        return `${who(event.playerId)} played ${isWild(event.card) ? cardLabel(event.card).toLowerCase() : cardLabel(event.card)}${event.jumpIn ? ' · jump-in' : ''}`
      case 'colour':
        return `${who(event.playerId)} picked ${COLOUR_NAME[event.colour]}`
      case 'draw':
        if (event.reason === 'turn') return `${who(event.playerId)} drew ${event.count === 1 ? 'a card' : `${event.count} cards`}`
        if (event.reason === 'penalty') return `${who(event.playerId)} took ${event.count}`
        return null
      case 'pass':
        return `${who(event.playerId)} passed`
      case 'skip':
        return `${who(event.playerId)} ${you(event.playerId) ? 'were' : 'was'} skipped`
      case 'reverse':
        return 'Direction reversed'
      case 'stack':
        return `Stacked to +${event.total}`
      case 'swap':
        return `${who(event.playerId)} swapped hands with ${you(event.withId) ? 'you' : who(event.withId)}`
      case 'rotate':
        return 'Every hand moved on'
      case 'call':
        return `${who(event.playerId)} called last card`
      case 'catch':
        return `${who(event.byId)} caught ${you(event.playerId) ? 'you' : who(event.playerId)} · +2`
      case 'challenge':
        return event.guilty ? `${who(event.challengerId)} caught a bluff` : `${who(event.challengerId)} lost a challenge · +6`
      case 'reshuffle':
        return 'Pile reshuffled'
      case 'jodiPass':
        return event.to === this.me ? `${who(event.from)} passed you ${event.card.id === -1 ? 'a card' : cardLabel(event.card)}` : `${who(event.from)} passed a card to ${event.to === this.me ? 'you' : this.name(event.to)}`
      case 'combo':
        return `${who(event.playerId)} played ${event.kind === 'run' ? `a Rangoli run of ${event.count}` : 'a pair'}`
      case 'holi':
        return `Holi · everyone passes a card`
      case 'holiPass': {
        const got = event.moves.find((m) => m.to === this.me)
        return got && got.card.id !== -1 ? `Holi · ${who(got.from)} passed you ${cardLabel(got.card)}` : 'Holi · cards passed on'
      }
      case 'out':
        return `${who(event.playerId)} ${you(event.playerId) ? 'are' : 'is'} out · ${event.count} cards`
      case 'win':
        return `${who(event.playerId)} ${you(event.playerId) ? 'win' : 'wins'}`
    }
  }

  private toast(text: string): void {
    const toast = $(this.root, '[data-toast]')
    toast.textContent = text
    toast.classList.remove('is-shown')
    void toast.offsetWidth
    toast.classList.add('is-shown')
    if (this.toastTimer) clearTimeout(this.toastTimer)
    this.toastTimer = setTimeout(() => toast.classList.remove('is-shown'), 2400)
  }
}

const DEAL_STEP = 90

// How long a deal takes · the host waits this long before bots start, so nobody moves mid-deal
export function dealDuration(_players: number, handSize: number): number {
  if (!prefs.settings.animations) return 0
  return handSize * DEAL_STEP + motion.flyDuration + 300
}

export function speedFactor(): number {
  return prefs.settings.botSpeed === 'relaxed' ? 1.5 : prefs.settings.botSpeed === 'fast' ? 0.55 : 1
}

const colourOf = (c: Card) => (c.colour ? COLOUR_ORDER[c.colour] : 9)

function sortByColour(a: Card, b: Card): number {
  return colourOf(a) - colourOf(b) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.value ?? 0) - (b.value ?? 0) || a.id - b.id
}

function sortByNumber(a: Card, b: Card): number {
  return KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.value ?? 0) - (b.value ?? 0) || colourOf(a) - colourOf(b) || a.id - b.id
}
