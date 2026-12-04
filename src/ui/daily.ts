import type { DailyResult } from './progress'
import { WEB_HOME } from './native'

// "Rangla daily · 4 Dec · Won in 14 turns" · plain text, so it reads fine in any chat app
export function dailyText(result: DailyResult, streak: number): string {
  const [y, m, d] = result.date.split('-').map(Number)
  const date = new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const line = result.won ? `Won in ${result.turns} ${result.turns === 1 ? 'turn' : 'turns'}` : 'Lost today'
  return `Rangla daily · ${date}\n${line} · ${streak}-day streak\n${WEB_HOME}`
}

// Shares through the phone's share sheet, or copies when there isn't one · returns a note to show, if any
export async function shareDaily(result: DailyResult, streak: number): Promise<string | null> {
  const text = dailyText(result, streak)
  try {
    if (navigator.share) {
      await navigator.share({ text })
      return null
    }
    await navigator.clipboard.writeText(text)
    return 'Copied · paste it anywhere'
  } catch {
    return null
  }
}
