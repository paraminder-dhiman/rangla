import { catchChance, chooseTurn, remembersToCall, thinkTime } from '../bots/bot'
import { applyAction, timeoutAction, type Action, type MoveResult } from '../engine/moves'
import { chance } from '../engine/random'
import type { Rules } from '../engine/rules'
import { createGame, type GameState, type Seat } from '../engine/state'
import { roundPoints, viewFor, type PlayerView } from '../engine/view'

export interface MatchInfo {
  round: number
  scores: Record<string, number>
  lastRoundPoints: number
  matchWinner: string | null
}

export interface HostUpdate {
  view: PlayerView
  match: MatchInfo
  deadline: number | null
  fresh: boolean
}

type Listener = (update: HostUpdate) => void

// The host owns the one true game · humans, bots and (later) remote peers all act through it
export class GameHost {
  private state: GameState
  private readonly seats: Seat[]
  private readonly rules: Rules
  private readonly listeners = new Map<string, Listener>()
  private readonly sentSeq = new Map<string, number>()
  private timers: ReturnType<typeof setTimeout>[] = []
  private deadline: number | null = null
  private roundScored = false
  match: MatchInfo

  constructor(seats: Seat[], rules: Rules) {
    this.seats = seats
    this.rules = rules
    this.match = { round: 1, scores: Object.fromEntries(seats.map((s) => [s.id, 0])), lastRoundPoints: 0, matchWinner: null }
    this.state = createGame(seats, rules, 0)
  }

  connect(playerId: string, listener: Listener): () => void {
    this.listeners.set(playerId, listener)
    this.sentSeq.set(playerId, 0)
    this.send(playerId, true)
    if (this.listeners.size === 1) this.schedule()
    return () => {
      this.listeners.delete(playerId)
      this.sentSeq.delete(playerId)
    }
  }

  dispatch(playerId: string, action: Action): MoveResult {
    const result = applyAction(this.state, playerId, action)
    if (result.ok) this.changed()
    return result
  }

  nextRound(): void {
    if (!this.state.winner || this.match.matchWinner) return
    this.match.round++
    this.startRound()
  }

  newMatch(): void {
    this.match = {
      round: 1,
      scores: Object.fromEntries(this.seats.map((s) => [s.id, 0])),
      lastRoundPoints: 0,
      matchWinner: null,
    }
    this.startRound()
  }

  destroy(): void {
    this.clearTimers()
    this.listeners.clear()
  }

  private startRound(): void {
    this.clearTimers()
    this.roundScored = false
    this.state = createGame(this.seats, this.rules, this.match.round - 1)
    for (const id of this.sentSeq.keys()) this.sentSeq.set(id, 0)
    this.changed()
  }

  private changed(): void {
    if (this.state.winner && !this.roundScored) this.scoreRound()
    this.schedule()
    for (const id of this.listeners.keys()) this.send(id, false)
  }

  private send(playerId: string, fresh: boolean): void {
    const listener = this.listeners.get(playerId)
    if (!listener) return
    const since = fresh ? this.state.seq : (this.sentSeq.get(playerId) ?? 0)
    const view = viewFor(this.state, playerId, since)
    this.sentSeq.set(playerId, this.state.seq)
    listener({ view, match: { ...this.match, scores: { ...this.match.scores } }, deadline: this.deadline, fresh })
  }

  private scoreRound(): void {
    this.roundScored = true
    const winner = this.state.winner!
    const points = roundPoints(this.state)
    this.match.lastRoundPoints = points
    this.match.scores[winner] += points
    if (this.rules.mode === 'round' || this.match.scores[winner] >= this.rules.targetScore) {
      this.match.matchWinner = winner
    }
  }

  // After every change · line up the next bot move, bot catches and the turn timer
  private schedule(): void {
    this.clearTimers()
    this.deadline = null
    const state = this.state
    if (state.winner) return

    const current = state.players[state.turn]
    if (current.isBot) {
      this.later(thinkTime(this.rules.botLevel), () => this.botTurn(current.id))
    } else if (this.rules.turnTimer > 0) {
      const ms = this.rules.turnTimer * 1000
      this.deadline = Date.now() + ms
      this.later(ms, () => this.dispatch(current.id, timeoutAction(this.state)))
    }

    if (state.catchable) {
      const caught = state.catchable
      for (const bot of state.players) {
        if (!bot.isBot || bot.id === caught || !chance(catchChance(this.rules.botLevel))) continue
        this.later(700 + Math.random() * 1200, () => this.dispatch(bot.id, { type: 'catch' }))
      }
    }
  }

  private botTurn(botId: string): void {
    const state = this.state
    const bot = state.players[state.turn]
    if (state.winner || bot.id !== botId) return

    const view = viewFor(state, botId, state.seq)
    const action = chooseTurn(view, this.rules.botLevel)

    if (action.type === 'play' && bot.hand.length === 2 && remembersToCall(this.rules.botLevel)) {
      applyAction(state, botId, { type: 'callLast' })
    }

    let result = applyAction(state, botId, action)
    if (!result.ok) {
      console.warn('Bot move rejected:', result.reason, action)
      result = applyAction(state, botId, timeoutAction(state))
    }
    this.changed()
  }

  private later(ms: number, task: () => void): void {
    this.timers.push(setTimeout(task, ms))
  }

  private clearTimers(): void {
    for (const timer of this.timers) clearTimeout(timer)
    this.timers = []
  }
}
