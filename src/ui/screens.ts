import { JODI_SIZES, type Rules } from '../engine/rules'
import { audio } from './audio'
import { avatarHTML } from './avatar'
import { cardHTML, shapeHTML } from './cards'
import { openHowTo } from './howto'
import type { Card } from '../engine/cards'
import { openLookSheet } from './look'
import { $, el, esc } from './dom'
import { prefs, savePrefs, type Settings } from './storage'
import { applyTheme } from './theme'
import { clearRejoin, dismissInstall, installDismissed, loadStats, type RejoinRecord } from './progress'
import { installKind, promptInstall } from './native'

export interface Screen {
  root: HTMLElement
  dispose?: () => void
}

const GEAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>'
const BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>'

export interface HomeActions {
  solo: () => void
  resume: (() => void) | null
  friends: () => void
  settings: () => void
  tune: () => void
  // A room game that may still be going · joins it again with the same seat
  rejoin?: { record: RejoinRecord; go: () => void } | null
}

const CROSS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'

// "Meera's room · ABC234" · back into a room game that may still be going
function rejoinHTML(record: RejoinRecord): string {
  return `
    <div class="rejoin">
      ${avatarHTML(record.hostAvatar)}
      <span class="rejoin__text">${esc(record.hostName)}’s room · ${esc(record.code)}<span>Your game may still be going</span></span>
      <button class="btn rejoin__go" data-act="rejoin">Rejoin</button>
      <button class="rejoin__x" data-act="rejoin-no" aria-label="Forget this room">${CROSS}</button>
    </div>`
}

// Your stats · kept only on this device
function openStats(): void {
  const s = loadStats()
  const rate = s.games ? Math.round((s.wins / s.games) * 100) : 0
  const sheet = el(`
    <div class="overlay" role="dialog" aria-modal="true" aria-label="Your stats">
      <div class="sheet">
        <h2 class="sheet__title">Your stats</h2>
        <div class="stats">
          <div class="stat"><b>${s.games}</b><span>Games played</span></div>
          <div class="stat"><b>${s.wins}</b><span>Wins · ${rate}%</span></div>
          <div class="stat"><b>${s.best}</b><span>Best win streak</span></div>
          <div class="stat"><b>${s.streak}</b><span>Current streak</span></div>
          ${s.recent.length ? `<div class="stat stat--wide"><span>Last ${s.recent.length} ${s.recent.length === 1 ? 'game' : 'games'}</span><span class="stat__bars" aria-label="${s.recent.filter(Boolean).length} wins">${s.recent.map((w) => `<i class="${w ? 'is-win' : ''}"></i>`).join('')}</span></div>` : ''}
          <div class="stat"><b>${s.runs}</b><span>Rangoli runs played</span></div>
          <div class="stat"><b>${s.jodiWins}</b><span>Jodi wins</span></div>
        </div>
        <p class="overlay__text">Kept only on this device</p>
        <button class="btn btn--primary" data-done>Close</button>
      </div>
    </div>`)
  sheet.addEventListener('click', (event) => {
    const target = event.target as HTMLElement
    if (target === sheet || target.closest('[data-done]')) sheet.remove()
  })
  document.body.append(sheet)
}

// Safari has no install button · three steps instead
function openIosInstall(): void {
  const sheet = el(`
    <div class="overlay" role="dialog" aria-modal="true" aria-label="Add Rangla to your home screen">
      <div class="sheet">
        <h2 class="sheet__title">Add Rangla to your home screen</h2>
        <ol class="ios-steps">
          <li><i>1</i>Tap the Share button at the bottom of Safari</li>
          <li><i>2</i>Scroll down and tap “Add to Home Screen”</li>
          <li><i>3</i>Tap Add · Rangla opens like an app, and updates arrive on their own</li>
        </ol>
        <button class="btn btn--primary" data-done>Got it</button>
      </div>
    </div>`)
  sheet.addEventListener('click', (event) => {
    const target = event.target as HTMLElement
    if (target === sheet || target.closest('[data-done]')) sheet.remove()
  })
  document.body.append(sheet)
}

// The fan of cards beside the name on wide screens
const FAN: Omit<Card, 'id'>[] = [
  { kind: 'number', colour: 'marigold', value: 7 },
  { kind: 'skip', colour: 'rani', value: null },
  { kind: 'holi', colour: null, value: null },
  { kind: 'number', colour: 'teal', value: 3 },
  { kind: 'reverse', colour: 'indigo', value: null },
]

