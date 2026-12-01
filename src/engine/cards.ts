export type Colour = 'marigold' | 'rani' | 'teal' | 'indigo'
export const COLOURS: Colour[] = ['marigold', 'rani', 'teal', 'indigo']

export type Kind = 'number' | 'skip' | 'reverse' | 'draw2' | 'wild' | 'wild4'

export interface Card {
    id: number
    kind: Kind
    colour: Colour | null
    value: number | null
}

export function buildDeck(): Card[] {
    const deck: Card[] = []
    let id = 0

    for (const colour of COLOURS) {
        deck.push({ id: id++, kind: 'number', colour, value: 0 })

        for (let value = 1; value <= 9; value++) {
            for (let copy = 0; copy < 2; copy++) {
                deck.push({ id: id++, kind: 'number', colour, value })
            }
        }

        for (const kind of ['skip', 'reverse', 'draw2'] as const) {
            for (let copy = 0; copy < 2; copy++) {
                deck.push({ id: id++, kind, colour, value: null })
            }
        }
    }

    for (let copy = 0; copy < 4; copy++) {
        deck.push({ id: id++, kind: 'wild', colour: null, value: null })
        deck.push({ id: id++, kind: 'wild4', colour: null, value: null })
    }

    return deck
}