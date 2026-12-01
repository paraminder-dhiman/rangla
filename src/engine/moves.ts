import type { Card } from "./cards";
import type { GameState } from "./state";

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