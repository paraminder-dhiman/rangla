import { describe, expect, it } from 'vitest'
import { GameHost } from '../game/host'
import { readClientMessage } from '../net/protocol'
import type { Card } from './cards'
import { applyAction, comboKind, comboOrder, comboPossible } from './moves'
import { DEFAULT_RULES, type Rules } from './rules'
import { createGame, totalCards, type GameState } from './state'

const seats = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, name: `Player ${i + 1}` }))
let nextId = 7000
const num = (colour: Card['colour'], value: number): Card => ({ id: nextId++, kind: 'number', colour, value })
const act = (kind: Card['kind'], colour: Card['colour']): Card => ({ id: nextId++, kind, colour, value: null })
const ON: Partial<Rules> = { rangoli: true, pairs: true }

function setup(hands: Card[][], top: Card, rules: Partial<Rules> = ON): GameState {
  const state = createGame(seats(hands.length), { ...DEFAULT_RULES, ...rules })
  state.players.forEach((p, i) => (p.hand = hands[i]))
  state.discardPile = [top]
  state.currentColour = top.colour ?? 'teal'
  state.drawPile = Array.from({ length: 40 }, () => num('indigo', 9))
  state.turn = 0
  return state
}

describe('Rangoli runs', () => {
  it('knows runs and pairs, and nothing else', () => {
    const rules = { ...DEFAULT_RULES, ...ON }
    expect(comboKind([num('rani', 3), num('rani', 5), num('rani', 4)], rules)).toBe('run')
    expect(comboKind([num('rani', 3), num('rani', 4)], rules)).toBeNull()
    expect(comboKind([num('rani', 3), num('teal', 4), num('rani', 5)], rules)).toBeNull()
    expect(comboKind([num('rani', 3), num('rani', 3), num('rani', 4)], rules)).toBeNull()
    expect(comboKind([act('skip', 'teal'), act('skip', 'teal')], rules)).toBe('pair')
    expect(comboKind([act('wild', null), act('wild', null)], rules)).toBeNull()
    expect(comboKind([num('rani', 3), num('rani', 4), num('rani', 5)], { ...rules, rangoli: false })).toBeNull()
  })

  it('starts from the end that can be played and leaves the other end on top', () => {
    const rules = { ...DEFAULT_RULES, ...ON }
    const three = num('rani', 3), four = num('rani', 4), five = num('rani', 5)
    const order = comboOrder([four, five, three], rules, (c) => c === five)!
    expect(order.map((c) => c.value)).toEqual([5, 4, 3])
    expect(comboOrder([four, five, three], rules, (c) => c === four)).toBeNull()
  })

  it('plays a run from the hand onto the pile', () => {
    const run = [num('rani', 6), num('rani', 4), num('rani', 5)]
    const state = setup([[...run, num('teal', 1)], [num('teal', 2)], [num('teal', 3)]], num('teal', 4))
    const before = totalCards(state)
    expect(applyAction(state, 'p1', { type: 'playMany', cardIds: run.map((c) => c.id) }).ok).toBe(true)
    expect(state.players[0].hand).toHaveLength(1)
    expect(state.discardPile.slice(-3).map((c) => c.value)).toEqual([4, 5, 6])
    expect(state.currentColour).toBe('rani')
    expect(state.turn).toBe(1)
    expect(state.catchable).toBe('p1')
    expect(totalCards(state)).toBe(before)
  })

  it('refuses a run when neither end matches, or out of turn', () => {
    const run = [num('rani', 6), num('rani', 7), num('rani', 8)]
    const state = setup([[...run, num('teal', 1)], [num('teal', 2)]], num('teal', 4))
    expect(applyAction(state, 'p1', { type: 'playMany', cardIds: run.map((c) => c.id) }).ok).toBe(false)
    expect(applyAction(state, 'p2', { type: 'playMany', cardIds: run.map((c) => c.id) }).ok).toBe(false)
  })

  it('wins the round when the run empties your hand', () => {
    const run = [num('teal', 1), num('teal', 2), num('teal', 3)]
    const state = setup([run, [num('teal', 2)]], num('teal', 7))
    applyAction(state, 'p1', { type: 'playMany', cardIds: run.map((c) => c.id) })
    expect(state.winner).toBe('p1')
  })
})

