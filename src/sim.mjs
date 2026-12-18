// The 2,000 m race model. Pure functions, no DOM, so tests and the
// animated race use exactly the same physics.
import { rng, clamp, TRAITS } from './data.mjs'

export const COURSE = 2000
export const PLANS = {
  even: { name: 'Even pace', desc: 'Strong start, steady middle, solid finish', mult: [1.08, 1.0, 1.06] },
  fast: { name: 'Fly and hold', desc: 'Go out hard and try to hang on', mult: [1.17, 0.99, 1.02] },
  kick: { name: 'Sit and kick', desc: 'Save it for a huge last 500 m', mult: [1.03, 0.98, 1.14] },
}
export const CONDITIONS = {
  wind: { calm: 'Calm', head: 'Headwind', tail: 'Tailwind', cross: 'Crosswind' },
  water: { flat: 'Flat water', chop: 'Choppy water' },
}
const SEAT_POWER = [0.85, 0.9, 1.05, 1.12, 1.12, 1.05, 1.0, 1.0] // bow .. stroke
const SEAT_TECH = [1.2, 1.2, 0.9, 0.9, 0.9, 0.9, 1.0, 1.1]
const NOMINAL_MASS = 8 * 85 + 55 + 96

const sd = xs => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length) }

export const pairKey = (a, b) => a < b ? a + '-' + b : b + '-' + a
// Neighbours who have raced side by side many times row as one.
export const gelBonus = n => n >= 10 ? 0.3 : n >= 6 ? 0.2 : n >= 3 ? 0.1 : 0
export function pairScore(a, b, bonds = [], gel = {}) {
  const out = []
  if (a.trait === 'lone' || b.trait === 'lone') return { score: 0, why: [] }
  const bond = bonds.find(x => (x.a === a.id && x.b === b.id) || (x.a === b.id && x.b === a.id))
  if (bond) out.push(bond.kind === 'friends' ? [1.5, 'old friends'] : [-2, 'bitter rivals'])
  const together = gel[pairKey(a.id, b.id)] || 0
  if (gelBonus(together)) out.push([gelBonus(together), `${together} races side by side`])
  const has = t => a.trait === t || b.trait === t
  const both = t => a.trait === t && b.trait === t
  if (a.trait === 'joker') out.push([1, a.name.split(' ')[0] + ' keeps it light'])
  if (b.trait === 'joker') out.push([1, b.name.split(' ')[0] + ' keeps it light'])
  if (both('hothead')) out.push([-2, 'two Hotheads argue'])
  else if (has('hothead') && has('metronome')) out.push([-1.5, 'Hothead rushes, Metronome resists'])
  if (has('veteran') && has('rookie')) out.push([2, 'Veteran mentors Rookie'])
  if (has('captain') && has('diva')) out.push([-1.5, 'Captain vs Prima Donna'])
  if (both('diesel')) out.push([1, 'same steady pace'])
  if (Math.abs(a.weight - b.weight) > 14) out.push([-1, 'weights too different'])
  if (Math.abs(a.technique - b.technique) > 25) out.push([-0.5, 'rowing styles clash'])
  return { score: out.reduce((s, [v]) => s + v, 0), why: out.map(([v, w]) => w) }
}

