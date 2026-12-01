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

export function pick<T>(items: readonly T[]): T {
  return items[randomInt(items.length)]
}

// True with the given chance, from 0 to 1
export function chance(probability: number): boolean {
  return randomInt(10000) < probability * 10000
}
