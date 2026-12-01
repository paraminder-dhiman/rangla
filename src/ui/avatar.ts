// Little shape characters · each avatar is a shape and a colour, written as "shape-colour"

export const AVATAR_SHAPES = ['circle', 'triangle', 'square', 'diamond'] as const
export const AVATAR_COLOURS = {
  marigold: '#F4A51C',
  rani: '#D6336C',
  teal: '#0F7F74',
  indigo: '#5559C0',
  plum: '#8A4F7D',
  sage: '#5E8B6A',
  coral: '#E07A5F',
  sky: '#4A90B8',
} as const

type Shape = (typeof AVATAR_SHAPES)[number]
type AvatarColour = keyof typeof AVATAR_COLOURS

const ALL: string[] = AVATAR_SHAPES.flatMap((shape) => Object.keys(AVATAR_COLOURS).map((colour) => `${shape}-${colour}`))

export function sanitizeAvatar(value: unknown): string | null {
  return typeof value === 'string' && ALL.includes(value) ? value : null
}

export function randomAvatar(): string {
  return ALL[Math.floor(Math.random() * ALL.length)]
}

// Different avatars for every bot, avoiding the ones already taken
export function pickAvatars(count: number, taken: string[]): string[] {
  const free = ALL.filter((a) => !taken.includes(a)).sort(() => Math.random() - 0.5)
  const colours = new Set(taken.map((a) => a.split('-')[1]))
  const result: string[] = []

  // First give everyone a colour nobody else has, then fill any remaining seats
  for (const avatar of free) {
    if (result.length >= count) break
    const colour = avatar.split('-')[1]
    if (colours.has(colour)) continue
    colours.add(colour)
    result.push(avatar)
  }
  for (const avatar of free) {
    if (result.length >= count) break
    if (!result.includes(avatar)) result.push(avatar)
  }
  return result
}

const BODY: Record<Shape, string> = {
  circle: '<circle cx="20" cy="21" r="11.5"/>',
  triangle: '<path d="M20 7.5 L33 31 H7 Z" stroke-linejoin="round"/>',
  square: '<rect x="9" y="10" width="22" height="22" rx="2"/>',
  diamond: '<path d="M20 6.5 L33.5 20.5 L20 34.5 L6.5 20.5 Z"/>',
}

const FACE_Y: Record<Shape, number> = { circle: 20, triangle: 23.5, square: 20, diamond: 19.5 }

export function avatarHTML(code: string | undefined, label = ''): string {
  const valid = sanitizeAvatar(code) ?? 'circle-indigo'
  const [shape, colour] = valid.split('-') as [Shape, AvatarColour]
  const y = FACE_Y[shape]
  return `<svg class="avatar" viewBox="0 0 40 40" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>
    <circle cx="20" cy="20" r="20" fill="${AVATAR_COLOURS[colour]}"/>
    <g fill="#FBF6EC">${BODY[shape]}</g>
    <circle cx="16.2" cy="${y}" r="1.7" fill="#17152B"/><circle cx="23.8" cy="${y}" r="1.7" fill="#17152B"/>
    <path d="M17.6 ${y + 3.4} q2.4 2 4.8 0" fill="none" stroke="#17152B" stroke-width="1.3" stroke-linecap="round"/>
  </svg>`
}
