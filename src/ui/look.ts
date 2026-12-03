import { AVATAR_COLOURS, AVATAR_EXTRAS, AVATAR_FACES, AVATAR_SHAPES, lookCode, lookHTML, parseLook, type Look } from './avatar'
import { el, esc } from './dom'

const ROWS: { key: keyof Look; title: string; options: readonly string[] }[] = [
  { key: 'shape', title: 'Shape', options: AVATAR_SHAPES },
  { key: 'colour', title: 'Colour', options: Object.keys(AVATAR_COLOURS) },
  { key: 'face', title: 'Face', options: AVATAR_FACES },
  { key: 'extra', title: 'Extra', options: AVATAR_EXTRAS },
]

const LABELS: Record<string, string> = {
  none: 'Nothing', party: 'Party hat', headphones: 'Headphones', moustache: 'Moustache',
}
const label = (value: string) => LABELS[value] ?? value[0].toUpperCase() + value.slice(1)

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]

// "Your look" · pick a shape, colour, face and extra, with a big live preview · in a lobby, your name too
export function openLookSheet(current: string, onDone: (code: string, name?: string) => void, name?: string): void {
  let look: Look = parseLook(current) ?? { shape: 'circle', colour: 'indigo', face: 'smile', extra: 'none' }

  const sheet = el(`
    <div class="overlay" role="dialog" aria-modal="true" aria-label="Your look">
      <div class="sheet look">
        <div class="look__head">
          <h2 class="sheet__title">Your look</h2>
          <button class="btn btn--ghost btn--small" data-shuffle>Shuffle</button>
        </div>
        <div class="look__preview" data-preview></div>
        ${name !== undefined ? `<label class="look__name"><span class="look__title">Name</span><input class="field__input" data-name maxlength="16" autocomplete="nickname" value="${esc(name)}" /></label>` : ''}
        <div data-rows></div>
        <button class="btn btn--primary" data-done>Done</button>
      </div>
    </div>`)

  const render = () => {
    sheet.querySelector('[data-preview]')!.innerHTML = lookHTML(look)
    sheet.querySelector('[data-rows]')!.innerHTML = ROWS.map(({ key, title, options }) => `
      <h3 class="look__title">${title}</h3>
      <div class="look__row" role="radiogroup" aria-label="${title}">
        ${options.map((value) => {
          const on = look[key] === value
          const thumb = key === 'colour'
            ? `<span class="look__swatch" style="background:${AVATAR_COLOURS[value as keyof typeof AVATAR_COLOURS]}"></span>`
            : lookHTML({ ...look, [key]: value } as Look)
          return `<button class="look__option ${on ? 'is-on' : ''}" role="radio" aria-checked="${on}" aria-label="${label(value)}" title="${label(value)}" data-key="${key}" data-value="${value}">${thumb}</button>`
        }).join('')}
      </div>`).join('')
  }

  const close = (save: boolean) => {
    window.removeEventListener('keydown', onKey)
    const typed = sheet.querySelector<HTMLInputElement>('[data-name]')?.value.trim().slice(0, 16)
    sheet.remove()
    if (save) onDone(lookCode(look), name === undefined ? undefined : typed || name)
  }

  sheet.addEventListener('click', (event) => {
    const target = event.target as HTMLElement
    if (target === sheet) return close(false)
    if (target.closest('[data-done]')) return close(true)
    if (target.closest('[data-shuffle]')) {
      look = { shape: pick(AVATAR_SHAPES), colour: pick(Object.keys(AVATAR_COLOURS)) as Look['colour'], face: pick(AVATAR_FACES), extra: Math.random() < 0.5 ? 'none' : pick(AVATAR_EXTRAS) }
      return render()
    }
    const option = target.closest<HTMLElement>('[data-key]')
    if (option) {
      look = { ...look, [option.dataset.key!]: option.dataset.value } as Look
      render()
    }
  })
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') close(false)
    if (event.key === 'Enter' && (event.target as HTMLElement).matches('[data-name]')) close(true)
  }
  window.addEventListener('keydown', onKey)

  render()
  document.body.append(sheet)
}
