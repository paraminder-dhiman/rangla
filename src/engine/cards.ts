export type Colour = 'marigold' | 'rani' | 'teal' | 'indigo'
export const COLOURS: Colour[] = ['marigold', 'rani', 'teal', 'indigo']

export type Kind = 'number' | 'skip' | 'reverse' | 'draw2' | 'wild' | 'wild4' | 'holi'

export interface Card {
  id: number
  kind: Kind
  colour: Colour | null
  value: number | null
}

// One deck is 108 cards, plus 4 Holi cards when that rule is on · games with 7 or more players use two decks
export function buildDeck(copies = 1, holi = false): Card[] {
  const deck: Card[] = []
  let id = 0

  for (let set = 0; set < copies; set++) {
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
      if (holi) deck.push({ id: id++, kind: 'holi', colour: null, value: null })
    }
  }

  return deck
}

export function isWild(card: Card): boolean {
  return card.kind === 'wild' || card.kind === 'wild4' || card.kind === 'holi'
}

// Same face means a jump-in is allowed · same kind, colour and number
export function sameFace(a: Card, b: Card): boolean {
  return a.kind === b.kind && a.colour === b.colour && a.value === b.value
}

// Points left in a losing hand · numbers at face value, actions 20, wilds 50
export function cardPoints(card: Card): number {
  if (card.kind === 'number') return card.value ?? 0
  if (isWild(card)) return 50
  return 20
}

// The names players see · each colour with an Indian touch
export const COLOUR_LABEL: Record<Colour, string> = {
  marigold: 'Haldi Yellow',
  rani: 'Rani Pink',
  teal: 'Neem Green',
  indigo: 'Jamun Purple',
}

export function cardLabel(card: Card): string {
  const colour = card.colour ? COLOUR_LABEL[card.colour] + ' ' : ''
  switch (card.kind) {
    case 'number':
      return `${colour}${card.value}`
    case 'skip':
      return `${colour}skip`
    case 'reverse':
      return `${colour}reverse`
    case 'draw2':
      return `${colour}draw two`
    case 'wild':
      return 'Wild'
    case 'wild4':
      return 'Wild draw four'
    case 'holi':
      return 'Holi'
  }
}
