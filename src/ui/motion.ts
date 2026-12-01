import { el } from './dom'

// Every number that shapes how cards move · tuned live with the hidden motion panel
export interface Motion {
  flyDuration: number
  flyTilt: number
  landScale: number
  bloomScale: number
  bloomDuration: number
  bloomDelay: number
  ease: string
}

export const EASES: Record<string, string> = {
  Cozy: 'cubic-bezier(0.22, 1, 0.36, 1)',
  Gentle: 'cubic-bezier(0.4, 0, 0.2, 1)',
  Floaty: 'cubic-bezier(0.16, 1, 0.3, 1)',
  Snappy: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
}

// Inder's tuned values · December 2026
export const DEFAULT_MOTION: Motion = {
  flyDuration: 420,
  flyTilt: 14,
  landScale: 1.03,
  bloomScale: 1.15,
  bloomDuration: 720,
  bloomDelay: 50,
  ease: EASES.Gentle,
}

const KEY = 'rangla.motion.v1'

function load(): Motion {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Motion>
    return { ...DEFAULT_MOTION, ...saved }
  } catch {
    return { ...DEFAULT_MOTION }
  }
}

export const motion: Motion = load()

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(motion))
  } catch {
    // Not saved · the values still apply until the page reloads
  }
}

interface Slider {
  key: keyof Omit<Motion, 'ease'>
  label: string
  min: number
  max: number
  step: number
  unit: string
}

const SLIDERS: Slider[] = [
  { key: 'flyDuration', label: 'Fly time', min: 150, max: 900, step: 10, unit: 'ms' },
  { key: 'flyTilt', label: 'Fly tilt', min: 0, max: 40, step: 1, unit: '°' },
  { key: 'landScale', label: 'Landing size', min: 1, max: 1.15, step: 0.005, unit: '×' },
  { key: 'bloomScale', label: 'Bloom size', min: 1, max: 3, step: 0.05, unit: '×' },
  { key: 'bloomDuration', label: 'Bloom time', min: 200, max: 1600, step: 20, unit: 'ms' },
  { key: 'bloomDelay', label: 'Bloom delay', min: 0, max: 800, step: 10, unit: 'ms' },
]

// The hidden tuning panel · Shift + M on a keyboard, or tap the rangla name on the home screen five times
export function openMotionPanel(preview: (card: HTMLElement) => void, sampleCard: string): void {
  if (document.querySelector('.tuner')) return

  const format = (s: Slider) => `${s.step < 1 ? Number(Number(motion[s.key]).toFixed(3)) : Math.round(Number(motion[s.key]))}${s.unit}`
  const panel = el(`
    <div class="tuner" role="dialog" aria-label="Motion tuning">
      <div class="tuner__head">
        <strong>Motion tuning</strong>
        <button class="icon-btn" data-tune="close" aria-label="Close">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </div>
      <div class="tuner__preview"><div class="tuner__stage">${sampleCard}</div></div>
      ${SLIDERS.map((s) => `
        <label class="tuner__row">
          <span>${s.label}</span>
          <input type="range" min="${s.min}" max="${s.max}" step="${s.step}" value="${motion[s.key]}" data-key="${s.key}" />
          <output data-out="${s.key}">${format(s)}</output>
        </label>`).join('')}
      <label class="tuner__row">
        <span>Easing</span>
        <select class="select" data-ease>
          ${Object.entries(EASES).map(([name, value]) => `<option value="${value}" ${motion.ease === value ? 'selected' : ''}>${name}</option>`).join('')}
        </select>
      </label>
      <div class="tuner__buttons">
        <button class="btn btn--primary" data-tune="test">Test</button>
        <button class="btn" data-tune="copy">Copy values</button>
        <button class="btn btn--ghost" data-tune="reset">Reset</button>
      </div>
    </div>`)

  const stage = panel.querySelector<HTMLElement>('.tuner__stage')!
  const test = () => preview(stage)

  panel.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement
    const key = input.dataset.key as Slider['key'] | undefined
    if (key) {
      motion[key] = Number(input.value)
      panel.querySelector(`[data-out="${key}"]`)!.textContent = format(SLIDERS.find((s) => s.key === key)!)
      save()
    }
  })

  panel.addEventListener('change', (event) => {
    const select = event.target as HTMLSelectElement
    if (select.dataset.ease !== undefined) {
      motion.ease = select.value
      save()
      test()
    } else {
      test()
    }
  })

  panel.addEventListener('click', async (event) => {
    const act = (event.target as HTMLElement).closest<HTMLElement>('[data-tune]')?.dataset.tune
    if (act === 'close') panel.remove()
    if (act === 'test') test()
    if (act === 'reset') {
      Object.assign(motion, DEFAULT_MOTION)
      save()
      panel.remove()
      openMotionPanel(preview, sampleCard)
    }
    if (act === 'copy') {
      const text = JSON.stringify(motion, null, 2)
      try {
        await navigator.clipboard.writeText(text)
        ;(event.target as HTMLElement).textContent = 'Copied'
      } catch {
        window.prompt('Copy these values', text)
      }
    }
  })

  document.body.append(panel)
  test()
}
