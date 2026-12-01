import { describe, expect, it } from 'vitest'
import { chooseTurn, remembersToCall } from '../bots/bot'
import { buildDeck, type Card } from './cards'
import { applyAction, canPlay, timeoutAction } from './moves'
import { chance, pick, shuffle } from './random'
import { DEFAULT_RULES, sanitizeRules, type Rules } from './rules'
import { createGame, totalCards, type GameState } from './state'
import { viewFor } from './view'

const seats = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, name: `Player ${i + 1}`, isBot: true }))

let nextId = 1000
const card = (kind: Card['kind'], colour: Card['colour'] = null, value: number | null = null): Card => ({
  id: nextId++,
  kind,
  colour,
  value,
})

// A small hand-built game so each rule can be tested on its own
function setup(hands: Card[][], top: Card, rules: Partial<Rules> = {}): GameState {
  const state = createGame(seats(hands.length), { ...DEFAULT_RULES, ...rules })
  state.players.forEach((p, i) => (p.hand = hands[i]))
  state.discardPile = [top]
  state.currentColour = top.colour ?? 'teal'
  state.drawPile = Array.from({ length: 40 }, () => card('number', 'indigo', 9))
  state.turn = 0
  return state
}

describe('deck', () => {
  it('has 108 unique cards, or 216 with two decks', () => {
    expect(buildDeck()).toHaveLength(108)
    const two = buildDeck(2)
    expect(two).toHaveLength(216)
    expect(new Set(two.map((c) => c.id)).size).toBe(216)
  })

  it('shuffles without losing or changing cards', () => {
    const deck = buildDeck()
    const mixed = shuffle(deck)
    expect(mixed).toHaveLength(108)
    expect(deck[0].id).toBe(0)
    expect(new Set(mixed.map((c) => c.id)).size).toBe(108)
  })

  it('uses two decks for 7 or more players', () => {
    expect(totalCards(createGame(seats(7)))).toBe(216)
    expect(totalCards(createGame(seats(6)))).toBe(108)
  })
})

describe('matching', () => {
  it('matches colour, number, action and wilds', () => {
    const state = setup([[], []], card('number', 'teal', 5))
    expect(canPlay(card('number', 'teal', 2), state)).toBe(true)
    expect(canPlay(card('number', 'rani', 5), state)).toBe(true)
    expect(canPlay(card('number', 'rani', 2), state)).toBe(false)
    expect(canPlay(card('skip', 'rani'), state)).toBe(false)
    expect(canPlay(card('wild'), state)).toBe(true)
  })
})

describe('card effects', () => {
  it('skip jumps the next player', () => {
    const skip = card('skip', 'teal')
    const state = setup([[skip, card('number', 'teal', 1)], [card('number', 'teal', 1)], [card('number', 'teal', 1)]], card('number', 'teal', 3))
    expect(applyAction(state, 'p1', { type: 'play', cardId: skip.id }).ok).toBe(true)
    expect(state.turn).toBe(2)
  })

  it('reverse flips direction, and acts as a skip with two players', () => {
    const rev = card('reverse', 'teal')
    const three = setup([[rev, card('number', 'teal', 1)], [card('number', 'teal', 1)], [card('number', 'teal', 1)]], card('number', 'teal', 3))
    applyAction(three, 'p1', { type: 'play', cardId: rev.id })
    expect(three.direction).toBe(-1)
    expect(three.turn).toBe(2)

    const rev2 = card('reverse', 'teal')
    const two = setup([[rev2, card('number', 'teal', 1)], [card('number', 'teal', 1)]], card('number', 'teal', 3))
    applyAction(two, 'p1', { type: 'play', cardId: rev2.id })
    expect(two.turn).toBe(0)
  })

  it('draw two hits the next player and skips them', () => {
    const d2 = card('draw2', 'teal')
    const state = setup([[d2, card('number', 'teal', 1)], [card('number', 'teal', 1)], [card('number', 'teal', 1)]], card('number', 'teal', 3))
    applyAction(state, 'p1', { type: 'play', cardId: d2.id })
    expect(state.players[1].hand).toHaveLength(3)
    expect(state.turn).toBe(2)
  })

  it('wild needs a colour and sets it', () => {
    const wild = card('wild')
    const state = setup([[wild, card('number', 'teal', 1)], [card('number', 'teal', 1)]], card('number', 'teal', 3))
    expect(applyAction(state, 'p1', { type: 'play', cardId: wild.id }).ok).toBe(false)
    expect(applyAction(state, 'p1', { type: 'play', cardId: wild.id, colour: 'rani' }).ok).toBe(true)
    expect(state.currentColour).toBe('rani')
  })

  it('rejects moves out of turn', () => {
    const c = card('number', 'teal', 1)
    const state = setup([[card('number', 'teal', 2)], [c]], card('number', 'teal', 3))
    expect(applyAction(state, 'p2', { type: 'play', cardId: c.id }).ok).toBe(false)
  })
})

