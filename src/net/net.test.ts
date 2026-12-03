import { afterEach, describe, expect, it, vi } from 'vitest'
import { chooseTurn } from '../bots/bot'
import type { HostUpdate } from '../game/host'
import { DEFAULT_RULES } from '../engine/rules'
import { cleanRoomCode, newRoomCode, PROTOCOL, readClientMessage } from './protocol'
import { RoomClient, type ClientStatus } from './room-client'
import { RoomHost } from './room-host'
import { MemoryNetwork } from './transport'
import { sanitizeAvatar } from '../ui/avatar'

const flush = async (times = 20) => {
  for (let i = 0; i < times; i++) await Promise.resolve()
}

function makeHost(network: MemoryNetwork) {
  let bots = 0
  return new RoomHost(network.join(), {
    code: 'ABC234',
    name: 'Inder',
    avatar: 'circle-teal',
    rules: { ...DEFAULT_RULES, botLevel: 'easy' },
    pickBot: () => ({ name: `Bot ${++bots}`, avatar: 'square-rani' }),
    hostOptions: () => ({ botSpeed: 0.01 }),
    takeoverMs: 50,
  })
}

const join = (network: MemoryNetwork, clientId: string, name: string) =>
  new RoomClient(network.join(), 'ABC234', { clientId, name, avatar: 'diamond-sky' })

afterEach(() => {
  vi.useRealTimers()
})

describe('room codes and messages', () => {
  it('makes readable six-letter codes and cleans typed ones', () => {
    const code = newRoomCode()
    expect(code).toMatch(/^[A-Z2-9]{6}$/)
    expect(cleanRoomCode(' abc-234 ')).toBe('ABC234')
    expect(cleanRoomCode('ABC1O0')).toBeNull()
  })

  it('rejects malformed messages from other devices', () => {
    expect(readClientMessage({ t: 'act', action: { type: 'hack' } })).toBeNull()
    expect(readClientMessage('nonsense')).toBeNull()
    const hello = readClientMessage({ t: 'hello', v: PROTOCOL, clientId: 'x', name: 'A'.repeat(50) })
    expect(hello && hello.t === 'hello' && hello.name.length).toBe(16)
  })
})

describe('rooms', () => {
  it('lets friends join the lobby and the host add bots', async () => {
    const network = new MemoryNetwork()
    const host = makeHost(network)
    const a = join(network, 'a', 'Meera')
    const b = join(network, 'b', 'Kabir')
    await flush()
    host.addBot()
    await flush()

    expect(host.lobby.seats.map((s) => s.name)).toEqual(['Inder', 'Meera', 'Kabir', 'Bot 1'])
    expect(a.lobby?.seats).toHaveLength(4)
    expect(b.myId).toBe('p2')
  })

  it('turns away a different version and anyone joining mid-game', async () => {
    const network = new MemoryNetwork()
    const host = makeHost(network)
    const statuses: ClientStatus[] = []
    const old = network.join()
    old.onMessage((data) => statuses.push(data as ClientStatus))
    old.send({ t: 'hello', v: PROTOCOL + 1, clientId: 'old', name: 'Old' })
    await flush()
    expect(JSON.stringify(statuses)).toContain('version')

    host.addBot()
    host.start()
    const late: ClientStatus[] = []
    join(network, 'late', 'Late').onStatus((s) => late.push(s))
    await flush()
    expect(late.at(-1)).toEqual({ kind: 'rejected', reason: 'started' })
    host.close()
  })

  it('plays a full game between a host, two friends and a bot', async () => {
    const network = new MemoryNetwork()
    const host = makeHost(network)
    const friends = [join(network, 'a', 'Meera'), join(network, 'b', 'Kabir')]
    await flush()
    host.addBot()
    host.start()

    // Every human plays like an easy bot, using only the view they were sent
    const views = new Map<string, HostUpdate>()
    const hostLink = host.link(() => undefined)
    hostLink.connect('host', (u) => views.set('host', u))
    const links = friends.map((f) => f.link())
    links.forEach((link, i) => link.connect('', (u) => views.set(friends[i].myId!, u)))
    await flush()

    let winner: string | null = null
    for (let step = 0; step < 4000 && !winner; step++) {
      for (const [id, update] of views) {
        const view = update.view
        if (view.winner) winner = view.winner
        if (winner || view.turn !== id) continue
        const action = chooseTurn(view, 'easy')
        if (id === 'host') hostLink.dispatch('host', action)
        else links[friends.findIndex((f) => f.myId === id)].dispatch(id, action)
      }
      await flush(4)
      if (!winner) await new Promise((r) => setTimeout(r, 1))
    }

    expect(winner).not.toBeNull()
    const sizes = [...views.values()].map((u) => u.view.players.reduce((n, p) => n + p.count, 0))
    expect(new Set(sizes).size).toBe(1)
    host.close()
  }, 30000)

  it('gives a dropped player their seat back, with a bot covering meanwhile', async () => {
    const network = new MemoryNetwork()
    const host = makeHost(network)
    const friend = join(network, 'a', 'Meera')
    await flush()
    host.start()
    await flush()

    friend.leave()
    await new Promise((r) => setTimeout(r, 400))
    expect(host.lobby.seats.find((s) => s.name === 'Meera')?.connected).toBe(false)

    const back = join(network, 'a', 'Meera')
    let started = false
    back.onGameStart(() => (started = true))
    await flush()
    expect(back.myId).toBe('p1')
    expect(started).toBe(true)
    expect(host.lobby.seats.find((s) => s.name === 'Meera')?.connected).toBe(true)
    host.close()
  })
})

