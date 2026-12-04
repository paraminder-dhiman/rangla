// Secure, unbiased random whole number from 0 up to (not including) max
export function randomInt(max: number): number {
  const limit = Math.floor(0x100000000 / max) * max
  const buffer = new Uint32Array(1)

  while (true) {
    crypto.getRandomValues(buffer)
    if (buffer[0] < limit) return buffer[0] % max
  }
}

// Fisher–Yates shuffle · returns a new list and leaves the original alone
export function shuffle<T>(items: readonly T[]): T[] {
  const result = [...items]

  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    const temp = result[i]
    result[i] = result[j]
    result[j] = temp
  }

  return result
}

// The same shuffle every time for the same seed · used for the daily deal
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  // mulberry32 · small, fast and good enough for shuffling cards
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

// A seed from any text, such as a date
export function seedFrom(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

export function pick<T>(items: readonly T[]): T {
  return items[randomInt(items.length)]
}

// True with the given chance, from 0 to 1
export function chance(probability: number): boolean {
  return randomInt(10000) < probability * 10000
}
