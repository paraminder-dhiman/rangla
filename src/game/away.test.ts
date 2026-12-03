import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_RULES } from '../engine/rules'
import { viewFor } from '../engine/view'
import { GameHost } from './host'

const seats = [
  { id: 'me', name: 'Inder' },
  { id: 'b1', name: 'Bot', isBot: true },
]

describe('Away', () => {
  afterEach(() => vi.useRealTimers())

  it('hands a player to a bot after two missed turns, and gives it back when they act', () => {
    vi.useFakeTimers()
    const host = new GameHost(seats, { ...DEFAULT_RULES, turnTimer: 15 }, { botSpeed: 0.01, awayAfter: 2 })
    const state = (host as unknown as { state: import('../engine/state').GameState }).state
    state.turn = 0
    host.dispatch('b1', { type: 'pass' }) // nudge a reschedule without changing the turn
    const me = () => state.players[0]

    // Two turns run out
    for (let i = 0; i < 2 && !state.winner; i++) {
      state.turn = 0
      state.drawnCardId = null
      ;(host as unknown as { schedule(): void }).schedule()
      vi.advanceTimersByTime(16_000)
    }
    expect(me().away).toBe(true)
    expect(viewFor(state, 'me', 0).players[0].away).toBe(true)

    // Coming back
    expect(host.dispatch('me', { type: 'back' }).ok).toBe(true)
    expect(me().away).toBe(false)
    host.destroy()
  })

  it('never marks anyone away in solo games', () => {
    vi.useFakeTimers()
    const host = new GameHost(seats, { ...DEFAULT_RULES, turnTimer: 15 }, { botSpeed: 0.01 })
    const state = (host as unknown as { state: import('../engine/state').GameState }).state
    for (let i = 0; i < 3 && !state.winner; i++) {
      state.turn = 0
      state.drawnCardId = null
      ;(host as unknown as { schedule(): void }).schedule()
      vi.advanceTimersByTime(16_000)
    }
    expect(state.players[0].away).toBeFalsy()
    host.destroy()
  })
})
