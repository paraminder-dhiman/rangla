// A transport moves messages between devices in one room · Trystero in the app, an in-memory version in tests

export interface Transport {
  send(data: unknown, to?: string): void
  onMessage(listener: (data: unknown, from: string) => void): void
  onJoin(listener: (peer: string) => void): void
  onLeave(listener: (peer: string) => void): void
  close(): void
}

interface ActionChannel {
  send(data: unknown, options?: { target?: string | null }): Promise<void>
  onMessage(handler: (data: unknown, context: { peerId: string }) => void): () => void
}

// Trystero finds the other devices through public Nostr relays, then everything goes directly between them over WebRTC.
// It is loaded only when a room is opened, so solo play never touches the network.
export async function openTrysteroRoom(appId: string, code: string): Promise<Transport> {
  const { joinRoom } = await import('trystero')
  const room = joinRoom({ appId, identity: 'none' }, `room-${code}`)
  const channel = room.makeAction('msg') as unknown as ActionChannel

  return {
    send(data, to) {
      void channel.send(data, { target: to ?? null }).catch(() => undefined)
    },
    onMessage(listener) {
      channel.onMessage((data, context) => listener(data, context.peerId))
    },
    onJoin(listener) {
      room.onPeerJoin(({ peerId }) => listener(peerId))
    },
    onLeave(listener) {
      room.onPeerLeave(({ peerId }) => listener(peerId))
    },
    close() {
      void room.leave()
    },
  }
}

// An in-memory room for tests · every peer sees every other peer straight away
export class MemoryNetwork {
  private peers = new Map<string, MemoryPeer>()
  private count = 0

  join(): Transport {
    const id = `peer${++this.count}`
    const peer = new MemoryPeer(id, this)
    for (const other of this.peers.values()) {
      queueMicrotask(() => {
        other.joined(id)
        peer.joined(other.id)
      })
    }
    this.peers.set(id, peer)
    return peer
  }

  deliver(from: string, data: unknown, to?: string): void {
    const copy = JSON.parse(JSON.stringify(data)) as unknown
    for (const peer of this.peers.values()) {
      if (peer.id === from || (to && peer.id !== to)) continue
      queueMicrotask(() => peer.receive(copy, from))
    }
  }

  drop(id: string): void {
    this.peers.delete(id)
    for (const peer of this.peers.values()) queueMicrotask(() => peer.left(id))
  }
}

class MemoryPeer implements Transport {
  readonly id: string
  private readonly network: MemoryNetwork
  private messageListeners: ((data: unknown, from: string) => void)[] = []
  private joinListeners: ((peer: string) => void)[] = []
  private leaveListeners: ((peer: string) => void)[] = []

  constructor(id: string, network: MemoryNetwork) {
    this.id = id
    this.network = network
  }

  send(data: unknown, to?: string): void {
    this.network.deliver(this.id, data, to)
  }
  onMessage(listener: (data: unknown, from: string) => void): void {
    this.messageListeners.push(listener)
  }
  onJoin(listener: (peer: string) => void): void {
    this.joinListeners.push(listener)
  }
  onLeave(listener: (peer: string) => void): void {
    this.leaveListeners.push(listener)
  }
  close(): void {
    this.network.drop(this.id)
  }
  receive(data: unknown, from: string): void {
    this.messageListeners.forEach((l) => l(data, from))
  }
  joined(peer: string): void {
    this.joinListeners.forEach((l) => l(peer))
  }
  left(peer: string): void {
    this.leaveListeners.forEach((l) => l(peer))
  }
}
