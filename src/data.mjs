// Rowers, coxes, personalities and the clubs of the league.

export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const pick = (r, list) => list[Math.floor(r() * list.length)]
export const between = (r, lo, hi) => Math.round(lo + r() * (hi - lo))
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

// Personalities. Every rower has one. Effects live in sim.mjs and league.mjs,
// keyed by these ids; the text here is what the player reads.
export const TRAITS = {
  closer:     { name: 'Closer',      tag: 'CL', color: '#e0662d', perk: '+12% power in the last 500 m', quirk: '-6% power in the first 500 m' },
  metronome:  { name: 'Metronome',   tag: 'MT', color: '#3b7dd8', perk: 'At stroke: the whole crew rows in better rhythm', quirk: 'Clashes with a Hothead next to them' },
  hothead:    { name: 'Hothead',     tag: 'HH', color: '#d63a3a', perk: '+12% power off the start (first 300 m)', quirk: 'Clashes with a Hothead or Metronome next to them; mood swings twice as hard' },
  joker:      { name: 'Joker',       tag: 'JK', color: '#e3b021', perk: 'Gets on with both neighbours; cheers the crew up after a bad result', quirk: '-3% power (always chatting)' },
  diesel:     { name: 'Diesel',      tag: 'DS', color: '#5f6b7a', perk: 'Tires 35% slower', quirk: 'Ignores Power 10 calls and has no sprint' },
  engine:     { name: 'Big Engine',  tag: 'BE', color: '#8a4fd1', perk: '+10% power in the engine room (seats 3 to 6)', quirk: '-8% in choppy water, -5% outside the engine room' },
  technician: { name: 'Technician',  tag: 'TC', color: '#1f9e8f', perk: 'In the bow pair (seats 1 and 2) the boat sits level: +set; +5% on flat water', quirk: '-5% in choppy water' },
  diva:       { name: 'Prima Donna', tag: 'PD', color: '#d14f9a', perk: '+8% power at stroke (seat 8)', quirk: 'Sulks (-15 mood a week) anywhere but stroke; two in one boat feud' },
  rookie:     { name: 'Rookie',      tag: 'RK', color: '#5fae3a', perk: 'Gains twice as much from training', quirk: '-8% at big regattas unless a Veteran sits next to them' },
  veteran:    { name: 'Veteran',     tag: 'VT', color: '#7a5a3a', perk: 'Never has an off day; calms a Rookie next to them', quirk: 'Recovers from training 40% slower' },
  storm:      { name: 'Stormrider',  tag: 'SR', color: '#2f5d8a', perk: '+8% in a headwind or choppy water', quirk: '-4% on a calm, flat day (bored)' },
  captain:    { name: 'Captain',     tag: 'CP', color: '#b8862b', perk: 'If the crew is behind at halfway, everyone gets +4% to the line', quirk: "Can't stand a Prima Donna next to them" },
  lone:       { name: 'Lone Wolf',   tag: 'LW', color: '#444444', perk: 'Immune to every clash', quirk: 'Never gets or gives any chemistry bonus' },
}
export const COX_TRAITS = {
  tactician: { name: 'Tactician',   tag: 'TA', perk: 'Race plans work 40% better and cost less energy', quirk: 'Power 10 calls are a little weaker' },
  firebrand: { name: 'Firebrand',   tag: 'FB', perk: 'Power 10 calls hit 50% harder', quirk: 'Calls cost the crew more energy' },
  steady:    { name: 'Steady Hand', tag: 'SH', perk: 'Almost never steers off line', quirk: 'Only 1 Power 10 call per race' },
  motivator: { name: 'Motivator',   tag: 'MO', perk: '+8 crew mood every week', quirk: 'Steering is a bit loose in a crosswind' },
  feather:   { name: 'Featherweight', tag: 'FW', perk: 'Very light: the boat carries 8 kg less', quirk: 'Gets blown off line in a crosswind' },
}

const FIRST = ['Ash', 'Bram', 'Cal', 'Dane', 'Eli', 'Finn', 'Gus', 'Hal', 'Ivo', 'Jory', 'Kit', 'Lew', 'Milo', 'Ned', 'Otto', 'Pim', 'Quin', 'Rafe', 'Sol', 'Tam', 'Ulf', 'Vic', 'Wes', 'Yan', 'Zed',
  'Arlo', 'Beck', 'Cy', 'Dov', 'Emil', 'Fitz', 'Gil', 'Hugo', 'Ike', 'Jem', 'Knox', 'Lars', 'Mats', 'Nils', 'Orin', 'Pell', 'Reid', 'Sven', 'Tor', 'Wynn', 'Abe', 'Boyd', 'Cass', 'Dex', 'Ezra',
  'Ada', 'Bea', 'Cleo', 'Dot', 'Edie', 'Fern', 'Greta', 'Ines', 'Juno', 'Lena', 'Mae', 'Nell', 'Ola', 'Pia', 'Rue', 'Sage', 'Tess', 'Vera', 'Wren', 'Yara']
const LAST = ['Ashby', 'Barrow', 'Coldwell', 'Dunmore', 'Eastlake', 'Fairbairn', 'Garroway', 'Hollins', 'Inglis', 'Juniper', 'Kettering', 'Lockhart', 'Marsh', 'Northcott', 'Oakes', 'Penrose',
  'Quarrie', 'Redfern', 'Strand', 'Thorne', 'Underhill', 'Vane', 'Waterman', 'Yardley', 'Brook', 'Callow', 'Dray', 'Ferris', 'Gale', 'Heron', 'Ives', 'Keel', 'Larkin', 'Moor', 'Nash', 'Orr',
  'Pike', 'Rook', 'Sedge', 'Tidwell', 'Weir', 'Wake', 'Bly', 'Crane', 'Drummond', 'Flint', 'Grebe', 'Holt', 'Lund', 'Mallory', 'Rowe', 'Stenholm', 'Tarn', 'Whitlock']

