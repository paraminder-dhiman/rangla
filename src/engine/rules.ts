export interface Rules {
    handSize: number
    lastCardPenalty: boolean
}

export const DEFAULT_RULES: Rules = {
    handSize: 7,
    lastCardPenalty: true,
}