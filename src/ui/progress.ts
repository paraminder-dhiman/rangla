// Small things Rangla remembers on this device · stats, tips already shown, a room to rejoin, the install hint

const read = <T>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback
  } catch {
    return fallback
  }
}
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private browsing · nothing is kept, and that's fine
  }
}

// ─── Stats ─────────────────────────────────────────────────────

export interface Stats {
  games: number
  wins: number
  best: number
  streak: number
  // Newest last · true for a win
  recent: boolean[]
  runs: number
  jodiWins: number
}

const STATS_KEY = 'rangla.stats'
const NO_STATS: Stats = { games: 0, wins: 0, best: 0, streak: 0, recent: [], runs: 0, jodiWins: 0 }

export function loadStats(): Stats {
  const stats = read(STATS_KEY, NO_STATS)
  return { ...stats, recent: Array.isArray(stats.recent) ? stats.recent.slice(-10) : [] }
}

// One finished round · a Jodi win counts when either partner went out
export function recordRound(won: boolean, jodi: boolean): void {
  const s = loadStats()
  s.games++
  if (won) {
    s.wins++
    s.streak++
    s.best = Math.max(s.best, s.streak)
    if (jodi) s.jodiWins++
  } else {
    s.streak = 0
  }
  s.recent = [...s.recent, won].slice(-10)
  write(STATS_KEY, s)
}

export function recordRun(): void {
  const s = loadStats()
  s.runs++
  write(STATS_KEY, s)
}

// ─── Tips ──────────────────────────────────────────────────────

const TIPS_KEY = 'rangla.tips'

export function tipSeen(key: string): boolean {
  return read<{ seen: string[] }>(TIPS_KEY, { seen: [] }).seen.includes(key)
}

export function markTip(key: string): void {
  const { seen } = read<{ seen: string[] }>(TIPS_KEY, { seen: [] })
  if (!seen.includes(key)) write(TIPS_KEY, { seen: [...seen, key] })
}

// ─── Rejoin ────────────────────────────────────────────────────

export interface RejoinRecord {
  code: string
  clientId: string
  hostName: string
  hostAvatar: string
  at: number
}

const REJOIN_KEY = 'rangla.rejoin'
// A room lives only as long as the host keeps it open · after a few hours it's surely gone
const REJOIN_FOR = 6 * 60 * 60 * 1000

export function saveRejoin(record: RejoinRecord): void {
  write(REJOIN_KEY, record)
}

export function loadRejoin(): RejoinRecord | null {
  const record = read<RejoinRecord | null>(REJOIN_KEY, null)
  if (!record?.code || !record.clientId || Date.now() - record.at > REJOIN_FOR) return null
  return record
}

export function clearRejoin(): void {
  try {
    localStorage.removeItem(REJOIN_KEY)
  } catch {
    // Nothing to clear
  }
}

// ─── Install hint ──────────────────────────────────────────────

const INSTALL_KEY = 'rangla.install'

export function installDismissed(): boolean {
  return read<{ dismissed: boolean }>(INSTALL_KEY, { dismissed: false }).dismissed
}

export function dismissInstall(): void {
  write(INSTALL_KEY, { dismissed: true })
}

// ─── Daily deal ────────────────────────────────────────────────

export interface DailyResult {
  date: string
  won: boolean
  turns: number
}

interface DailyStore {
  last: DailyResult | null
  streak: number
}

const DAILY_KEY = 'rangla.daily'

// Today's date on this device, as 2026-12-04
export function todayKey(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function dailyStore(): DailyStore {
  return read<DailyStore>(DAILY_KEY, { last: null, streak: 0 })
}

// Today's result, if today's deal has been played
export function dailyToday(): DailyResult | null {
  const { last } = dailyStore()
  return last && last.date === todayKey() ? last : null
}

// One counted try a day · starting it counts, so leaving early is a loss
export function recordDaily(result: DailyResult): void {
  const store = dailyStore()
  const yesterday = todayKey(new Date(Date.now() - 24 * 60 * 60 * 1000))
  const continuing = store.last && (store.last.date === yesterday || store.last.date === result.date)
  const streak = store.last?.date === result.date ? store.streak : continuing ? store.streak + 1 : 1
  write(DAILY_KEY, { last: result, streak })
}

export function dailyStreak(): number {
  const { last, streak } = dailyStore()
  if (!last) return 0
  const yesterday = todayKey(new Date(Date.now() - 24 * 60 * 60 * 1000))
  return last.date === todayKey() || last.date === yesterday ? streak : 0
}
