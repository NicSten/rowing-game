// Top-down animated race. Reads the sim state, never changes physics.
import { stepRace, callPower10, COURSE, fmtTime, standing, adjDist, HEAD_SPEED, CONDITIONS } from './sim.mjs'

const HULL = 17.5 // metres

export class RaceView {
  constructor(canvas, race, playerIdx, { onEnd, onTick }) {
    this.c = canvas; this.ctx = canvas.getContext('2d'); this.race = race; this.pi = playerIdx
    this.onEnd = onEnd; this.onTick = onTick; this.speed = 6; this.acc = 0; this.ended = false; this.doneAt = null
    this.resize = this.resize.bind(this); this.frame = this.frame.bind(this)
    window.addEventListener('resize', this.resize)
    this.resize()
  }
  resize() {
    const dpr = window.devicePixelRatio || 1
    const w = this.c.clientWidth || 800
    this.W = w; this.laneH = Math.max(34, Math.min(54, w / 15)); this.top = 70
    this.H = this.top + this.laneH * this.race.boats.length + 8
    this.c.width = w * dpr; this.c.height = this.H * dpr; this.c.style.height = this.H + 'px'
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.viewM = w > 700 ? 80 : 50
    this.draw()
  }
  power10() { return callPower10(this.race, this.pi) }
  start() { this.last = performance.now(); requestAnimationFrame(this.frame) }
  skip() {
    while (!this.race.done && this.race.t < 900) { stepRace(this.race); if (this.onTick) this.onTick(true) }
    this.finish()
  }
  finish() {
    if (this.ended) return
    this.ended = true
    window.removeEventListener('resize', this.resize)
    this.draw()
    setTimeout(() => this.onEnd(), 350)
  }
  frame(now) {
    if (this.ended) return
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now
    const me = this.race.boats[this.pi]
    const spd = me.finish ? Math.max(this.speed, 15) : this.speed
    this.acc += dt * spd
    while (this.acc >= 0.25 && !this.race.done) { stepRace(this.race); this.acc -= 0.25; if (this.onTick) this.onTick(true) }
    if (this.onTick) this.onTick(false)
    this.draw()
    if (this.race.done) { this.doneAt ??= now; if (now - this.doneAt > 900) return this.finish() }
    requestAnimationFrame(this.frame)
  }
  draw() {
    const { ctx, W, H, laneH, top, race } = this
    const me = race.boats[this.pi]
    const ppm = W / this.viewM
    const camD = Math.min(COURSE + 25, me.dist) - this.viewM * 0.62
    const X = d => (d - camD) * ppm
    // water
    const g = ctx.createLinearGradient(0, top, 0, H)
    g.addColorStop(0, '#1d6a96'); g.addColorStop(1, '#155277')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    // ripples fixed to the world so motion reads
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 2
    for (let d = Math.floor(camD / 7) * 7; d < camD + this.viewM + 7; d += 7) {
      for (let li = 0; li < race.boats.length; li++) {
        const y = top + li * laneH + ((d * 13 + li * 7) % laneH)
        ctx.beginPath(); ctx.moveTo(X(d), y); ctx.lineTo(X(d) + 18, y); ctx.stroke()
      }
    }
    // my lane
    ctx.fillStyle = 'rgba(255,255,255,0.07)'
    ctx.fillRect(0, top + this.pi * laneH, W, laneH)
    // lane buoys
    for (let li = 0; li <= race.boats.length; li++) {
      const y = top + li * laneH
      for (let d = Math.floor(camD / 5) * 5; d < camD + this.viewM + 5; d += 5) {
        if (d < 0 || d > COURSE) continue
        ctx.fillStyle = d > COURSE - 250 ? '#ff5a4a' : d % 25 === 0 ? '#fff' : '#ffd23f'
        ctx.beginPath(); ctx.arc(X(d), y, 2.2, 0, 7); ctx.fill()
      }
    }
    // distance markers
    for (let m = 0; m <= COURSE; m += 250) {
      const x = X(m)
      if (x < -60 || x > W + 60) continue
      if (m === COURSE) {
        for (let y = top, k = 0; y < H; y += 8, k++) { ctx.fillStyle = k % 2 ? '#111' : '#fff'; ctx.fillRect(x - 4, y, 4, 8); ctx.fillStyle = k % 2 ? '#fff' : '#111'; ctx.fillRect(x, y, 4, 8) }
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x - 1, top - 14, 2, H - top + 14)
      }
      if (x < 76 || x > W - 30) continue // keep labels clear of the lane tags and the edge
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center'
      ctx.fillText(m === COURSE ? 'FINISH' : m === 0 ? 'START' : m + ' m', x, top - 3)
    }
    // boats
    // In a head race, once you're under way, rivals are drawn where they are on the clock
    // relative to you (shifted by their start gap), so you can race them like ghosts.
    const onClock = race.head && race.t >= me.start
    race.boats.forEach((s, i) => {
      const d = onClock && s !== me && race.t >= s.start ? s.dist + (s.start - me.start) * HEAD_SPEED : s.dist
      this.boat(d === s.dist ? s : { ...s, dist: d }, top + i * laneH + laneH / 2, X, ppm)
    })
    // lane labels
    ctx.textAlign = 'left'
    race.boats.forEach((s, i) => {
      const y = top + i * laneH + laneH / 2
      ctx.fillStyle = 'rgba(14,42,71,0.75)'; ctx.fillRect(0, y - 9, 46, 18)
      ctx.fillStyle = s.boat.color; ctx.fillRect(0, y - 9, 4, 18)
      ctx.fillStyle = '#fff'; ctx.font = (i === this.pi ? 'bold ' : '') + '12px system-ui'
      ctx.fillText(s.boat.short, 8, y + 4)
      if (s.finish) {
        const place = race.boats.filter(o => o.finish && o.finish < s.finish).length + 1
        ctx.fillStyle = place === 1 ? '#ffd23f' : '#fff'; ctx.textAlign = 'right'
        ctx.fillText(place + '. ' + fmtTime(s.finish), W - 6, y + 4); ctx.textAlign = 'left'
      } else if (race.t < s.start) {
        ctx.fillStyle = '#cfe0f2'; ctx.textAlign = 'right'
        ctx.fillText('Starts in ' + Math.ceil(s.start - race.t) + 's', W - 6, y + 4); ctx.textAlign = 'left'
      }
    })
    this.strip()
  }
  boat(s, y, X, ppm) {
    const { ctx, laneH } = this
    const bow = X(s.dist), stern = X(s.dist - HULL)
    if (bow < -40 || stern > this.W + 40) return
    const w = Math.max(4, laneH * 0.13)
    // wake
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5
    const wl = Math.min(60, s.speed * 6)
    ctx.beginPath(); ctx.moveTo(stern, y - w * 0.5); ctx.lineTo(stern - wl, y - w * 1.6); ctx.moveTo(stern, y + w * 0.5); ctx.lineTo(stern - wl, y + w * 1.6); ctx.stroke()
    // oars (sweep: alternate sides)
    const n = 8
    for (let k = 0; k < n; k++) {
      const pos = s.dist - 3 - k * 1.45 // seat 1 (bow) is nearest the front
      const x = X(pos)
      const side = k % 2 ? -1 : 1
      const ph = s.oar - k * 0.04
      const sw = Math.sin(ph) * 0.6
      const drive = Math.cos(ph) > 0
      const len = laneH * 0.44
      const bx = x - Math.sin(sw) * len, by = y + side * Math.cos(sw) * len
      ctx.strokeStyle = drive ? '#f1f1f1' : 'rgba(241,241,241,0.55)'; ctx.lineWidth = 1.3
      ctx.beginPath(); ctx.moveTo(x, y + side * w * 0.4); ctx.lineTo(bx, by); ctx.stroke()
      ctx.fillStyle = s.boat.color
      ctx.beginPath(); ctx.ellipse(bx, by, 3.2, 2, sw, 0, 7); ctx.fill()
      if (drive && s.speed > 1) { ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.beginPath(); ctx.arc(bx + 3, by, 2.4, 0, 7); ctx.fill() }
    }
    // hull
    ctx.fillStyle = s.boat.color; ctx.strokeStyle = '#0b1e33'; ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(bow, y); ctx.quadraticCurveTo(bow - HULL * ppm * 0.15, y - w, bow - HULL * ppm * 0.3, y - w)
    ctx.lineTo(stern + HULL * ppm * 0.1, y - w * 0.8); ctx.lineTo(stern, y); ctx.lineTo(stern + HULL * ppm * 0.1, y + w * 0.8)
    ctx.lineTo(bow - HULL * ppm * 0.3, y + w); ctx.quadraticCurveTo(bow - HULL * ppm * 0.15, y + w, bow, y); ctx.fill(); ctx.stroke()
    // rowers + cox
    for (let k = 0; k < n; k++) {
      const x = X(s.dist - 3 - k * 1.45) + Math.sin(s.oar - k * 0.04) * 2
      ctx.fillStyle = '#ffe0c2'; ctx.beginPath(); ctx.arc(x, y, Math.max(2.4, w * 0.55), 0, 7); ctx.fill()
    }
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(X(s.dist - 15.8), y, Math.max(2.2, w * 0.5), 0, 7); ctx.fill()
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(bow, y, 1.8, 0, 7); ctx.fill()
    // power 10 glow / events
    if (s.p10 > 0) { ctx.strokeStyle = '#ff7a1a'; ctx.lineWidth = 2; ctx.strokeRect(stern - 3, y - laneH * 0.45, bow - stern + 6, laneH * 0.9) }
    const ev = s.events.length && s.events[s.events.length - 1]
    if (ev && this.race.t - ev.t < 4) {
      ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'center'
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; const tw = ctx.measureText(ev.text).width + 10
      ctx.fillRect((bow + stern) / 2 - tw / 2, y - laneH / 2 + 1, tw, 14)
      ctx.fillStyle = '#ffd23f'; ctx.fillText(ev.text, (bow + stern) / 2, y - laneH / 2 + 12); ctx.textAlign = 'left'
    }
  }
  strip() {
    const { ctx, W, race } = this
    const me = race.boats[this.pi]
    ctx.fillStyle = '#0e2a47'; ctx.fillRect(0, 0, W, 52)
    const x0 = W < 520 ? 100 : 150, x1 = W - x0
    ctx.strokeStyle = '#3a5677'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, 19); ctx.lineTo(x1, 19); ctx.stroke()
    for (let m = 500; m < COURSE; m += 500) { const x = x0 + (x1 - x0) * m / COURSE; ctx.fillStyle = '#3a5677'; ctx.fillRect(x - 1, 13, 2, 12) }
    race.boats.forEach((s, i) => {
      if (i === this.pi) return
      ctx.fillStyle = s.boat.color; ctx.beginPath(); ctx.arc(x0 + (x1 - x0) * Math.min(1, s.dist / COURSE), 19, 5, 0, 7); ctx.fill()
    })
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#ff7a1a'; ctx.lineWidth = 3
    ctx.beginPath(); ctx.arc(x0 + (x1 - x0) * Math.min(1, me.dist / COURSE), 19, 7, 0, 7); ctx.fill(); ctx.stroke()
    const order = standing(race).map(i => race.boats[i])
    const place = order.indexOf(me) + 1
    const lead = order[0]
    ctx.font = 'bold 14px system-ui'; ctx.fillStyle = '#fff'; ctx.textAlign = 'left'
    const waiting = race.t < me.start
    ctx.fillText(waiting ? 'Start in ' + Math.ceil(me.start - race.t) + 's' : fmtTime(me.finish ?? race.t - me.start), 10, 17)
    ctx.font = '12px system-ui'; ctx.fillStyle = '#cfe0f2'
    ctx.fillText(me.finish ? 'Finished' : Math.max(0, Math.round(COURSE - me.dist)) + ' m to go', 10, 32)
    ctx.textAlign = 'right'; ctx.font = 'bold 14px system-ui'; ctx.fillStyle = place === 1 ? '#ffd23f' : '#fff'
    ctx.fillText(waiting ? '' : place + ' of ' + race.boats.length, W - 10, 17)
    ctx.font = '12px system-ui'; ctx.fillStyle = '#cfe0f2'
    const gap = lead === me ? (order[1] ? adjDist(me) - adjDist(order[1]) : 0) : adjDist(lead) - adjDist(me)
    ctx.fillText(waiting ? 'Waiting to start' : race.head ? (lead === me ? 'Fastest on the clock' : (gap / 5.6).toFixed(1) + ' s off the pace') : lead === me ? 'Leading by ' + gap.toFixed(1) + ' m' : gap.toFixed(1) + ' m down', W - 10, 32)
    // crew energy
    const en = me.energy.reduce((a, b) => a + b, 0) / me.energy.length
    ctx.textAlign = 'left'; ctx.fillStyle = '#cfe0f2'; ctx.font = '11px system-ui'; ctx.fillText('Energy', 10, 47)
    const bw = Math.min(160, W * 0.3)
    ctx.fillStyle = '#3a5677'; ctx.fillRect(52, 39, bw, 8)
    ctx.fillStyle = en > 35 ? '#2ecc71' : en > 18 ? '#ffd23f' : '#ff5a4a'; ctx.fillRect(52, 39, bw * en / 100, 8)
    if (me.p10 > 0) { ctx.fillStyle = '#ff7a1a'; ctx.font = 'bold 12px system-ui'; ctx.fillText('POWER 10', 60 + bw, 47) }
    // the wind right now, lit up for a few seconds after it changes
    const sh = race.shift, fresh = sh && sh.done && race.t - sh.t < 8
    ctx.textAlign = 'right'; ctx.font = (fresh ? 'bold ' : '') + '11px system-ui'; ctx.fillStyle = fresh ? '#ffd23f' : '#cfe0f2'
    ctx.fillText('Wind: ' + CONDITIONS.wind[race.cond.wind], W - 10, 47)
    ctx.textAlign = 'left'
  }
}
