// Crew codes: turn your eight into a short text code a friend can paste into
// their own game for a friendly race. Codes hold only what the race needs:
// names, personalities, ratings, weights, seat order and the race plan.
import { TRAITS, COX_TRAITS } from './data.mjs'
import { PLANS } from './sim.mjs'

const PREFIX = 'SWING1-'
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v)) || lo))
const cleanName = n => String(n || 'Rower').replace(/[<>&"'`\\]/g, '').slice(0, 32) || 'Rower'

const toB64 = s => typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, 'utf8').toString('base64')
const fromB64 = s => typeof atob === 'function' ? decodeURIComponent(escape(atob(s))) : Buffer.from(s, 'base64').toString('utf8')

export function exportCrew(club, people) {
  const P = id => people[id]
  const data = {
    n: club.name, c: club.color, p: club.plan,
    r: club.seats.map(id => { const x = P(id); return [x.name, x.trait, x.power, x.technique, x.endurance, x.weight] }),
    x: (() => { const x = P(club.cox); return [x.name, x.trait, x.steering, x.calls, x.weight] })(),
  }
  return PREFIX + toB64(JSON.stringify(data)).replace(/=+$/, '')
}

// Returns a boat for the race sim, or throws an Error with a plain message.
export function importCrew(code) {
  const raw = String(code || '').trim().replace(/\s+/g, '')
  if (!raw.startsWith(PREFIX)) throw new Error('That doesn\'t look like a Swing League crew code.')
  let d
  try { d = JSON.parse(fromB64(raw.slice(PREFIX.length))) } catch { throw new Error('That crew code is damaged. Try copying it again.') }
  if (!d || !Array.isArray(d.r) || d.r.length !== 8 || !Array.isArray(d.x)) throw new Error('That crew code is missing rowers.')
  let id = -1000
  const rowers = d.r.map(a => ({
    id: id--, kind: 'rower', name: cleanName(a[0]), trait: TRAITS[a[1]] ? a[1] : 'metronome',
    power: clampN(a[2], 1, 99), technique: clampN(a[3], 1, 99), endurance: clampN(a[4], 1, 99), weight: clampN(a[5], 60, 110),
    morale: 65, fresh: 100, age: 25,
  }))
  const cox = {
    id: id--, kind: 'cox', name: cleanName(d.x[0]), trait: COX_TRAITS[d.x[1]] ? d.x[1] : 'tactician',
    steering: clampN(d.x[2], 1, 99), calls: clampN(d.x[3], 1, 99), weight: clampN(d.x[4], 40, 75), morale: 70, fresh: 100, age: 25,
  }
  const color = /^#[0-9a-f]{6}$/i.test(d.c) ? d.c : '#6d4c41'
  return {
    name: cleanName(d.n || 'Friend\'s crew'), short: 'FRD', color: color === '#1565c0' ? '#6d4c41' : color,
    plan: PLANS[d.p] ? d.p : 'even', isPlayer: false, rowers, cox, bonds: [],
  }
}
