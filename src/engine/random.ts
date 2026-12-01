export function randomInt(max: number): number {
    const limit = Math.floor(0x100000000 / max) * max
    const buffer = new Uint32Array(1)

    while (true) {
        crypto.getRandomValues(buffer)
        if (buffer[0] < limit) return buffer[0] % max
    }
}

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