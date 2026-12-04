import { askTutorial } from './screens'
import { DEFAULT_RULES } from '../engine/rules'
import { seedFrom } from '../engine/random'
import { dailyStreak, dailyToday, recordDaily, todayKey } from './progress'
import { clearRejoin, loadRejoin, saveRejoin } from './progress'
import { buildDeck } from '../engine/cards'
import type { Seat } from '../engine/state'
import { GameHost, type HostOptions, type HostSnapshot } from '../game/host'
import { APP_ID, cleanRoomCode, newRoomCode } from '../net/protocol'
import { RoomClient } from '../net/room-client'
import { RoomHost } from '../net/room-host'
import { openTrysteroRoom } from '../net/transport'
import { land } from './anim'
import { audio } from './audio'
import { pickAvatars } from './avatar'
import { cardHTML } from './cards'
import { openMotionPanel } from './motion'
import { installShapeMasks } from './shapes'
import { registerServiceWorker, setupBackButton, shareBase } from './native'
import { homeScreen, settingsScreen, soloSetupScreen, type Screen } from './screens'
import { clearSavedGame, loadSavedGame, prefs, saveGame, savePrefs } from './storage'
import { friendsScreen, LobbyScreen, roomLink } from './rooms'
import { dealDuration, speedFactor, TableScreen } from './table'
import { applyTheme } from './theme'

const BOT_NAMES = ['Aarav', 'Meera', 'Kabir', 'Zoya', 'Dev', 'Isha', 'Neel', 'Tara', 'Rohan']