export const CLUBS = [
  { name: 'Grey Heron BC', short: 'HER', color: '#7f8c99', style: 'technique' },
  { name: 'Kettle Falls RC', short: 'KET', color: '#c0392b', style: 'power' },
  { name: 'Lakemoor RC', short: 'LAK', color: '#16a085', style: 'distance' },
  { name: 'Ironbridge BC', short: 'IRN', color: '#34495e', style: 'heavy' },
  { name: 'Marsh Lane RC', short: 'MAR', color: '#8e6c3a', style: 'sprint' },
  { name: 'Northwick BC', short: 'NOR', color: '#6c3483', style: 'oldguard' },
  { name: 'Ashford Ferry RC', short: 'ASH', color: '#d68910', style: 'starters' },
]

// How each rival club likes to build and race. value() tilts who they sign; plan is their favourite race plan.
export const CLUB_STYLES = {
  technique: { name: 'Technicians', desc: 'Sign clean, technical rowers and rarely miss a stroke.', plan: 'even', value: p => p.technique * 1.4 + p.power * 0.8 + p.endurance * 0.8 },
  power: { name: 'Engine room', desc: 'Load the boat with raw power.', plan: 'fast', value: p => p.power * 1.5 + p.technique * 0.7 + p.endurance * 0.8 },
  distance: { name: 'Distance crew', desc: 'Fit, steady crews that never fade.', plan: 'even', value: p => p.endurance * 1.5 + p.power * 0.8 + p.technique * 0.7 },
  heavy: { name: 'Heavyweights', desc: 'Big, strong crews that love a headwind.', plan: 'even', value: p => p.power * 1.2 + p.weight * 0.6 + p.technique * 0.6 + p.endurance * 0.6 },
  sprint: { name: 'Sprinters', desc: 'Sit in the pack and kick hard for the line.', plan: 'kick', value: p => p.power * 1.1 + p.endurance * 1.1 + p.technique * 0.8 + (p.trait === 'closer' ? 25 : 0) },
  oldguard: { name: 'Old guard', desc: 'Trust experience over youth.', plan: 'even', value: p => p.power + p.technique + p.endurance + (p.trait === 'veteran' || p.trait === 'captain' ? 25 : 0) - (p.trait === 'rookie' ? 20 : 0) },
  starters: { name: 'Fast starters', desc: 'Go out hard and dare you to catch them.', plan: 'fast', value: p => p.power * 1.2 + p.technique + p.endurance * 0.8 + (p.trait === 'hothead' ? 15 : 0) },
}

let nextId = 1
export const resetIds = n => { nextId = n }
export const peekId = () => nextId

export function overall(p) {
  if (p.kind === 'cox') return Math.round(p.steering * 0.5 + p.calls * 0.5)
  return Math.round(p.power * 0.45 + p.technique * 0.3 + p.endurance * 0.25)
}
export function salary(p) {
  const o = overall(p)
  let s = Math.pow(Math.max(0, o - 30), 1.8) * 22
  if (p.kind === 'cox') s *= 0.8
  if (p.trait === 'diva') s *= 1.15
  if (p.trait === 'rookie') s *= 0.8
  if (p.trait === 'veteran') s *= 0.9
  return Math.max(800, Math.round(s / 100) * 100)
}

export function makeRower(r, level = 0) {
  const traitIds = Object.keys(TRAITS)
  const trait = pick(r, traitIds)
  const lv = level
  const p = {
    id: nextId++, kind: 'rower', name: pick(r, FIRST) + ' ' + pick(r, LAST), trait,
    power: between(r, 38 + lv, 82 + lv), technique: between(r, 35 + lv, 82 + lv), endurance: between(r, 38 + lv, 84 + lv),
    weight: between(r, 72, 102), morale: 65, fresh: 100, age: between(r, 19, 33),
  }
  if (trait === 'rookie') { p.age = between(r, 18, 21); p.power -= 8; p.technique -= 8 }
  if (trait === 'veteran') { p.age = between(r, 31, 38); p.technique += 6; p.endurance += 4 }
  if (trait === 'diva') { p.power += 6; p.technique += 4 }
  if (trait === 'engine') { p.power += 6; p.technique -= 5; p.weight = clamp(p.weight + 6, 72, 108) }
  if (trait === 'technician') { p.technique += 6; p.weight = clamp(p.weight - 5, 68, 102) }
  if (trait === 'diesel') { p.endurance += 8 }
  for (const k of ['power', 'technique', 'endurance']) p[k] = clamp(p[k], 25, 95)
  p.salary = salary(p)
  return p
}
export function makeCox(r, level = 0) {
  const trait = pick(r, Object.keys(COX_TRAITS))
  const p = {
    id: nextId++, kind: 'cox', name: pick(r, FIRST) + ' ' + pick(r, LAST), trait,
    steering: between(r, 40 + level, 90 + level), calls: between(r, 40 + level, 90 + level),
    weight: trait === 'feather' ? 47 : between(r, 52, 62), morale: 70, fresh: 100, age: between(r, 19, 35),
  }
  p.steering = clamp(p.steering, 25, 95); p.calls = clamp(p.calls, 25, 95)
  p.salary = salary(p)
  return p
}

export const SEAT_NAMES = { 8: 'Stroke', 7: 'Seven', 6: 'Six', 5: 'Five', 4: 'Four', 3: 'Three', 2: 'Two', 1: 'Bow' }
