import { buildDeck, type Card, type Colour } from './cards'
import { seededShuffle, shuffle } from './random'
import { DEFAULT_RULES, deckCopiesFor, jodiOn, type Rules } from './rules'

export interface Player {
  id: string
  name: string
  avatar: string
  isBot: boolean
  hand: Card[]
  calledLast: boolean
  // Jodi partners share a team number · everyone has their own team otherwise
  team: number
  // Knocked out by Daya
  out: boolean
  // Missed two turns in a room · a bot plays for them until they come back
  away?: boolean
}

export interface Seat {
  id: string
  name: string
  avatar?: string
  isBot?: boolean
  team?: number
}

export type ComboKind = 'run' | 'pair'

export interface HoliMove {
  from: string
  to: string
  card: Card
}

// A Holi card is waiting for everyone to pick the card they pass on
export interface HoliPass {
  by: string
  picks: Record<string, number>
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
  | { type: 'combo'; playerId: string; kind: ComboKind; count: number }
  | { type: 'holi'; playerId: string }
  | { type: 'jodiPass'; from: string; to: string; card: Card }
  | { type: 'holiPass'; moves: HoliMove[] }
  | { type: 'out'; playerId: string; count: number }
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
  holi?: HoliPass | null
  // Jodi pass · who has already slid a card to their partner this round
  jodiPassed?: string[]
  // Points games · the round was won on an action card or a wild, so it scores double
  grand?: boolean
  log: GameEvent[]
  seq: number
}

const LOG_LIMIT = 300

export function emit(state: GameState, body: EventBody): void {
  state.seq++
  state.log.push({ ...body, seq: state.seq } as GameEvent)
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT)
}

export function createGame(seats: Seat[], rules: Rules = DEFAULT_RULES, firstTurn = 0, seed?: number): GameState {
  const deck = buildDeck(deckCopiesFor(seats.length), rules.holi)
  const drawPile = seed === undefined ? shuffle(deck) : seededShuffle(deck, seed)
  const pairs = jodiOn(rules, seats.length)
  const players: Player[] = seats.map((seat, i) => ({
    id: seat.id,
    name: seat.name,
    avatar: seat.avatar ?? '',
    isBot: seat.isBot ?? false,
    hand: [],
    calledLast: false,
    // Partners sit opposite · without a team from the lobby, seats split by position
    team: pairs ? (seat.team ?? i % (seats.length / 2)) : i,
    out: false,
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
    holi: null,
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