describe('house rules', () => {
  it('stacks +2 on +2 and the next player takes all of it', () => {
    const a = card('draw2', 'teal')
    const b = card('draw2', 'rani')
    const state = setup(
      [[a, card('number', 'teal', 1)], [b, card('number', 'teal', 1)], [card('number', 'teal', 1)]],
      card('number', 'teal', 3),
      { stacking: 'same' },
    )
    applyAction(state, 'p1', { type: 'play', cardId: a.id })
    expect(state.pendingDraw).toBe(2)
    applyAction(state, 'p2', { type: 'play', cardId: b.id })
    expect(state.pendingDraw).toBe(4)
    applyAction(state, 'p3', { type: 'draw' })
    expect(state.players[2].hand).toHaveLength(5)
    expect(state.turn).toBe(0)
  })

  it('a guilty +4 is caught by a challenge', () => {
    const w4 = card('wild4')
    const state = setup(
      [[w4, card('number', 'teal', 1), card('number', 'rani', 1)], [card('number', 'teal', 1)]],
      card('number', 'teal', 3),
      { wild4Challenge: true },
    )
    applyAction(state, 'p1', { type: 'play', cardId: w4.id, colour: 'rani' })
    expect(applyAction(state, 'p2', { type: 'challenge' }).ok).toBe(true)
    expect(state.players[0].hand).toHaveLength(6)
    expect(state.turn).toBe(1)
  })

  it('an innocent +4 makes the challenger draw six', () => {
    const w4 = card('wild4')
    const state = setup(
      [[w4, card('number', 'rani', 1), card('number', 'rani', 2)], [card('number', 'teal', 1)]],
      card('number', 'teal', 3),
      { wild4Challenge: true },
    )
    applyAction(state, 'p1', { type: 'play', cardId: w4.id, colour: 'rani' })
    applyAction(state, 'p2', { type: 'challenge' })
    expect(state.players[1].hand).toHaveLength(7)
    expect(state.turn).toBe(0)
  })

  it('7 swaps hands and 0 passes them on', () => {
    const seven = card('number', 'teal', 7)
    const state = setup(
      [[seven, card('number', 'teal', 1)], [card('number', 'rani', 1), card('number', 'rani', 2), card('number', 'rani', 3)], [card('number', 'teal', 1)]],
      card('number', 'teal', 3),
      { sevenZero: true },
    )
    expect(applyAction(state, 'p1', { type: 'play', cardId: seven.id }).ok).toBe(false)
    applyAction(state, 'p1', { type: 'play', cardId: seven.id, target: 'p2' })
    expect(state.players[0].hand).toHaveLength(3)
    expect(state.players[1].hand).toHaveLength(1)

    const zero = card('number', 'teal', 0)
    const z = setup(
      [[zero, card('number', 'teal', 1)], [card('number', 'rani', 1), card('number', 'rani', 2)], [card('number', 'indigo', 1), card('number', 'indigo', 2), card('number', 'indigo', 3)]],
      card('number', 'teal', 3),
      { sevenZero: true },
    )
    applyAction(z, 'p1', { type: 'play', cardId: zero.id })
    expect(z.players.map((p) => p.hand.length)).toEqual([3, 1, 2])
  })

  it('jump-in lets an identical card cut in', () => {
    const top = card('number', 'teal', 5)
    const twin = card('number', 'teal', 5)
    const state = setup([[card('number', 'rani', 1)], [card('number', 'rani', 2)], [twin, card('number', 'teal', 1)]], top, { jumpIn: true })
    expect(applyAction(state, 'p3', { type: 'play', cardId: twin.id }).ok).toBe(true)
    expect(state.turn).toBe(0)
  })

  it('play after draw keeps the turn, and pass hands it on', () => {
    const state = setup([[card('number', 'rani', 1)], [card('number', 'rani', 2)]], card('number', 'indigo', 3), { playAfterDraw: true })
    applyAction(state, 'p1', { type: 'draw' })
    expect(state.drawnCardId).not.toBeNull()
    expect(state.turn).toBe(0)
    applyAction(state, 'p1', { type: 'pass' })
    expect(state.turn).toBe(1)
  })

  it('catches a player who forgot to call', () => {
    const a = card('number', 'teal', 1)
    const state = setup([[a, card('number', 'teal', 2)], [card('number', 'rani', 2)]], card('number', 'teal', 3))
    applyAction(state, 'p1', { type: 'play', cardId: a.id })
    expect(state.catchable).toBe('p1')
    applyAction(state, 'p2', { type: 'catch' })
    expect(state.players[0].hand).toHaveLength(3)
  })

  it('cleans bad rules', () => {
    expect(sanitizeRules({ handSize: 99, stacking: 'nope', jumpIn: true }).handSize).toBe(7)
    expect(sanitizeRules({ jumpIn: true }).jumpIn).toBe(true)
  })
})

