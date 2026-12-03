import { sanitizeAvatar } from '../ui/avatar'
import type { Action, MoveResult } from '../engine/moves'
import { jodiOn, sanitizeRules, type Rules } from '../engine/rules'
import type { Seat } from '../engine/state'
import { GameHost, type HostOptions, type HostUpdate } from '../game/host'
import type { TableLink } from '../game/link'
import { cleanName, MAX_SEATS, PROTOCOL, readClientMessage, type HostMessage, type LobbyState, type SeatInfo } from './protocol'
import type { Transport } from './transport'

interface RoomSeat {
  id: string
  name: string
  avatar: string
  isBot: boolean
  isHost: boolean
  clientId: string | null
  peer: string | null
  connected: boolean
  team: number
  dropTimer: ReturnType<typeof setTimeout> | null
  unsubscribe: (() => void) | null
}

export interface RoomHostOptions {
  code: string
  name: string
  avatar: string
  rules: Rules
  pickBot: (taken: string[]) => { name: string; avatar: string }
  hostOptions: () => HostOptions
  takeoverMs?: number
}

const HOST_ID = 'host'

// The device that created the room · keeps the lobby, runs the one real game and sends each player their view
export class RoomHost {
  readonly code: string
  private readonly transport: Transport
  private readonly options: RoomHostOptions
  private seats: RoomSeat[]
  private rules: Rules
  private game: GameHost | null = null
  private botCount = 0
  private playerCount = 0
  private lobbyListeners = new Set<(lobby: LobbyState) => void>()
  private closed = false
  private stopReactions: (() => void) | null = null

  constructor(transport: Transport, options: RoomHostOptions) {
    this.transport = transport
    this.options = options
    this.code = options.code
    this.rules = sanitizeRules(options.rules)
    this.seats = [this.seat(HOST_ID, options.name, options.avatar, false, true)]
    this.seats[0].connected = true
    this.fixTeams()

    transport.onMessage((data, from) => this.receive(data, from))
    transport.onLeave((peer) => this.peerLeft(peer))
  }

  get lobby(): LobbyState {
    return {
      code: this.code,
      phase: this.game ? 'playing' : 'lobby',
      rules: this.rules,
      seats: this.seats.map(
        (s): SeatInfo => ({ id: s.id, name: s.name, avatar: s.avatar, isBot: s.isBot, isHost: s.isHost, connected: s.connected, team: s.team }),
      ),
    }
  }

  get myId(): string {
    return HOST_ID
  }

  onLobby(listener: (lobby: LobbyState) => void): () => void {
    this.lobbyListeners.add(listener)
    listener(this.lobby)
    return () => this.lobbyListeners.delete(listener)
  }

  // ─── Lobby controls (host only) ───────────────────────────────

  addBot(): void {
    if (this.seats.length >= MAX_SEATS || this.game) return
    const bot = this.options.pickBot(this.seats.map((s) => s.avatar))
    this.seats.push(this.seat(`bot${++this.botCount}`, bot.name, bot.avatar, true, false))
    this.lobbyChanged()
  }

  removeSeat(id: string): void {
    if (this.game || id === HOST_ID) return
    const seat = this.seats.find((s) => s.id === id)
    if (!seat) return
    if (seat.peer) this.send({ t: 'reject', v: PROTOCOL, reason: 'kicked' }, seat.peer)
    this.seats = this.seats.filter((s) => s !== seat)
    this.lobbyChanged()
  }

  // The host changed their look or name in the lobby
  setLook(avatar: string, name?: string): void {
    const clean = sanitizeAvatar(avatar)
    if (this.game || !clean) return
    this.seats[0].avatar = clean
    if (name) this.seats[0].name = cleanName(name)
    this.lobbyChanged()
  }

  // Jodi · the host taps a player to move them to the next jodi, swapping with someone there if it's full
  moveTeam(id: string): void {
    if (this.game) return
    const seat = this.seats.find((s) => s.id === id)
    if (!seat) return
    const teams = this.teamCount()
    const target = (seat.team + 1) % teams
    const there = this.seats.filter((s) => s.team === target)
    if (there.length >= 2) there[there.length - 1].team = seat.team
    seat.team = target
    this.lobbyChanged()
  }

  private teamCount(): number {
    return Math.max(2, Math.ceil(this.seats.length / 2))
  }

  // Keeps every jodi at two players or fewer as people join and leave
  private fixTeams(): void {
    const teams = this.teamCount()
    const sizes = new Array(teams).fill(0)
    const loose: RoomSeat[] = []
    for (const seat of this.seats) {
      if (seat.team >= 0 && seat.team < teams && sizes[seat.team] < 2) sizes[seat.team]++
      else loose.push(seat)
    }
    for (const seat of loose) {
      const free = sizes.findIndex((n) => n < 2)
      seat.team = free
      sizes[free]++
    }
  }

  setRules(rules: Rules): void {
    if (this.game) return
    this.rules = sanitizeRules(rules)
    this.lobbyChanged()
  }

  start(): boolean {
    if (this.game || this.seats.length < 2) return false
    let seats: Seat[] = this.seats.map((s) => ({ id: s.id, name: s.name, avatar: s.avatar, isBot: s.isBot, team: s.team }))
    if (this.rules.jodi) {
      if (!jodiOn(this.rules, seats.length)) return false
      // Partners sit opposite · the first of each jodi round one half of the table, their partners round the other
      const teams = [...new Set(seats.map((s) => s.team!))].sort((a, b) => a - b)
      const firsts = teams.map((t) => seats.find((s) => s.team === t)!)
      const seconds = teams.map((t) => seats.filter((s) => s.team === t)[1])
      if (seconds.some((s) => !s)) return false
      seats = [...firsts, ...seconds]
    }
    this.game = new GameHost(seats, this.rules, { ...this.options.hostOptions(), label: `Room ${this.code}`, awayAfter: 2 })
    // Every reaction, from anyone or any bot, goes out to the whole table
    this.stopReactions = this.game.onReaction((from, reaction) => this.send({ t: 'react', from, reaction }))
    for (const seat of this.seats) if (!seat.isBot && !seat.isHost) this.attach(seat)
    this.lobbyChanged()
    return true
  }