describe('reactions', () => {
  it('sends reactions to the whole table and limits how often', async () => {
    const network = new MemoryNetwork()
    const host = makeHost(network)
    const a = join(network, 'a', 'Meera')
    const b = join(network, 'b', 'Kabir')
    await flush()
    host.start()
    await flush()

    const seenByHost: string[] = []
    const seenByB: string[] = []
    host.link(() => undefined).onReaction?.((from, reaction) => seenByHost.push(`${from}:${reaction}`))
    b.link().onReaction?.((from, reaction) => seenByB.push(`${from}:${reaction}`))

    const meera = a.myId!
    a.link().react?.(meera, 'bravo')
    a.link().react?.(meera, 'laugh') // too soon · dropped
    host.link(() => undefined).react?.('host', 'gg')
    await flush()

    expect(seenByHost.sort()).toEqual([`${meera}:bravo`, 'host:gg'].sort())
    expect(seenByB.sort()).toEqual([`${meera}:bravo`, 'host:gg'].sort())
    expect(readClientMessage({ t: 'react', reaction: 'shout' })).toBeNull()
    host.close()
  })
})

describe('looks', () => {
  it('reads old and new avatar codes and lets players change their look in the lobby', async () => {
    expect(sanitizeAvatar('circle-teal')).toBe('circle-teal-smile-none')
    expect(sanitizeAvatar('diamond-plum-cool-headphones')).toBe('diamond-plum-cool-headphones')
    expect(sanitizeAvatar('hexagon-teal')).toBeNull()
    expect(sanitizeAvatar('circle-teal-smile-jetpack')).toBeNull()

    const network = new MemoryNetwork()
    const host = makeHost(network)
    const a = join(network, 'a', 'Meera')
    await flush()
    a.updateLook('triangle-rani-wink-crown')
    host.setLook('square-sage-grin-cap')
    await flush()

    expect(host.lobby.seats.map((s) => s.avatar)).toEqual(['square-sage-grin-cap', 'triangle-rani-wink-crown'])

    // Names change the same way, and the guest sees the host's new name too
    a.updateLook('triangle-rani-wink-crown', 'Meeru')
    host.setLook('square-sage-grin-cap', 'Inder D')
    await flush()
    expect(host.lobby.seats.map((s) => s.name)).toEqual(['Inder D', 'Meeru'])
    expect(a.lobby?.seats.map((s) => s.name)).toEqual(['Inder D', 'Meeru'])
    host.close()
  })
})

describe('jodi rooms', () => {
  it('pairs players, lets the host swap them, and seats partners opposite', () => {
    const network = new MemoryNetwork()
    const host = makeHost(network)
    host.setRules({ ...DEFAULT_RULES, jodi: true })
    host.addBot()
    host.addBot()
    expect(host.start()).toBe(false) // three players can't make pairs
    host.addBot()
    const teams = () => Object.fromEntries(host.lobby.seats.map((s) => [s.name, s.team]))
    expect(teams()).toEqual({ Inder: 0, 'Bot 1': 0, 'Bot 2': 1, 'Bot 3': 1 })
    host.moveTeam('bot3')
    expect(teams()).toEqual({ Inder: 0, 'Bot 1': 1, 'Bot 2': 1, 'Bot 3': 0 })
    const order: string[] = []
    expect(host.start()).toBe(true)
    host.link(() => undefined).connect('host', (u) => {
      if (!order.length) order.push(...u.view.players.map((p) => p.name))
    })
    // Inder and Bot 3 are a jodi, so they sit opposite
    expect(order.indexOf('Bot 3') - order.indexOf('Inder')).toBe(2)
    host.close()
  })

  it('reads Holi passes from other devices', () => {
    expect(readClientMessage({ t: 'act', action: { type: 'holiPass', cardId: 4 } })).toEqual({ t: 'act', action: { type: 'holiPass', cardId: 4 } })
    expect(readClientMessage({ t: 'act', action: { type: 'holiPass' } })).toBeNull()
  })
})