describe('Pairs', () => {
  it('a pair of skips skips two players', () => {
    const pair = [act('skip', 'teal'), act('skip', 'teal')]
    const state = setup([[...pair, num('rani', 1)], [num('teal', 2)], [num('teal', 3)], [num('teal', 4)]], num('teal', 5))
    applyAction(state, 'p1', { type: 'playMany', cardIds: pair.map((c) => c.id) })
    expect(state.turn).toBe(3)
    expect(state.log.filter((e) => e.type === 'skip')).toHaveLength(2)
  })

  it('a pair of +2s makes the next player draw 4, or stacks to +4', () => {
    const pair = [act('draw2', 'teal'), act('draw2', 'teal')]
    const off = setup([[...pair, num('rani', 1)], [num('teal', 2)], [num('teal', 3)]], num('teal', 5))
    applyAction(off, 'p1', { type: 'playMany', cardIds: pair.map((c) => c.id) })
    expect(off.players[1].hand).toHaveLength(5)
    expect(off.turn).toBe(2)

    const pair2 = [act('draw2', 'teal'), act('draw2', 'teal')]
    const on = setup([[...pair2, num('rani', 1)], [num('teal', 2)], [num('teal', 3)]], num('teal', 5), { ...ON, stacking: 'same' })
    applyAction(on, 'p1', { type: 'playMany', cardIds: pair2.map((c) => c.id) })
    expect(on.pendingDraw).toBe(4)
    expect(on.turn).toBe(1)
  })

  it('a pair of reverses keeps the direction · with two players it comes back to you', () => {
    const pair = [act('reverse', 'teal'), act('reverse', 'teal')]
    const state = setup([[...pair, num('rani', 1)], [num('teal', 2)], [num('teal', 3)]], num('teal', 5))
    applyAction(state, 'p1', { type: 'playMany', cardIds: pair.map((c) => c.id) })
    expect(state.direction).toBe(1)
    expect(state.turn).toBe(1)

    const pair2 = [act('reverse', 'teal'), act('reverse', 'teal')]
    const two = setup([[...pair2, num('rani', 1)], [num('teal', 2)]], num('teal', 5))
    applyAction(two, 'p1', { type: 'playMany', cardIds: pair2.map((c) => c.id) })
    expect(two.turn).toBe(0)
  })

  it('spots cards that could start a combo', () => {
    const rules = { ...DEFAULT_RULES, ...ON }
    const a = num('rani', 4)
    expect(comboPossible(a, [a, num('rani', 5)], rules)).toBe(true)
    expect(comboPossible(a, [a, num('rani', 4)], rules)).toBe(true)
    expect(comboPossible(a, [a, num('teal', 5)], rules)).toBe(false)
    expect(comboPossible(a, [a, num('rani', 5)], { ...rules, rangoli: false })).toBe(false)
  })

  it('reads combo plays from other devices', () => {
    expect(readClientMessage({ t: 'act', action: { type: 'playMany', cardIds: [1, 2, 3] } })).toEqual({ t: 'act', action: { type: 'playMany', cardIds: [1, 2, 3] } })
    expect(readClientMessage({ t: 'act', action: { type: 'playMany', cardIds: [1] } })).toBeNull()
    expect(readClientMessage({ t: 'act', action: { type: 'playMany', cardIds: ['x', 2] } })).toBeNull()
  })

  it('runs a whole bot game with runs and pairs on', async () => {
    const host = new GameHost(seats(4).map((s) => ({ ...s, isBot: true })), { ...DEFAULT_RULES, ...ON, stacking: 'mixed', sevenZero: true, botLevel: 'hard' }, { botSpeed: 0 })
    let done = false
    host.connect('p1', (u) => (done = !!u.view.winner))
    for (let i = 0; i < 400 && !done; i++) await new Promise((r) => setTimeout(r, 5))
    expect(done).toBe(true)
    host.destroy()
  })
})

describe('0.9 rules', () => {
  it('grand finish doubles a points round won on an action card', async () => {
    const { roundPoints } = await import('./view')
    const last = act('skip', 'teal')
    const state = setup([[last], [num('rani', 9)], [num('rani', 7)]], num('teal', 5), { mode: 'points' })
    applyAction(state, 'p1', { type: 'play', cardId: last.id })
    expect(state.grand).toBe(true)
    expect(roundPoints(state)).toBe(32)
    const plain = num('teal', 3)
    const other = setup([[plain], [num('rani', 9)]], num('teal', 5), { mode: 'points' })
    applyAction(other, 'p1', { type: 'play', cardId: plain.id })
    expect(roundPoints(other)).toBe(9)
  })

  it('jodi pass slides one card to your partner, once a round, on your turn', () => {
    const give = num('rani', 9)
    const state = setup([[give, num('teal', 1), num('teal', 2)], [num('rani', 1)], [num('rani', 2)], [num('rani', 3)]], num('teal', 5), { jodi: true })
    expect(applyAction(state, 'p2', { type: 'jodiPass', cardId: state.players[1].hand[0].id }).ok).toBe(false)
    expect(applyAction(state, 'p1', { type: 'jodiPass', cardId: give.id }).ok).toBe(true)
    expect(state.players[2].hand).toContain(give)
    expect(state.turn).toBe(0)
    expect(applyAction(state, 'p1', { type: 'jodiPass', cardId: state.players[0].hand[0].id }).ok).toBe(false)
  })

  it('deals the same daily shuffle for the same seed', () => {
    const a = createGame(seats(4), DEFAULT_RULES, 0, 1234)
    const b = createGame(seats(4), DEFAULT_RULES, 0, 1234)
    expect(a.players[0].hand.map((c) => c.id)).toEqual(b.players[0].hand.map((c) => c.id))
    const c = createGame(seats(4), DEFAULT_RULES, 0, 99)
    expect(c.players[0].hand.map((x) => x.id)).not.toEqual(a.players[0].hand.map((x) => x.id))
  })
})
