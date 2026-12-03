import type { Colour } from '../engine/cards'

// The four card shapes · Surya (sun), Kamal (lotus), Pahad (hills) and Chand (moon).
// Each is drawn in a 100 × 100 box with currentColor, so CSS picks the colour.
// The thin cuts are masks shared by every shape on the page, so all cuts have the same width as the sun's gap.

export type ShapeName = 'surya' | 'kamal' | 'pahad' | 'chand'

export const SHAPE: Record<Colour, ShapeName> = {
  marigold: 'surya',
  rani: 'kamal',
  teal: 'pahad',
  indigo: 'chand',
}

export const SHAPE_NAME: Record<ShapeName, string> = { surya: 'Surya', kamal: 'Kamal', pahad: 'Pahad', chand: 'Chand' }

const CUT = 2.2
const fixed = (n: number) => n.toFixed(1)

function surya(): string {
  let rays = ''
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    const tip = [50 + 48 * Math.cos(a), 50 + 48 * Math.sin(a)]
    const l = [50 + 33 * Math.cos(a + 0.16), 50 + 33 * Math.sin(a + 0.16)]
    const r = [50 + 33 * Math.cos(a - 0.16), 50 + 33 * Math.sin(a - 0.16)]
    rays += `<polygon points="${fixed(tip[0])},${fixed(tip[1])} ${fixed(l[0])},${fixed(l[1])} ${fixed(r[0])},${fixed(r[1])}"/>`
  }
  return `${rays}<circle cx="50" cy="50" r="31"/>`
}

function kamal(): string {
  const centre = '<path d="M50 6 C64 28 64 58 50 84 C36 58 36 28 50 6Z"/>'
  const mid = [-34, 34].map((a) => `<path d="M50 14 C62 34 62 60 50 84 C38 60 38 34 50 14Z" transform="rotate(${a} 50 86)"/>`).join('')
  const outer = [-66, 66].map((a) => `<path d="M50 30 C60 46 60 64 50 84 C40 64 40 46 50 30Z" transform="rotate(${a} 50 86)"/>`).join('')
  return `<g mask="url(#rg-cut-kamal)">${centre}${mid}${outer}</g>`
}

const PAHAD_FRONT = '0,96 34,40 68,96'
function pahad(): string {
  return `<polygon points="28,96 66,14 100,96" mask="url(#rg-cut-pahad)"/><polygon points="${PAHAD_FRONT}"/>`
}

function chand(): string {
  return '<circle cx="50" cy="50" r="50" mask="url(#rg-cut-chand)"/>'
}

const DRAW: Record<ShapeName, () => string> = { surya, kamal, pahad, chand }
const CACHE = new Map<ShapeName, string>()

export function shapeSVG(shape: ShapeName, className = ''): string {
  if (!CACHE.has(shape)) CACHE.set(shape, DRAW[shape]())
  return `<svg class="shape ${className}" viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">${CACHE.get(shape)}</svg>`
}

export function colourShapeSVG(colour: Colour, className = ''): string {
  return shapeSVG(SHAPE[colour], className)
}

// The masks every shape points at · added to the page once
export function installShapeMasks(): void {
  if (document.getElementById('rg-shape-masks')) return
  const radial = (angle: number) => {
    const r = (angle * Math.PI) / 180
    return `<line x1="50" y1="50" x2="${fixed(50 + 70 * Math.cos(r))}" y2="${fixed(50 + 70 * Math.sin(r))}" stroke="#000" stroke-width="${CUT}"/>`
  }
  const fan = [-50, -17, 17, 50]
    .map((a) => {
      const r = (a * Math.PI) / 180
      return `<line x1="50" y1="88" x2="${fixed(50 + 80 * Math.sin(r))}" y2="${fixed(88 - 80 * Math.cos(r))}" stroke="#000" stroke-width="${CUT}"/>`
    })
    .join('')
  const box = 'maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"'
  const defs = `<svg id="rg-shape-masks" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <mask id="rg-cut-kamal" ${box}><rect width="100" height="100" fill="#fff"/>${fan}</mask>
    <mask id="rg-cut-pahad" ${box}><rect width="100" height="100" fill="#fff"/><polygon points="${PAHAD_FRONT}" fill="none" stroke="#000" stroke-width="${CUT * 2}" stroke-linejoin="round"/></mask>
    <mask id="rg-cut-chand" ${box}><rect width="100" height="100" fill="#fff"/><circle cx="72" cy="38" r="40" fill="#000"/>${radial(150)}${radial(210)}</mask>
  </defs></svg>`
  document.body.insertAdjacentHTML('afterbegin', defs)
}

// The Holi card · four arrows in the four colours chasing each other, like cards passing round the table
export function holiSVG(className = ''): string {
  const fx = (n: number) => n.toFixed(1)
  const colours = ['var(--marigold)', 'var(--rani)', 'var(--teal)', 'var(--indigo)']
  const R = 36
  const at = (a: number, r = R) => [50 + r * Math.cos(a), 50 + r * Math.sin(a)]
  let parts = ''
  for (let i = 0; i < 4; i++) {
    const a0 = ((i * 90 + 8) * Math.PI) / 180
    const a1 = ((i * 90 + 70) * Math.PI) / 180
    const [x0, y0] = at(a0)
    const [x1, y1] = at(a1)
    const tip = at(a1 + 0.2)
    const outer = at(a1 - 0.05, R + 11)
    const inner = at(a1 - 0.05, R - 11)
    parts += `<path d="M${fx(x0)} ${fx(y0)} A${R} ${R} 0 0 1 ${fx(x1)} ${fx(y1)}" fill="none" stroke="${colours[i]}" stroke-width="9" stroke-linecap="round"/>`
    parts += `<polygon fill="${colours[i]}" points="${fx(tip[0])},${fx(tip[1])} ${fx(outer[0])},${fx(outer[1])} ${fx(inner[0])},${fx(inner[1])}"/>`
  }
  return `<svg class="${className}" viewBox="0 0 100 100" aria-hidden="true">${parts}</svg>`
}
