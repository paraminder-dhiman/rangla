import type { Card, Colour } from "./cards";
import type { GameState } from "./state";
import { shuffle } from "./random";

export function topCard(state: GameState): Card {
    return state.discardPile[state.discardPile.length - 1]
}

export function canPlay(card: Card, state: GameState): boolean {
    if (card.kind === 'wild' || card.kind === 'wild4') return true
    if (card.colour === state.currentColour) return true

    const top = topCard(state)
    if (card.kind === 'number') {
        return top.kind === 'number' && card.value === top.value
    }
    return card.kind === top.kind
}

export type MoveResult = { ok: true } | { ok: false; reason: string }

export function nextIndex(state: GameState, steps = 1): number {
    const count = state.players.length
    return (((state.turn + state.direction * steps) % count) + count) % count
}

export function drawCards(state: GameState, playerIndex: number, count: number): Card[] {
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
    return drawn
}

function refillDrawPile(state: GameState): void {
    const top = state.discardPile.pop()!
    state.drawPile = shuffle(state.discardPile)
    state.discardPile = [top]
}

export function playCard(
    state: GameState,
    playerId: string,
    cardId: number,
    chosenColour?: Colour,
): MoveResult {
    if (state.winner) return { ok: false, reason: 'The game is over' }

    const player = state.players[state.turn]
    if (player.id !== playerId) return { ok: false, reason: 'Not your turn' }

    const index = player.hand.findIndex((card) => card.id === cardId)
    if (index === -1) return { ok: false, reason: 'Card not in hand' }

    const card = player.hand[index]
    if (!canPlay(card, state)) return { ok: false, reason: "Card doesn't match" }

    const isWild = card.kind === 'wild' || card.kind === 'wild4'
    if (isWild && !chosenColour) return { ok: false, reason: 'Pick a colour' }

    state.catchable = null
    player.hand.splice(index, 1)
    state.discardPile.push(card)
    state.currentColour = isWild ? chosenColour! : card.colour!

    if (player.hand.length === 1 && !player.calledLast && state.rules.lastCardPenalty) {
        state.catchable = player.id
    }

    if (player.hand.length === 0) {
        state.winner = player.id
        return { ok: true }
    }

    applyEffect(state, card)
    return { ok: true }
}

function applyEffect(state: GameState, card: Card): void {
    const twoPlayers = state.players.length === 2

    switch (card.kind) {
        case 'skip':
            state.turn = nextIndex(state, 2)
            break
        case 'reverse':
            state.direction = state.direction === 1 ? -1 : 1
            state.turn = nextIndex(state, twoPlayers ? 2 : 1)
            break
        case 'draw2':
            drawCards(state, nextIndex(state), 2)
            state.turn = nextIndex(state, 2)
            break
        case 'wild4':
            drawCards(state, nextIndex(state), 4)
            state.turn = nextIndex(state, 2)
            break
        default:
            state.turn = nextIndex(state)
    }
}

export function drawAndPass(state: GameState, playerId: string): MoveResult {
    if (state.winner) return { ok: false, reason: 'The game is over' }
    if (state.players[state.turn].id !== playerId) return { ok: false, reason: 'Not your turn' }

    state.catchable = null
    drawCards(state, state.turn, 1)
    state.turn = nextIndex(state)
    return { ok: true }
}

export function callLastCard(state: GameState, playerId: string): MoveResult {
    const player = state.players.find((p) => p.id === playerId)
    if (!player) return { ok: false, reason: 'Unknown player' }
    if (player.hand.length > 2) return { ok: false, reason: 'Too many cards to call' }

    player.calledLast = true
    if (state.catchable === playerId) state.catchable = null
    return { ok: true }
}

export function catchPlayer(state: GameState, catcherId: string): MoveResult {
    if (!state.catchable) return { ok: false, reason: 'Nobody to catch' }
    if (state.catchable === catcherId) return { ok: false, reason: "You can't catch yourself" }

    const index = state.players.findIndex((p) => p.id === state.catchable)
    drawCards(state, index, 2)
    state.catchable = null
    return { ok: true }
}