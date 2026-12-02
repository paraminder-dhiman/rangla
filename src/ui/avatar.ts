// Little shape characters · an avatar is "shape-colour-face-extra", e.g. "diamond-plum-cool-headphones"
// Older two-part codes ("circle-teal") still work and get the plain smile with nothing extra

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
export const AVATAR_FACES = ['smile', 'grin', 'happy', 'wink', 'cool', 'sleepy', 'wow', 'cheeky'] as const
// Extras sit on top · the supporter pack can add more here later
export const AVATAR_EXTRAS = ['none', 'cap', 'party', 'crown', 'flower', 'bow', 'headphones', 'moustache'] as const

export type Shape = (typeof AVATAR_SHAPES)[number]
export type AvatarColour = keyof typeof AVATAR_COLOURS
export type Face = (typeof AVATAR_FACES)[number]
export type Extra = (typeof AVATAR_EXTRAS)[number]
export interface Look {
  shape: Shape
  colour: AvatarColour
  face: Face
  extra: Extra
}

const COLOUR_NAMES = Object.keys(AVATAR_COLOURS) as AvatarColour[]
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]

export function parseLook(code: unknown): Look | null {
  if (typeof code !== 'string') return null
  const [shape, colour, face = 'smile', extra = 'none'] = code.split('-')
  if (!(AVATAR_SHAPES as readonly string[]).includes(shape)) return null
  if (!(COLOUR_NAMES as string[]).includes(colour)) return null
  if (!(AVATAR_FACES as readonly string[]).includes(face)) return null
  if (!(AVATAR_EXTRAS as readonly string[]).includes(extra)) return null
  return { shape, colour, face, extra } as Look
}

export function lookCode(look: Look): string {
  return `${look.shape}-${look.colour}-${look.face}-${look.extra}`
}

export function sanitizeAvatar(value: unknown): string | null {
  const look = parseLook(value)
  return look ? lookCode(look) : null
}

export function randomAvatar(): string {
  return lookCode({ shape: pick(AVATAR_SHAPES), colour: pick(COLOUR_NAMES), face: pick(AVATAR_FACES), extra: 'none' })
}

// Different avatars for every bot · a colour nobody else has where possible, any face, and now and then an extra
export function pickAvatars(count: number, taken: string[]): string[] {
  const used = new Set(taken.map((a) => parseLook(a)?.colour))
  const result: string[] = []
  for (let i = 0; i < count; i++) {
    const free = COLOUR_NAMES.filter((c) => !used.has(c))
    const colour = free.length ? pick(free) : pick(COLOUR_NAMES)
    used.add(colour)
    const extra = Math.random() < 0.3 ? pick(AVATAR_EXTRAS.filter((e) => e !== 'none')) : 'none'
    result.push(lookCode({ shape: pick(AVATAR_SHAPES), colour, face: pick(AVATAR_FACES), extra }))
  }
  return result
}

// ─── Drawing ────────────────────────────────────────────────────

const INK = '#17152B'
const CREAM = '#FBF6EC'

const BODY: Record<Shape, string> = {
  circle: '<circle cx="20" cy="21" r="11.5"/>',
  triangle: '<path d="M20 7.5 L33 31 H7 Z" stroke-linejoin="round"/>',
  square: '<rect x="9" y="10" width="22" height="22" rx="2"/>',
  diamond: '<path d="M20 6.5 L33.5 20.5 L20 34.5 L6.5 20.5 Z"/>',
}

// Where the eyes sit, and where the top of the head is, for each shape
const FACE_Y: Record<Shape, number> = { circle: 20, triangle: 23.5, square: 20, diamond: 19.5 }
const TOP_Y: Record<Shape, number> = { circle: 9.5, triangle: 9, square: 10, diamond: 7.5 }

const line = `fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"`
const eyes = (y: number) => `<circle cx="16.2" cy="${y}" r="1.7" fill="${INK}"/><circle cx="23.8" cy="${y}" r="1.7" fill="${INK}"/>`