describe('simulated games', () => {
  it('plays thousands of bot games with random rules without losing a card', () => {
    const levels = ['easy', 'medium', 'hard'] as const
    let games = 0

    for (let g = 0; g < 2000; g++) {
      const rules: Rules = {
        ...DEFAULT_RULES,
        handSize: 5 + (g % 6),
        stacking: pick(['off', 'same', 'mixed'] as const),
        drawUntilPlayable: chance(0.5),
        playAfterDraw: chance(0.5),
        sevenZero: chance(0.5),
        jumpIn: chance(0.5),
        wild4Challenge: chance(0.5),
        lastCardPenalty: chance(0.5),
        botLevel: pick(levels),
      }
      const count = 2 + (g % 9)
      const state = createGame(seats(count), rules, g)
      const expected = totalCards(state)

      for (let turn = 0; turn < 5000 && !state.winner; turn++) {
        const player = state.players[state.turn]
        const view = viewFor(state, player.id)
        const action = chooseTurn(view, rules.botLevel)
        if (action.type === 'play' && player.hand.length === 2 && remembersToCall(rules.botLevel)) {
          applyAction(state, player.id, { type: 'callLast' })
        }
        const result = applyAction(state, player.id, action)
        if (!result.ok) {
          throw new Error(`Rejected ${JSON.stringify(action)}: ${result.reason}`)
        }
        if (state.catchable && chance(0.5)) {
          const catcher = state.players.find((p) => p.id !== state.catchable)!
          applyAction(state, catcher.id, { type: 'catch' })
        }
        expect(totalCards(state)).toBe(expected)
      }

      if (!state.winner) {
        // A stalemate is possible when every card is in someone's hand · it must still be a legal state
        expect(timeoutAction(state).type).toBeDefined()
      }
      games++
    }

    expect(games).toBe(2000)
  })
})
