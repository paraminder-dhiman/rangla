import { isWild, sameFace, type Card, type Colour } from './cards'
import { shuffle } from './random'
import { emit, type ComboKind, type DrawReason, type GameState, type HoliMove, type Player } from './state'
import { jodiOn, type Rules } from './rules'

export type Action =
  | { type: 'play'; cardId: number; colour?: Colour; target?: string }
  | { type: 'draw' }
  | { type: 'pass' }
  | { type: 'callLast' }
  | { type: 'catch' }
  | { type: 'challenge' }
  | { type: 'holiPass'; cardId: number }
  | { type: 'playMany'; cardIds: number[]; target?: string }
  // Back from being away · handled by the host, not the rules
  | { type: 'back' }
  // Jodi · once a round, on your turn, slide one card to your partner
  | { type: 'jodiPass'; cardId: number }

export type MoveResult = { ok: true } | { ok: false; reason: string }

const OK: MoveResult = { ok: true }
const fail = (reason: string): MoveResult => ({ ok: false, reason })

export function topCard(state: GameState): Card {
  return state.discardPile[state.discardPile.length - 1]
}

// Counts seats in the direction of play · players knocked out by Daya are stepped over
export function nextIndex(state: GameState, steps = 1, from = state.turn): number {
  const count = state.players.length
  let index = from
  for (let step = 0; step < steps; step++) {
    for (let tries = 0; tries < count; tries++) {
      index = (((index + state.direction) % count) + count) % count
      if (!state.players[index].out) break
    }
  }
  return index
}

export function activePlayers(state: GameState): Player[] {
  return state.players.filter((p) => !p.out)
}

export function teamOf(state: GameState, playerId: string): number {
  const index = indexOf(state, playerId)
  return state.players[index]?.team ?? index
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
  if (state.winner || state.holi) return false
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
  // Daya · nobody draws past the limit · reaching it is what knocks you out
  const limit = state.rules.daya || 0
  if (limit) count = Math.max(0, Math.min(count, limit - state.players[playerIndex].hand.length))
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
function runAction(state: GameState, playerId: string, action: Action): MoveResult {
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
    case 'holiPass':
      return holiPick(state, playerId, action.cardId)
    case 'playMany':
      return playMany(state, playerId, action.cardIds, action.target)
    case 'back':
      return OK
    case 'jodiPass':
      return jodiPass(state, playerId, action.cardId)
  }
}

// Everything except Holi picks and catches waits while cards are being passed
function afterAction(state: GameState): void {
  if (!state.winner) knockOuts(state)
}

export function applyAction(state: GameState, playerId: string, action: Action): MoveResult {
  if (state.holi && action.type !== 'holiPass' && action.type !== 'catch' && action.type !== 'callLast') {
    return fail('Pick a card to pass first')
  }
  const result = runAction(state, playerId, action)
  if (result.ok) afterAction(state)
  return result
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
  if (player.out) return fail('You are out of this round')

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
    if (targetIndex === -1 || targetIndex === playerIndex || state.players[targetIndex].out) return fail('Pick a player to swap with')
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
    // Grand finish · in points games, going out on an action card or a wild scores double
    state.grand = state.rules.mode === 'points' && state.discardPile[state.discardPile.length - 1].kind !== 'number'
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
  const twoPlayers = activePlayers(state).length === 2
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

    case 'holi':
      // Everyone with cards picks one to pass on · the turn moves once every card has changed hands
      state.holi = { by: player.id, picks: {} }
      emit(state, { type: 'holi', playerId: player.id })
      return
  }
}

// A player picks the card they pass to the next player for a Holi card
function holiPick(state: GameState, playerId: string, cardId: number): MoveResult {
  if (state.winner) return fail('The game is over')
  if (!state.holi) return fail('Nothing to pass')
  const player = state.players.find((p) => p.id === playerId)
  if (!player || player.out) return fail('Unknown player')
  if (!player.hand.some((c) => c.id === cardId)) return fail('Card not in hand')
  state.holi.picks[playerId] = cardId
  if (holiWaiting(state).length === 0) finishHoli(state)
  return OK
}

// Players who still have to pick a card to pass
export function holiWaiting(state: GameState): string[] {
  if (!state.holi) return []
  const picks = state.holi.picks
  return activePlayers(state)
    .filter((p) => p.hand.length > 0 && !(p.id in picks && p.hand.some((c) => c.id === picks[p.id])))
    .map((p) => p.id)
}

function finishHoli(state: GameState): void {
  const picks = state.holi!.picks
  const active = activePlayers(state).filter((p) => p.hand.length > 0)
  const moves: HoliMove[] = []
  for (const player of active) {
    const index = indexOf(state, player.id)
    const to = state.players[nextIndex(state, 1, index)]
    const card = player.hand.find((c) => c.id === picks[player.id])!
    moves.push({ from: player.id, to: to.id, card })
  }
  for (const move of moves) {
    const from = state.players[indexOf(state, move.from)]
    from.hand = from.hand.filter((c) => c.id !== move.card.id)
  }
  for (const move of moves) state.players[indexOf(state, move.to)].hand.push(move.card)

  const by = state.holi!.by
  state.holi = null
  emit(state, { type: 'holiPass', moves })
  state.turn = nextIndex(state, 1, indexOf(state, by))
}

