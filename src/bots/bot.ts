import { COLOURS, isWild, type Card, type Colour } from '../engine/cards'
import type { Action } from '../engine/moves'
import { chance, pick } from '../engine/random'
import type { BotLevel } from '../engine/rules'
import type { PlayerSummary, PlayerView } from '../engine/view'

// Each bot gets a style for the round, so the table never plays the same way twice
//   balanced · the steady default
//   careful · holds wilds and +4s back until the end
//   reckless · throws action cards and +4s early
//   runner · loves getting rid of runs and pairs
export type BotStyle = 'balanced' | 'careful' | 'reckless' | 'runner'
export const BOT_STYLES: BotStyle[] = ['balanced', 'careful', 'reckless', 'runner']

// Bots only ever see the same view a human player would · no peeking
export function chooseTurn(view: PlayerView, level: BotLevel, style: BotStyle = 'balanced'): Action {
  const playable = view.hand.filter((card) => view.playable.includes(card.id))

  // Jodi pass · close to going out, hand the partner your least useful card
  if (view.canJodiPass && view.hand.length <= 3 && playable.length > 0 && (level !== 'easy' || chance(0.5))) {
    const keep = playable[0]
    const spare = view.hand.filter((c) => c.id !== keep.id && !isWild(c))
    if (spare.length) return { type: 'jodiPass', cardId: spare.reduce((a, b) => ((b.value ?? 10) > (a.value ?? 10) ? b : a)).id }
  }

  if (view.canChallenge && shouldChallenge(view, level)) return { type: 'challenge' }

  if (view.drawnCardId !== null) {
    const drawn = playable.find((card) => card.id === view.drawnCardId)
    if (drawn && (level !== 'easy' || chance(0.7))) return playAction(view, drawn, level)
    return { type: 'pass' }
  }

  if (playable.length === 0) return { type: 'draw' }
  if (view.pendingDraw > 0 && level === 'easy' && chance(0.5)) return { type: 'draw' }

  // Runs and pairs get rid of more cards in one go · easy bots only spot them some of the time
  const combo = bestCombo(view, playable)
  if (combo && (style === 'runner' || level !== 'easy' || chance(0.4))) {
    const action: Action = { type: 'playMany', cardIds: combo.map((c) => c.id) }
    const last = combo[combo.length - 1]
    if (view.rules.sevenZero && last.kind === 'number' && last.value === 7) action.target = chooseSwap(view, level)
    return action
  }

  const card = level === 'easy' && style === 'balanced' ? pick(playable) : bestCard(view, playable, level, style)
  return playAction(view, card, level)
}

// The longest run or pair that starts from a playable card
function bestCombo(view: PlayerView, playable: Card[]): Card[] | null {
  const rules = view.rules
  if (!rules.rangoli && !rules.pairs) return null
  let best: Card[] | null = null
  for (const first of playable) {
    if (isWild(first)) continue
    if (rules.pairs) {
      const twin = view.hand.find((c) => c.id !== first.id && c.kind === first.kind && c.colour === first.colour && c.value === first.value)
      if (twin && (!best || best.length < 2)) best = [first, twin]
    }
    if (rules.rangoli && first.kind === 'number') {
      for (const step of [1, -1]) {
        const run = [first]
        for (;;) {
          const want = run[run.length - 1].value! + step
          const next = view.hand.find((c) => c.kind === 'number' && c.colour === first.colour && c.value === want)
          if (!next) break
          run.push(next)
        }
        if (run.length >= 3 && (!best || run.length > best.length)) best = run
      }
    }
  }
  // Don't hit your own partner with a pair of skips or +2s
  if (best && view.jodi && best[0].kind !== 'number' && best[0].kind !== 'reverse') {
    const me = view.players.find((p) => p.id === view.you)!
    if (nextPlayer(view).team === me.team) return null
  }
  return best
}

function playAction(view: PlayerView, card: Card, level: BotLevel): Action {
  const action: Action = { type: 'play', cardId: card.id }
  if (isWild(card)) action.colour = chooseColour(view, card, level)
  if (view.rules.sevenZero && card.kind === 'number' && card.value === 7) action.target = chooseSwap(view, level)
  return action
}

