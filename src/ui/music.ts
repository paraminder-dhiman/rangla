// Generative background music · made live in code with the Web Audio API, so there are no files or licences.
// The Lo-fi café style runs on a tiny sequencer: 16 steps a bar, 4 bars that loop with small random changes.
// The same instruments also play the sound effects, so the whole game shares one sound.

export type GeneratedStyle = 'cafe'

interface Style {
  bpm: number
  swing: number
  chords: number[][]
  bass: number[]
  scale: number[]
  crackle: number
  step: (m: Music, t: number, beat: number, bar: number) => void
}

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12)
// A gentle soft-clip · warms things up without audible distortion
const TAPE_CURVE = (() => {
  const curve = new Float32Array(1024)
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1
    curve[i] = Math.tanh(x * 1.8) / Math.tanh(1.8)
  }
  return curve
})()

const rnd = (spread: number) => 1 + (Math.random() * 2 - 1) * spread
const maybe = (p: number) => Math.random() < p

const STYLES: Record<GeneratedStyle, Style> = {
  // Lo-fi café · warm electric piano, brushed beat, round bass, a little vinyl crackle
  cafe: {
    bpm: 76,
    swing: 0.2,
    chords: [
      [50, 54, 57, 61, 64],
      [47, 50, 54, 57, 61],
      [43, 47, 50, 54, 57],
      [45, 55, 61, 66],
    ],
    bass: [38, 35, 31, 33],
    scale: [62, 64, 66, 69, 71, 74, 76, 78],
    crackle: 0.05,
    step(m, t, beat, bar) {
      const chord = this.chords[bar]
      if (beat === 0) m.keys(t, chord, 2.8, 0.085)
      if (beat === 10) m.keys(t, chord.slice(1), 1.4, 0.04)
      if (beat === 0 || beat === 7 || (beat === 10 && maybe(0.6))) m.kick(t, beat === 0 ? 0.5 : 0.32)
      if (beat === 4 || beat === 12) m.snare(t, 0.16)
      if (beat % 2 === 0) m.hat(t, beat % 4 === 0 ? 0.05 : 0.03)
      if (beat === 0) m.bass(t, this.bass[bar], 0.9, 0.22)
      if (beat === 10) m.bass(t, this.bass[bar] + (maybe(0.5) ? 12 : 7), 0.45, 0.15)
      if (beat % 2 === 0 && beat > 0 && maybe(0.18)) m.bell(t, this.scale[Math.floor(Math.random() * this.scale.length)], 0.05)
    },
  }
}

export class Music {
  private readonly ctx: AudioContext
  private readonly bus: GainNode
  private readonly echo: GainNode
  private readonly noise: AudioBuffer
  private crackle: AudioBufferSourceNode | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private style: Style | null = null
  private next = 0
  private stepIndex = 0

  // live = true for sound effects · the bus is open straight away instead of fading in with the music
  constructor(ctx: AudioContext, output: AudioNode, live = false) {
    this.ctx = ctx

    // Everything passes through a gentle low-pass for warmth, with a soft echo for the melodic parts
    const warmth = ctx.createBiquadFilter()
    warmth.type = 'lowpass'
    warmth.frequency.value = 5200
    warmth.connect(output)

    this.bus = ctx.createGain()
    this.bus.gain.value = live ? 1 : 0
    this.bus.connect(warmth)

    const delay = ctx.createDelay(1)
    delay.delayTime.value = 0.34
    const feedback = ctx.createGain()
    feedback.gain.value = 0.28
    const wet = ctx.createGain()
    wet.gain.value = 0.22
    this.echo = ctx.createGain()
    this.echo.connect(delay)
    delay.connect(feedback).connect(delay)
    delay.connect(wet).connect(this.bus)

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = this.noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }

  start(name: GeneratedStyle): void {
    this.stop()
    this.style = STYLES[name]
    this.next = this.ctx.currentTime + 0.1
    this.stepIndex = 0
    this.bus.gain.cancelScheduledValues(this.ctx.currentTime)
    this.bus.gain.setValueAtTime(0, this.ctx.currentTime)
    this.bus.gain.linearRampToValueAtTime(1, this.ctx.currentTime + 2)
    if (this.style.crackle > 0) this.startCrackle(this.style.crackle)
    this.timer = setInterval(() => this.tick(), 50)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.crackle?.stop()
    this.crackle = null
    this.style = null
  }

  // Looks a little ahead and books every note that falls inside that window
  private tick(): void {
    const style = this.style
    if (!style || this.ctx.state !== 'running') return
    const stepLength = 60 / style.bpm / 4
    while (this.next < this.ctx.currentTime + 0.25) {
      const beat = this.stepIndex % 16
      const bar = Math.floor(this.stepIndex / 16) % style.chords.length
      const swing = beat % 2 === 1 ? stepLength * style.swing : 0
      const humanise = (Math.random() - 0.5) * 0.008
      style.step(this, this.next + swing + humanise, beat, bar)
      this.next += stepLength
      this.stepIndex = (this.stepIndex + 1) % (16 * style.chords.length)
    }
  }

  // ─── Instruments ──────────────────────────────────────────────

