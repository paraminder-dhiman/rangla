import { Music } from './music'
import { prefs } from './storage'

// Every sound is made in code with the Web Audio API · no files, nothing to license, tiny download.
// Music comes from music.ts, or from your own mp3 at public/audio/music.mp3 when "Your own track" is chosen.

export type SoundName = 'play' | 'draw' | 'turn' | 'call' | 'catch' | 'skip' | 'win' | 'tap'

class AudioEngine {
  private ctx: AudioContext | null = null
  private sfx: GainNode | null = null
  private music: GainNode | null = null
  private generator: Music | null = null
  private musicFile: HTMLAudioElement | null = null
  private playing: string | null = null

  // Browsers only allow sound after the player has tapped something
  unlock(): void {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!Ctx) return
      this.ctx = new Ctx()
      this.sfx = this.ctx.createGain()
      this.music = this.ctx.createGain()
      this.sfx.connect(this.ctx.destination)
      this.music.connect(this.ctx.destination)
      this.generator = new Music(this.ctx, this.music)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
    this.apply()
  }

  // Re-reads the settings · called whenever they change
  apply(): void {
    if (!this.ctx || !this.sfx || !this.music) return
    const s = prefs.settings
    this.sfx.gain.value = s.sound ? s.soundVolume * 0.5 : 0
    this.music.gain.value = s.music ? s.musicVolume * 0.55 : 0
    if (this.musicFile) this.musicFile.volume = s.music ? s.musicVolume * 0.6 : 0

    if (s.music) this.startMusic(s.musicStyle)
    else this.stopMusic()
  }

  play(name: SoundName): void {
    if (!this.ctx || !this.sfx || !prefs.settings.sound) return
    const t = this.ctx.currentTime
    switch (name) {
      case 'play':
        this.noise(t, 0.09, 2200, 0.5)
        this.tone(t + 0.02, 220, 0.12, 0.12, 'sine')
        break
      case 'draw':
        this.noise(t, 0.07, 3200, 0.35)
        break
      case 'turn':
        this.tone(t, 587.33, 0.5, 0.18, 'sine')
        this.tone(t + 0.12, 880, 0.6, 0.14, 'sine')
        break
      case 'call':
        this.tone(t, 659.25, 0.3, 0.16, 'triangle')
        this.tone(t + 0.1, 987.77, 0.4, 0.12, 'triangle')
        break
      case 'catch':
        this.tone(t, 330, 0.25, 0.18, 'triangle')
        this.tone(t + 0.12, 247, 0.35, 0.18, 'triangle')
        break
      case 'skip':
        this.tone(t, 392, 0.3, 0.12, 'sine')
        this.tone(t + 0.14, 294, 0.4, 0.12, 'sine')
        break
      case 'win':
        ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(t + i * 0.11, f, 0.9, 0.14, 'sine'))
        break
      case 'tap':
        this.tone(t, 880, 0.06, 0.05, 'sine')
        break
    }
  }

  private tone(at: number, freq: number, length: number, volume: number, type: OscillatorType): void {
    const ctx = this.ctx!
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(volume, at + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
    osc.connect(gain).connect(this.sfx!)
    osc.start(at)
    osc.stop(at + length + 0.05)
  }

  // A soft filtered hiss · sounds like a card sliding on felt
  private noise(at: number, length: number, cutoff: number, volume: number): void {
    const ctx = this.ctx!
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length)
    const source = ctx.createBufferSource()
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    source.buffer = buffer
    filter.type = 'lowpass'
    filter.frequency.value = cutoff
    gain.gain.value = volume
    source.connect(filter).connect(gain).connect(this.sfx!)
    source.start(at)
  }

  private startMusic(style: string): void {
    if (this.playing === style) return
    this.stopMusic()
    this.playing = style

    if (style === 'track') {
      this.musicFile ??= Object.assign(new Audio(`${import.meta.env.BASE_URL}audio/music.mp3`), { loop: true })
      this.musicFile.volume = prefs.settings.musicVolume * 0.6
      void this.musicFile.play().catch(() => undefined)
      return
    }
    this.generator?.start(style as 'cafe' | 'rangla' | 'kalimba')
  }

  private stopMusic(): void {
    this.playing = null
    this.generator?.stop()
    this.musicFile?.pause()
  }
}

export const audio = new AudioEngine()