// Daya · anyone holding too many cards is out, and their cards go back into the draw pile
function knockOuts(state: GameState): void {
  const limit = state.rules.daya || 0
  if (!limit) return
  let changed = false
  for (const player of state.players) {
    if (player.out || player.hand.length < limit) continue
    const count = player.hand.length
    state.drawPile = shuffle([...state.drawPile, ...player.hand])
    player.hand = []
    player.out = true
    player.calledLast = false
    changed = true
    if (state.catchable === player.id) state.catchable = null
    if (state.challenge?.offenderId === player.id) state.challenge = null
    if (state.holi) delete state.holi.picks[player.id]
    emit(state, { type: 'out', playerId: player.id, count })
  }
  if (!changed) return

  // The last player or jodi still in wins the round
  const teams = new Set(activePlayers(state).map((p) => teamOf(state, p.id)))
  if (teams.size <= 1) {
    const survivor = activePlayers(state)[0]
    if (survivor) {
      state.winner = survivor.id
      state.pendingDraw = 0
      state.pendingKind = null
      state.holi = null
      emit(state, { type: 'win', playerId: survivor.id })
    }
    return
  }

  if (state.players[state.turn].out) {
    state.drawnCardId = null
    state.turn = nextIndex(state)
  }
  if (state.holi && holiWaiting(state).length === 0) finishHoli(state)
}

// ─── Jodi pass ────────────────────────────────────────────────

// Whether this player can still pass a card to their partner right now
export function canJodiPass(state: GameState, playerId: string): boolean {
  if (state.winner || state.holi || !jodiOn(state.rules, state.players.length)) return false
  const index = indexOf(state, playerId)
  if (index !== state.turn || state.drawnCardId !== null || state.pendingDraw > 0) return false
  const player = state.players[index]
  if (player.out || player.hand.length < 2 || state.jodiPassed?.includes(playerId)) return false
  return !!partnerOf(state, playerId)
}

export function partnerOf(state: GameState, playerId: string): Player | null {
  const team = teamOf(state, playerId)
  return state.players.find((p) => p.id !== playerId && !p.out && teamOf(state, p.id) === team) ?? null
}

function jodiPass(state: GameState, playerId: string, cardId: number): MoveResult {
  if (!canJodiPass(state, playerId)) return fail("You can't pass a card right now")
  const player = state.players[indexOf(state, playerId)]
  const card = player.hand.find((c) => c.id === cardId)
  if (!card) return fail('Card not in hand')
  const partner = partnerOf(state, playerId)!
  player.hand = player.hand.filter((c) => c.id !== cardId)
  partner.hand.push(card)
  state.jodiPassed = [...(state.jodiPassed ?? []), playerId]
  // Your turn carries on · if you're down to one card, it's time to call it
  if (player.hand.length === 1 && !player.calledLast && state.rules.lastCardPenalty) state.catchable = playerId
  if (partner.hand.length >= 2 && state.catchable === partner.id) state.catchable = null
  emit(state, { type: 'jodiPass', from: playerId, to: partner.id, card })
  return OK
}

// ─── Rangoli runs and pairs ───────────────────────────────────

// Two identical cards, or three or more same-colour numbers in a row · wilds never join in
export function comboKind(cards: Card[], rules: Rules): ComboKind | null {
  if (cards.some((c) => isWild(c))) return null
  if (cards.length === 2 && rules.pairs) {
    const [a, b] = cards
    if (a.kind === b.kind && a.colour === b.colour && a.value === b.value) return 'pair'
  }
  if (cards.length >= 3 && rules.rangoli) {
    if (cards.some((c) => c.kind !== 'number' || c.colour !== cards[0].colour)) return null
    const values = cards.map((c) => c.value!).sort((a, b) => a - b)
    if (values.every((v, i) => i === 0 || v === values[i - 1] + 1)) return 'run'
  }
  return null
}

// The order a combo goes down in · a run starts from whichever end can be played, the first-picked end if both can
export function comboOrder(cards: Card[], rules: Rules, playable: (card: Card) => boolean): Card[] | null {
  const kind = comboKind(cards, rules)
  if (!kind) return null
  if (kind === 'pair') {
    const first = cards.find(playable)
    return first ? [first, ...cards.filter((c) => c !== first)] : null
  }
  const up = [...cards].sort((a, b) => a.value! - b.value!)
  const down = [...up].reverse()
  const ends = [up, down].filter((order) => playable(order[0]))
  if (!ends.length) return null
  return ends.find((order) => order[0] === cards[0]) ?? ends[0]
}

