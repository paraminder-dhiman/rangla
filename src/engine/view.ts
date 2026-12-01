import { cardPoints, type Card, type Colour } from './cards'
import { canPlayerPlay, topCard } from './moves'
import type { Rules } from './rules'
import type { GameEvent, GameState } from './state'

export interface PlayerSummary {
  id: string
  name: string
  avatar: string
  isBot: boolean
  count: number
  calledLast: boolean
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
    rules: state.rules,
    seq: state.seq,
    events: state.log.filter((e) => e.seq > sinceSeq).map((e) => redact(e, playerId)),
  }
}

// Other players only learn how many cards someone drew, never which ones
function redact(event: GameEvent, playerId: string): GameEvent {
  if (event.type === 'draw' && event.playerId !== playerId) return { ...event, cards: [] }
  return event
}

// Points the winner earns from everyone else's hands
export function roundPoints(state: GameState): number {
  return state.players
    .filter((p) => p.id !== state.winner)
    .reduce((sum, p) => sum + p.hand.reduce((s, c) => s + cardPoints(c), 0), 0)
}