// Swaps one screen for the next and tidies up after the old one
export function startApp(root: HTMLElement): void {
  applyTheme()
  installShapeMasks()
  void setupBackButton(root)
  void registerServiceWorker()
  let current: Screen | null = null
  let host: GameHost | null = null
  let room: RoomHost | null = null
  let client: RoomClient | null = null
  let stopClient: (() => void)[] = []

  // Sound can only start after the first tap or key press
  const unlock = () => audio.unlock()
  window.addEventListener('pointerdown', unlock, { once: true })
  window.addEventListener('keydown', unlock, { once: true })

  const show = (screen: Screen) => {
    current?.dispose?.()
    root.replaceChildren(screen.root)
    current = screen
    window.scrollTo(0, 0)
  }

  const hostOptions = (): HostOptions => ({
    botSpeed: speedFactor(),
    label: 'Solo game',
    dealHold: dealDuration,
    botReactions: () => prefs.settings.botReactions,
    onSave: (snapshot: HostSnapshot | null) => (snapshot ? saveGame(snapshot) : clearSavedGame()),
  })

  // Leaves any room we're in · hosting closes it for everyone
  const leaveRoom = () => {
    room?.close()
    room = null
    for (const stop of stopClient) stop()
    stopClient = []
    client?.leave()
    client = null
  }

  const home = () => {
    host?.destroy()
    host = null
    leaveRoom()
    if (location.hash) history.replaceState(null, '', location.pathname + location.search)
    const saved = loadSavedGame<HostSnapshot>()
    const rejoinable = loadRejoin()
    show(
      homeScreen({
        solo: setup,
        friends: () => friends(),
        resume: saved?.version === 1 ? () => resume(saved) : null,
        rejoin: rejoinable ? { record: rejoinable, go: () => void joinRoom(rejoinable.code, rejoinable.clientId) } : null,
        settings: () => show(settingsScreen({ back: home })),
        tune,
        daily: { today: dailyToday(), streak: dailyStreak(), play: playDaily },
      }),
    )
  }

  // The first solo game offers the guided game once
  const setup = () => {
    if (prefs.settings.tutorialDone) return show(soloSetupScreen({ back: home, start: play }))
    askTutorial(
      () => tutorial(),
      () => {
        prefs.settings.tutorialDone = true
        savePrefs()
        show(soloSetupScreen({ back: home, start: play }))
      },
    )
  }

  // One bot, five cards, classic rules, and tips as things happen · nothing is saved or counted
  const tutorial = () => {
    host?.destroy()
    const seats: Seat[] = [
      { id: 'me', name: prefs.name, avatar: prefs.avatar },
      { id: 'bot1', name: 'Meera', avatar: pickAvatars(1, [prefs.avatar])[0], isBot: true },
    ]
    host = new GameHost(seats, { ...DEFAULT_RULES, handSize: 5, botLevel: 'easy' }, { ...hostOptions(), onSave: undefined, label: 'Guided game' })
    show(new TableScreen(host, 'me', home, { solo: true, tutorial: true }))
  }
  window.addEventListener('rangla-tutorial', () => tutorial())

  // The daily deal · the same shuffle for everyone today, against the same three bots
  const playDaily = () => {
    const date = todayKey()
    if (dailyToday()) return
    host?.destroy()
    const names = ['Dadi', 'Chintu', 'Pinky']
    const looks = ['diamond-marigold-wink-none', 'square-teal-grin-cap', 'triangle-rani-happy-flower']
    const seats: Seat[] = [
      { id: 'me', name: prefs.name, avatar: prefs.avatar },
      ...names.map((name, i) => ({ id: `bot${i + 1}`, name, avatar: looks[i], isBot: true })),
    ]
    // Starting counts as today's try · leaving early is a loss
    recordDaily({ date, won: false, turns: 0 })
    host = new GameHost(seats, { ...DEFAULT_RULES, botLevel: 'medium' }, { ...hostOptions(), onSave: undefined, label: 'Daily deal', seed: seedFrom(`rangla-daily-${date}`) })
    show(new TableScreen(host, 'me', home, { solo: true, daily: date }))
  }

  const play = () => {
    const avatars = pickAvatars(prefs.botCount, [prefs.avatar])
    const seats: Seat[] = [
      { id: 'me', name: prefs.name, avatar: prefs.avatar },
      ...BOT_NAMES.slice(0, prefs.botCount).map((name, i) => ({ id: `bot${i + 1}`, name, avatar: avatars[i], isBot: true })),
    ]
    host?.destroy()
    clearSavedGame()
    host = new GameHost(seats, { ...prefs.rules }, hostOptions())
    show(new TableScreen(host, 'me', home, { solo: true }))
  }

  const resume = (snapshot: HostSnapshot) => {
    host?.destroy()
    try {
      host = GameHost.restore(snapshot, hostOptions())
      show(new TableScreen(host, 'me', home, { solo: true }))
    } catch {
      clearSavedGame()
      home()
    }
  }

  // ─── Rooms ───────────────────────────────────────────────────

  const friends = (prefill = '') => show(friendsScreen({ back: home, create: createRoom, join: joinRoom }, prefill))

  const createRoom = async () => {
    leaveRoom()
    const code = newRoomCode()
    let transport
    try {
      transport = await openTrysteroRoom(APP_ID, code)
    } catch {
      return friends()
    }
    const roomHost = new RoomHost(transport, {
      code,
      name: prefs.name,
      avatar: prefs.avatar,
      rules: { ...prefs.rules },
      pickBot: (taken) => {
        const used = new Set(room?.lobby.seats.map((s) => s.name))
        const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${used.size}`
        return { name, avatar: pickAvatars(1, taken)[0] }
      },
      hostOptions: () => ({ botSpeed: speedFactor(), dealHold: dealDuration, botReactions: () => prefs.settings.botReactions }),
    })
    room = roomHost
    history.replaceState(null, '', `#/room/${code}`)
    hostLobby(roomHost)
  }

  const hostLobby = (roomHost: RoomHost) => {
    const rules = { ...roomHost.lobby.rules }
    const lobby = new LobbyScreen(roomHost.code, {
      isHost: true,
      myId: () => roomHost.myId,
      link: roomLink(roomHost.code, shareBase()),
      leave: home,
      myLook: () => prefs.avatar,
      myName: () => prefs.name,
      changeLook: (code, name) => {
        prefs.avatar = code
        if (name) prefs.name = name
        savePrefs()
        roomHost.setLook(code, name)
      },
      rules,
      addBot: () => roomHost.addBot(),
      remove: (id) => roomHost.removeSeat(id),
      moveTeam: (id) => roomHost.moveTeam(id),
      rulesChanged: () => roomHost.setRules(rules),
      start: () => {
        const started = roomHost.start()
        if (started) show(new TableScreen(roomHost.link(() => hostLobby(roomHost)), roomHost.myId, home))
        return started
      },
    })
    const stop = roomHost.onLobby((state) => lobby.setLobby(state))
    show({ root: lobby.root, dispose: stop })
  }

  // Leaving a room on purpose forgets it · closing the app keeps it, so home can offer to rejoin
  const leaveForGood = () => {
    clearRejoin()
    home()
  }

  const joinRoom = async (code: string, seatId = clientId()) => {
    leaveRoom()
    let transport
    try {
      transport = await openTrysteroRoom(APP_ID, code)
    } catch {
      return friends(code)
    }
    // A refresh after rejoining keeps the same seat
    try {
      sessionStorage.setItem('rangla.client', seatId)
    } catch {
      // Storage blocked · the seat just won't survive a refresh
    }
    const joined = new RoomClient(transport, code, { clientId: seatId, name: prefs.name, avatar: prefs.avatar })
    client = joined
    history.replaceState(null, '', `#/room/${code}`)

    let lobby: LobbyScreen | null = null
    let playing = false
    const showLobby = () => {
      playing = false
      lobby = new LobbyScreen(code, {
        isHost: false,
        myId: () => joined.myId,
        link: roomLink(code, shareBase()),
        leave: leaveForGood,
        myLook: () => prefs.avatar,
        myName: () => prefs.name,
        changeLook: (look, name) => {
          prefs.avatar = look
          if (name) prefs.name = name
          savePrefs()
          joined.updateLook(look, name)
        },
      })
      if (joined.lobby) lobby.setLobby(joined.lobby)
      show(lobby)
    }
    const showTable = () => {
      if (playing || !joined.myId) return
      playing = true
      lobby = null
      show(new TableScreen(joined.link(), joined.myId, leaveForGood))
    }

    showLobby()
    stopClient.push(
      joined.onStatus((status) => {
        // Losing the host mid-game drops back to the lobby screen, which explains what happened
        if (playing && status.kind !== 'joined' && status.kind !== 'searching') showLobby()
        lobby?.showStatus(status)
      }),
      joined.onLobby((state) => {
        // Remember the room and its host, so home can offer to rejoin if the app closes
        const hostSeat = state.seats.find((s) => s.isHost)
        if (hostSeat) saveRejoin({ code, clientId: seatId, hostName: hostSeat.name, hostAvatar: hostSeat.avatar, at: Date.now() })
        if (state.phase === 'lobby' && playing) showLobby()
        lobby?.setLobby(state)
      }),
      joined.onGameStart(showTable),
    )
  }

  // Opening a shared link goes straight into that room
  const fromLink = (): boolean => {
    const match = location.hash.match(/^#\/room\/([A-Za-z0-9-]+)/)
    const code = match && cleanRoomCode(match[1])
    if (!code) return false
    void joinRoom(code)
    return true
  }

  // The hidden motion panel · previews a card landing on a small stage
  const tune = () => {
    const deck = buildDeck()
    const sample = () => deck[Math.floor(Math.random() * 100)]
    openMotionPanel((stage) => {
      stage.innerHTML = `<div class="tuner__card">${cardHTML(sample())}</div>`
      const card = stage.firstElementChild as HTMLElement
      const r = stage.getBoundingClientRect()
      land(card, new DOMRect(r.left - 140, r.top + 90, 60, 84))
    }, cardHTML(sample()))
  }

  window.addEventListener('keydown', (event) => {
    if (event.shiftKey && event.key.toLowerCase() === 'm' && !(event.target as HTMLElement).closest('input, select, textarea')) tune()
  })

  if (!fromLink()) home()
}

// One id per browser tab · lets a player who refreshes get their seat back
function clientId(): string {
  const key = 'rangla.client'
  let id = sessionStorage.getItem(key)
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
    sessionStorage.setItem(key, id)
  }
  return id
}