// Could this card start a combo with something else in the hand · used to lift it instead of playing at once
export function comboPossible(card: Card, hand: Card[], rules: Rules): boolean {
  if (isWild(card)) return false
  return hand.some((other) => {
    if (other.id === card.id || isWild(other)) return false
    if (rules.pairs && other.kind === card.kind && other.colour === card.colour && other.value === card.value) return true
    return rules.rangoli && card.kind === 'number' && other.kind === 'number' && other.colour === card.colour && Math.abs(other.value! - card.value!) === 1
  })
}

function playMany(state: GameState, playerId: string, cardIds: number[], target?: string): MoveResult {
  if (state.winner) return fail('The game is over')
  if (!Array.isArray(cardIds) || cardIds.length < 2) return fail('Pick more cards')
  const playerIndex = indexOf(state, playerId)
  if (playerIndex === -1) return fail('Unknown player')
  if (playerIndex !== state.turn) return fail('Not your turn')
  if (state.drawnCardId !== null) return fail('Play the card you drew, or pass')
  const player = state.players[playerIndex]
  if (new Set(cardIds).size !== cardIds.length) return fail('Pick different cards')
  const cards = cardIds.map((id) => player.hand.find((c) => c.id === id))
  if (cards.some((c) => !c)) return fail('Card not in hand')

  const order = comboOrder(cards as Card[], state.rules, (c) => canPlay(c, state))
  if (!order) return fail("Those cards don't go together")
  const kind = comboKind(order, state.rules)!
  const last = order[order.length - 1]

  const isSeven = state.rules.sevenZero && last.kind === 'number' && last.value === 7
  if (isSeven && player.hand.length > order.length) {
    const targetIndex = target ? indexOf(state, target) : -1
    if (targetIndex === -1 || targetIndex === playerIndex || state.players[targetIndex].out) return fail('Pick a player to swap with')
  }

  state.catchable = null
  state.challenge = null
  for (const card of order) {
    player.hand = player.hand.filter((c) => c.id !== card.id)
    state.discardPile.push(card)
    emit(state, { type: 'play', playerId, card, jumpIn: false })
  }
  state.currentColour = last.colour!
  emit(state, { type: 'combo', playerId, kind, count: order.length })

  if (player.hand.length === 0) {
    state.winner = playerId
    state.pendingDraw = 0
    state.pendingKind = null
    // Grand finish · in points games, going out on an action card or a wild scores double
    state.grand = state.rules.mode === 'points' && state.discardPile[state.discardPile.length - 1].kind !== 'number'
    emit(state, { type: 'win', playerId })
    return OK
  }
  if (player.hand.length === 1 && !player.calledLast && state.rules.lastCardPenalty) state.catchable = playerId

  if (kind === 'run' || last.kind === 'number') {
    // A run, or a pair of numbers · only the last card's 7 or 0 counts
    applyEffect(state, last, false, target)
    return OK
  }

  // A pair of action cards · the effect lands twice
  const others = activePlayers(state).length - 1
  switch (last.kind) {
    case 'skip': {
      const skipped = Math.min(2, others)
      for (let i = 1; i <= skipped; i++) emit(state, { type: 'skip', playerId: state.players[nextIndex(state, i)].id })
      state.turn = nextIndex(state, skipped + 1)
      return OK
    }
    case 'reverse':
      // Two reverses keep the direction · with two players each one is a skip, so it comes back to you
      for (let i = 0; i < 2; i++) {
        state.direction = state.direction === 1 ? -1 : 1
        emit(state, { type: 'reverse', direction: state.direction })
      }
      state.turn = others === 1 ? playerIndex : nextIndex(state)
      return OK
    case 'draw2':
      if (state.rules.stacking !== 'off') {
        addPending(state, 2, 'draw2')
        addPending(state, 2, 'draw2')
        state.turn = nextIndex(state)
      } else {
        hitNext(state, 4)
      }
      return OK
  }
  return OK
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
  state.players.forEach((player, i) => {
    if (player.out) return
    // Whoever sits before you, skipping anyone who is out, hands you their cards
    state.direction = (state.direction * -1) as 1 | -1
    const from = nextIndex(state, 1, i)
    state.direction = (state.direction * -1) as 1 | -1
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
      // Reached the Daya limit · stop here, the knockout follows
      if (state.rules.daya && state.players[state.turn].hand.length >= state.rules.daya) break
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
  if (teamOf(state, catcherId) === teamOf(state, state.catchable)) return fail("You can't catch your partner")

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

// What gets passed for a player who doesn't pick in time · the same card a bot would pass
export function holiFallback(hand: Card[]): number {
  return worstCard(hand).id
}

// The card a player misses least · never a wild, then the colour they hold least, then the highest number
export function worstCard(hand: Card[]): Card {
  const counts = new Map<string, number>()
  for (const card of hand) if (card.colour) counts.set(card.colour, (counts.get(card.colour) ?? 0) + 1)
  const score = (card: Card): number => {
    if (isWild(card)) return -1000
    const kind = card.kind === 'number' ? (card.value ?? 0) : card.kind === 'draw2' ? -40 : -20
    return kind - (counts.get(card.colour!) ?? 0) * 12
  }
  return hand.reduce((a, b) => (score(b) > score(a) ? b : a))
}
