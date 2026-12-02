import type { Rules } from '../engine/rules'
import { MAX_SEATS, cleanRoomCode, type LobbyState } from '../net/protocol'
import type { ClientStatus } from '../net/room-client'
import { avatarHTML } from './avatar'
import { $, el, esc } from './dom'
import { BACK, bindRules, PENCIL, rulesHTML, select, type Screen } from './screens'
import { openLookSheet } from './look'

const SHARE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13"/></svg>'
const COPY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>'
const REMOVE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'

// Links open the web version, which works on every device · the app passes its own address when it has one
export function roomLink(code: string, base: string): string {
  return `${base.replace(/#.*$/, '').replace(/\/?$/, '/')}#/room/${code}`
}

export function friendsScreen(actions: { back: () => void; create: () => void; join: (code: string) => void }, prefill = ''): Screen {
  const root = el(`
    <main class="screen setup">
      <header class="bar">
        <button class="icon-btn" data-act="back" aria-label="Back">${BACK}</button>
        <h1 class="bar__title">Play with friends</h1>
      </header>

      <section class="group group--pad">
        <h2 class="group__heading">Start a room</h2>
        <p class="rule__hint">You'll get a code and a link to send to friends. Games run directly between your devices.</p>
        <button class="btn btn--primary" data-act="create">Create a room</button>
      </section>

      <section class="group group--pad">
        <h2 class="group__heading">Join a room</h2>
        <label class="field">
          <span class="field__label">Room code</span>
          <input class="field__input field__input--code" name="code" maxlength="7" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="K4Q2PX" value="${esc(prefill)}" />
        </label>
        <p class="field__error" data-error role="alert"></p>
        <button class="btn" data-act="join">Join</button>
      </section>
    </main>`)

  const input = root.querySelector('input')!
  const error = $(root, '[data-error]')
  const tryJoin = () => {
    const code = cleanRoomCode(input.value)
    if (!code) {
      error.textContent = 'Room codes are 6 letters and numbers'
      return
    }
    actions.join(code)
  }
  input.addEventListener('input', () => {
    error.textContent = ''
    input.value = input.value.toUpperCase()
  })
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') tryJoin()
  })
  root.addEventListener('click', (event) => {
    const act = (event.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act
    if (act === 'back') actions.back()
    if (act === 'create') actions.create()
    if (act === 'join') tryJoin()
  })
  return { root }
}

export interface LobbyControls {
  isHost: boolean
  myId: () => string | null
  link: string
  leave: () => void
  changeLook: (code: string) => void
  myLook: () => string
  // Host only
  rules?: Rules
  addBot?: () => void
  remove?: (id: string) => void
  rulesChanged?: () => void
  start?: () => boolean
}

const RULE_NAMES: [keyof Rules, string][] = [
  ['lastCardPenalty', 'Last card call'],
  ['playAfterDraw', 'Play what you draw'],
  ['drawUntilPlayable', 'Draw until you can play'],
  ['sevenZero', '7 swaps · 0 passes'],
  ['jumpIn', 'Jump-in'],
  ['wild4Challenge', 'Challenge a +4'],
]

function rulesSummary(r: Rules): string {
  const lines = [
    `${r.handSize} cards each`,
    r.stacking === 'off' ? 'No stacking' : r.stacking === 'same' ? 'Stack +2 on +2, +4 on +4' : 'Stack +2 and +4 together',
    ...RULE_NAMES.filter(([key]) => r[key]).map(([, name]) => name),
    r.turnTimer ? `${r.turnTimer} second turns` : '',
    r.mode === 'points' ? `Play to ${r.targetScore} points` : 'Single round',
    `${r.botLevel[0].toUpperCase()}${r.botLevel.slice(1)} bots`,
  ].filter(Boolean)
  return `<ul class="summary">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`
}

export class LobbyScreen implements Screen {
  root: HTMLElement
  private readonly controls: LobbyControls
  private readonly code: string
  private lobby: LobbyState | null = null

  constructor(code: string, controls: LobbyControls) {
    this.code = code
    this.controls = controls
    const host = controls.isHost
    this.root = el(`
      <main class="screen setup lobby">
        <header class="bar">
          <button class="icon-btn" data-act="leave" aria-label="Leave room">${BACK}</button>
          <h1 class="bar__title">${host ? 'Your room' : 'Room'}</h1>
        </header>

        <section class="code-card">
          <span class="code-card__label">Room code</span>
          <span class="code-card__code" aria-label="Room code ${[...code].join(' ')}">${code}</span>
          <div class="code-card__actions">
            <button class="btn btn--small" data-act="copy">${COPY}<span>Copy link</span></button>
            ${'share' in navigator ? `<button class="btn btn--small" data-act="share">${SHARE}<span>Share</span></button>` : ''}
          </div>
        </section>

        <div data-status></div>

        <h2 class="group__title" data-count hidden>Players</h2>
        <section class="group" data-seats></section>
        ${host ? '<button class="btn btn--dashed" data-act="bot">Add a bot</button>' : ''}

        <div data-rules></div>

        <div class="setup__start" data-start></div>
      </main>`)

    if (host && controls.rules) {
      const rules = controls.rules
      $(this.root, '[data-rules]').innerHTML = `
        <h2 class="group__title">Bots</h2>
        <section class="group">${select('data-rule', 'botLevel', 'Bot skill', [
          { value: 'easy', label: 'Easy' },
          { value: 'medium', label: 'Medium' },
          { value: 'hard', label: 'Hard' },
        ], rules.botLevel)}</section>
        ${rulesHTML(rules)}`
      bindRules(this.root, rules, () => controls.rulesChanged?.())
    }

    this.root.addEventListener('click', (event) => this.click(event))
    this.showStatus({ kind: host ? 'joined' : 'searching' })
  }

