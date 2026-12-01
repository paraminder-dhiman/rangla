import { backHTML } from './cards'
import { el, reducedMotion } from './dom'

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

// Moves an element from where something used to be to where it is now (the FLIP technique)
export function flyFrom(target: HTMLElement, from: DOMRect | undefined, delay = 0, duration = 320): void {
  if (!from || reducedMotion()) return
  const to = target.getBoundingClientRect()
  if (to.width === 0) return
  const dx = from.left + from.width / 2 - (to.left + to.width / 2)
  const dy = from.top + from.height / 2 - (to.top + to.height / 2)
  const scale = Math.max(0.3, from.width / to.width)
  const tilt = (Math.random() - 0.5) * 24

  target.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${scale}) rotate(${tilt}deg)` },
      { transform: 'translate(0, 0) scale(1) rotate(0deg)' },
    ],
    { duration, delay, easing: EASE, fill: 'backwards' },
  )
}

// The signature move · the cropped shape swells across the card and settles back
export function bloom(card: HTMLElement, delay = 280): void {
  if (reducedMotion()) return
  const shape = card.querySelector<HTMLElement>('.card__shape')
  if (shape) {
    shape.animate([{ transform: 'scale(1)' }, { transform: 'scale(2.6)' }, { transform: 'scale(1)' }], {
      duration: 520,
      delay,
      easing: EASE,
    })
    return
  }
  card.querySelectorAll<HTMLElement>('.wild-shape').forEach((piece) =>
    piece.animate([{ transform: 'scale(1)' }, { transform: 'scale(2.2)' }, { transform: 'scale(1)' }], {
      duration: 520,
      delay,
      easing: EASE,
    }),
  )
}

// A face-down card that travels between two places, for other players' draws
export function ghost(from: DOMRect | undefined, to: DOMRect | undefined, delay = 0): void {
  if (!from || !to || reducedMotion()) return
  const card = el(`<div class="ghost">${backHTML()}</div>`)
  card.style.left = `${from.left}px`
  card.style.top = `${from.top}px`
  card.style.width = `${from.width}px`
  document.body.append(card)

  const dx = to.left + to.width / 2 - (from.left + from.width / 2)
  const dy = to.top + to.height / 2 - (from.top + from.height / 2)
  const animation = card.animate(
    [
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.35)`, opacity: 0.2 },
    ],
    { duration: 380, delay, easing: EASE, fill: 'both' },
  )
  animation.onfinish = () => card.remove()
}

export function pulse(target: HTMLElement | null): void {
  if (!target || reducedMotion()) return
  target.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], {
    duration: 420,
    easing: EASE,
  })
}

export function shake(target: HTMLElement | null): void {
  if (!target || reducedMotion()) return
  target.animate(
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-6px)' },
      { transform: 'translateX(6px)' },
      { transform: 'translateX(-3px)' },
      { transform: 'translateX(0)' },
    ],
    { duration: 300 },
  )
}

// A small icon that stamps onto a player's seat · used for skips
export function stamp(target: HTMLElement | null, svg: string): void {
  if (!target) return
  const mark = el(`<span class="stamp">${svg}</span>`)
  target.append(mark)
  if (reducedMotion()) {
    setTimeout(() => mark.remove(), 900)
    return
  }
  const animation = mark.animate(
    [
      { transform: 'scale(1.8)', opacity: 0 },
      { transform: 'scale(1)', opacity: 1, offset: 0.25 },
      { transform: 'scale(1)', opacity: 1, offset: 0.75 },
      { transform: 'scale(0.9)', opacity: 0 },
    ],
    { duration: 1100, easing: EASE },
  )
  animation.onfinish = () => mark.remove()
}

// The win burst · the four shapes scatter from the middle of the table
export function burst(origin: DOMRect | undefined): void {
  if (!origin || reducedMotion()) return
  const colours = ['marigold', 'rani', 'teal', 'indigo']
  const shapes = ['circle', 'triangle', 'square', 'diamond']
  for (let i = 0; i < 28; i++) {
    const pick = i % 4
    const piece = el(`<span class="confetti glyph--${colours[pick]} shape-${shapes[pick]}"></span>`)
    piece.style.left = `${origin.left + origin.width / 2}px`
    piece.style.top = `${origin.top + origin.height / 2}px`
    document.body.append(piece)
    const angle = Math.random() * Math.PI * 2
    const distance = 90 + Math.random() * 180
    const animation = piece.animate(
      [
        { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1 },
        {
          transform: `translate(${Math.cos(angle) * distance}px, ${Math.sin(angle) * distance + 80}px) rotate(${Math.random() * 360}deg) scale(0.6)`,
          opacity: 0,
        },
      ],
      { duration: 1100 + Math.random() * 500, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)' },
    )
    animation.onfinish = () => piece.remove()
  }
}
