import { isWild, sameFace, type Card, type Colour } from './cards'
import { shuffle } from './random'
import { emit, type DrawReason, type GameState } from './state'

export type Action =
  | { type: 'play'; cardId: number; colour?: Colour; target?: string }
  | { type: 'draw' }
  | { type: 'pass' }
  | { type: 'callLast' }
  | { type: 'catch' }
  | { type: 'challenge' }

export type MoveResult = { ok: true } | { ok: false; reason: string }

const OK: MoveResult = { ok: true }
const fail = (reason: string): MoveResult => ({ ok: false, reason })

export function topCard(state: GameState): Card {
  return state.discardPile[state.discardPile.length - 1]
}

export function nextIndex(state: GameState, steps = 1): number {
  const count = state.players.length
  return (((state.turn + state.direction * steps) % count) + count) % count
}

function indexOf(state: GameState, playerId: string): number {
  return state.players.findIndex((p) => p.id === playerId)
}

// Does this card match the pile right now · includes stacking on a pending draw
export function canPlay(card: Card, state: GameState): boolean {
  if (state.pendingDraw > 0) {
    const stacking = state.rules.stacking
    if (stacking === 'off') return false
    if (stacking === 'same' && card.kind !== state.pendingKind) return false
    if (stacking === 'mixed' && card.kind !== 'draw2' && card.kind !== 'wild4') return false
    if (card.kind === 'wild4') return true
    return topCard(state).kind === 'draw2' || card.colour === state.currentColour
  }

  if (isWild(card)) return true
  if (card.colour === state.currentColour) return true

  const top = topCard(state)
  if (card.kind === 'number') return top.kind === 'number' && card.value === top.value
  return card.kind === top.kind
}

// Can this player play this card right now, on their turn or as a jump-in
export function canPlayerPlay(state: GameState, playerId: string, card: Card): boolean {
  if (state.winner) return false
  const index = indexOf(state, playerId)
  if (index === -1) return false

  if (index === state.turn) {
    if (state.drawnCardId !== null && card.id !== state.drawnCardId) return false
    return canPlay(card, state)
  }
  return canJumpIn(state, card)
}

function canJumpIn(state: GameState, card: Card): boolean {
  return (
    state.rules.jumpIn &&
    !isWild(card) &&
    state.pendingDraw === 0 &&
    state.challenge === null &&
    sameFace(card, topCard(state))
  )
}

export function drawCards(state: GameState, playerIndex: number, count: number, reason: DrawReason): Card[] {
  const drawn: Card[] = []
  for (let i = 0; i < count; i++) {
    if (state.drawPile.length === 0) refillDrawPile(state)
    const card = state.drawPile.pop()
    if (!card) break
    drawn.push(card)
  }

  const player = state.players[playerIndex]
  player.hand.push(...drawn)
  if (player.hand.length > 1) player.calledLast = false
  if (drawn.length > 0) emit(state, { type: 'draw', playerId: player.id, cards: drawn, count: drawn.length, reason })
  return drawn
}

function refillDrawPile(state: GameState): void {
  if (state.discardPile.length <= 1) return
  const top = state.discardPile.pop()!
  state.drawPile = shuffle(state.discardPile)
  state.discardPile = [top]
  emit(state, { type: 'reshuffle' })
}

// The single entry point · the host runs every action from every player through here
export function applyAction(state: GameState, playerId: string, action: Action): MoveResult {
  switch (action.type) {
    case 'play':
      return playCard(state, playerId, action.cardId, action.colour, action.target)
    case 'draw':
      return draw(state, playerId)
    case 'pass':
      return pass(state, playerId)
    case 'callLast':
      return callLastCard(state, playerId)
    case 'catch':
      return catchPlayer(state, playerId)
    case 'challenge':
      return challenge(state, playerId)
  }
}

