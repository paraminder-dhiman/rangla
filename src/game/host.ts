import { BOT_STYLES, catchChance, chooseTurn, remembersToCall, thinkTime, type BotStyle } from '../bots/bot'
import { isReaction, REACTION_COOLDOWN, type Reaction } from './reactions'
import { applyAction, holiFallback, holiWaiting, teamOf, timeoutAction, type Action, type MoveResult } from '../engine/moves'
import { chance, pick } from '../engine/random'
import { turnSeconds, type Rules } from '../engine/rules'
import { createGame, type GameState, type Seat } from '../engine/state'
import { roundPoints, viewFor, type PlayerView } from '../engine/view'
import type { TableLink } from './link'

// In rooms with no turn timer, a turn still ends after this long so nobody can stall the table
const IDLE_SECONDS = 45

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

// Everything needed to pick a game back up later
export interface HostSnapshot {
  version: 1
  seats: Seat[]
  rules: Rules
  match: MatchInfo
  state: GameState
  savedAt: number
}

export interface HostOptions {
  botSpeed?: number
  label?: string
  onSave?: (snapshot: HostSnapshot | null) => void
  // How long the deal animation takes for a round · bots wait this long before their first move
  dealHold?: (players: number, handSize: number) => number
  // Whether bots send reactions now and then · read each time, so the setting applies straight away
  botReactions?: () => boolean
  // Rooms only · after two missed turns a bot plays for that player until they act again
  awayAfter?: number
  // The daily deal · the same shuffle for everyone on the same day
  seed?: number
}

type ReactionListener = (from: string, reaction: Reaction) => void

type Listener = (update: HostUpdate) => void

// The host owns the one true game · humans, bots and remote players all act through it
export class GameHost implements TableLink {
  readonly canControl = true
  readonly online = false
  readonly label: string
  private state: GameState
  private readonly seats: Seat[]
  private readonly rules: Rules
  private readonly listeners = new Map<string, Listener>()
  private readonly sentSeq = new Map<string, number>()
  private readonly onSave?: (snapshot: HostSnapshot | null) => void
  private readonly dealHold?: (players: number, handSize: number) => number
  private holdUntil = 0
  private readonly botReactions?: () => boolean
  private readonly reactionListeners = new Set<ReactionListener>()
  private readonly lastReaction = new Map<string, number>()
  private reactionTimers: ReturnType<typeof setTimeout>[] = []
  private reactedSeq = 0
  private lastBotReaction = 0
  private timers: ReturnType<typeof setTimeout>[] = []
  private deadline: number | null = null
  private roundScored = false
  botSpeed: number
  match: MatchInfo
  private readonly awayAfter: number

  constructor(seats: Seat[], rules: Rules, options: HostOptions = {}, snapshot?: HostSnapshot) {
    this.seats = seats
    this.rules = rules
    this.botSpeed = options.botSpeed ?? 1
    this.onSave = options.onSave
    this.dealHold = options.dealHold
    this.botReactions = options.botReactions
    this.label = options.label ?? 'Solo game'
    this.awayAfter = options.awayAfter ?? 0
    if (snapshot) {
      this.match = snapshot.match
      this.state = snapshot.state
      this.roundScored = snapshot.state.winner !== null
      this.reactedSeq = snapshot.state.seq
    } else {
      this.match = { round: 1, scores: Object.fromEntries(seats.map((s) => [s.id, 0])), lastRoundPoints: 0, matchWinner: null }
      this.state = createGame(seats, rules, 0, options.seed)
      this.hold()
    }
  }

  // Each bot draws a fresh style every round, so they never all play alike
  private styles = new WeakMap<object, Map<string, BotStyle>>()
  private styleOf(botId: string): BotStyle {
    let round = this.styles.get(this.state)
    if (!round) this.styles.set(this.state, (round = new Map()))
    if (!round.has(botId)) round.set(botId, pick(BOT_STYLES))
    return round.get(botId)!
  }

  private hold(): void {
    this.holdUntil = Date.now() + (this.dealHold?.(this.seats.length, this.rules.handSize) ?? 0)
  }

  setBotSpeed(factor: number): void {
    this.botSpeed = factor
  }

  // A remote player who drops out can be covered by a bot, and handed back when they return
  setBot(playerId: string, isBot: boolean): void {
    const player = this.state.players.find((p) => p.id === playerId)
    if (!player || player.isBot === isBot) return
    player.isBot = isBot
    const seat = this.seats.find((s) => s.id === playerId)
    if (seat) seat.isBot = isBot
    this.changed()
  }

