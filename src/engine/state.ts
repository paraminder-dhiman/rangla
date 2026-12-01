import { buildDeck, type Card, type Colour } from './cards'
import { shuffle } from './random'
import { DEFAULT_RULES, deckCopiesFor, type Rules } from './rules'

export interface Player {
  id: string
  name: string
  avatar: string
  isBot: boolean
  hand: Card[]
  calledLast: boolean
}

export interface Seat {
  id: string
  name: string
  avatar?: string
  isBot?: boolean
}

export type DrawReason = 'turn' | 'penalty' | 'catch' | 'challenge'

// Everything that happens is logged so screens can animate it and peers can catch up
export type EventBody =
  | { type: 'start'; firstPlayer: string }
  | { type: 'play'; playerId: string; card: Card; jumpIn: boolean }
  | { type: 'colour'; playerId: string; colour: Colour }
  | { type: 'draw'; playerId: string; cards: Card[]; count: number; reason: DrawReason }
  | { type: 'pass'; playerId: string }
  | { type: 'skip'; playerId: string }
  | { type: 'reverse'; direction: 1 | -1 }
  | { type: 'stack'; total: number }
  | { type: 'swap'; playerId: string; withId: string }
  | { type: 'rotate'; direction: 1 | -1 }
  | { type: 'call'; playerId: string }
  | { type: 'catch'; playerId: string; byId: string }
  | { type: 'challenge'; challengerId: string; offenderId: string; guilty: boolean }
  | { type: 'reshuffle' }
  | { type: 'win'; playerId: string }

export type GameEvent = EventBody & { seq: number }

export interface Challenge {
  offenderId: string
  guilty: boolean
}

export interface GameState {
  players: Player[]
  drawPile: Card[]
  discardPile: Card[]
  currentColour: Colour
  turn: number
  direction: 1 | -1
  winner: string | null
  rules: Rules
  catchable: string | null
  pendingDraw: number
  pendingKind: 'draw2' | 'wild4' | null
  drawnCardId: number | null
  challenge: Challenge | null
  log: GameEvent[]
  seq: number
}

const LOG_LIMIT = 300

export function emit(state: GameState, body: EventBody): void {
  state.seq++
  state.log.push({ ...body, seq: state.seq } as GameEvent)
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT)
}

export function createGame(seats: Seat[], rules: Rules = DEFAULT_RULES, firstTurn = 0): GameState {
  const drawPile = shuffle(buildDeck(deckCopiesFor(seats.length)))
  const players: Player[] = seats.map((seat) => ({
    id: seat.id,
    name: seat.name,
    avatar: seat.avatar ?? '',
    isBot: seat.isBot ?? false,
    hand: [],
    calledLast: false,
  }))

  for (let round = 0; round < rules.handSize; round++) {
    for (const player of players) {
      player.hand.push(drawPile.pop()!)
    }
  }

  let start = drawPile.pop()!
  while (start.kind !== 'number') {
    drawPile.unshift(start)
    start = drawPile.pop()!
  }

  const state: GameState = {
    players,
    drawPile,
    discardPile: [start],
    currentColour: start.colour!,
    turn: ((firstTurn % players.length) + players.length) % players.length,
    direction: 1,
    winner: null,
    rules,
    catchable: null,
    pendingDraw: 0,
    pendingKind: null,
    drawnCardId: null,
    challenge: null,
    log: [],
    seq: 0,
  }

  emit(state, { type: 'start', firstPlayer: players[state.turn].id })
  return state
}

export function totalCards(state: GameState): number {
  return (
    state.players.reduce((sum, p) => sum + p.hand.length, 0) +
    state.drawPile.length +
    state.discardPile.length
  )
}
