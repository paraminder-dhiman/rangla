import { DEFAULT_RULES, sanitizeRules, type Rules } from '../engine/rules'

// Rule presets · a whole set of house rules in one tap
// Bot skill isn't part of a preset, so picking one never changes how hard the bots play

export interface Preset {
  name: string
  rules: Partial<Rules>
  mine?: boolean
}

export const BUILT_IN: Preset[] = [
  { name: 'Classic', rules: {} },
  { name: 'Rangla mix', rules: { holi: true, daya: 25, rangoli: true, pairs: true } },
  { name: 'Chaos', rules: { stacking: 'mixed', sevenZero: true, jumpIn: true, playAfterDraw: true, holi: true, rangoli: true, pairs: true } },
]

const KEY = 'rangla.presets'
const MAX_MINE = 6

export function myPresets(): Preset[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((p) => typeof p?.name === 'string').map((p) => ({ name: p.name.slice(0, 20), rules: p.rules ?? {}, mine: true })) : []
  } catch {
    return []
  }
}

function saveMine(list: Preset[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.map(({ name, rules }) => ({ name, rules }))))
  } catch {
    // Storage blocked · the preset lasts until the app closes
  }
}

export function allPresets(): Preset[] {
  return [...BUILT_IN, ...myPresets()]
}

// The full rules a preset gives · everything not in it goes back to the classic setting
export function presetRules(preset: Preset, current: Rules): Rules {
  return { ...sanitizeRules({ ...DEFAULT_RULES, ...preset.rules }), botLevel: current.botLevel }
}

const SKIP = new Set(['botLevel'])

export function matches(preset: Preset, current: Rules): boolean {
  const want = presetRules(preset, current) as unknown as Record<string, unknown>
  const have = current as unknown as Record<string, unknown>
  return Object.keys(want).every((key) => SKIP.has(key) || want[key] === have[key])
}

// Saves the rules as they are now · a name already in use is replaced
export function savePreset(name: string, rules: Rules): void {
  const clean = name.trim().slice(0, 20)
  if (!clean) return
  const { botLevel: _skip, ...kept } = rules
  void _skip
  const mine = myPresets().filter((p) => p.name.toLowerCase() !== clean.toLowerCase())
  saveMine([...mine, { name: clean, rules: kept }].slice(-MAX_MINE))
}

export function deletePreset(name: string): void {
  saveMine(myPresets().filter((p) => p.name !== name))
}
