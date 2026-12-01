// The reactions players can send in a game · six drawn faces and four short phrases
export const REACTIONS = ['bravo', 'laugh', 'wow', 'phew', 'fire', 'cry', 'nice', 'hurry', 'oops', 'gg'] as const
export type Reaction = (typeof REACTIONS)[number]

export const REACTION_TEXT: Record<Reaction, string> = {
  bravo: 'Bravo',
  laugh: 'Haha',
  wow: 'Wow',
  phew: 'Phew',
  fire: 'On fire',
  cry: 'Noo',
  nice: 'Nice!',
  hurry: 'Your turn!',
  oops: 'Oops',
  gg: 'Good game',
}

export const PHRASES: Reaction[] = ['nice', 'hurry', 'oops', 'gg']

export function isReaction(value: unknown): value is Reaction {
  return typeof value === 'string' && (REACTIONS as readonly string[]).includes(value)
}

// One reaction per player every 1.5 seconds · stops anyone flooding the table
export const REACTION_COOLDOWN = 1500
