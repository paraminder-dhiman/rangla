// Festival decorations · Rangla dresses up for a few days around Diwali and Holi
// Both follow the Hindu lunar calendar, so their dates move every year · these are the main days in India

const DIWALI = ['2026-11-08', '2027-10-29', '2028-10-17', '2029-11-05', '2030-10-26']
const HOLI = ['2027-03-22', '2028-03-11', '2029-03-01', '2030-03-20']

export type Festival = 'diwali' | 'holi'

const DAY = 24 * 60 * 60 * 1000

// The local date at midnight, so time zones don't shift a festival by a day
function day(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
}

function near(list: string[], today: number, before: number, after: number): boolean {
  return list.some((iso) => {
    const [y, m, d] = iso.split('-').map(Number)
    const diff = (today - Date.UTC(y, m - 1, d)) / DAY
    return diff >= -before && diff <= after
  })
}

// Diwali shows from Dhanteras to Bhai Dooj · Holi from Holika Dahan to the day after
export function festivalToday(now = new Date()): Festival | null {
  const today = day(now)
  if (near(DIWALI, today, 2, 2)) return 'diwali'
  if (near(HOLI, today, 1, 1)) return 'holi'
  return null
}