  private env(t: number, peak: number, attack: number, length: number): GainNode {
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(peak * rnd(0.1), t + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
    return gain
  }

  private osc(t: number, type: OscillatorType, freq: number, length: number, into: AudioNode): OscillatorNode {
    const osc = this.ctx.createOscillator()
    osc.type = type
    osc.frequency.value = freq
    osc.connect(into)
    osc.start(t)
    osc.stop(t + length + 0.05)
    return osc
  }

  hiss(t: number, length: number, type: BiquadFilterType, freq: number, peak: number, q = 0.7): void {
    const source = this.ctx.createBufferSource()
    source.buffer = this.noise
    const filter = this.ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = freq
    filter.Q.value = q
    const gain = this.env(t, peak, 0.002, length)
    source.connect(filter).connect(gain).connect(this.bus)
    source.start(t, Math.random() * 0.8, length + 0.05)
  }

  keys(t: number, notes: number[], length: number, peak: number): void {
    const filter = this.ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 2200
    filter.connect(this.bus)
    filter.connect(this.echo)
    for (const note of notes) {
      const gain = this.env(t, peak / notes.length * 2.2, 0.02, length)
      gain.connect(filter)
      this.osc(t, 'sine', midi(note), length, gain).detune.value = (Math.random() - 0.5) * 8
      const shimmer = this.env(t, peak / notes.length * 0.5, 0.01, length * 0.4)
      shimmer.connect(filter)
      this.osc(t, 'sine', midi(note) * 2, length * 0.4, shimmer)
    }
  }

  bell(t: number, note: number, peak: number): void {
    const gain = this.env(t, peak, 0.005, 1.4)
    gain.connect(this.bus)
    gain.connect(this.echo)
    this.osc(t, 'sine', midi(note), 1.4, gain)
    const top = this.env(t, peak * 0.3, 0.003, 0.4)
    top.connect(this.bus)
    this.osc(t, 'sine', midi(note) * 3, 0.4, top)
  }

  bass(t: number, note: number, length: number, peak: number): void {
    const filter = this.ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 520
    filter.connect(this.bus)
    const gain = this.env(t, peak, 0.012, length)
    gain.connect(filter)
    this.osc(t, 'sine', midi(note), length, gain)
    this.osc(t, 'triangle', midi(note), length, gain)
  }

  kick(t: number, peak: number): void {
    const gain = this.env(t, peak, 0.003, 0.38)
    gain.connect(this.bus)
    const osc = this.osc(t, 'sine', 110, 0.38, gain)
    osc.frequency.setValueAtTime(115, t)
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.14)
  }

  snare(t: number, peak: number): void {
    this.hiss(t, 0.2, 'bandpass', 1800, peak, 0.6)
    const gain = this.env(t, peak * 0.5, 0.002, 0.09)
    gain.connect(this.bus)
    this.osc(t, 'sine', 190, 0.09, gain)
  }

  hat(t: number, peak: number): void {
    this.hiss(t, 0.035, 'highpass', 7500, peak)
  }

  rim(t: number, peak: number): void {
    this.hiss(t, 0.03, 'bandpass', 2600, peak, 3)
  }

  // Card sounds · a real card is a short brush of paper and a soft tap on the table.
  // Here that noise goes through a warm low-pass and a gentle tape saturation, the same treatment as the café drums.

  // Paper brushing past paper · the filter sweeps so it moves, instead of sounding like static
  slide(t: number, length: number, from: number, to: number, peak: number): void {
    const source = this.ctx.createBufferSource()
    source.buffer = this.noise
    const band = this.ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.Q.value = 0.9
    band.frequency.setValueAtTime(from * rnd(0.12), t)
    band.frequency.exponentialRampToValueAtTime(to * rnd(0.12), t + length)
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(peak * rnd(0.12), t + length * 0.35)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
    gain.connect(this.bus)
    source.connect(band).connect(this.tape(gain))
    source.start(t, Math.random() * 0.8, length + 0.05)
  }

  // A card landing on felt · a dull thump with a little paper on top
  tap(t: number, peak: number): void {
    const body = this.env(t, peak, 0.002, 0.07)
    body.connect(this.bus)
    const osc = this.osc(t, 'sine', 170, 0.07, body)
    osc.frequency.setValueAtTime(170 * rnd(0.08), t)
    osc.frequency.exponentialRampToValueAtTime(85, t + 0.06)

    const source = this.ctx.createBufferSource()
    source.buffer = this.noise
    const low = this.ctx.createBiquadFilter()
    low.type = 'lowpass'
    low.frequency.value = 1600 * rnd(0.1)
    const gain = this.env(t, peak * 0.7, 0.001, 0.045)
    gain.connect(this.bus)
    source.connect(low).connect(this.tape(gain))
    source.start(t, Math.random() * 0.8, 0.08)
  }

  // A soft electric-piano note · the café keys, one note at a time, for alerts instead of chimes
  note(t: number, note: number, length: number, peak: number): void {
    this.keys(t, [note], length, peak / 2.2)
  }

  // Rolls off the top end and rounds the peaks, like a cassette · returns where to plug in
  private tape(into: AudioNode): AudioNode {
    const low = this.ctx.createBiquadFilter()
    low.type = 'lowpass'
    low.frequency.value = 3200
    low.Q.value = 0.5
    const shaper = this.ctx.createWaveShaper()
    shaper.curve = TAPE_CURVE
    low.connect(shaper).connect(into)
    return low
  }

  private startCrackle(level: number): void {
    const ctx = this.ctx
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.04 + (Math.random() < 0.0004 ? (Math.random() * 2 - 1) * 0.9 : 0)
    }
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.value = 900
    const gain = ctx.createGain()
    gain.gain.value = level
    source.connect(filter).connect(gain).connect(this.bus)
    source.start()
    this.crackle = source
  }
}
