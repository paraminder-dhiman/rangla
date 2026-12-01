import type { Rules } from '../engine/rules'
import { $, el, esc } from './dom'
import { savePrefs, type Prefs } from './storage'

export interface Screen {
  root: HTMLElement
  dispose?: () => void
}

export function homeScreen(prefs: Prefs, actions: { solo: () => void }): Screen {
  const root = el(`
    <main class="screen home">
      <div class="home__brand">
        <div class="home__mark" aria-hidden="true">
          <span class="glyph glyph--marigold shape-circle"></span><span class="glyph glyph--rani shape-triangle"></span>
          <span class="glyph glyph--indigo shape-diamond"></span><span class="glyph glyph--teal shape-square"></span>
        </div>
        <h1 class="home__name">rangla</h1>
        <p class="home__tag">A colourful card game for friends</p>
      </div>

      <div class="home__form">
        <label class="field">
          <span class="field__label">Your name</span>
          <input class="field__input" name="name" maxlength="16" autocomplete="nickname" value="${esc(prefs.name)}" />
        </label>
        <button class="btn btn--primary" data-act="solo">Play solo</button>
        <button class="btn" data-act="friends" aria-describedby="friends-note">Play with friends</button>
        <p class="home__note" id="friends-note">Room codes arrive in the next build</p>
      </div>
    </main>
  `)

  const input = root.querySelector('input')!
  input.addEventListener('change', () => {
    prefs.name = input.value.trim().slice(0, 16) || 'You'
    savePrefs(prefs)
  })

  root.addEventListener('click', (event) => {
    const act = (event.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act
    if (act === 'solo') {
      prefs.name = input.value.trim().slice(0, 16) || 'You'
      savePrefs(prefs)
      actions.solo()
    }
    if (act === 'friends') $(root, '.home__note').classList.add('is-visible')
  })

  return { root }
}

interface Option {
  value: string
  label: string
}

const toggle = (key: keyof Rules, label: string, hint: string, rules: Rules) => `
  <label class="rule">
    <span class="rule__text"><span class="rule__label">${label}</span><span class="rule__hint">${hint}</span></span>
    <input type="checkbox" class="switch" data-rule="${key}" ${rules[key] ? 'checked' : ''} />
  </label>`

const select = (key: keyof Rules, label: string, options: Option[], rules: Rules) => `
  <label class="rule">
    <span class="rule__text"><span class="rule__label">${label}</span></span>
    <select class="select" data-rule="${key}">
      ${options.map((o) => `<option value="${o.value}" ${String(rules[key]) === o.value ? 'selected' : ''}>${o.label}</option>`).join('')}
    </select>
  </label>`

export function soloSetupScreen(prefs: Prefs, actions: { back: () => void; start: () => void }): Screen {
  const r = prefs.rules
  const root = el(`
    <main class="screen setup">
      <header class="bar">
        <button class="icon-btn" data-act="back" aria-label="Back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>
        </button>
        <h1 class="bar__title">Solo game</h1>
      </header>

      <section class="group">
        <div class="rule">
          <span class="rule__text"><span class="rule__label">Bots</span><span class="rule__hint">Players at the table besides you</span></span>
          <div class="stepper">
            <button class="stepper__btn" data-act="less" aria-label="Fewer bots">−</button>
            <output class="stepper__value" data-bots>${prefs.botCount}</output>
            <button class="stepper__btn" data-act="more" aria-label="More bots">+</button>
          </div>
        </div>
        ${select('botLevel', 'Bot skill', [
          { value: 'easy', label: 'Easy' },
          { value: 'medium', label: 'Medium' },
          { value: 'hard', label: 'Hard' },
        ], r)}
      </section>

      <h2 class="group__title">House rules</h2>
      <section class="group">
        ${select('handSize', 'Starting hand', [5, 6, 7, 8, 9, 10].map((n) => ({ value: String(n), label: `${n} cards` })), r)}
        ${select('stacking', 'Stacking', [
          { value: 'off', label: 'Off' },
          { value: 'same', label: '+2 on +2, +4 on +4' },
          { value: 'mixed', label: 'Mix +2 and +4' },
        ], r)}
        ${toggle('lastCardPenalty', 'Last card call', 'Forget to call and you draw 2', r)}
        ${toggle('playAfterDraw', 'Play what you draw', 'If the drawn card fits, play it straight away', r)}
        ${toggle('drawUntilPlayable', 'Draw until you can play', 'Keep drawing instead of drawing one', r)}
        ${toggle('sevenZero', '7 swaps · 0 passes', '7 swaps hands with a player, 0 passes every hand on', r)}
        ${toggle('jumpIn', 'Jump-in', 'Play an identical card out of turn', r)}
        ${toggle('wild4Challenge', 'Challenge a +4', 'Call a bluff when someone could have matched the colour', r)}
        ${select('turnTimer', 'Turn timer', [
          { value: '0', label: 'Off' },
          { value: '15', label: '15 seconds' },
          { value: '30', label: '30 seconds' },
        ], r)}
        ${select('mode', 'Game length', [
          { value: 'round', label: 'Single round' },
          { value: 'points', label: 'Play to a score' },
        ], r)}
        ${select('targetScore', 'Target score', ['100', '250', '500', '1000'].map((v) => ({ value: v, label: `${v} points` })), r)}
      </section>

      <div class="setup__start">
        <button class="btn btn--primary" data-act="start">Start game</button>
      </div>
    </main>
  `)

  const bots = $(root, '[data-bots]')
  const target = root.querySelector<HTMLElement>('[data-rule="targetScore"]')!.closest<HTMLElement>('.rule')!
  const syncTarget = () => target.classList.toggle('is-hidden', prefs.rules.mode !== 'points')
  syncTarget()

  root.addEventListener('click', (event) => {
    const act = (event.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act
    if (act === 'back') actions.back()
    if (act === 'less' || act === 'more') {
      prefs.botCount = Math.min(9, Math.max(1, prefs.botCount + (act === 'more' ? 1 : -1)))
      bots.textContent = String(prefs.botCount)
      savePrefs(prefs)
    }
    if (act === 'start') {
      savePrefs(prefs)
      actions.start()
    }
  })

  root.addEventListener('change', (event) => {
    const input = event.target as HTMLInputElement | HTMLSelectElement
    const key = input.dataset.rule as keyof Rules | undefined
    if (!key) return
    const rules = prefs.rules as unknown as Record<string, unknown>
    if (input instanceof HTMLInputElement && input.type === 'checkbox') rules[key] = input.checked
    else if (['handSize', 'turnTimer', 'targetScore'].includes(key)) rules[key] = Number(input.value)
    else rules[key] = input.value
    syncTarget()
    savePrefs(prefs)
  })

  return { root }
}