// Everything about a lineup that doesn't change during a race.
// boat = { rowers: [bow..stroke], cox, plan }
export function analyze(boat, cond) {
  const R = boat.rowers, cox = boat.cox
  const notes = []
  const note = (who, text, good) => notes.push({ who, text, good })
  const flat = cond.water === 'flat', chop = cond.water === 'chop'
  const head = cond.wind === 'head', calmish = cond.wind === 'calm' || cond.wind === 'tail'
  const seatMult = R.map((p, i) => {
    const s = i + 1, first = p.name.split(' ')[0]
    let m = 1
    switch (p.trait) {
      case 'engine':
        if (s >= 3 && s <= 6) { m *= 1.10; note(first, 'Big Engine in the engine room', true) } else { m *= 0.95; note(first, 'Big Engine wasted outside seats 3 to 6', false) }
        if (chop) { m *= 0.92; note(first, 'Big Engine struggles in chop', false) }
        break
      case 'technician':
        if (flat) { m *= 1.05; note(first, 'Technician loves flat water', true) }
        if (chop) { m *= 0.95; note(first, 'Technician hates chop', false) }
        break
      case 'diva':
        if (s === 8) { m *= 1.08; note(first, 'Prima Donna happy at stroke', true) }
        break
      case 'storm':
        if (head || chop) { m *= 1.08; note(first, 'Stormrider loves rough conditions', true) }
        else if (calmish && flat) { m *= 0.96; note(first, 'Stormrider bored on a calm day', false) }
        break
      case 'joker': m *= 0.97; break
      case 'rookie':
        if (cond.prestige >= 2) {
          const calm = [R[i - 1], R[i + 1]].some(n => n && n.trait === 'veteran')
          if (calm) note(first, 'Rookie calmed by a Veteran neighbour', true)
          else { m *= 0.92; note(first, 'Rookie nervous at a big regatta', false) }
        }
        break
    }
    return m
  })
  const pairs = []
  let chem = 0
  for (let i = 0; i < 7; i++) {
    const ps = pairScore(R[i], R[i + 1], boat.bonds, boat.gel)
    pairs.push({ seats: [i + 1, i + 2], ...ps })
    chem += ps.score
  }
  const divas = R.filter(p => p.trait === 'diva').length
  if (divas >= 2) { chem -= 3; note('Crew', 'Prima Donnas feuding in the same boat', false) }
  const caps = R.filter(p => p.trait === 'captain').length
  const chemMult = clamp(1 + 0.012 * chem, 0.9, 1.08)

  const tech = R.map(p => p.technique)
  const T = R.reduce((a, p, i) => a + p.technique * SEAT_TECH[i], 0) / SEAT_TECH.reduce((a, b) => a + b, 0)
  const stroke = R[7], seven = R[6]
  let rhythm = stroke.technique * 0.6 + seven.technique * 0.4
  if (stroke.trait === 'metronome') { rhythm += 15; note(stroke.name.split(' ')[0], 'Metronome at stroke sets a perfect rhythm', true) }
  if (stroke.trait === 'hothead') { rhythm -= 6; note(stroke.name.split(' ')[0], 'Hothead at stroke rushes the rhythm', false) }
  rhythm = clamp(rhythm, 0, 100)
  let set = 100 - 1.3 * sd(tech) - 0.9 * sd(R.map(p => p.weight))
  for (const i of [0, 1]) if (R[i].trait === 'technician') { set += 4; note(R[i].name.split(' ')[0], 'Technician keeps the bow level', true) }
  set = clamp(set, 0, 100)
  const mass = R.reduce((a, p) => a + p.weight, 0) + cox.weight + 96
  let condMult = { calm: 1, head: 0.965, tail: 1.03, cross: 0.99 }[cond.wind] * (chop ? 0.985 : 1)
  const coxT = cox.trait
  return { seatMult, pairs, chem, chemMult, T, rhythm, set, mass, condMult, notes, caps, coxT }
}

function phaseOf(d) { return d < 300 ? 0 : d < 1500 ? 1 : 2 }

export function createRace(boats, cond, seed, { noise = true, starts = null } = {}) {
  const r = rng(seed)
  const race = {
    t: 0, cond, r, noise, done: false, head: !!starts,
    boats: boats.map((b, bi) => {
      const a = analyze(b, cond)
      const p10 = b.cox.trait === 'steady' ? 1 : 2
      const day = noise ? 1 + (r() + r() + r() - 1.5) * 0.02 : 1
      const aiCalls = b.isPlayer ? [] : [700 + r() * 700, 1600 + r() * 250].slice(0, p10)
      return {
        boat: b, a, dist: 0, speed: 0, oar: r() * 6, rate: 0,
        energy: b.rowers.map(p => 55 + 0.45 * (p.fresh ?? 100)),
        form: b.rowers.map(p => (!noise || p.trait === 'veteran') ? 1 : 0.96 + r() * 0.08),
        p10Left: p10, p10: 0, pace: 1, wobble: 0, comeback: false, aiCalls,
        finish: null, splits: {}, day, start: starts ? starts[bi] : 0,
        events: day > 1.012 ? [{ t: 0, text: 'Feeling sharp today' }] : day < 0.988 ? [{ t: 0, text: 'Heavy legs today' }] : [],
      }
    }),
  }
  // Now and then the wind swings round partway through the race.
  if (noise && r() < WIND_SHIFT_CHANCE) {
    const winds = Object.keys(CONDITIONS.wind).filter(w => w !== cond.wind)
    race.shift = { t: 110 + r() * 130 + (starts ? Math.max(...starts) / 2 : 0), wind: winds[Math.floor(r() * winds.length)], done: false }
  }
  return race
}
export const WIND_SHIFT_CHANCE = 0.2

