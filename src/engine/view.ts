import { cardPoints, type Card, type Colour } from './cards'
import { canPlayerPlay, holiWaiting, teamOf, topCard } from './moves'
import { jodiOn, type Rules } from './rules'
import type { GameEvent, GameState } from './state'

export interface PlayerSummary {
  id: string
  name: string
  avatar: string
  isBot: boolean
  count: number
  calledLast: boolean
  team: number
  out: boolean
  away: boolean
}

// A Holi card is being passed around
export interface HoliView {
  by: string
  // The card you picked to pass, if you have
  picked: number | null
  waiting: string[]
}

// What one player is allowed to see · their own hand and everyone else's card counts
export interface PlayerView {
  you: string
  hand: Card[]
  playable: number[]
  players: PlayerSummary[]
  top: Card
  under: Card[]
  currentColour: Colour
  turn: string
  direction: 1 | -1
  drawCount: number
  pendingDraw: number
  drawnCardId: number | null
  canChallenge: boolean
  catchable: string | null
  winner: string | null
  // Partners are on, so the table and results show teams
  jodi: boolean
  holi: HoliView | null
  rules: Rules
  seq: number
  events: GameEvent[]
}

export function viewFor(state: GameState, playerId: string, sinceSeq = 0): PlayerView {
  const me = state.players.find((p) => p.id === playerId)
  const hand = me ? me.hand : []
  const isMyTurn = state.players[state.turn]?.id === playerId

  return {
    you: playerId,
    hand: [...hand],
    playable: hand.filter((card) => canPlayerPlay(state, playerId, card)).map((card) => card.id),
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      isBot: p.isBot,
      count: p.hand.length,
      calledLast: p.calledLast,
      team: teamOf(state, p.id),
      out: !!p.out,
      away: !!p.away,
    })),
    top: topCard(state),
    under: state.discardPile.slice(-3, -1),
    currentColour: state.currentColour,
    turn: state.players[state.turn].id,
    direction: state.direction,
    drawCount: state.drawPile.length,
    pendingDraw: state.pendingDraw,
    drawnCardId: isMyTurn ? state.drawnCardId : null,
    canChallenge: isMyTurn && state.challenge !== null && !state.winner,
    catchable: state.catchable,
    winner: state.winner,
    jodi: jodiOn(state.rules, state.players.length),
    holi: state.holi
      ? { by: state.holi.by, picked: state.holi.picks[playerId] ?? null, waiting: holiWaiting(state) }
      : null,
    rules: state.rules,
    seq: state.seq,
    events: state.log.filter((e) => e.seq > sinceSeq).map((e) => redact(e, playerId)),
  }
}

// Other players only learn how many cards someone drew, never which ones
function redact(event: GameEvent, playerId: string): GameEvent {
  if (event.type === 'draw' && event.playerId !== playerId) return { ...event, cards: [] }
  // You see the card you gave and the one you got · everyone else's passes stay face down
  if (event.type === 'holiPass') {
    return { ...event, moves: event.moves.map((m) => (m.from === playerId || m.to === playerId ? m : { ...m, card: { id: -1, kind: 'number', colour: null, value: null } })) }
  }
  return event
}

// Points the winner earns from everyone else's hands · in Jodi, from every other team's hands
export function roundPoints(state: GameState): number {
  const team = teamOf(state, state.winner!)
  return state.players
    .filter((p) => teamOf(state, p.id) !== team)
    .reduce((sum, p) => sum + p.hand.reduce((s, c) => s + cardPoints(c), 0), 0)
}
