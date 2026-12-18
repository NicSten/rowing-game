// Small Web Audio sound set for races. Everything is synthesised, so there are no audio files.
export class Sound {
  constructor() {
    try { this.on = localStorage.getItem('swing-league-sound') !== 'off' } catch { this.on = true }
    this.ctx = null
  }
  wake() {
    if (!this.on) return
    try {
      if (!this.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) this.ctx = new AC() }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume()
    } catch { this.ctx = null }
  }
  toggle() {
    this.on = !this.on
    try { localStorage.setItem('swing-league-sound', this.on ? 'on' : 'off') } catch { }
    if (this.on) this.wake()
    return this.on
  }
  tone(freq, dur, { type = 'sine', vol = 0.15, at = 0, slide = 0 } = {}) {
    const c = this.ctx
    if (!this.on || !c) return
    const t = c.currentTime + at
    const o = c.createOscillator(), g = c.createGain()
    o.type = type; o.frequency.setValueAtTime(freq, t)
    if (slide) o.frequency.linearRampToValueAtTime(freq + slide, t + dur)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02)
  }
  splash(vol = 0.08) {
    const c = this.ctx
    if (!this.on || !c) return
    const n = Math.floor(c.sampleRate * 0.12), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0)
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3)
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = b; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.8; g.gain.value = vol
    s.connect(f).connect(g).connect(c.destination); s.start()
  }
  horn() { this.tone(330, 0.9, { type: 'sawtooth', vol: 0.07 }); this.tone(332, 0.9, { type: 'square', vol: 0.03 }) }
  power10() { this.tone(660, 0.12, { type: 'square', vol: 0.06 }); this.tone(880, 0.18, { type: 'square', vol: 0.06, at: 0.13 }) }
  finish(won) {
    if (won) [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.25, { type: 'triangle', vol: 0.12, at: i * 0.11 }))
    else this.tone(440, 0.35, { type: 'triangle', vol: 0.1 })
  }
}
