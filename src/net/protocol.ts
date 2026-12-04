import { isReaction, type Reaction } from '../game/reactions'
import { COLOURS, type Colour } from '../engine/cards'
import type { Action } from '../engine/moves'
import { randomInt } from '../engine/random'
import type { Rules } from '../engine/rules'
import type { HostUpdate } from '../game/host'

// Bump this whenever messages change shape · older apps then see "please update" instead of breaking mid-game
// 2 · Holi cards, Daya, fast table and Jodi (0.5) · 3 · Rangoli runs and pairs (0.6)
export const PROTOCOL = 3

export const APP_ID = 'io.github.paraminder-dhiman.rangla'
export const MAX_SEATS = 10

// No 0/O or 1/I/L, so codes are easy to read out loud
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export function newRoomCode(): string {
  return Array.from({ length: 6 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('')
}

export function cleanRoomCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return code.length === 6 && [...code].every((c) => CODE_LETTERS.includes(c)) ? code : null
}

export interface SeatInfo {
  id: string
  name: string
  avatar: string
  isBot: boolean
  isHost: boolean
  connected: boolean
  team: number
}

export interface LobbyState {
  code: string
  phase: 'lobby' | 'playing'
  seats: SeatInfo[]
  rules: Rules
}

export type RejectReason = 'full' | 'started' | 'version' | 'kicked'

export type ClientMessage =
  | { t: 'hello'; v: number; clientId: string; name: string; avatar: string }
  | { t: 'act'; action: Action }
  | { t: 'bye' }
  | { t: 'react'; reaction: Reaction }

export type HostMessage =
  | { t: 'welcome'; v: number; seatId: string }
  | { t: 'reject'; v: number; reason: RejectReason }
  | { t: 'lobby'; lobby: LobbyState }
  | { t: 'game'; update: HostUpdate }
  | { t: 'notice'; text: string }
  | { t: 'closed' }
  | { t: 'react'; from: string; reaction: Reaction }

// Everything that arrives from another device is checked before it's used
export function readClientMessage(data: unknown): ClientMessage | null {
  if (typeof data !== 'object' || data === null) return null
  const m = data as Record<string, unknown>
  if (m.t === 'hello' && typeof m.v === 'number' && typeof m.clientId === 'string' && m.clientId.length <= 64) {
    return {
      t: 'hello',
      v: m.v,
      clientId: m.clientId,
      name: typeof m.name === 'string' ? cleanName(m.name) : 'Player',
      avatar: typeof m.avatar === 'string' ? m.avatar.slice(0, 48) : '',
    }
  }
  if (m.t === 'act' && typeof m.action === 'object' && m.action !== null) {
    const a = m.action as Record<string, unknown>
    switch (a.type) {
      case 'play':
        if (typeof a.cardId !== 'number') return null
        return {
          t: 'act',
          action: {
            type: 'play',
            cardId: a.cardId,
            colour: COLOURS.includes(a.colour as Colour) ? (a.colour as Colour) : undefined,
            target: typeof a.target === 'string' ? a.target.slice(0, 32) : undefined,
          },
        }
      case 'holiPass':
        return typeof a.cardId === 'number' ? { t: 'act', action: { type: 'holiPass', cardId: a.cardId } } : null
      case 'jodiPass':
        return typeof a.cardId === 'number' ? { t: 'act', action: { type: 'jodiPass', cardId: a.cardId } } : null
      case 'playMany': {
        const ids = a.cardIds
        if (!Array.isArray(ids) || ids.length < 2 || ids.length > 15 || !ids.every((id) => typeof id === 'number')) return null
        const action: Action = { type: 'playMany', cardIds: ids as number[] }
        if (typeof a.target === 'string') action.target = a.target
        return { t: 'act', action }
      }
      case 'back':
      case 'draw':
      case 'pass':
      case 'callLast':
      case 'catch':
      case 'challenge':
        return { t: 'act', action: { type: a.type } }
    }
    return null
  }
  if (m.t === 'bye') return { t: 'bye' }
  if (m.t === 'react' && isReaction(m.reaction)) return { t: 'react', reaction: m.reaction }
  return null
}

export function readHostMessage(data: unknown): HostMessage | null {
  if (typeof data !== 'object' || data === null) return null
  const m = data as { t?: unknown; from?: unknown; reaction?: unknown }
  // Reactions are new in 0.3.2 · older apps simply ignore them, so rooms still mix versions
  if (m.t === 'react') return typeof m.from === 'string' && isReaction(m.reaction) ? { t: 'react', from: m.from, reaction: m.reaction } : null
  return ['welcome', 'reject', 'lobby', 'game', 'notice', 'closed'].includes(m.t as string) ? (data as HostMessage) : null
}

export function cleanName(name: string): string {
  return name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 16) || 'Player'
}