export function playCard(
  state: GameState,
  playerId: string,
  cardId: number,
  chosenColour?: Colour,
  target?: string,
): MoveResult {
  if (state.winner) return fail('The game is over')

  const playerIndex = indexOf(state, playerId)
  if (playerIndex === -1) return fail('Unknown player')
  const player = state.players[playerIndex]

  const handIndex = player.hand.findIndex((card) => card.id === cardId)
  if (handIndex === -1) return fail('Card not in hand')
  const card = player.hand[handIndex]

  const isTurn = playerIndex === state.turn
  if (isTurn) {
    if (state.drawnCardId !== null && card.id !== state.drawnCardId) return fail('Play the card you drew, or pass')
    if (!canPlay(card, state)) return fail("Card doesn't match")
  } else if (!canJumpIn(state, card)) {
    return fail('Not your turn')
  }

  if (isWild(card) && !chosenColour) return fail('Pick a colour')

  const isSeven = state.rules.sevenZero && card.kind === 'number' && card.value === 7
  if (isSeven && player.hand.length > 1) {
    const targetIndex = target ? indexOf(state, target) : -1
    if (targetIndex === -1 || targetIndex === playerIndex) return fail('Pick a player to swap with')
  }

  const guilty = card.kind === 'wild4' && player.hand.some((c) => c.id !== card.id && c.colour === state.currentColour)

  state.catchable = null
  state.drawnCardId = null
  state.challenge = null
  state.turn = playerIndex

  player.hand.splice(handIndex, 1)
  state.discardPile.push(card)
  state.currentColour = isWild(card) ? chosenColour! : card.colour!
  emit(state, { type: 'play', playerId, card, jumpIn: !isTurn })
  if (isWild(card)) emit(state, { type: 'colour', playerId, colour: state.currentColour })

  if (player.hand.length === 0) {
    state.winner = playerId
    state.pendingDraw = 0
    state.pendingKind = null
    emit(state, { type: 'win', playerId })
    return OK
  }

  if (player.hand.length === 1 && !player.calledLast && state.rules.lastCardPenalty) {
    state.catchable = playerId
  }

  applyEffect(state, card, guilty, target)
  return OK
}

function applyEffect(state: GameState, card: Card, guilty: boolean, target?: string): void {
  const rules = state.rules
  const twoPlayers = state.players.length === 2
  const player = state.players[state.turn]

  switch (card.kind) {
    case 'skip':
      emit(state, { type: 'skip', playerId: state.players[nextIndex(state)].id })
      state.turn = nextIndex(state, 2)
      return

    case 'reverse':
      state.direction = state.direction === 1 ? -1 : 1
      emit(state, { type: 'reverse', direction: state.direction })
      if (twoPlayers) emit(state, { type: 'skip', playerId: state.players[nextIndex(state)].id })
      state.turn = nextIndex(state, twoPlayers ? 2 : 1)
      return

    case 'draw2':
      if (rules.stacking !== 'off') {
        addPending(state, 2, 'draw2')
        state.turn = nextIndex(state)
      } else {
        hitNext(state, 2)
      }
      return

    case 'wild4':
      if (rules.stacking !== 'off' || rules.wild4Challenge) {
        addPending(state, 4, 'wild4')
        if (rules.wild4Challenge) state.challenge = { offenderId: player.id, guilty }
        state.turn = nextIndex(state)
      } else {
        hitNext(state, 4)
      }
      return

    case 'number':
      if (rules.sevenZero && card.value === 7 && target) swapHands(state, player.id, target)
      if (rules.sevenZero && card.value === 0) rotateHands(state)
      state.turn = nextIndex(state)
      return

    case 'wild':
      state.turn = nextIndex(state)
      return
  }
}

function addPending(state: GameState, amount: number, kind: 'draw2' | 'wild4'): void {
  state.pendingDraw += amount
  state.pendingKind = kind
  if (state.pendingDraw > amount) emit(state, { type: 'stack', total: state.pendingDraw })
}

// The next player draws and loses their turn
function hitNext(state: GameState, count: number): void {
  const victim = nextIndex(state)
  drawCards(state, victim, count, 'penalty')
  emit(state, { type: 'skip', playerId: state.players[victim].id })
  state.turn = nextIndex(state, 2)
}

function swapHands(state: GameState, aId: string, bId: string): void {
  const a = state.players[indexOf(state, aId)]
  const b = state.players[indexOf(state, bId)]
  const temp = a.hand
  a.hand = b.hand
  b.hand = temp
  emit(state, { type: 'swap', playerId: aId, withId: bId })
  resetCalls(state)
}