function bestCard(view: PlayerView, playable: Card[], level: BotLevel, style: BotStyle = 'balanced'): Card {
  const next = nextPlayer(view)
  const nextIsClose = next.count <= (level === 'hard' ? 3 : 2)
  const colourCounts = countColours(view.hand)

  let best = playable[0]
  let bestScore = -Infinity

  for (const card of playable) {
    let score = 0

    if (card.kind === 'number') score += 10 + (card.value ?? 0)
    else if (!isWild(card)) score += nextIsClose ? 40 : 15
    else if (card.kind === 'holi') score += view.hand.length > 4 ? 5 : -5
    else score += card.kind === 'wild' ? 2 : nextIsClose ? 35 : -10

    // In Jodi, don't skip or hit your own partner
    if (view.jodi && next.team === me(view).team && (card.kind === 'skip' || card.kind === 'draw2' || card.kind === 'wild4')) score -= 45

    if (card.colour) score += colourCounts[card.colour] * (level === 'hard' ? 4 : 2)

    // Style · how this bot likes to play this round
    if (style === 'careful' && isWild(card)) score += view.hand.length <= 3 ? 25 : -35
    if (style === 'careful' && card.kind === 'draw2' && !nextIsClose) score -= 12
    if (style === 'reckless' && card.kind !== 'number') score += card.kind === 'wild4' || card.kind === 'draw2' ? 35 : 20
    if (style === 'runner' && card.kind === 'number') score += 8

    if (level === 'hard') {
      if (card.kind === 'number' && card.value === 0 && view.rules.sevenZero) {
        score += view.hand.length > averageCount(view) ? 30 : -30
      }
      if (card.kind === 'number' && card.value === 7 && view.rules.sevenZero) {
        score += fewestOther(view).count < view.hand.length - 1 ? 30 : -20
      }
      if (view.hand.length <= 3 && isWild(card)) score -= 15
    }

    if (score > bestScore) {
      best = card
      bestScore = score
    }
  }

  return best
}

function chooseColour(view: PlayerView, played: Card, level: BotLevel): Colour {
  if (level === 'easy') return pick(COLOURS)
  const counts = countColours(view.hand.filter((card) => card.id !== played.id))
  const most = Math.max(...COLOURS.map((c) => counts[c]))
  if (most === 0) return pick(COLOURS)
  return pick(COLOURS.filter((c) => counts[c] === most))
}

function chooseSwap(view: PlayerView, level: BotLevel): string {
  const team = me(view).team
  const others = view.players.filter((p) => p.id !== view.you && !p.out && !(view.jodi && p.team === team))
  if (level === 'easy') return pick(others).id
  return fewestOther(view).id
}

function shouldChallenge(view: PlayerView, level: BotLevel): boolean {
  if (level === 'easy') return false
  const offender = previousPlayer(view)
  if (level === 'medium') return chance(0.2)
  return chance(offender.count >= 5 ? 0.45 : 0.2)
}

// Bots call "Last card" most of the time · easier bots forget more often
export function remembersToCall(level: BotLevel): boolean {
  return chance(level === 'easy' ? 0.65 : level === 'medium' ? 0.9 : 1)
}

export function catchChance(level: BotLevel): number {
  return level === 'easy' ? 0.25 : level === 'medium' ? 0.55 : 0.85
}

// speed scales every pause · 1 is normal, above 1 is more relaxed, below 1 is faster
export function thinkTime(level: BotLevel, speed = 1): number {
  const base = level === 'easy' ? 1100 : level === 'medium' ? 900 : 750
  return (base + Math.random() * 500) * speed
}

function countColours(hand: Card[]): Record<Colour, number> {
  const counts: Record<Colour, number> = { marigold: 0, rani: 0, teal: 0, indigo: 0 }
  for (const card of hand) if (card.colour) counts[card.colour]++
  return counts
}

function me(view: PlayerView): PlayerSummary {
  return view.players.find((p) => p.id === view.you)!
}

// Seats in the direction of play, stepping over anyone knocked out
function seatOffset(view: PlayerView, steps: number): PlayerSummary {
  const count = view.players.length
  const dir = steps < 0 ? -view.direction : view.direction
  let index = view.players.findIndex((p) => p.id === view.you)
  for (let step = 0; step < Math.abs(steps); step++) {
    for (let tries = 0; tries < count; tries++) {
      index = (((index + dir) % count) + count) % count
      if (!view.players[index].out) break
    }
  }
  return view.players[index]
}

function nextPlayer(view: PlayerView): PlayerSummary {
  return seatOffset(view, 1)
}

function previousPlayer(view: PlayerView): PlayerSummary {
  return seatOffset(view, -1)
}

function fewestOther(view: PlayerView): PlayerSummary {
  const team = me(view).team
  const others = view.players.filter((p) => p.id !== view.you && !p.out && !(view.jodi && p.team === team))
  return (others.length ? others : view.players.filter((p) => p.id !== view.you))
    .reduce((a, b) => (b.count < a.count ? b : a))
}

function averageCount(view: PlayerView): number {
  return view.players.reduce((sum, p) => sum + p.count, 0) / view.players.length
}
