import { COLOURS } from '../engine/cards'
import { backHTML, shapeHTML } from './cards'
import { el, reducedMotion } from './dom'
import { motion } from './motion'

// Moves an element from where something used to be to where it is now (the FLIP technique)
export function flyFrom(target: HTMLElement, from: DOMRect | undefined, delay = 0, duration = motion.flyDuration): void {
  if (!from || reducedMotion()) return
  const to = target.getBoundingClientRect()
  if (to.width === 0) return
  const dx = from.left + from.width / 2 - (to.left + to.width / 2)
  const dy = from.top + from.height / 2 - (to.top + to.height / 2)
  const scale = Math.max(0.3, from.width / to.width)
  const tilt = (Math.random() - 0.5) * 2 * motion.flyTilt

  target.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${scale}) rotate(${tilt}deg)` },
      { transform: 'translate(0, 0) scale(1) rotate(0deg)' },
    ],
    { duration, delay, easing: motion.ease, fill: 'backwards' },
  )
}

// A card arriving on the pile · flies in, settles with a small swell, and its shape breathes out and back
export function land(wrapper: HTMLElement, from: DOMRect | undefined): void {
  flyFrom(wrapper, from)
  if (reducedMotion()) return
  const card = wrapper.querySelector<HTMLElement>('.card')
  if (!card) return

  const settle = from ? motion.flyDuration * 0.75 : 0
  card.animate(
    [{ transform: 'scale(1)' }, { transform: `scale(${motion.landScale})` }, { transform: 'scale(1)' }],
    { duration: 380, delay: settle, easing: motion.ease },
  )
  bloom(card, settle + motion.bloomDelay - 200)
}

export function bloom(card: HTMLElement, delay = motion.bloomDelay): void {
  if (reducedMotion()) return
  const options: KeyframeAnimationOptions = { duration: motion.bloomDuration, delay: Math.max(0, delay), easing: motion.ease }
  const frames = (scale: number) => [
    { transform: 'scale(1)' },
    { transform: `scale(${scale})`, offset: 0.42 },
    { transform: 'scale(1)' },
  ]

  const shape = card.querySelector<HTMLElement>('.card__shape')
  if (shape) {
    shape.animate(frames(motion.bloomScale), options)
    return
  }
  card.querySelectorAll<HTMLElement>('.wild-shape').forEach((piece) => piece.animate(frames(1 + (motion.bloomScale - 1) * 0.8), options))
}

// A face-down card that travels between two places · for deals and other players' draws
export function ghost(
  from: DOMRect | undefined,
  to: DOMRect | undefined,
  delay = 0,
  options: { endScale?: number; fade?: boolean; html?: string; duration?: number; arc?: number } = {},
): void {
  if (!from || !to || reducedMotion()) return
  const card = el(`<div class="ghost">${options.html ?? backHTML()}</div>`)
  card.style.left = `${from.left}px`
  card.style.top = `${from.top}px`
  card.style.width = `${from.width}px`
  // The flying back is drawn at the pile's size, so its Rs and name match the real card
  card.style.setProperty('--ghost-w', `${from.width}px`)
  card.style.visibility = 'hidden'
  document.body.append(card)

  const dx = to.left + to.width / 2 - (from.left + from.width / 2)
  const dy = to.top + to.height / 2 - (from.top + from.height / 2)
  const tilt = (Math.random() - 0.5) * motion.flyTilt
  const fade = options.fade ?? true
  const endScale = options.endScale ?? 0.35
  // An optional lift in the middle of the trip, so cards passing between seats curve instead of sliding
  const arc = options.arc
    ? [{ transform: `translate(${dx / 2}px, ${dy / 2 - options.arc}px) scale(${(1 + endScale) / 2}) rotate(${dx >= 0 ? 8 : -8}deg)`, opacity: 1, visibility: 'visible', offset: 0.5 }]
    : []
  const animation = card.animate(
    [
      { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1, visibility: 'visible' },
      ...arc,
      {
        transform: `translate(${dx}px, ${dy}px) scale(${endScale}) rotate(${fade ? tilt : 0}deg)`,
        opacity: fade ? 0.15 : 1,
        visibility: 'visible',
      },
    ],
    { duration: options.duration ?? motion.flyDuration, delay, easing: motion.ease, fill: 'forwards' },
  )
  animation.onfinish = () => card.remove()
}

export function pulse(target: HTMLElement | null): void {
  if (!target || reducedMotion()) return
  target.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], {
    duration: 480,
    easing: motion.ease,
  })
}

export function shake(target: HTMLElement | null): void {
  if (!target || reducedMotion()) return
  target.animate(
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-5px)' },
      { transform: 'translateX(5px)' },
      { transform: 'translateX(-2px)' },
      { transform: 'translateX(0)' },
    ],
    { duration: 300 },
  )
}

// A seat that was skipped dims for a moment and shows a small pause mark
export function dimSeat(target: HTMLElement | null): void {
  if (!target) return
  target.classList.add('is-skipped')
  setTimeout(() => target.classList.remove('is-skipped'), 1400)
}

// A calm message across the middle of the table · used when your own turn is skipped
export function banner(host: HTMLElement, text: string): void {
  host.querySelector('.banner')?.remove()
  const message = el(`<div class="banner" role="status">${text}</div>`)
  host.append(message)
  setTimeout(() => message.classList.add('is-leaving'), 1500)
  setTimeout(() => message.remove(), 2100)
}

// The win burst · the four shapes scatter from the middle of the table
export function burst(origin: DOMRect | undefined): void {
  if (!origin || reducedMotion()) return
  for (let i = 0; i < 28; i++) {
    const piece = el(`<span class="confetti">${shapeHTML(COLOURS[i % 4])}</span>`)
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
      { duration: 1300 + Math.random() * 500, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)' },
    )
    animation.onfinish = () => piece.remove()
  }
}