const FACES: Record<Face, (y: number) => string> = {
  smile: (y) => `${eyes(y)}<path d="M17.6 ${y + 3.4} q2.4 2 4.8 0" ${line}/>`,
  grin: (y) => `${eyes(y)}<path d="M16.6 ${y + 2.8} h6.8 q-0.6 3.8 -3.4 3.8 q-2.8 0 -3.4 -3.8z" fill="${INK}"/>`,
  happy: (y) => `<path d="M14.6 ${y + 0.6} q1.6 -2 3.2 0 M22.2 ${y + 0.6} q1.6 -2 3.2 0" ${line}/><path d="M17.4 ${y + 3.2} q2.6 2.4 5.2 0" ${line}/>`,
  wink: (y) => `<circle cx="16.2" cy="${y}" r="1.7" fill="${INK}"/><path d="M22.2 ${y} h3.2" ${line}/><path d="M17.6 ${y + 3.4} q2.4 2 4.8 0" ${line}/>`,
  cool: (y) => `<path d="M13.2 ${y - 1.6} h13.6 v1 q0 2.6 -2.8 2.6 h-1.2 q-2 0 -2.4 -2 h-0.8 q-0.4 2 -2.4 2 h-1.2 q-2.8 0 -2.8 -2.6z" fill="${INK}"/><path d="M17.8 ${y + 3.6} q2.2 1.6 4.4 0" ${line}/>`,
  sleepy: (y) => `<path d="M14.6 ${y} q1.6 1.4 3.2 0 M22.2 ${y} q1.6 1.4 3.2 0" ${line}/><circle cx="20" cy="${y + 3.6}" r="1.2" fill="${INK}"/>`,
  wow: (y) => `<circle cx="16.2" cy="${y - 0.2}" r="2" fill="${INK}"/><circle cx="23.8" cy="${y - 0.2}" r="2" fill="${INK}"/><circle cx="20" cy="${y + 4}" r="1.9" fill="none" stroke="${INK}" stroke-width="1.4"/>`,
  cheeky: (y) => `<circle cx="16.2" cy="${y}" r="1.7" fill="${INK}"/><path d="M22.2 ${y + 0.4} q1.6 -1.8 3.2 0" ${line}/><path d="M17.2 ${y + 3} h5.6" ${line}/><path d="M19.4 ${y + 3} v1.6 q0 1.6 1.6 1.6 q1.6 0 1.6 -1.6 v-1.6z" fill="#D6336C"/>`,
}

// Extras · t is the top of the head, y is the eye line. A thin cream edge keeps them clear on every colour
const edge = `stroke="${CREAM}" stroke-width="1" stroke-linejoin="round"`
const EXTRAS: Record<Extra, (t: number, y: number) => string> = {
  none: () => '',
  cap: (t) => `<path d="M12.5 ${t + 2.5} q7.5 -9 15 0 z" fill="${INK}" ${edge}/><path d="M26.5 ${t + 2.3} h6" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>`,
  party: (t) => {
    // The tip stays inside the circle, even on the tall diamond
    const tip = Math.max(t - 6.5, 3.4)
    return `<path d="M16.2 ${t + 1.5} L20 ${tip} L23.8 ${t + 1.5} Z" fill="#D6336C" ${edge}/><path d="M17.8 ${t - 1} h4.4" stroke="#F4A51C" stroke-width="1.3" stroke-linecap="round"/><circle cx="20" cy="${tip - 0.4}" r="1.5" fill="#F4A51C" ${edge}/>`
  },
  crown: (t) => `<path d="M14 ${t + 1.5} l-0.6 -7 l3.6 3.2 l3 -4.6 l3 4.6 l3.6 -3.2 l-0.6 7 z" fill="#F4A51C" ${edge}/>`,
  flower: (t) => {
    const cx = 27.5, cy = t + 2
    const petals = [0, 72, 144, 216, 288].map((a) => {
      const r = (a * Math.PI) / 180
      return `<circle cx="${(cx + Math.cos(r) * 2.6).toFixed(2)}" cy="${(cy + Math.sin(r) * 2.6).toFixed(2)}" r="2" fill="#D6336C"/>`
    }).join('')
    return `<g ${edge}>${petals}</g>${petals}<circle cx="${cx}" cy="${cy}" r="1.6" fill="#F4A51C"/>`
  },
  bow: (t) => `<path d="M12 ${t - 1} l5 2.6 l-5 2.6 z M22 ${t - 1} l-5 2.6 l5 2.6 z" fill="#D6336C" ${edge} transform="translate(-1.5 1)"/><circle cx="15.5" cy="${t + 2.6}" r="1.4" fill="#D6336C" ${edge}/>`,
  headphones: (_t, y) => `<path d="M10 ${y + 1} q10 -18 20 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><rect x="7.2" y="${y - 2}" width="4.4" height="7" rx="2" fill="${INK}" ${edge}/><rect x="28.4" y="${y - 2}" width="4.4" height="7" rx="2" fill="${INK}" ${edge}/>`,
  moustache: (_t, y) => `<path d="M20 ${y + 2.4} q-2 -1.6 -4.2 -0.4 q-1.4 0.8 -2.6 -0.2 q0.6 2.6 3.4 2.4 q2.4 -0.2 3.4 -1.8 q1 1.6 3.4 1.8 q2.8 0.2 3.4 -2.4 q-1.2 1 -2.6 0.2 q-2.2 -1.2 -4.2 0.4z" fill="${INK}"/>`,
}

export function avatarHTML(code: string | undefined, label = ''): string {
  const look = parseLook(code) ?? parseLook('circle-indigo')!
  return lookHTML(look, label)
}

export function lookHTML(look: Look, label = ''): string {
  const y = FACE_Y[look.shape]
  return `<svg class="avatar" viewBox="0 0 40 40" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>
    <circle cx="20" cy="20" r="20" fill="${AVATAR_COLOURS[look.colour]}"/>
    <g fill="${CREAM}">${BODY[look.shape]}</g>
    ${FACES[look.face](y)}
    ${EXTRAS[look.extra](TOP_Y[look.shape], y)}
  </svg>`
}