function windShift(race) {
  const sh = race.shift
  if (!sh || sh.done || race.t < sh.t) return
  sh.done = true
  race.cond = { ...race.cond, wind: sh.wind }
  for (const s of race.boats) {
    s.a = analyze(s.boat, race.cond)
    if (s.boat.isPlayer) s.events.push({ t: race.t, text: 'Wind now ' + CONDITIONS.wind[sh.wind].toLowerCase(), wind: sh.wind })
  }
}

export function callPower10(race, idx) {
  const s = race.boats[idx]
  if (!s || s.p10Left <= 0 || s.p10 > 0 || s.finish || race.t < s.start) return false
  s.p10Left--; s.p10 = 10
  s.events.push({ t: race.t, text: 'Power 10!' })
  return true
}

// Per-rower numbers that don't change during a race, worked out once per crew.
const SEAT_WSUM = SEAT_POWER.reduce((a, b) => a + b, 0)
function rowerKit(R) {
  return {
    diesel: R.map(p => p.trait === 'diesel'),
    closer: R.map(p => p.trait === 'closer'),
    hothead: R.map(p => p.trait === 'hothead'),
    endF: R.map(p => 1.5 - p.endurance / 100),
    moraleM: R.map(p => 0.96 + 0.08 * (p.morale ?? 65) / 100),
    hurt: R.map(p => p.injured ? 0.85 : 1),
    power: R.map(p => p.power),
    nonDiesel: R.filter(p => p.trait !== 'diesel').length,
  }
}

// 0.22 * e^3, remembered: effort only ever takes a handful of values
const CUBES = new Map()
function cube(e) {
  let v = CUBES.get(e)
  if (v === undefined) { v = 0.22 * e ** 3; if (CUBES.size > 5000) CUBES.clear(); CUBES.set(e, v) }
  return v
}

