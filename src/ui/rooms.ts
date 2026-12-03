import qrcode from 'qrcode-generator'
import { JODI_SIZES, type Rules } from '../engine/rules'
import { MAX_SEATS, cleanRoomCode, type LobbyState } from '../net/protocol'
import type { ClientStatus } from '../net/room-client'
import { avatarHTML } from './avatar'
import { $, el, esc } from './dom'
import { BACK, bindRules, PENCIL, rulesHTML, select, type Screen } from './screens'
import { openLookSheet } from './look'

const QR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1"/><path d="M14 14h2.5v2.5H14zM18 18h2.5v2.5H18zM14 20.5h1M20.5 14v1"/></svg>'

// The room link as a QR code · drawn here, so no network is needed
function qrSVG(link: string): string {
  const code = qrcode(0, 'M')
  code.addData(link)
  code.make()
  return code.createSvgTag({ cellSize: 4, margin: 0, scalable: true })
}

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
  changeLook: (code: string, name?: string) => void
  myName: () => string
  myLook: () => string
  // Host only
  rules?: Rules
  addBot?: () => void
  remove?: (id: string) => void
  moveTeam?: (id: string) => void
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
  ['holi', 'Holi cards'],
  ['jodi', 'Jodi (2v2)'],
  ['rangoli', 'Rangoli run'],
  ['pairs', 'Pairs'],
]

function rulesSummary(r: Rules): string {
  const lines = [
    `${r.handSize} cards each`,
    r.stacking === 'off' ? 'No stacking' : r.stacking === 'same' ? 'Stack +2 on +2, +4 on +4' : 'Stack +2 and +4 together',
    ...RULE_NAMES.filter(([key]) => r[key]).map(([, name]) => name),
    r.fastTable ? 'Fast table · 5 second turns' : r.turnTimer ? `${r.turnTimer} second turns` : '',
    r.daya ? `Daya · out at ${r.daya} cards` : '',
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
            <button class="btn btn--small" data-act="qr" aria-expanded="false">${QR}<span>QR code</span></button>
          </div>
          <div class="qr" data-qr hidden>
            <div class="qr__box">${qrSVG(controls.link)}</div>
            <span>Scan with a phone camera to join</span>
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
    this.root.addEventListener('keydown', (event) => {
      const move = (event.target as HTMLElement).dataset?.move
      if (move && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault()
        controls.moveTeam?.(move)
      }
    })
    this.showStatus({ kind: host ? 'joined' : 'searching' })
  }

  setLobby(lobby: LobbyState): void {
    this.lobby = lobby
    const me = this.controls.myId()
    const host = this.controls.isHost
    const jodi = lobby.rules.jodi

    const count = $(this.root, '[data-count]')
    count.hidden = false
    count.textContent = `Players · ${lobby.seats.length} of ${MAX_SEATS}`
    const row = (s: LobbyState['seats'][number]) => {
        const tags = [s.isHost ? 'Host' : '', s.id === me ? 'You' : '', s.isBot ? 'Bot' : '', !s.connected && !s.isBot ? 'Reconnecting' : ''].filter(Boolean)
        const removable = host && !s.isHost
        const mine = s.id === me
        return `
          <div class="player ${jodi && host ? 'player--movable' : ''}" ${jodi && host ? `data-move="${s.id}" role="button" tabindex="0" aria-label="Move ${esc(s.name)} to the next jodi"` : ''}>
            ${mine
              ? `<button class="player__avatar player__avatar--me" data-act="look" aria-label="Change your look">${avatarHTML(s.avatar)}<span class="avatar-edit__badge">${PENCIL}</span></button>`
              : `<span class="player__avatar">${avatarHTML(s.avatar)}</span>`}
            ${mine
              ? `<button class="player__name player__name--me" data-act="look" aria-label="Change your name">${esc(s.name)}</button>`
              : `<span class="player__name">${esc(s.name)}</span>`}
            ${tags.map((t) => `<span class="tag">${t}</span>`).join('')}
            ${removable ? `<button class="icon-btn icon-btn--small" data-remove="${s.id}" aria-label="Remove ${esc(s.name)}">${REMOVE}</button>` : ''}
          </div>`
    }

    // With Jodi on, players show in their pairs · the host taps someone to move them to the next jodi
    const seatsEl = $(this.root, '[data-seats]')
    seatsEl.classList.toggle('jodis', jodi)
    if (jodi) {
      const teams = [...new Set(lobby.seats.map((s) => s.team))].sort((a, b) => a - b)
      seatsEl.innerHTML =
        teams
          .map((team, i) => `<div class="jodi"><h3 class="jodi__title">Jodi ${i + 1}</h3>${lobby.seats.filter((s) => s.team === team).map(row).join('')}</div>`)
          .join('') + (host ? '<p class="jodis__hint">Tap a player to move them to the next jodi</p>' : '')
    } else {
      seatsEl.innerHTML = lobby.seats.map(row).join('')
    }

    const bot = this.root.querySelector<HTMLElement>('[data-act="bot"]')
    if (bot) bot.toggleAttribute('hidden', lobby.seats.length >= MAX_SEATS)

    if (!host) $(this.root, '[data-rules]').innerHTML = `<h2 class="group__title">House rules</h2><section class="group group--pad">${rulesSummary(lobby.rules)}</section>`

    const count2 = lobby.seats.length
    const blocked = count2 < 2 ? 'Add a player or bot to start' : jodi && !JODI_SIZES.includes(count2) ? 'Jodi needs 4, 6 or 8 players' : ''
    $(this.root, '[data-start]').innerHTML = host
      ? `<button class="btn btn--primary" data-act="start" ${blocked ? 'aria-disabled="true"' : ''}>${blocked || 'Start game'}</button>`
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
    if (target.closest('[data-act="qr"]')) {
      const box = $(this.root, '[data-qr]')
      box.hidden = !box.hidden
      target.closest('[data-act]')?.setAttribute('aria-expanded', String(!box.hidden))
      return
    }
    const remove = target.closest<HTMLElement>('[data-remove]')?.dataset.remove
    if (remove) return this.controls.remove?.(remove)
    const move = target.closest<HTMLElement>('[data-move]')?.dataset.move
    if (move && !target.closest('[data-act="look"]')) return this.controls.moveTeam?.(move)

    const act = target.closest<HTMLElement>('[data-act]')?.dataset.act
    if (act === 'leave') this.controls.leave()
    if (act === 'look') openLookSheet(this.controls.myLook(), (code, name) => this.controls.changeLook(code, name), this.controls.myName())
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