export function homeScreen(actions: HomeActions): Screen {
  const root = el(`
    <main class="screen home">
      <header class="home__top">
        <button class="icon-btn" data-act="settings" aria-label="Settings">${GEAR}</button>
      </header>
      ${actions.rejoin ? rejoinHTML(actions.rejoin.record) : ''}
      <div class="home__brand">
        <div class="home__mark" aria-hidden="true">
          ${shapeHTML('marigold')}${shapeHTML('rani')}
          ${shapeHTML('teal')}${shapeHTML('indigo')}
        </div>
        <h1 class="home__name" data-act="name">rangla</h1>
        <p class="home__tag">A colourful card game for friends</p>
        <div class="home__fan" aria-hidden="true">${FAN.map((c, i) => cardHTML({ id: -200 - i, ...c })).join('')}</div>
      </div>

      <div class="home__form">
        <div class="field">
          <span class="field__label" id="name-label">Your name</span>
          <span class="field__row">
            <button type="button" class="avatar-edit" data-act="look" aria-label="Change your look">${avatarHTML(prefs.avatar)}<span class="avatar-edit__badge">${PENCIL}</span></button>
            <input class="field__input" name="name" aria-labelledby="name-label" maxlength="16" autocomplete="nickname" value="${esc(prefs.name)}" />
          </span>
        </div>
        ${actions.resume ? '<button class="btn btn--primary" data-act="resume">Continue last game</button>' : ''}
        <button class="btn ${actions.resume ? '' : 'btn--primary'}" data-act="solo">${actions.resume ? 'New solo game' : 'Play solo'}</button>
        <button class="btn" data-act="friends">Play with friends</button>
        <button class="btn btn--ghost home__howto" data-act="howto">How to play</button>
        <div data-stats></div>
        <div data-install></div>
      </div>
    </main>
  `)

  const input = root.querySelector('input')!
  const keepName = () => {
    prefs.name = input.value.trim().slice(0, 16) || 'You'
    savePrefs()
  }
  input.addEventListener('change', keepName)

  // Your stats in one quiet line, once you've played a round
  const stats = loadStats()
  if (stats.games > 0) {
    root.querySelector('[data-stats]')!.innerHTML = `<button class="stats-row" data-act="stats"><b>${stats.games}</b> ${stats.games === 1 ? 'game' : 'games'} · <b>${stats.wins}</b> ${stats.wins === 1 ? 'win' : 'wins'} · best streak <b>${stats.best}</b></button>`
  }

  // The install hint · only on the website, and only until it's dismissed
  const paintInstall = () => {
    const kind = installDismissed() ? null : installKind()
    root.querySelector('[data-install]')!.innerHTML = kind
      ? `<div class="install"><img src="./icons/icon-192.png" alt="" /><span>Add Rangla to your home screen</span><button class="btn btn--small" data-act="install">${kind === 'ios' ? 'How' : 'Install'}</button><button class="install__x" data-act="install-no" aria-label="Dismiss">${CROSS}</button></div>`
      : ''
  }
  paintInstall()
  window.addEventListener('rangla-installable', paintInstall)

  let nameTaps = 0
  let tapTimer: ReturnType<typeof setTimeout> | null = null

  root.addEventListener('click', (event) => {
    const act = (event.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act
    if (act === 'solo') {
      keepName()
      actions.solo()
    }
    if (act === 'resume' && actions.resume) {
      keepName()
      actions.resume()
    }
    if (act === 'settings') actions.settings()
    if (act === 'howto') openHowTo()
    if (act === 'rejoin' && actions.rejoin) {
      keepName()
      actions.rejoin.go()
    }
    if (act === 'rejoin-no') {
      clearRejoin()
      root.querySelector('.rejoin')?.remove()
    }
    if (act === 'stats') openStats()
    if (act === 'install') {
      if (installKind() === 'ios') openIosInstall()
      else void promptInstall().then(paintInstall)
    }
    if (act === 'install-no') {
      dismissInstall()
      paintInstall()
    }
    if (act === 'look') {
      event.preventDefault()
      openLookSheet(prefs.avatar, (code) => {
        prefs.avatar = code
        savePrefs()
        root.querySelector('.avatar-edit')!.innerHTML = `${avatarHTML(code)}<span class="avatar-edit__badge">${PENCIL}</span>`
      })
    }
    if (act === 'friends') {
      keepName()
      actions.friends()
    }
    if (act === 'name') {
      nameTaps++
      if (tapTimer) clearTimeout(tapTimer)
      tapTimer = setTimeout(() => (nameTaps = 0), 1200)
      if (nameTaps >= 5) {
        nameTaps = 0
        actions.tune()
      }
    }
  })

  return { root }
}

interface Option {
  value: string
  label: string
}

const toggle = (attr: string, key: string, label: string, hint: string, checked: boolean) => `
  <label class="rule">
    <span class="rule__text"><span class="rule__label">${label}</span>${hint ? `<span class="rule__hint">${hint}</span>` : ''}</span>
    <input type="checkbox" class="switch" ${attr}="${key}" ${checked ? 'checked' : ''} />
  </label>`

const select = (attr: string, key: string, label: string, options: Option[], value: string, hint = '') => `
  <label class="rule">
    <span class="rule__text"><span class="rule__label">${label}</span>${hint ? `<span class="rule__hint">${hint}</span>` : ''}</span>
    <select class="select" ${attr}="${key}">
      ${options.map((o) => `<option value="${o.value}" ${value === o.value ? 'selected' : ''}>${o.label}</option>`).join('')}
    </select>
  </label>`

const slider = (key: string, label: string, value: number) => `
  <label class="rule rule--slider">
    <span class="rule__label">${label}</span>
    <input type="range" class="range" min="0" max="1" step="0.05" value="${value}" data-setting="${key}" />
  </label>`

export function soloSetupScreen(actions: { back: () => void; start: () => void }): Screen {
  const r = prefs.rules
  const rule = (key: keyof Rules) => String(r[key])
  const root = el(`
    <main class="screen setup">
      <header class="bar">
        <button class="icon-btn" data-act="back" aria-label="Back">${BACK}</button>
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
        ${select('data-rule', 'botLevel', 'Bot skill', [
          { value: 'easy', label: 'Easy' },
          { value: 'medium', label: 'Medium' },
          { value: 'hard', label: 'Hard' },
        ], rule('botLevel'))}
      </section>

      ${rulesHTML(r)}

      <div class="setup__start">
        <p class="setup__note" data-jodi-note hidden>Jodi needs 4, 6 or 8 players · you plus 3, 5 or 7 bots</p>
        <button class="btn btn--primary" data-act="start">Start game</button>
      </div>
    </main>
  `)

  const bots = $(root, '[data-bots]')
  const note = $(root, '[data-jodi-note]')
  const start = $(root, '[data-act="start"]')
  const checkJodi = () => {
    const blocked = prefs.rules.jodi && !JODI_SIZES.includes(prefs.botCount + 1)
    note.hidden = !blocked
    start.setAttribute('aria-disabled', String(blocked))
  }

  root.addEventListener('click', (event) => {
    const act = (event.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act
    if (act === 'back') actions.back()
    if (act === 'less' || act === 'more') {
      prefs.botCount = Math.min(9, Math.max(1, prefs.botCount + (act === 'more' ? 1 : -1)))
      bots.textContent = String(prefs.botCount)
      savePrefs()
      checkJodi()
    }
    if (act === 'start' && start.getAttribute('aria-disabled') !== 'true') {
      savePrefs()
      actions.start()
    }
  })

  bindRules(root, prefs.rules, () => {
    savePrefs()
    checkJodi()
  })
  checkJodi()

  return { root }
}

// The house rules list · shared by the solo setup and the room lobby
export function rulesHTML(r: Rules): string {
  const rule = (key: keyof Rules) => String(r[key])
  return `
      <h2 class="group__title">House rules</h2>
      <section class="group">
        ${select('data-rule', 'handSize', 'Starting hand', [5, 6, 7, 8, 9, 10].map((n) => ({ value: String(n), label: `${n} cards` })), rule('handSize'))}
        ${select('data-rule', 'stacking', 'Stacking', [
          { value: 'off', label: 'Off' },
          { value: 'same', label: '+2 on +2, +4 on +4' },
          { value: 'mixed', label: 'Mix +2 and +4' },
        ], rule('stacking'))}
        ${toggle('data-rule', 'lastCardPenalty', 'Last card call', 'Forget to call and you draw 2', r.lastCardPenalty)}
        ${toggle('data-rule', 'playAfterDraw', 'Play what you draw', 'If the drawn card fits, play it straight away', r.playAfterDraw)}
        ${toggle('data-rule', 'drawUntilPlayable', 'Draw until you can play', 'Keep drawing instead of drawing one', r.drawUntilPlayable)}
        ${toggle('data-rule', 'sevenZero', '7 swaps · 0 passes', '7 swaps hands with a player, 0 passes every hand on', r.sevenZero)}
        ${toggle('data-rule', 'jumpIn', 'Jump-in', 'Play an identical card out of turn', r.jumpIn)}
        ${toggle('data-rule', 'wild4Challenge', 'Challenge a +4', 'Call a bluff when someone could have matched the colour', r.wild4Challenge)}
        ${select('data-rule', 'turnTimer', 'Turn timer', [
          { value: '0', label: 'Off' },
          { value: '15', label: '15 seconds' },
          { value: '30', label: '30 seconds' },
        ], rule('turnTimer'))}
        ${select('data-rule', 'mode', 'Game length', [
          { value: 'round', label: 'Single round' },
          { value: 'points', label: 'Play to a score' },
        ], rule('mode'))}
        ${select('data-rule', 'targetScore', 'Target score', ['100', '250', '500', '1000'].map((v) => ({ value: v, label: `${v} points` })), rule('targetScore'))}
      </section>

      <h2 class="group__title">Rangla rules</h2>
      <section class="group">
        ${toggle('data-rule', 'holi', 'Holi cards', 'Adds 4 Holi wilds · everyone passes a card on', r.holi)}
        ${select('data-rule', 'daya', 'Daya (mercy)', [
          { value: '0', label: 'Off' },
          { value: '20', label: 'Out at 20 cards' },
          { value: '25', label: 'Out at 25 cards' },
          { value: '30', label: 'Out at 30 cards' },
        ], rule('daya'))}
        ${toggle('data-rule', 'fastTable', 'Fast table', '5-second turns · a bot plays if time runs out', r.fastTable)}
        ${toggle('data-rule', 'jodi', 'Jodi (2v2)', 'Teams of two, partners sit opposite · needs 4, 6 or 8 players', r.jodi)}
        ${toggle('data-rule', 'rangoli', 'Rangoli run', 'Play 3 or more same-colour numbers in a row at once', r.rangoli)}
        ${toggle('data-rule', 'pairs', 'Pairs', 'Play two identical cards together · their effects add up', r.pairs)}
      </section>

`
}

// Keeps a rules object in step with the controls, and hides the target score unless playing to a score
export function bindRules(root: HTMLElement, rules: Rules, onChange: () => void): void {
  const target = root.querySelector<HTMLElement>('[data-rule="targetScore"]')?.closest<HTMLElement>('.rule')
  // The fast table sets its own 5-second timer, so the turn timer steps aside
  const timer = root.querySelector<HTMLElement>('[data-rule="turnTimer"]')?.closest<HTMLElement>('.rule')
  const sync = () => {
    target?.classList.toggle('is-hidden', rules.mode !== 'points')
    timer?.classList.toggle('is-hidden', rules.fastTable)
  }
  sync()
  root.addEventListener('change', (event) => {
    const input = event.target as HTMLInputElement | HTMLSelectElement
    const key = input.dataset.rule
    if (!key) return
    const record = rules as unknown as Record<string, unknown>
    if (input instanceof HTMLInputElement && input.type === 'checkbox') record[key] = input.checked
    else if (['handSize', 'turnTimer', 'targetScore', 'daya'].includes(key)) record[key] = Number(input.value)
    else record[key] = input.value
    sync()
    onChange()
  })
}

// The settings list · used as its own screen from home, and as a sheet during a game
export function settingsPanel(): HTMLElement {
  const s = prefs.settings
  const panel = el(`
    <div class="settings">
      <h2 class="group__title">Look</h2>
      <section class="group">
        ${select('data-setting', 'theme', 'Theme', [
          { value: 'system', label: 'Match device' },
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ], s.theme)}
        ${toggle('data-setting', 'animations', 'Animations', 'Cards fly, land and bloom', s.animations)}
        ${select('data-setting', 'handSort', 'Sort my hand', [
          { value: 'colour', label: 'By colour' },
          { value: 'number', label: 'By number' },
        ], s.handSort)}
        ${select('data-setting', 'cardSize', 'Card size', [
          { value: 'normal', label: 'Normal' },
          { value: 'large', label: 'Large' },
          { value: 'xl', label: 'Extra large' },
        ], s.cardSize)}
        ${select('data-setting', 'textSize', 'Text size', [
          { value: 'normal', label: 'Normal' },
          { value: 'large', label: 'Large' },
        ], s.textSize)}
        ${toggle('data-setting', 'leftHanded', 'Left-handed', 'Swaps Draw and Last card, and the icons over your hand', s.leftHanded)}
      </section>

      <h2 class="group__title">Sound</h2>
      <section class="group">
        ${toggle('data-setting', 'sound', 'Sound effects', '', s.sound)}
        ${slider('soundVolume', 'Effects volume', s.soundVolume)}
        ${toggle('data-setting', 'music', 'Music', 'Lo-fi café', s.music)}
        ${slider('musicVolume', 'Music volume', s.musicVolume)}
      </section>

      <h2 class="group__title">Play</h2>
      <section class="group">
        ${select('data-setting', 'botSpeed', 'Bot speed', [
          { value: 'relaxed', label: 'Relaxed' },
          { value: 'normal', label: 'Normal' },
          { value: 'fast', label: 'Fast' },
        ], s.botSpeed)}
        ${toggle('data-setting', 'turnAlert', 'Turn alert', 'A soft note and a buzz when it becomes your turn', s.turnAlert)}
        ${toggle('data-setting', 'showReactions', 'Reactions', 'Show the faces and phrases players send', s.showReactions)}
        ${toggle('data-setting', 'botReactions', 'Bots react', 'Bots send a reaction now and then', s.botReactions)}
        ${toggle('data-setting', 'tapTwice', 'Tap twice to play', 'On touch screens, the first tap lifts a card and the second plays it', s.tapTwice)}
        ${toggle('data-setting', 'autoCall', 'Auto-call last card', 'Solo games only · calls for you when you play down to one card', s.autoCall)}
      </section>
    </div>`)

  const update = (event: Event) => {
    const input = event.target as HTMLInputElement | HTMLSelectElement
    const key = input.dataset.setting as keyof Settings | undefined
    if (!key) return
    const settings = prefs.settings as unknown as Record<string, unknown>
    if (input instanceof HTMLInputElement && input.type === 'checkbox') settings[key] = input.checked
    else if (input instanceof HTMLInputElement && input.type === 'range') settings[key] = Number(input.value)
    else settings[key] = input.value
    savePrefs()
    applyTheme()
    audio.unlock()
    audio.apply()
    if (key === 'soundVolume') audio.play('tap')
    // The table re-lays itself out when sizes or hands change
    window.dispatchEvent(new Event('rangla-settings'))
  }
  panel.addEventListener('change', update)
  panel.addEventListener('input', (event) => {
    if ((event.target as HTMLInputElement).type === 'range') update(event)
  })
  return panel
}

export function settingsScreen(actions: { back: () => void }): Screen {
  const root = el(`
    <main class="screen setup">
      <header class="bar">
        <button class="icon-btn" data-act="back" aria-label="Back">${BACK}</button>
        <h1 class="bar__title">Settings</h1>
      </header>
    </main>`)
  root.append(
    settingsPanel(),
    el(`<p class="about">Rangla ${__APP_VERSION__} · open source, no ads, no tracking<br /><a href="https://github.com/paraminder-dhiman/rangla" target="_blank" rel="noopener">Source code on GitHub</a><br /><a class="support" href="${SUPPORT_URL}" target="_blank" rel="noopener">${HEART}Support Rangla</a></p>`),
  )
  root.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('[data-act="back"]')) actions.back()
  })
  return { root }
}

// Donations go through GitHub Sponsors · no fees on personal sponsorships
export const PENCIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>'

export const SUPPORT_URL = 'https://github.com/sponsors/paraminder-dhiman'
export const HEART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>'

export { BACK, GEAR, select, toggle }
