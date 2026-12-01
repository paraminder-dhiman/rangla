import { Music } from './music'
import { prefs } from './storage'

// Every sound is made in code with the Web Audio API · no files, nothing to license, tiny download.
// Music and sound effects share the Lo-fi café instruments, so the whole game sounds like one piece.

export type SoundName = 'play' | 'draw' | 'deal' | 'turn' | 'call' | 'catch' | 'skip' | 'win' | 'tap' | 'pop'

// Alert notes come from the café chords (D major 9), so they always sit in key with the music

class AudioEngine {
  private ctx: AudioContext | null = null
  private sfx: GainNode | null = null
  private music: GainNode | null = null
  private band: Music | null = null
  private voice: Music | null = null
  private playing = false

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
      this.band = new Music(this.ctx, this.music)
      this.voice = new Music(this.ctx, this.sfx, true)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
    this.apply()
  }

  // Re-reads the settings · called whenever they change
  apply(): void {
    if (!this.ctx || !this.sfx || !this.music) return
    const s = prefs.settings
    this.sfx.gain.value = s.sound ? s.soundVolume * 1.4 : 0
    this.music.gain.value = s.music ? s.musicVolume * 0.55 : 0

    if (s.music && !this.playing) {
      this.band?.start('cafe')
      this.playing = true
    } else if (!s.music && this.playing) {
      this.band?.stop()
      this.playing = false
    }
  }

  play(name: SoundName): void {
    const v = this.voice
    if (!this.ctx || !v || !prefs.settings.sound) return
    const t = this.ctx.currentTime + 0.01

    switch (name) {
      // Cards sound like cards · paper and table, warmed up like the music
      case 'play':
        v.slide(t, 0.11, 2600, 900, 0.22)
        v.tap(t + 0.08, 0.32)
        break
      case 'draw':
        v.slide(t, 0.16, 800, 2200, 0.16)
        break
      case 'deal':
        v.slide(t, 0.06, 2200, 1200, 0.1)
        v.tap(t + 0.045, 0.12)
        break
      case 'skip':
        v.slide(t, 0.11, 2600, 900, 0.18)
        v.tap(t + 0.08, 0.3)
        v.note(t + 0.12, 69, 0.9, 0.08)
        break
      case 'catch':
        v.tap(t, 0.38)
        v.bass(t, 38, 0.45, 0.24)
        v.slide(t + 0.06, 0.2, 800, 2400, 0.14)
        break
      // Alerts use the café keys, soft and in key with the music
      case 'turn':
        v.note(t, 73, 1.1, 0.1)
        v.note(t + 0.16, 78, 1.3, 0.09)
        break
      case 'call':
        v.note(t, 76, 1, 0.1)
        v.note(t + 0.11, 81, 1.2, 0.1)
        break
      case 'win':
        v.keys(t, [62, 66, 69, 73, 76], 2.6, 0.14)
        ;[74, 78, 81, 85].forEach((n, i) => v.note(t + 0.2 + i * 0.13, n, 1.4, 0.08))
        break
      // A reaction floating up · a soft high key with a tiny tap under it
      case 'pop':
        v.tap(t, 0.08)
        v.note(t + 0.01, 81 + [0, 4, 7][Math.floor(Math.random() * 3)], 0.6, 0.06)
        break
      case 'tap':
        v.tap(t, 0.12)
        break
    }
  }
}

export const audio = new AudioEngine()
