export type Stacking = 'off' | 'same' | 'mixed'
export type Mode = 'round' | 'points'
export type BotLevel = 'easy' | 'medium' | 'hard'
export type TurnTimer = 0 | 15 | 30

export interface Rules {
  handSize: number
  lastCardPenalty: boolean
  stacking: Stacking
  drawUntilPlayable: boolean
  playAfterDraw: boolean
  sevenZero: boolean
  jumpIn: boolean
  wild4Challenge: boolean
  mode: Mode
  targetScore: number
  turnTimer: TurnTimer
  botLevel: BotLevel
}

export const DEFAULT_RULES: Rules = {
  handSize: 7,
  lastCardPenalty: true,
  stacking: 'off',
  drawUntilPlayable: false,
  playAfterDraw: true,
  sevenZero: false,
  jumpIn: false,
  wild4Challenge: false,
  mode: 'round',
  targetScore: 500,
  turnTimer: 0,
  botLevel: 'medium',
}

export const MIN_PLAYERS = 2
export const MAX_PLAYERS = 10

export function deckCopiesFor(playerCount: number): number {
  return playerCount >= 7 ? 2 : 1
}

// Cleans rules that arrive from storage or another device · anything odd falls back to the default
export function sanitizeRules(input: unknown): Rules {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Partial<Record<keyof Rules, unknown>>
  const bool = (key: keyof Rules): boolean =>
    typeof raw[key] === 'boolean' ? (raw[key] as boolean) : (DEFAULT_RULES[key] as boolean)
  const oneOf = <T>(value: unknown, options: readonly T[], fallback: T): T =>
    options.includes(value as T) ? (value as T) : fallback

  const handSize = Number(raw.handSize)
  const targetScore = Number(raw.targetScore)

  return {
    handSize: Number.isInteger(handSize) && handSize >= 5 && handSize <= 10 ? handSize : DEFAULT_RULES.handSize,
    lastCardPenalty: bool('lastCardPenalty'),
    stacking: oneOf(raw.stacking, ['off', 'same', 'mixed'] as const, DEFAULT_RULES.stacking),
    drawUntilPlayable: bool('drawUntilPlayable'),
    playAfterDraw: bool('playAfterDraw'),
    sevenZero: bool('sevenZero'),
    jumpIn: bool('jumpIn'),
    wild4Challenge: bool('wild4Challenge'),
    mode: oneOf(raw.mode, ['round', 'points'] as const, DEFAULT_RULES.mode),
    targetScore: [100, 250, 500, 1000].includes(targetScore) ? targetScore : DEFAULT_RULES.targetScore,
    turnTimer: oneOf(raw.turnTimer, [0, 15, 30] as const, DEFAULT_RULES.turnTimer),
    botLevel: oneOf(raw.botLevel, ['easy', 'medium', 'hard'] as const, DEFAULT_RULES.botLevel),
  }
}
