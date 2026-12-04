import { DEFAULT_RULES, sanitizeRules, type Rules } from '../engine/rules'
import { randomAvatar, sanitizeAvatar } from './avatar'

export type Theme = 'system' | 'light' | 'dark'
export type BotSpeed = 'relaxed' | 'normal' | 'fast'
export type HandSort = 'colour' | 'number'
export type CardSize = 'normal' | 'large' | 'xl'
export type TextSize = 'normal' | 'large'

export interface Settings {
  theme: Theme
  sound: boolean
  music: boolean
  soundVolume: number
  musicVolume: number
  animations: boolean
  botSpeed: BotSpeed
  handSort: HandSort
  turnAlert: boolean
  tapTwice: boolean
  showReactions: boolean
  botReactions: boolean
  cardSize: CardSize
  textSize: TextSize
  leftHanded: boolean
  autoCall: boolean
  festivals: boolean
  tutorialDone: boolean
}

export interface Prefs {
  name: string
  avatar: string
  botCount: number
  rules: Rules
  settings: Settings
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  sound: true,
  music: true,
  soundVolume: 0.7,
  musicVolume: 0.35,
  animations: true,
  botSpeed: 'normal',
  handSort: 'colour',
  turnAlert: true,
  tapTwice: true,
  showReactions: true,
  botReactions: true,
  cardSize: 'normal',
  textSize: 'normal',
  leftHanded: false,
  autoCall: false,
  festivals: true,
  tutorialDone: false,
}

const KEY = 'rangla.prefs.v1'
const SAVE_KEY = 'rangla.save.v1'

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage unavailable · the game still works, it just won't remember things
  }
}

function sanitizeSettings(input: unknown): Settings {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Partial<Record<keyof Settings, unknown>>
  const oneOf = <T>(value: unknown, options: readonly T[], fallback: T): T =>
    options.includes(value as T) ? (value as T) : fallback
  const bool = (key: keyof Settings) => (typeof raw[key] === 'boolean' ? (raw[key] as boolean) : (DEFAULT_SETTINGS[key] as boolean))
  const level = (key: 'soundVolume' | 'musicVolume') => {
    const value = Number(raw[key])
    return Number.isFinite(value) && value >= 0 && value <= 1 ? value : DEFAULT_SETTINGS[key]
  }

  return {
    theme: oneOf(raw.theme, ['system', 'light', 'dark'] as const, DEFAULT_SETTINGS.theme),
    sound: bool('sound'),
    music: bool('music'),
    soundVolume: level('soundVolume'),
    musicVolume: level('musicVolume'),
    animations: bool('animations'),
    botSpeed: oneOf(raw.botSpeed, ['relaxed', 'normal', 'fast'] as const, DEFAULT_SETTINGS.botSpeed),
    handSort: oneOf(raw.handSort, ['colour', 'number'] as const, DEFAULT_SETTINGS.handSort),
    turnAlert: bool('turnAlert'),
    tapTwice: bool('tapTwice'),
    showReactions: bool('showReactions'),
    botReactions: bool('botReactions'),
    cardSize: oneOf(raw.cardSize, ['normal', 'large', 'xl'] as const, DEFAULT_SETTINGS.cardSize),
    textSize: oneOf(raw.textSize, ['normal', 'large'] as const, DEFAULT_SETTINGS.textSize),
    leftHanded: bool('leftHanded'),
    autoCall: bool('autoCall'),
    festivals: bool('festivals'),
    tutorialDone: bool('tutorialDone'),
  }
}

function loadPrefs(): Prefs {
  const raw = read<Partial<Prefs>>(KEY) ?? {}
  const botCount = Number(raw.botCount)
  return {
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 16) : 'You',
    avatar: sanitizeAvatar(raw.avatar) ?? randomAvatar(),
    botCount: Number.isInteger(botCount) && botCount >= 1 && botCount <= 9 ? botCount : 3,
    rules: raw.rules ? sanitizeRules(raw.rules) : { ...DEFAULT_RULES },
    settings: sanitizeSettings(raw.settings),
  }
}

// One shared copy of the player's preferences · screens read it and call savePrefs after changing it
export const prefs: Prefs = loadPrefs()

const listeners = new Set<() => void>()

export function savePrefs(): void {
  write(KEY, prefs)
  for (const listener of listeners) listener()
}

export function onPrefsChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Unfinished solo games are saved here so they can be continued from the home screen
export function loadSavedGame<T>(): T | null {
  return read<T>(SAVE_KEY)
}

export function saveGame(data: unknown): void {
  write(SAVE_KEY, data)
}

export function clearSavedGame(): void {
  write(SAVE_KEY, null)
}
