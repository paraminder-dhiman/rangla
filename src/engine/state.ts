import { buildDeck, type Card, type Colour } from "./cards";
import { shuffle } from "./random";
import { DEFAULT_RULES, type Rules } from "./rules";

export interface Player {
    id: string
    name: string
    hand: Card[]
    calledLast: boolean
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
}

export function createGame(
    seats: { id: string; name: string }[],
    rules: Rules = DEFAULT_RULES,
): GameState {
    const drawPile = shuffle(buildDeck())
    const players: Player[] = seats.map((seat) => ({ ...seat, hand: [], calledLast: false }))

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

    return {
        players,
        drawPile,
        discardPile: [start],
        currentColour: start.colour!,
        turn: 0,
        direction: 1,
        winner: null,
        rules,
        catchable: null
    }
}