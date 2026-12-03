import type { Reaction } from '../game/reactions'
import type { Action, MoveResult } from '../engine/moves'
import type { HostUpdate } from '../game/host'
import type { TableLink } from '../game/link'
import { PROTOCOL, readHostMessage, type ClientMessage, type LobbyState, type RejectReason } from './protocol'
import type { Transport } from './transport'

export type ClientStatus =
  | { kind: 'searching' }
  | { kind: 'joined' }
  | { kind: 'rejected'; reason: RejectReason | 'update' }
  | { kind: 'closed' }
  | { kind: 'lost' }
  | { kind: 'timeout' }

export interface ClientIdentity {
  clientId: string
  name: string
  avatar: string
}

// A device that joined someone else's room · it sends moves to the host and shows whatever the host sends back
export class RoomClient {
  readonly code: string
  private readonly transport: Transport
  private me: ClientIdentity
  private host: string | null = null
  private seatId: string | null = null
  private lastLobby: LobbyState | null = null
  private lastUpdate: HostUpdate | null = null
  private status: ClientStatus = { kind: 'searching' }
  private statusListeners = new Set<(status: ClientStatus) => void>()
  private lobbyListeners = new Set<(lobby: LobbyState) => void>()
  private gameListener: ((update: HostUpdate) => void) | null = null
  private noticeListeners = new Set<(text: string, fatal: boolean) => void>()
  private gameStartListeners = new Set<() => void>()
  private reactionListeners = new Set<(from: string, reaction: Reaction) => void>()
  private searchTimer: ReturnType<typeof setTimeout>
  private helloTimer: ReturnType<typeof setInterval>

  constructor(transport: Transport, code: string, me: ClientIdentity, searchMs = 25000) {
    this.transport = transport
    this.code = code
    this.me = me

    transport.onMessage((data, from) => this.receive(data, from))
    transport.onJoin((peer) => this.hello(peer))
    transport.onLeave((peer) => {
      if (peer === this.host) this.setStatus({ kind: 'lost' })
    })

    // Say hello now and again until the host answers · covers peers that connect before we were listening
    this.hello()
    this.helloTimer = setInterval(() => {
      if (!this.host) this.hello()
    }, 3000)
    this.searchTimer = setTimeout(() => {
      if (!this.host) this.setStatus({ kind: 'timeout' })
    }, searchMs)
  }

  get myId(): string | null {
    return this.seatId
  }

  get lobby(): LobbyState | null {
    return this.lastLobby
  }

  onStatus(listener: (status: ClientStatus) => void): () => void {
    this.statusListeners.add(listener)
    listener(this.status)
    return () => this.statusListeners.delete(listener)
  }

  onLobby(listener: (lobby: LobbyState) => void): () => void {
    this.lobbyListeners.add(listener)
    if (this.lastLobby) listener(this.lastLobby)
    return () => this.lobbyListeners.delete(listener)
  }

  onGameStart(listener: () => void): () => void {
    this.gameStartListeners.add(listener)
    return () => this.gameStartListeners.delete(listener)
  }

  // Changing your look in the lobby · the host treats a repeat hello as an update
  updateLook(avatar: string, name?: string): void {
    this.me.avatar = avatar
    if (name) this.me.name = name
    if (this.host) this.hello(this.host)
  }

  leave(): void {
    clearTimeout(this.searchTimer)
    clearInterval(this.helloTimer)
    if (this.host) this.send({ t: 'bye' })
    setTimeout(() => this.transport.close(), 200)
  }

  // The joined player's view of the game, used by the table screen
  link(): TableLink {
    return {
      label: `Room ${this.code}`,
      canControl: false,
      online: true,
      connect: (_playerId, listener) => {
        this.gameListener = listener
        if (this.lastUpdate) listener({ ...this.lastUpdate, fresh: true })
        return () => {
          if (this.gameListener === listener) this.gameListener = null
        }
      },
      dispatch: (_playerId, action: Action): MoveResult => {
        if (!this.host) return { ok: false, reason: 'Not connected to the host' }
        this.send({ t: 'act', action })
        return { ok: true }
      },
      nextRound: () => undefined,
      newMatch: () => undefined,
      onNotice: (listener) => {
        this.noticeListeners.add(listener)
        return () => this.noticeListeners.delete(listener)
      },
      react: (_playerId, reaction) => this.send({ t: 'react', reaction }),
      onReaction: (listener) => {
        this.reactionListeners.add(listener)
        return () => this.reactionListeners.delete(listener)
      },
    }
  }

  private hello(to?: string): void {
    this.transport.send({ t: 'hello', v: PROTOCOL, clientId: this.me.clientId, name: this.me.name, avatar: this.me.avatar } satisfies ClientMessage, to)
  }

  private receive(data: unknown, from: string): void {
    const message = readHostMessage(data)
    if (!message) return
    // Once we have a host, only listen to them
    if (this.host && from !== this.host) return

    switch (message.t) {
      case 'welcome':
        if (message.v !== PROTOCOL) return this.setStatus({ kind: 'rejected', reason: 'update' })
        this.host = from
        this.seatId = message.seatId
        clearTimeout(this.searchTimer)
        this.setStatus({ kind: 'joined' })
        break
      case 'reject':
        if (this.host && from !== this.host) return
        clearTimeout(this.searchTimer)
        this.setStatus({ kind: 'rejected', reason: message.reason === 'version' && message.v > PROTOCOL ? 'update' : message.reason })
        break
      case 'lobby': {
        if (!this.host) return
        const wasPlaying = this.lastLobby?.phase === 'playing'
        this.lastLobby = message.lobby
        if (message.lobby.phase === 'lobby') this.lastUpdate = null
        for (const listener of this.lobbyListeners) listener(message.lobby)
        if (!wasPlaying && message.lobby.phase === 'playing' && !this.gameListener) {
          for (const listener of this.gameStartListeners) listener()
        }
        break
      }
      case 'game':
        if (!this.host) return
        this.lastUpdate = message.update
        if (this.lastLobby?.phase !== 'playing' && this.gameStartListeners.size && !this.gameListener) {
          for (const listener of this.gameStartListeners) listener()
        }
        this.gameListener?.(message.update)
        break
      case 'notice':
        for (const listener of this.noticeListeners) listener(message.text, false)
        break
      case 'react':
        for (const listener of this.reactionListeners) listener(message.from, message.reaction)
        break
      case 'closed':
        this.setStatus({ kind: 'closed' })
        break
    }
  }

  private send(message: ClientMessage): void {
    if (this.host) this.transport.send(message, this.host)
  }

  private setStatus(status: ClientStatus): void {
    this.status = status
    if (status.kind !== 'searching' && status.kind !== 'joined') clearInterval(this.helloTimer)
    for (const listener of this.statusListeners) listener(status)
  }
}