  backToLobby(): void {
    if (!this.game) return
    this.stopReactions?.()
    this.stopReactions = null
    for (const seat of this.seats) {
      seat.unsubscribe?.()
      seat.unsubscribe = null
    }
    this.game.destroy()
    this.game = null
    // Seats a bot was covering for someone who never came back are freed up
    this.seats = this.seats.filter((s) => s.isHost || s.connected || s.clientId === null)
    this.lobbyChanged()
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    this.send({ t: 'closed' })
    this.game?.destroy()
    for (const seat of this.seats) if (seat.dropTimer) clearTimeout(seat.dropTimer)
    setTimeout(() => this.transport.close(), 300)
  }

  // The host's own view of the game, used by the table screen
  link(onBackToLobby: () => void): TableLink {
    return {
      label: `Room ${this.code}`,
      canControl: true,
      online: true,
      connect: (playerId, listener) => this.game!.connect(playerId, listener),
      dispatch: (playerId, action): MoveResult => this.game?.dispatch(playerId, action) ?? { ok: false, reason: 'No game' },
      nextRound: () => this.game?.nextRound(),
      newMatch: () => this.game?.newMatch(),
      toLobby: () => {
        this.backToLobby()
        onBackToLobby()
      },
      setBotSpeed: (factor) => this.game?.setBotSpeed(factor),
      react: (playerId, reaction) => void this.game?.react(playerId, reaction),
      onReaction: (listener) => this.game?.onReaction(listener) ?? (() => undefined),
    }
  }

  // ─── Messages from players ────────────────────────────────────

  private receive(data: unknown, from: string): void {
    if (this.closed) return
    const message = readClientMessage(data)
    if (!message) return

    if (message.t === 'hello') {
      if (message.v !== PROTOCOL) return this.send({ t: 'reject', v: PROTOCOL, reason: 'version' }, from)

      // Someone coming back after a refresh or a dropped connection gets their old seat
      const returning = this.seats.find((s) => s.clientId === message.clientId)
      if (returning) {
        // A hello from someone already seated is also how they change their name or look in the lobby
        if (!this.game) {
          returning.name = message.name
          returning.avatar = sanitizeAvatar(message.avatar) ?? returning.avatar
        }
        returning.peer = from
        returning.connected = true
        if (returning.dropTimer) clearTimeout(returning.dropTimer)
        returning.dropTimer = null
        this.send({ t: 'welcome', v: PROTOCOL, seatId: returning.id }, from)
        if (this.game) {
          this.game.setBot(returning.id, false)
          this.attach(returning)
        }
        this.lobbyChanged()
        return
      }

      if (this.game) return this.send({ t: 'reject', v: PROTOCOL, reason: 'started' }, from)
      if (this.seats.length >= MAX_SEATS) return this.send({ t: 'reject', v: PROTOCOL, reason: 'full' }, from)

      const seat = this.seat(`p${++this.playerCount}`, message.name, sanitizeAvatar(message.avatar) ?? this.options.pickBot(this.seats.map((s) => s.avatar)).avatar, false, false)
      seat.clientId = message.clientId
      seat.peer = from
      seat.connected = true
      this.seats.push(seat)
      this.send({ t: 'welcome', v: PROTOCOL, seatId: seat.id }, from)
      this.lobbyChanged()
      return
    }

    const seat = this.seats.find((s) => s.peer === from)
    if (!seat) return

    if (message.t === 'act' && this.game) {
      const result = this.game.dispatch(seat.id, message.action as Action)
      if (!result.ok) this.send({ t: 'notice', text: result.reason }, from)
    }

    if (message.t === 'react') this.game?.react(seat.id, message.reaction)

    if (message.t === 'bye') this.peerLeft(from, true)
  }

  private peerLeft(peer: string, forGood = false): void {
    const seat = this.seats.find((s) => s.peer === peer)
    if (!seat) return
    seat.peer = null
    seat.connected = false
    seat.unsubscribe?.()
    seat.unsubscribe = null

    if (!this.game) {
      this.seats = this.seats.filter((s) => s !== seat)
    } else {
      // A bot keeps their seat warm · straight away if they left on purpose, after a short wait if they dropped
      if (seat.dropTimer) clearTimeout(seat.dropTimer)
      seat.dropTimer = setTimeout(() => this.game?.setBot(seat.id, true), forGood ? 0 : (this.options.takeoverMs ?? 20000))
    }
    this.lobbyChanged()
  }

  private attach(seat: RoomSeat): void {
    seat.unsubscribe?.()
    seat.unsubscribe = this.game!.connect(seat.id, (update: HostUpdate) => {
      if (seat.peer) this.send({ t: 'game', update }, seat.peer)
    })
  }

  private lobbyChanged(): void {
    this.fixTeams()
    const lobby = this.lobby
    this.send({ t: 'lobby', lobby })
    for (const listener of this.lobbyListeners) listener(lobby)
  }

  private send(message: HostMessage, to?: string): void {
    this.transport.send(message, to)
  }

  private seat(id: string, name: string, avatar: string, isBot: boolean, isHost: boolean): RoomSeat {
    return { id, name, avatar, isBot, isHost, clientId: null, peer: null, connected: isBot, team: -1, dropTimer: null, unsubscribe: null }
  }
}