function rotateHands(state: GameState): void {
  const hands = state.players.map((p) => p.hand)
  const count = state.players.length
  state.players.forEach((player, i) => {
    const from = (((i - state.direction) % count) + count) % count
    player.hand = hands[from]
  })
  emit(state, { type: 'rotate', direction: state.direction })
  resetCalls(state)
}

// After hands change owners nobody can be caught for a call they couldn't make
function resetCalls(state: GameState): void {
  for (const player of state.players) player.calledLast = player.hand.length === 1
  state.catchable = null
}

function draw(state: GameState, playerId: string): MoveResult {
  if (state.winner) return fail('The game is over')
  if (state.players[state.turn].id !== playerId) return fail('Not your turn')
  if (state.drawnCardId !== null) return fail('Play the card you drew, or pass')

  state.catchable = null

  if (state.pendingDraw > 0) {
    const count = state.pendingDraw
    state.pendingDraw = 0
    state.pendingKind = null
    state.challenge = null
    drawCards(state, state.turn, count, 'penalty')
    state.turn = nextIndex(state)
    return OK
  }

  let last: Card | undefined
  if (state.rules.drawUntilPlayable) {
    for (let safety = 0; safety < 250; safety++) {
      const drawn = drawCards(state, state.turn, 1, 'turn')
      last = drawn[0]
      if (!last || canPlay(last, state)) break
    }
  } else {
    last = drawCards(state, state.turn, 1, 'turn')[0]
  }

  if (last && state.rules.playAfterDraw && canPlay(last, state)) {
    state.drawnCardId = last.id
    return OK
  }

  state.turn = nextIndex(state)
  return OK
}

function pass(state: GameState, playerId: string): MoveResult {
  if (state.winner) return fail('The game is over')
  if (state.players[state.turn].id !== playerId) return fail('Not your turn')
  if (state.drawnCardId === null) return fail('Draw a card first')

  state.drawnCardId = null
  emit(state, { type: 'pass', playerId })
  state.turn = nextIndex(state)
  return OK
}

export function callLastCard(state: GameState, playerId: string): MoveResult {
  if (state.winner) return fail('The game is over')
  const player = state.players.find((p) => p.id === playerId)
  if (!player) return fail('Unknown player')
  if (player.hand.length > 2) return fail('Too many cards to call')
  if (player.calledLast) return OK

  player.calledLast = true
  if (state.catchable === playerId) state.catchable = null
  emit(state, { type: 'call', playerId })
  return OK
}

export function catchPlayer(state: GameState, catcherId: string): MoveResult {
  if (state.winner) return fail('The game is over')
  if (!state.catchable) return fail('Nobody to catch')
  if (state.catchable === catcherId) return fail("You can't catch yourself")
  if (indexOf(state, catcherId) === -1) return fail('Unknown player')

  const caughtId = state.catchable
  state.catchable = null
  drawCards(state, indexOf(state, caughtId), 2, 'catch')
  emit(state, { type: 'catch', playerId: caughtId, byId: catcherId })
  return OK
}

function challenge(state: GameState, playerId: string): MoveResult {
  if (state.winner) return fail('The game is over')
  if (state.players[state.turn].id !== playerId) return fail('Not your turn')
  if (!state.challenge) return fail('Nothing to challenge')

  const { offenderId, guilty } = state.challenge
  const count = state.pendingDraw
  state.challenge = null
  state.pendingDraw = 0
  state.pendingKind = null
  state.catchable = null
  emit(state, { type: 'challenge', challengerId: playerId, offenderId, guilty })

  if (guilty) {
    drawCards(state, indexOf(state, offenderId), count, 'challenge')
    return OK
  }

  drawCards(state, state.turn, count + 2, 'challenge')
  state.turn = nextIndex(state)
  return OK
}

// What the host does when a turn timer runs out
export function timeoutAction(state: GameState): Action {
  return state.drawnCardId !== null ? { type: 'pass' } : { type: 'draw' }
}