  isBot(playerId: string): boolean {
    return this.state.players.find((p) => p.id === playerId)?.isBot ?? false
  }

  static restore(snapshot: HostSnapshot, options: HostOptions = {}): GameHost {
    return new GameHost(snapshot.seats, snapshot.rules, options, snapshot)
  }

  get finished(): boolean {
    return this.match.matchWinner !== null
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
    // Anything a player does themselves means they're back
    const player = this.state.players.find((p) => p.id === playerId)
    if (player && !player.isBot && !this.acting) {
      this.missed.delete(playerId)
      if (player.away) {
        player.away = false
        if (action.type === 'back') {
          this.changed()
          return { ok: true }
        }
      }
    }
    if (action.type === 'back') return { ok: true }
    const result = applyAction(this.state, playerId, action)
    if (result.ok) this.changed()
    return result
  }

  // Missed turns per player, for Away · and whether the host itself is acting for someone
  private missed = new Map<string, number>()
  private acting = false

  // Plays a move on a player's behalf without counting it as them being back
  private actFor(task: () => void): void {
    this.acting = true
    try {
      task()
    } finally {
      this.acting = false
    }
  }

  // A human let their turn run out · two in a row and a bot takes over until they act
  private missedTurn(playerId: string): void {
    const limit = this.awayAfter
    if (!limit) return
    const count = (this.missed.get(playerId) ?? 0) + 1
    this.missed.set(playerId, count)
    const player = this.state.players.find((p) => p.id === playerId)
    if (player && count >= limit) player.away = true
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

  // ─── Reactions ───────────────────────────────────────────────

  react(playerId: string, reaction: unknown): boolean {
    if (!isReaction(reaction) || !this.state.players.some((p) => p.id === playerId)) return false
    const now = Date.now()
    if (now - (this.lastReaction.get(playerId) ?? 0) < REACTION_COOLDOWN) return false
    this.lastReaction.set(playerId, now)
    for (const listener of this.reactionListeners) listener(playerId, reaction)
    return true
  }

  onReaction(listener: ReactionListener): () => void {
    this.reactionListeners.add(listener)
    return () => this.reactionListeners.delete(listener)
  }

  // Bots react to what just happened · rarely, and never more than one every few seconds
  private botReact(): void {
    const events = this.state.log.filter((e) => e.seq > this.reactedSeq)
    this.reactedSeq = this.state.seq
    if (!this.botReactions?.() || Date.now() - this.lastBotReaction < 3000) return

    const players = this.state.players
    const bot = (id: string) => players.find((p) => p.id === id && p.isBot)
    const randomBot = () => {
      const bots = players.filter((p) => p.isBot)
      return bots[Math.floor(Math.random() * bots.length)]
    }
    let pick: { from: string; reaction: Reaction } | null = null
    const maybe = (odds: number, from: string | undefined, reaction: Reaction) => {
      if (!pick && from && Math.random() < odds) pick = { from, reaction }
    }

    for (const event of events) {
      switch (event.type) {
        case 'win': {
          if (bot(event.playerId)) maybe(0.8, event.playerId, 'gg')
          else maybe(0.6, randomBot()?.id, Math.random() < 0.5 ? 'bravo' : 'gg')
          break
        }
        case 'draw':
          if (event.reason === 'penalty' && event.count >= 4) maybe(0.6, bot(event.playerId)?.id, 'cry')
          break
        case 'catch':
          maybe(0.7, bot(event.playerId)?.id, 'oops')
          maybe(0.4, bot(event.byId)?.id, 'laugh')
          break
        case 'challenge':
          if (!event.guilty) maybe(0.6, bot(event.challengerId)?.id, 'oops')
          break
        case 'skip':
          maybe(0.2, bot(event.playerId)?.id, 'wow')
          break
        case 'play': {
          const player = bot(event.playerId)
          if (player?.hand.length === 1) maybe(0.4, player.id, 'phew')
          else if (player && (event.card.kind === 'wild4' || event.card.kind === 'draw2')) maybe(0.2, player.id, 'fire')
          break
        }
      }
    }

    if (!pick) return
    const { from, reaction } = pick
    this.lastBotReaction = Date.now()
    this.reactionTimers.push(setTimeout(() => this.react(from, reaction), 500 + Math.random() * 800))
  }

  destroy(): void {
    for (const timer of this.reactionTimers) clearTimeout(timer)
    this.reactionListeners.clear()
    this.clearTimers()
    this.listeners.clear()
  }

  private startRound(): void {
    this.clearTimers()
    this.roundScored = false
    this.state = createGame(this.seats, this.rules, this.match.round - 1)
    this.reactedSeq = 0
    this.hold()
    for (const id of this.sentSeq.keys()) this.sentSeq.set(id, 0)
    this.changed()
  }

  private changed(): void {
    if (this.state.winner && !this.roundScored) this.scoreRound()
    this.botReact()
    this.schedule()
    for (const id of this.listeners.keys()) this.send(id, false)
    this.save()
  }

  private save(): void {
    if (!this.onSave) return
    if (this.match.matchWinner) return this.onSave(null)
    this.onSave({
      version: 1,
      seats: this.seats,
      rules: this.rules,
      match: this.match,
      state: { ...this.state, log: this.state.log.slice(-20) },
      savedAt: Date.now(),
    })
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
    // In Jodi both partners share the points, so either score shows the team's total
    const team = teamOf(this.state, winner)
    for (const player of this.state.players) {
      if (teamOf(this.state, player.id) === team) this.match.scores[player.id] = (this.match.scores[player.id] ?? 0) + points
    }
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

    const held = Math.max(0, this.holdUntil - Date.now())
    const seconds = turnSeconds(this.rules)

    if (state.holi) {
      // Bots pick their card to pass · anyone who hasn't picked when time runs out passes their worst card
      const waiting = holiWaiting(state)
      for (const id of waiting) {
        const player = state.players.find((p) => p.id === id)!
        if (player.isBot || player.away) this.later((600 + Math.random() * 900) * this.botSpeed, () => this.actFor(() => this.dispatch(id, { type: 'holiPass', cardId: holiFallback(player.hand) })))
      }
      if (waiting.some((id) => !this.isBot(id) && !state.players.find((p) => p.id === id)?.away)) {
        const ms = (seconds || 20) * 1000
        this.deadline = Date.now() + ms
        this.later(ms, () => {
          for (const id of holiWaiting(this.state)) {
            const player = this.state.players.find((p) => p.id === id)!
            if (!player.isBot) this.missedTurn(id)
            applyAction(this.state, id, { type: 'holiPass', cardId: holiFallback(player.hand) })
          }
          this.changed()
        })
      }
    } else {
      const current = state.players[state.turn]
      // In rooms, a turn with no timer still runs out after a while, so someone who wandered off can't stall the table
      const limit = seconds > 0 ? seconds : this.awayAfter ? IDLE_SECONDS : 0
      if (current.isBot || current.away) {
        this.later(held + thinkTime(this.rules.botLevel, this.botSpeed), () => this.actFor(() => this.botTurn(current.id)))
      } else if (limit > 0) {
        const ms = limit * 1000 + held
        if (seconds > 0) this.deadline = Date.now() + ms
        // On a fast table a bot makes the move for you · otherwise you draw or pass
        this.later(ms, () =>
          this.actFor(() => {
            this.missedTurn(current.id)
            if (this.rules.fastTable || current.away) this.botTurn(current.id)
            else this.dispatch(current.id, timeoutAction(this.state))
          }),
        )
      }
    }

    if (state.catchable) {
      const caught = state.catchable
      for (const bot of state.players) {
        if (!bot.isBot || bot.id === caught || !chance(catchChance(this.rules.botLevel))) continue
        this.later((900 + Math.random() * 1400) * this.botSpeed, () => this.dispatch(bot.id, { type: 'catch' }))
      }
    }
  }

  private botTurn(botId: string): void {
    const state = this.state
    const bot = state.players[state.turn]
    if (state.winner || state.holi || bot.id !== botId) return

    const view = viewFor(state, botId, state.seq)
    const action = chooseTurn(view, this.rules.botLevel, this.styleOf(botId))

    if (action.type === 'play' && bot.hand.length === 2 && remembersToCall(this.rules.botLevel)) {
      applyAction(state, botId, { type: 'callLast' })
    }

    const result = applyAction(state, botId, action)
    if (!result.ok) {
      console.warn('Bot move rejected:', result.reason, action)
      applyAction(state, botId, timeoutAction(state))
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
