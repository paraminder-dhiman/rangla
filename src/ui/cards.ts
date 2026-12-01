import { cardLabel, type Card, type Colour } from '../engine/cards'

export const SHAPE: Record<Colour, string> = {
  marigold: 'circle',
  rani: 'triangle',
  teal: 'square',
  indigo: 'diamond',
}

export const COLOUR_NAME: Record<Colour, string> = {
  marigold: 'Marigold',
  rani: 'Rani pink',
  teal: 'Teal',
  indigo: 'Indigo',
}

const ICON_SKIP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M9 5v14M15 5v14"/></svg>'
const ICON_REVERSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4"/></svg>'

// The four shapes in a little 2 × 2 grid · the corner index on wild cards, so they read even when overlapped
const WILD_MARK = '<span class="wild-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>'

export function cardHTML(card: Card): string {
  if (card.kind === 'wild' || card.kind === 'wild4') {
    return `<div class="card card--wild" data-card="${card.id}">
      <span class="wild-shape wild-shape--marigold"></span><span class="wild-shape wild-shape--rani"></span>
      <span class="wild-shape wild-shape--teal"></span><span class="wild-shape wild-shape--indigo"></span>
      <span class="card__index card__index--wild">${card.kind === 'wild4' ? '<span class="card__index-value">+4</span>' : ''}${WILD_MARK}</span>
      ${card.kind === 'wild4' ? '<span class="card__wild-label">+4</span>' : ''}
    </div>`
  }

  const colour = card.colour!
  const shape = SHAPE[colour]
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
    index = icon
    big = `<span class="card__icon">${icon}</span>`
  }

  return `<div class="card card--${colour}" data-card="${card.id}">
    <span class="card__shape shape-${shape}"></span>
    <span class="card__index">${index}<span class="card__glyph shape-${shape}"></span></span>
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
  return `<span class="glyph glyph--${colour} shape-${SHAPE[colour]} ${extraClass}" aria-hidden="true"></span>`
}
