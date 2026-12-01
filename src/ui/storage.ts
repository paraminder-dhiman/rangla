import { DEFAULT_RULES, sanitizeRules, type Rules } from '../engine/rules'

export interface Prefs {
  name: string
  botCount: number
  rules: Rules
}

const KEY = 'rangla.prefs.v1'

// Saved on this device only · browser storage can be missing or blocked, so every read and write is guarded
export function loadPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>
    const botCount = Number(raw.botCount)
    return {
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 16) : 'You',
      botCount: Number.isInteger(botCount) && botCount >= 1 && botCount <= 9 ? botCount : 3,
      rules: sanitizeRules(raw.rules),
    }
  } catch {
    return { name: 'You', botCount: 3, rules: { ...DEFAULT_RULES } }
  }
}

export function savePrefs(prefs: Prefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    // Storage unavailable · the game still works, it just won't remember settings
  }
}
