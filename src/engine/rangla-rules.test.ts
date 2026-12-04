import { describe, expect, it } from 'vitest'
import { GameHost } from '../game/host'
import { buildDeck, type Card } from './cards'
import { applyAction, worstCard } from './moves'
import { DEFAULT_RULES, sanitizeRules, type Rules } from './rules'
import { createGame, totalCards, type GameState } from './state'
import { roundPoints, viewFor } from './view'

const seats = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, name: `Player ${i + 1}` }))
let nextId = 5000
const card = (kind: Card['kind'], colour: Card['colour'] = null, value: number | null = null): Card => ({ id: nextId++, kind, colour, value })

function setup(hands: Card[][], top: Card, rules: Partial<Rules> = {}): GameState {
  const state = createGame(seats(hands.length), { ...DEFAULT_RULES, ...rules })
  state.players.forEach((p, i) => (p.hand = hands[i]))
  state.discardPile = [top]
  state.currentColour = top.colour ?? 'teal'
  state.drawPile = Array.from({ length: 60 }, () => card('number', 'indigo', 9))
  state.turn = 0
  return state
}

describe('Holi', () => {
  it('adds four Holi cards to each deck', () => {
    expect(buildDeck(1, true)).toHaveLength(112)
    expect(buildDeck(2, true).filter((c) => c.kind === 'holi')).toHaveLength(8)
    expect(totalCards(createGame(seats(4), { ...DEFAULT_RULES, holi: true }))).toBe(112)
  })

  it('waits for every pick, then passes each card to the next player', () => {
    const holi = card('holi')
    const a = card('number', 'teal', 1), b = card('number', 'rani', 2), c = card('number', 'marigold', 3)
    const keep = card('number', 'teal', 7)
    const state = setup([[holi, a, keep], [b, card('skip', 'rani')], [c, card('number', 'teal', 4)]], card('number', 'teal', 5), { holi: true })

    expect(applyAction(state, 'p1', { type: 'play', cardId: holi.id, colour: 'rani' }).ok).toBe(true)
    expect(state.holi).toBeTruthy()
    expect(state.currentColour).toBe('rani')
    expect(applyAction(state, 'p2', { type: 'draw' }).ok).toBe(false)

    applyAction(state, 'p1', { type: 'holiPass', cardId: a.id })
    applyAction(state, 'p2', { type: 'holiPass', cardId: b.id })
    expect(viewFor(state, 'p3').holi?.waiting).toEqual(['p3'])
    applyAction(state, 'p3', { type: 'holiPass', cardId: c.id })

    expect(state.holi).toBeNull()
    expect(state.players[1].hand).toContain(a)
    expect(state.players[2].hand).toContain(b)
    expect(state.players[0].hand).toContain(c)
    expect(state.players[0].hand).toHaveLength(2)
    expect(state.turn).toBe(1)
  })

  it('only shows you the cards you gave and got', () => {
    const holi = card('holi')
    const state = setup([[holi, card('number', 'teal', 1)], [card('number', 'rani', 2)], [card('number', 'rani', 3)]], card('number', 'teal', 5), { holi: true })
    applyAction(state, 'p1', { type: 'play', cardId: holi.id, colour: 'teal' })
    for (const p of state.players) applyAction(state, p.id, { type: 'holiPass', cardId: p.hand[0].id })
    const pass = viewFor(state, 'p1').events.find((e) => e.type === 'holiPass')
    if (pass?.type !== 'holiPass') throw new Error('no pass')
    const hidden = pass.moves.find((m) => m.from === 'p2')!
    expect(hidden.card.id).toBe(-1)
    expect(pass.moves.find((m) => m.to === 'p1')!.card.id).toBeGreaterThan(0)
  })

  it('bots pass a card they need least, never a wild', () => {
    const hand = [card('wild'), card('number', 'teal', 2), card('number', 'teal', 3), card('number', 'rani', 8)]
    expect(worstCard(hand).colour).toBe('rani')
  })
})

