import type { Action, MoveResult } from '../engine/moves'
import type { HostUpdate } from './host'
import type { Reaction } from './reactions'

// What the table screen talks to · a local game, a room you host, or a room you joined all look the same
export interface TableLink {
  readonly label: string
  readonly canControl: boolean
  readonly online: boolean
  connect(playerId: string, listener: (update: HostUpdate) => void): () => void
  dispatch(playerId: string, action: Action): MoveResult
  nextRound(): void
  newMatch(): void
  toLobby?(): void
  setBotSpeed?(factor: number): void
  onNotice?(listener: (text: string, fatal: boolean) => void): () => void
  react?(playerId: string, reaction: Reaction): void
  onReaction?(listener: (from: string, reaction: Reaction) => void): () => void
}
