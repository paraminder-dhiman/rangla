import { cardLabel, COLOURS, COLOUR_LABEL, type Card, type Colour } from '../engine/cards'
import { colourShapeSVG, holiSVG } from './shapes'

export { SHAPE } from './shapes'

export const COLOUR_NAME: Record<Colour, string> = COLOUR_LABEL

const ICON_SKIP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M9 5v14M15 5v14"/></svg>'
const ICON_REVERSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4"/></svg>'

// The four shapes in a 2 × 2 grid · wild cards use it in the corner, top-right and bottom-left
const fourShapes = (className: string, tone: 'fill' | 'ink') =>
  `<span class="${className}" aria-hidden="true">${COLOURS.map((c) => `<span class="tone-${tone} card--${c}">${colourShapeSVG(c)}</span>`).join('')}</span>`

export function cardHTML(card: Card): string {
  if (card.kind === 'holi') {
    return `<div class="card card--wild card--holi" data-card="${card.id}">
      ${holiSVG('holi-top')}${holiSVG('holi-mark')}${holiSVG('holi-big')}
    </div>`
  }
  if (card.kind === 'wild' || card.kind === 'wild4') {
    const four = card.kind === 'wild4'
    return `<div class="card card--wild" data-card="${card.id}">
      ${fourShapes('wild-top', 'fill')}
      <span class="card__index card__index--wild">${four ? '<span class="card__index-value">+4</span>' : ''}${fourShapes('wild-mark', 'ink')}</span>
      ${four ? '<span class="card__big card__big--small card__big--wild">+4</span>' : fourShapes('wild-big', 'ink')}
    </div>`
  }

  const colour = card.colour!
  let index = ''
  let big = ''

  if (card.kind === 'number') {
    index = `<span class="card__index-value">${card.value}</span>`
    big = `<span class="card__big">${card.value}</span>`
  } else if (card.kind === 'draw2') {
    index = '<span class="card__index-value">+2</span>'
    big = '<span class="card__big card__big--small">+2</span>'
  } else {
    const icon = card.kind === 'skip' ? ICON_SKIP : ICON_REVERSE
    index = `<span class="card__index-icon card__index-icon--${card.kind}">${icon}</span>`
    big = `<span class="card__icon card__icon--${card.kind}">${icon}</span>`
  }

  return `<div class="card card--${colour}" data-card="${card.id}">
    ${colourShapeSVG(colour, 'card__shape')}
    <span class="card__index">${index}${colourShapeSVG(colour, 'card__glyph')}</span>
    ${big}
  </div>`
}

export function backHTML(): string {
  return '<div class="card card--back"><span class="back-r back-r--a">R</span><span class="back-r back-r--b">R</span><span class="back-word">rangla</span></div>'
}

export function cardName(card: Card): string {
  return cardLabel(card)
}

export function shapeHTML(colour: Colour, extraClass = ''): string {
  return `<span class="glyph glyph--${colour} ${extraClass}" aria-hidden="true">${colourShapeSVG(colour)}</span>`
}