export function stepRace(race, dt = 0.25) {
  windShift(race)
  // a replay feeds back the player's recorded calls at the moments they were made
  if (race.script) while (race.script.length && race.script[0].t <= race.t + 1e-9) {
    const e = race.script.shift()
    if (e.k === 'p10') callPower10(race, e.i); else race.boats[e.i].pace = e.v
  }
  const { cond, r } = race
  let leader = -Infinity
  for (const s of race.boats) if (s.dist > leader) leader = s.dist
  for (let bi = 0; bi < race.boats.length; bi++) {
    const s = race.boats[bi]
    if (race.t < s.start) continue
    const el = race.t - s.start
    if (s.finish) { s.speed *= 1 - 0.12 * dt; s.dist += s.speed * dt; s.oar += dt * 1.5; continue }
    const { boat, a } = s
    const R = boat.rowers, coxT = a.coxT
    const kit = s.kit || (s.kit = rowerKit(R))
    if (s.aiCalls.length && s.dist >= s.aiCalls[0]) { s.aiCalls.shift(); callPower10(race, bi) }
    if (!boat.isPlayer) {
      const en = s.energy.reduce((x, y) => x + y, 0) / 8
      s.pace = s.dist > 1650 && en > 25 ? 1.04 : s.dist < 1500 && en < 30 ? 0.97 : 1
    }
    const ph = phaseOf(s.dist)
    let planM = PLANS[boat.plan || 'even'].mult[ph]
    if (coxT === 'tactician') planM = 1 + (planM - 1) * 1.4
    const p10On = s.p10 > 0
    const callBoost = 1 + (coxT === 'firebrand' ? 0.12 : coxT === 'tactician' ? 0.06 : 0.08) + 0.05 * boat.cox.calls / 100
    let P = 0
    const e0 = planM * (s.pace || 1), tact = coxT === 'tactician', fireP10 = coxT === 'firebrand' && p10On
    const energy = s.energy, form = s.form, seatMult = a.seatMult, dist = s.dist
    // effort is one of three values this step; cube each once
    const eDiesel = Math.min(e0, 1.02), eOther = p10On ? e0 * callBoost : e0
    const c3Diesel = kit.nonDiesel < 8 ? cube(eDiesel) : 0, c3Other = cube(eOther)
    for (let i = 0; i < 8; i++) {
      const diesel = kit.diesel[i]
      const e = diesel ? eDiesel : eOther
      let drain = (diesel ? c3Diesel : c3Other) * kit.endF[i]
      if (diesel) drain *= 0.65
      if (tact) drain *= 0.92
      if (fireP10) drain *= 1.15
      const en = energy[i] = Math.max(0, energy[i] - drain * dt)
      const enM = en > 35 ? 1 : 0.55 + 0.45 * en / 35
      let tm = 1
      if (kit.closer[i]) tm = dist >= 1500 ? 1.12 : dist < 500 ? 0.94 : 1
      if (kit.hothead[i] && dist < 300) tm = 1.12
      // kit.hurt: rowing through a niggle
      const out = kit.power[i] * seatMult[i] * tm * kit.moraleM[i] * form[i] * enM * e * kit.hurt[i]
      P += out * SEAT_POWER[i]
    }
    P /= SEAT_WSUM
    const Pn = P * NOMINAL_MASS / a.mass
    let comp = (0.5 * Pn + 0.2 * a.T + 0.15 * a.rhythm + 0.15 * a.set) / 100 * a.chemMult * a.condMult
    if (s.comeback) comp *= 1.04
    comp *= (1 + ((s.pace || 1) - 1) * 0.5) * s.day
    let target = 4.5 + 1.8 * comp
    if (p10On) target *= 1 + (callBoost - 1) * 0.55 * kit.nonDiesel / 8
    if (boat.gear) target *= 1 + 0.003 * boat.gear // a better boat from the boathouse upgrades
    // steering
    if (race.noise) {
      let wob = (1 - boat.cox.steering / 100) * 0.006
      if (cond.wind === 'cross') wob *= coxT === 'feather' ? 3.6 : coxT === 'motivator' ? 2.6 : 2
      if (coxT === 'steady') wob *= 0.2
      if (s.wobble <= 0 && r() < wob * dt) { s.wobble = 2; s.events.push({ t: race.t, text: 'Steered off line' }) }
      target *= 1 + (r() - 0.5) * 0.01
    }
    if (s.wobble > 0) { target *= 0.85; s.wobble -= dt }
    if (s.p10 > 0) s.p10 -= dt
    s.speed += (target - s.speed) * Math.min(1, dt / (s.dist < 30 ? 1.2 : 3))
    const prev = s.dist
    s.dist += s.speed * dt
    s.rate = 30 + (planM * (p10On ? callBoost : 1) - 1) * 45 + 4 * Math.min(1, s.speed / 5)
    s.oar += dt * s.rate / 60 * Math.PI * 2
    if (prev < 1500 && s.dist >= 500) for (let m = 500; m <= 1500; m += 500) if (prev < m && s.dist >= m) s.splits[m] = el + dt * (m - prev) / (s.dist - prev)
    const behind = race.head ? race.boats.some(o => o !== s && o.splits[1000] != null && o.splits[1000] < el) : leader > s.dist + 0.5
    if (prev < 1000 && s.dist >= 1000 && a.caps > 0 && behind) { s.comeback = true; s.events.push({ t: race.t, text: 'Captain rallies the crew' }) }
    if (s.dist >= COURSE) s.finish = el + dt * (COURSE - prev) / (s.dist - prev)
  }
  race.t += dt
  race.done = race.boats.every(s => s.finish)
  return race
}

// Live order. In a head race crews start apart, so a later starter at the same spot is ahead on time.
export const HEAD_SPEED = 5.6
export const adjDist = s => s.dist + s.start * HEAD_SPEED
export const standing = race => race.boats.map((s, i) => i)
  .sort((a, b) => (race.boats[a].finish ?? 1e9) - (race.boats[b].finish ?? 1e9) || adjDist(race.boats[b]) - adjDist(race.boats[a]))

export function runRace(boats, cond, seed, opts) {
  const race = createRace(boats, cond, seed, opts)
  while (!race.done && race.t < 900) stepRace(race)
  return race
}

export function predict(boat, cond) {
  const race = runRace([{ ...boat, isPlayer: true }], cond, 1, { noise: false })
  return race.boats[0].finish
}

export const fmtTime = t => {
  if (t == null) return '-'
  const m = Math.floor(t / 60), s = t - m * 60
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1)
}
export { TRAITS }