describe('Daya', () => {
  it('knocks out a player at the limit and returns their cards to the deck', () => {
    const big = Array.from({ length: 19 }, () => card('number', 'rani', 1))
    const state = setup([big, [card('number', 'teal', 2), card('number', 'teal', 3)], [card('number', 'rani', 4), card('number', 'rani', 6)]], card('number', 'indigo', 5), { daya: 20 })
    const before = totalCards(state)
    expect(applyAction(state, 'p1', { type: 'draw' }).ok).toBe(true)
    expect(state.players[0].out).toBe(true)
    expect(state.players[0].hand).toHaveLength(0)
    expect(totalCards(state)).toBe(before)
    expect(state.log.some((e) => e.type === 'out')).toBe(true)
    expect(state.turn).toBe(1)
  })

  it('steps over knocked out players and ends when one is left', () => {
    const state = setup([[card('number', 'teal', 2), card('number', 'teal', 3)], [card('number', 'teal', 4), card('number', 'rani', 1)], Array.from({ length: 24 }, () => card('number', 'rani', 1))], card('number', 'teal', 5), { daya: 25 })
    state.players[1].out = true
    state.players[1].hand = []
    applyAction(state, 'p1', { type: 'play', cardId: state.players[0].hand[0].id })
    expect(state.turn).toBe(2)
    applyAction(state, 'p3', { type: 'draw' })
    expect(state.winner).toBe('p1')
  })
})

describe('Jodi', () => {
  it('splits 4, 6 or 8 players into partners who sit opposite', () => {
    const state = createGame(seats(6), { ...DEFAULT_RULES, jodi: true })
    expect(state.players.map((p) => p.team)).toEqual([0, 1, 2, 0, 1, 2])
    const odd = createGame(seats(5), { ...DEFAULT_RULES, jodi: true })
    expect(new Set(odd.players.map((p) => p.team)).size).toBe(5)
  })

  it('scores only the other jodi’s cards, and both partners share the points', () => {
    const last = card('number', 'teal', 3)
    const state = setup([[last], [card('number', 'rani', 9)], [card('number', 'rani', 7)], [card('skip', 'rani')]], card('number', 'teal', 5), { jodi: true, mode: 'points' })
    applyAction(state, 'p1', { type: 'play', cardId: last.id })
    expect(state.winner).toBe('p1')
    // p3 is p1's partner · only p2 and p4 count
    expect(roundPoints(state)).toBe(29)
  })

  it("won't let you catch your own partner", () => {
    const state = setup([[card('number', 'teal', 3), card('number', 'teal', 4)], [card('number', 'rani', 9)], [card('number', 'rani', 7)], [card('skip', 'rani')]], card('number', 'teal', 5), { jodi: true })
    applyAction(state, 'p1', { type: 'play', cardId: state.players[0].hand[0].id })
    expect(state.catchable).toBe('p1')
    expect(applyAction(state, 'p3', { type: 'catch' }).ok).toBe(false)
    expect(applyAction(state, 'p2', { type: 'catch' }).ok).toBe(true)
  })

  it('runs a whole bot game with every Rangla rule on', async () => {
    const rules = { ...DEFAULT_RULES, holi: true, daya: 25 as const, jodi: true, fastTable: true, botLevel: 'hard' as const }
    const host = new GameHost(seats(4).map((s) => ({ ...s, isBot: true })), rules, { botSpeed: 0 })
    let done = false
    host.connect('p1', (u) => (done = !!u.view.winner))
    for (let i = 0; i < 400 && !done; i++) await new Promise((r) => setTimeout(r, 5))
    expect(done).toBe(true)
    const scores = host.match.scores
    const winner = (host as unknown as { state: GameState }).state.winner!
    const partner = winner === 'p1' ? 'p3' : winner === 'p3' ? 'p1' : winner === 'p2' ? 'p4' : 'p2'
    expect(scores[winner]).toBe(scores[partner])
    host.destroy()
  })
})

describe('rules', () => {
  it('cleans the new rules', () => {
    const r = sanitizeRules({ holi: true, daya: '30', fastTable: 'yes', jodi: true })
    expect(r).toMatchObject({ holi: true, daya: 30, fastTable: false, jodi: true })
    expect(sanitizeRules({ daya: 12 }).daya).toBe(0)
  })
})

describe('Daya with draw until playable', () => {
  it('stops drawing at the limit, then knocks the player out', () => {
    const big = Array.from({ length: 26 }, () => card('number', 'rani', 1))
    const state = setup([big, [card('number', 'teal', 2), card('number', 'teal', 3)], [card('number', 'rani', 4), card('number', 'rani', 6)]], card('number', 'indigo', 5), { daya: 30, drawUntilPlayable: true })
    // Nothing in the pile can be played on the indigo 5 · the old code drew far past 30
    state.drawPile = Array.from({ length: 40 }, () => card('number', 'teal', 8))
    applyAction(state, 'p1', { type: 'draw' })
    const draws = state.log.filter((e) => e.type === 'draw' && e.playerId === 'p1')
    expect(draws.reduce((n, e) => n + (e.type === 'draw' ? e.count : 0), 0)).toBe(4)
    const out = state.log.find((e) => e.type === 'out')
    expect(out?.type === 'out' && out.count).toBe(30)
    expect(state.players[0].out).toBe(true)
  })
})
