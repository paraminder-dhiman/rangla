import { Music } from './music'
import { prefs } from './storage'

// Every sound is made in code with the Web Audio API · no files, nothing to license, tiny download.
// Music and sound effects share the Lo-fi café instruments, so the whole game sounds like one piece.

export type SoundName = 'play' | 'draw' | 'deal' | 'turn' | 'call' | 'catch' | 'skip' | 'win' | 'tap'

// Notes from the café chords (D major 9) · effects pick from these so they always sit in key with the music
const CHORD = [62, 66, 69, 73, 76]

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
    const note = () => CHORD[Math.floor(Math.random() * CHORD.length)]

    switch (name) {
      case 'play':
        v.rim(t, 0.12)
        v.hiss(t, 0.09, 'bandpass', 1400, 0.1, 0.6)
        v.bell(t + 0.02, note() + 12, 0.05)
        break
      case 'draw':
        v.hiss(t, 0.12, 'highpass', 3500, 0.09)
        break
      case 'deal':
        v.hiss(t, 0.05, 'highpass', 4200, 0.05)
        break
      case 'turn':
        v.bell(t, 78, 0.07)
        v.bell(t + 0.15, 85, 0.06)
        break
      case 'call':
        v.bell(t, 81, 0.06)
        v.bell(t + 0.1, 88, 0.06)
        break
      case 'catch':
        v.bass(t, 38, 0.45, 0.28)
        v.rim(t, 0.14)
        v.bell(t + 0.1, 74, 0.05)
        break
      case 'skip':
        v.bell(t, 83, 0.05)
        v.bell(t + 0.13, 78, 0.05)
        break
      case 'win':
        v.keys(t, [62, 66, 69, 73, 76], 2.6, 0.14)
        ;[86, 90, 93, 97].forEach((n, i) => v.bell(t + 0.18 + i * 0.12, n, 0.05))
        break
      case 'tap':
        v.rim(t, 0.1)
        break
    }
  }
}

export const audio = new AudioEngine()