  setLobby(lobby: LobbyState): void {
    this.lobby = lobby
    const me = this.controls.myId()
    const host = this.controls.isHost

    const count = $(this.root, '[data-count]')
    count.hidden = false
    count.textContent = `Players · ${lobby.seats.length} of ${MAX_SEATS}`
    $(this.root, '[data-seats]').innerHTML = lobby.seats
      .map((s) => {
        const tags = [s.isHost ? 'Host' : '', s.id === me ? 'You' : '', s.isBot ? 'Bot' : '', !s.connected && !s.isBot ? 'Reconnecting' : ''].filter(Boolean)
        const removable = host && !s.isHost
        const mine = s.id === me
        return `
          <div class="player">
            ${mine
              ? `<button class="player__avatar player__avatar--me" data-act="look" aria-label="Change your look">${avatarHTML(s.avatar)}<span class="avatar-edit__badge">${PENCIL}</span></button>`
              : `<span class="player__avatar">${avatarHTML(s.avatar)}</span>`}
            <span class="player__name">${esc(s.name)}</span>
            ${tags.map((t) => `<span class="tag">${t}</span>`).join('')}
            ${removable ? `<button class="icon-btn icon-btn--small" data-remove="${s.id}" aria-label="Remove ${esc(s.name)}">${REMOVE}</button>` : ''}
          </div>`
      })
      .join('')

    const bot = this.root.querySelector<HTMLElement>('[data-act="bot"]')
    if (bot) bot.toggleAttribute('hidden', lobby.seats.length >= MAX_SEATS)

    if (!host) $(this.root, '[data-rules]').innerHTML = `<h2 class="group__title">House rules</h2><section class="group group--pad">${rulesSummary(lobby.rules)}</section>`

    $(this.root, '[data-start]').innerHTML = host
      ? `<button class="btn btn--primary" data-act="start" ${lobby.seats.length < 2 ? 'aria-disabled="true"' : ''}>${lobby.seats.length < 2 ? 'Add a player or bot to start' : 'Start game'}</button>`
      : '<p class="waiting">Waiting for the host to start</p>'
  }

  showStatus(status: ClientStatus): void {
    const box = $(this.root, '[data-status]')
    const messages: Partial<Record<ClientStatus['kind'], string>> = {
      searching: `Looking for room ${this.code}`,
      timeout: "Couldn't find that room. Check the code, and make sure the host still has the room open.",
      lost: 'Lost the connection to the host.',
      closed: 'The host closed the room.',
    }
    let text = messages[status.kind] ?? ''
    if (status.kind === 'rejected') {
      text = {
        full: 'This room is full.',
        started: 'This game has already started.',
        version: 'Your app and the host’s app are different versions. Update both to the latest.',
        update: 'There’s a newer version of Rangla. Update the app to join this room.',
        kicked: 'The host removed you from the room.',
      }[status.reason]
    }
    const searching = status.kind === 'searching'
    box.innerHTML = text ? `<p class="notice ${searching ? 'notice--soft' : ''}">${searching ? '<span class="spinner" aria-hidden="true"></span>' : ''}${esc(text)}</p>` : ''
  }

  private async click(event: Event): Promise<void> {
    const target = event.target as HTMLElement
    const remove = target.closest<HTMLElement>('[data-remove]')?.dataset.remove
    if (remove) return this.controls.remove?.(remove)

    const act = target.closest<HTMLElement>('[data-act]')?.dataset.act
    if (act === 'leave') this.controls.leave()
    if (act === 'look') openLookSheet(this.controls.myLook(), (code) => this.controls.changeLook(code))
    if (act === 'bot') this.controls.addBot?.()
    if (act === 'start' && target.closest('[aria-disabled="true"]') === null) this.controls.start?.()
    if (act === 'copy') {
      const button = target.closest<HTMLElement>('[data-act="copy"]')!
      try {
        await navigator.clipboard.writeText(this.controls.link)
        button.querySelector('span')!.textContent = 'Copied'
        setTimeout(() => (button.querySelector('span')!.textContent = 'Copy link'), 1600)
      } catch {
        window.prompt('Copy this link', this.controls.link)
      }
    }
    if (act === 'share') {
      void navigator.share?.({ title: 'Play Rangla with me', text: `Join my Rangla room · code ${this.code}`, url: this.controls.link }).catch(() => undefined)
    }
  }

  get current(): LobbyState | null {
    return this.lobby
  }
}
