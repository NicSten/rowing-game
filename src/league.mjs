// Season, clubs, training, transfers and standings.
import { rng, pick, between, clamp, makeRower, makeCox, resetIds, peekId, CLUBS, CLUB_STYLES, salary, overall } from './data.mjs'
import { predict, PLANS, fmtTime, pairKey } from './sim.mjs'

export const CAP = 90000
// The player's cap moves with sponsor goals; rival clubs always use CAP.
export const capOf = (state, club) => club && club.isPlayer ? CAP + (state.capBonus || 0) : CAP
export const MAX_ROWERS = 10
export const DIFFICULTY = {
  easy: { name: 'Easy', desc: 'Rival clubs spend less and plan less.', capOff: -16000, step: 1500, iters: 0.4, grow: -0.15, lvl: 0, pool: 22, gear: -9, loyal: 0.9 },
  normal: { name: 'Normal', desc: 'A fair fight.', capOff: -7500, step: 1250, iters: 1, grow: 0.08, lvl: 0, pool: 22, gear: -1, loyal: 0.94 },
  hard: { name: 'Hard', desc: 'Rivals spend to the cap, seat crews carefully, improve faster and buy better boats.', capOff: -2500, step: 350, iters: 3, grow: 0.3, lvl: 0, pool: 34, gear: 0, loyal: 0.97 },
}
const diff = state => DIFFICULTY[state.difficulty] || DIFFICULTY.normal
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1]
export const TRAINING = {
  power: { name: 'Power', desc: 'Weights and hard pieces', fresh: -16 },
  technique: { name: 'Technique', desc: 'Drills at low rate', fresh: -8 },
  endurance: { name: 'Endurance', desc: 'Long steady miles', fresh: -12 },
  rest: { name: 'Rest', desc: 'Recover', fresh: 30 },
}
const REGATTAS = [
  ['Spring Head', 1], ['Millpond Cup', 1], ["Ferryman's Sprints", 2],
  ['Lakemoor Regatta', 2], ['Kingsreach Regatta', 3], ['League Championship', 3],
]

function rollCond(r) {
  const x = r()
  const wind = x < 0.35 ? 'calm' : x < 0.6 ? 'head' : x < 0.8 ? 'tail' : 'cross'
  return { wind, water: r() < 0.6 ? 'flat' : 'chop' }
}

export function newGame(seed = Date.now() % 1e9, clubName = 'Your Club', difficulty = 'normal') {
  resetIds(1)
  const r = rng(seed)
  const people = {}
  const add = p => (people[p.id] = p, p.id)
  const draftPool = []
  for (let i = 0; i < 34; i++) draftPool.push(add(makeRower(r)))
  for (let i = 0; i < 8; i++) draftPool.push(add(makeCox(r)))
  const state = {
    version: 1, seed, difficulty, season: 1, week: 0, phase: 'draft', rngCount: 0,
    people, draftPool, market: [],
    player: { name: clubName || 'Your Club', short: 'YOU', color: '#1565c0', roster: [], seats: [], cox: null, plan: 'even', training: {}, isPlayer: true },
    clubs: [], regattas: [], standings: {}, log: [], nextId: 0, bonds: [],
  }
  makeBonds(state, r, draftPool.filter(id => people[id].kind === 'rower'), 8)
  CLUBS.forEach((c, ci) => {
    const pool = []
    const lv = ci % 3 + (DIFFICULTY[difficulty] || DIFFICULTY.normal).lvl
    for (let i = 0; i < (DIFFICULTY[difficulty] || DIFFICULTY.normal).pool; i++) pool.push(add(makeRower(r, lv)))
    const coxes = [0, 1, 2].map(() => add(makeCox(r, lv)))
    makeBonds(state, r, pool, 3)
    const club = { ...c, roster: [], seats: [], cox: null, plan: pick(r, Object.keys(PLANS)), training: {}, level: ci % 3 }
    const d = diff(state)
    aiDraft(state, club, pool, coxes, Math.min(CAP, CAP + d.capOff + ci * d.step), r)
    state.clubs.push(club)
  })
  state.regattas = REGATTAS.map(([name, prestige]) => ({ name, prestige, cond: rollCond(r), results: null }))
  state.standings = Object.fromEntries([state.player, ...state.clubs].map(c => [c.short, 0]))
  state.nextId = peekId()
  return state
}

export function makeBonds(state, r, ids, n) {
  for (let k = 0; k < n; k++) {
    const a = pick(r, ids), b = pick(r, ids)
    if (a === b || state.bonds.some(x => [x.a, x.b].includes(a) || [x.a, x.b].includes(b))) continue
    state.bonds.push({ a, b, kind: r() < 0.55 ? 'friends' : 'rivals' })
  }
}
export const bondsOf = (state, id) => (state.bonds || []).filter(x => x.a === id || x.b === id)
  .map(x => ({ kind: x.kind, other: state.people[x.a === id ? x.b : x.a] }))
const rnd = state => rng((state.seed + 7919 * ++state.rngCount) >>> 0)
const P = (state, id) => state.people[id]
export const payroll = (state, club) => [...club.roster, club.cox].filter(Boolean).reduce((a, id) => a + P(state, id).salary, 0)
const styleValue = club => { const st = CLUB_STYLES[club.style]; return st ? p => st.value(p) : overall }
export const allClubs = state => [state.player, ...state.clubs]

function aiDraft(state, club, pool, coxes, cap, r) {
  const cxs = coxes.map(id => state.people[id]).sort((a, b) => a.salary - b.salary)
  let cox = cxs[0]
  club.cox = cox.id
  let rowers = pool.map(id => state.people[id]).sort((a, b) => a.salary - b.salary)
  // a pool that is too pricey gets a few cheap club rowers so the crew fits under the cap
  for (let g = 0; g < 12 && rowers.slice(0, 9).reduce((a, p) => a + p.salary, 0) + cox.salary > cap; g++) {
    const p = makeRower(r, -12)
    state.people[p.id] = p
    pool.push(p.id)
    rowers = pool.map(id => state.people[id]).sort((a, b) => a.salary - b.salary)
  }
  club.roster = rowers.slice(0, 9).map(p => p.id)
  // spend what's left upgrading the weakest seat
  for (let k = 0; k < 30; k++) {
    const v = styleValue(club)
    const mine = club.roster.map(id => state.people[id]).sort((a, b) => v(a) - v(b))
    const spare = cap - cox.salary - mine.reduce((a, p) => a + p.salary, 0)
    const worst = mine[0]
    const up = rowers.filter(p => !club.roster.includes(p.id) && v(p) > v(worst) && p.salary <= worst.salary + spare)
      .sort((a, b) => v(b) - v(a))[0]
    if (!up) break
    club.roster = club.roster.map(id => id === worst.id ? up.id : id)
  }
  const left = cap - payroll(state, club) + cox.salary
  cox = cxs.filter(c => c.salary <= left).sort((a, b) => overall(b) - overall(a))[0] || cox
  club.cox = cox.id
  club.seats = club.roster.slice(0, 8)
  optimizeSeats(state, club, { wind: 'calm', water: 'flat', prestige: 1 }, 80)
}

export function boatOf(state, club) {
  return {
    name: club.name, short: club.short, color: club.color, plan: club.plan, isPlayer: !!club.isPlayer,
    rowers: club.seats.map(id => P(state, id)), cox: P(state, club.cox), gear: club.isPlayer ? upg(state, 'boat') : rivalGear(state),
    bonds: (state.bonds || []).filter(x => club.seats.includes(x.a) && club.seats.includes(x.b)),
    gel: club.isPlayer ? (state.gel || {}) : {},
  }
}

// Coach's quick lineup: stroke = best rhythm, engine room = power, bow pair = technique.
export function suggestSeats(state, club) {
  const avail = club.roster.map(id => P(state, id)).sort((a, b) => score(b) - score(a)).slice(0, 8)
  function score(p) { return overall(p) * (0.6 + 0.4 * p.fresh / 100) * (p.injured ? 0.6 : 1) }
  const take = f => { avail.sort((a, b) => f(b) - f(a)); return avail.shift() }
  const seats = new Array(8)
  seats[7] = take(p => p.technique + (p.trait === 'metronome' ? 15 : 0) + (p.trait === 'diva' ? 10 : 0))
  seats[6] = take(p => p.technique)
  for (const s of [3, 4, 2, 5]) seats[s] = take(p => p.power + (p.trait === 'engine' ? 10 : 0))
  seats[0] = take(p => p.technique); seats[1] = take(p => p.technique)
  club.seats = seats.map(p => p.id)
}

export function optimizeSeats(state, club, cond, iters = 60) {
  const r = rng(club.roster.reduce((a, b) => a * 31 + b, 7) >>> 0)
  if (club.seats.length !== 8) suggestSeats(state, club)
  let best = predict(boatOf(state, club), cond)
  const bench = () => club.roster.filter(id => !club.seats.includes(id))
  for (let k = 0; k < iters; k++) {
    const seats = club.seats.slice()
    const b = bench()
    if (b.length && r() < 0.3) seats[Math.floor(r() * 8)] = pick(r, b)
    else { const i = Math.floor(r() * 8), j = (i + 1 + Math.floor(r() * 7)) % 8;[seats[i], seats[j]] = [seats[j], seats[i]] }
    const old = club.seats; club.seats = seats
    const t = predict(boatOf(state, club), cond)
    if (t < best) best = t; else club.seats = old
  }
  return best
}

// Saved lineups: three slots for the player's seat order, e.g. one for a headwind.
export const LINEUP_SLOTS = ['A', 'B', 'C']
export function saveLineup(state, slot) {
  state.lineups = state.lineups || {}
  state.lineups[slot] = state.player.seats.slice()
}
// Returns an error message, or null once the lineup is back in the boat.
export function loadLineup(state, slot) {
  const seats = state.lineups && state.lineups[slot]
  if (!seats) return 'Nothing saved in that slot yet.'
  const club = state.player
  const missing = seats.filter(id => !club.roster.includes(id))
  if (missing.length) return `${missing.map(id => P(state, id).name).join(' and ')} ${missing.length > 1 ? 'have' : 'has'} left the club since you saved that lineup.`
  club.seats = seats.slice()
  return null
}

export function lineupProblems(state, club) {
  const out = []
  const rowers = club.roster.filter(id => P(state, id).kind === 'rower')
  if (rowers.length < 8) out.push(`You need at least 8 rowers (you have ${rowers.length}).`)
  if (rowers.length > MAX_ROWERS) out.push(`You can carry at most ${MAX_ROWERS} rowers.`)
  if (!club.cox) out.push('You need a cox.')
  if (club.seats.filter(Boolean).length < 8 && rowers.length >= 8) out.push('Fill all 8 seats.')
  return out
}

// ---- Draft ----
export function toggleDraft(state, id) {
  const p = P(state, id), club = state.player
  if (p.kind === 'cox') { club.cox = club.cox === id ? null : id; return }
  const i = club.roster.indexOf(id)
  if (i >= 0) club.roster.splice(i, 1)
  else if (club.roster.length < MAX_ROWERS) club.roster.push(id)
}
// Quick pick: start cheap, upgrade the weakest seat, then try single swaps
// (rower or cox) and keep any that make the crew quicker on paper. One pass
// keeps it quick on a phone and leaves room for a hand-picked squad to do better.
export function quickDraft(state) {
  const club = state.player, cap = capOf(state, club)
  const all = state.draftPool.map(id => P(state, id))
  const coxes = all.filter(p => p.kind === 'cox'), rowers = all.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary)
  club.cox = coxes.slice().sort((a, b) => overall(b) / b.salary - overall(a) / a.salary)[0].id
  club.roster = rowers.slice(0, 9).map(p => p.id)
  for (let k = 0; k < 40; k++) {
    const mine = club.roster.map(id => P(state, id)).sort((a, b) => overall(a) - overall(b))
    const spare = cap - payroll(state, club)
    const up = rowers.filter(p => !club.roster.includes(p.id) && overall(p) > overall(mine[0]) && p.salary <= mine[0].salary + spare).sort((a, b) => overall(b) - overall(a))[0]
    if (!up) break
    club.roster = club.roster.map(id => id === mine[0].id ? up.id : id)
  }
  const cond = { wind: 'calm', water: 'flat' }
  const time = () => { suggestSeats(state, club); return predict(boatOf(state, club), cond) }
  let best = time()
  for (let pass = 0; pass < 1; pass++) {
    let better = false
    for (const c of coxes) {
      if (c.id === club.cox) continue
      const was = club.cox
      club.cox = c.id
      const t = payroll(state, club) <= cap ? time() : Infinity
      if (t < best - 0.01) { best = t; better = true } else club.cox = was
    }
    for (let i = 0; i < club.roster.length; i++) {
      for (const p of rowers) {
        if (club.roster.includes(p.id)) continue
        const was = club.roster[i]
        club.roster[i] = p.id
        const t = payroll(state, club) <= cap ? time() : Infinity
        if (t < best - 0.01) { best = t; better = true } else club.roster[i] = was
      }
    }
    if (!better) break
  }
  suggestSeats(state, club)
  return best
}
export function finishDraft(state) {
  const club = state.player
  if (lineupProblems(state, { ...club, seats: [1, 2, 3, 4, 5, 6, 7, 8] }).length || payroll(state, club) > capOf(state, club)) return false
  suggestSeats(state, club)
  snapshot(state)
  state.sponsor = pickSponsorGoal(state, rnd(state))
  state.derby = pickDerby(state, rnd(state))
  state.draftPool = state.draftPool.filter(id => !club.roster.includes(id) && id !== club.cox)
  state.market = state.draftPool.slice()
  refreshMarket(state)
  state.phase = 'week'
  state.log.unshift(`Season ${state.season}: ${club.name} is on the water. First up: ${state.regattas[0].name}.`)
  return true
}

// ---- Market ----
export function refreshMarket(state) {
  const r = rnd(state)
  resetIds(state.nextId)
  const keep = state.market.filter(() => r() < 0.4).slice(0, 4)
  const lv = state.week * 2 + (state.season - 1) * 4
  while (keep.length < 8) {
    const p = keep.length < 7 ? makeRower(r, lv) : makeCox(r, lv)
    state.people[p.id] = p; keep.push(p.id)
    if (p.kind === 'rower' && r() < 0.3) {
      const others = Object.values(state.people).filter(o => o.kind === 'rower' && o.id !== p.id).map(o => o.id)
      const o = pick(r, others)
      if (!state.bonds.some(x => [x.a, x.b].includes(o))) state.bonds.push({ a: p.id, b: o, kind: r() < 0.5 ? 'friends' : 'rivals' })
    }
  }
  state.nextId = peekId()
  state.market = keep
}
export function sign(state, id) {
  const club = state.player, p = P(state, id)
  if (!state.market.includes(id)) return 'Not on the market.'
  if (p.ovr0 == null) p.ovr0 = overall(p)
  if (p.kind === 'cox') {
    const old = club.cox ? P(state, club.cox).salary : 0
    if (payroll(state, club) - old + p.salary > capOf(state, club)) return 'That would put you over the salary cap.'
    if (club.cox) state.market.push(club.cox)
    club.cox = id
  } else {
    if (club.roster.length >= MAX_ROWERS) return `Your squad is full (${MAX_ROWERS} rowers). Release someone first.`
    if (payroll(state, club) + p.salary > capOf(state, club)) return 'That would put you over the salary cap.'
    club.roster.push(id)
  }
  state.market = state.market.filter(x => x !== id)
  state.log.unshift(`Signed ${p.name}.`)
  return null
}
export function release(state, id) {
  const club = state.player, p = P(state, id)
  if (p.kind === 'cox') return 'Sign a new cox to replace them instead.'
  if (club.roster.length <= 8) return 'You need at least 8 rowers.'
  club.roster = club.roster.filter(x => x !== id)
  const si = club.seats.indexOf(id)
  if (si >= 0) club.seats[si] = club.roster.find(x => !club.seats.includes(x))
  delete club.training[id]
  state.market.push(id)
  state.log.unshift(`Released ${p.name}.`)
  return null
}

// ---- The week before a regatta ----
export function swapSeats(club, a, b) {
  // a and b are rower ids; either may be on the bench
  const ia = club.seats.indexOf(a), ib = club.seats.indexOf(b)
  if (ia >= 0 && ib >= 0) [club.seats[ia], club.seats[ib]] = [b, a]
  else if (ia >= 0) club.seats[ia] = b
  else if (ib >= 0) club.seats[ib] = a
}

export function raceCond(state) {
  const reg = state.regattas[state.week]
  return { ...reg.cond, prestige: reg.prestige }
}

// Race day: forecast may shift, AIs pick their lineup.
export function prepareRace(state) {
  const r = rnd(state)
  state.talkDue = false
  const reg = state.regattas[state.week]
  if (r() < 0.25) { const c = rollCond(r); reg.cond.wind = c.wind; reg.changed = true }
  const cond = raceCond(state)
  for (const c of state.clubs) {
    optimizeSeats(state, c, cond, Math.round((25 + c.level * 10) * diff(state).iters))
    const st = CLUB_STYLES[c.style]
    c.plan = st && r() < 0.6 ? st.plan : pick(r, Object.keys(PLANS))
  }
  const boats = allClubs(state).map(c => boatOf(state, c))
  let starts = null
  if (isHead(reg)) {
    // head races start the quickest-looking crews first, 10 seconds apart
    const order = boats.map((b, i) => ({ i, t: predict(b, cond) })).sort((x, y) => x.t - y.t)
    starts = []
    order.forEach((o, slot) => { starts[o.i] = slot * 10 })
  }
  // where the form book puts you: the crew judges the result against this
  const tips = boats.map(b => predict(b, cond))
  state.tipped = 1 + tips.filter((t, i) => !boats[i].isPlayer && t < tips[boats.findIndex(b => b.isPlayer)]).length
  return { cond, seed: Math.floor(r() * 1e9), boats, starts }
}
export const isHead = reg => /Head$/.test(reg.name)

export function applyResults(state, race) {
  const reg = state.regattas[state.week]
  const order = race.boats.slice().sort((a, b) => a.finish - b.finish)
  const mult = reg.name === 'League Championship' ? 2 : 1
  reg.results = order.map((s, i) => ({ short: s.boat.short, name: s.boat.name, time: s.finish, points: POINTS[i] * mult, splits: s.splits }))
  for (const res of reg.results) state.standings[res.short] += res.points
  const pIdx = order.findIndex(s => s.boat.isPlayer)
  state.lastPlace = pIdx + 1
  state.talkDue = true
  state.talkLine = null
  const reqNews = judgeRequest(state)
  // prize money goes into club funds for boathouse upgrades
  state.lastPrize = PRIZE * POINTS[pIdx] * mult
  state.funds = (state.funds || 0) + state.lastPrize
  // stats and records
  const myTime = order[pIdx].finish
  state.records = state.records || {}
  const best = state.records.best
  if (!best || myTime < best.time) {
    reg.record = !!best
    state.records.best = { time: myTime, regatta: reg.name, season: state.season, cond: { ...reg.cond } }
  }
  const lb = state.records.league
  if (!lb || order[0].finish < lb.time) state.records.league = { time: order[0].finish, club: order[0].boat.name, regatta: reg.name, season: state.season }
  for (const id of [...state.player.seats, state.player.cox]) {
    const p = P(state, id)
    p.stats = p.stats || { races: 0, wins: 0, podiums: 0 }
    p.stats.races++
    if (pIdx === 0) p.stats.wins++
    if (pIdx < 3) p.stats.podiums++
  }
  starOfRace(state, order[pIdx])
  // head-to-head record against every rival club, kept across seasons
  state.h2h = state.h2h || {}
  order.forEach((o, i) => {
    if (i === pIdx) return
    const h = state.h2h[o.boat.short] = state.h2h[o.boat.short] || { w: 0, l: 0 }
    if (i > pIdx) h.w++; else h.l++
  })
  raceHonours(state, order, pIdx)
  derbyResult(state, order, pIdx)
  // neighbours in the boat gel a little more with every race together
  state.gel = state.gel || {}
  const seats = state.player.seats
  for (let i = 0; i < 7; i++) { const k = pairKey(seats[i], seats[i + 1]); state.gel[k] = (state.gel[k] || 0) + 1 }
  // a little from the place itself, mostly from beating or missing the tip
  const tip = state.tipped || pIdx + 1
  const beat = Math.max(-3, Math.min(3, tip - (pIdx + 1)))
  const delta = Math.round([10, 6, 3, 0, -3, -5, -7, -10][pIdx] / 3 + 3 * beat)
  state.lastTip = { tip, place: pIdx + 1 }
  reg.tip = tip
  const club = state.player
  const hasJoker = club.seats.some(id => P(state, id).trait === 'joker')
  for (const id of club.roster) {
    const p = P(state, id)
    let d = delta
    if (d < 0 && hasJoker) d = Math.round(d / 2)
    if (p.trait === 'hothead') d *= 2
    p.morale = clamp(p.morale + d, 0, 100)
    if (club.seats.includes(id)) { p.fresh = clamp(p.fresh - 12, 0, 100); p.benched = 0 }
    else if (p.injured) p.injured = Math.max(0, p.injured - (upg(state, 'physio') ? 2 : 1))
    else {
      // left out: most rowers mind a bit, Prima Donnas mind a lot, Rookies and Lone Wolves shrug
      p.benched = (p.benched || 0) + 1
      const hurt = { diva: 8, rookie: 1, lone: 1, veteran: 2 }[p.trait] ?? 4
      p.morale = clamp(p.morale - hurt, 0, 100)
    }
  }
  // Rowing very tired can bring on a small injury. Rowing injured keeps it from healing.
  const hurtNews = []
  const ir = rnd(state)
  for (const id of club.seats) {
    const p = P(state, id)
    if (p.injured || p.fresh >= 40) continue
    let chance = (40 - p.fresh) / 80
    if (p.trait === 'veteran' || p.trait === 'diesel') chance /= 2
    if (upg(state, 'physio')) chance /= 2
    if (ir() < chance) {
      p.injured = ir() < 0.4 ? 2 : 1
      hurtNews.push({ good: false, text: `${p.name} picked up a niggle from rowing tired. Rest them for ${p.injured} race${p.injured > 1 ? 's' : ''}, or they row at 85% and it won't heal.` })
      state.log.unshift(`${p.name} is injured.`)
    }
  }
  // AI crews tire a little too
  for (const c of state.clubs) for (const id of c.seats) { const p = P(state, id); p.fresh = clamp(p.fresh - 12, 0, 100) }
  state.log.unshift(`${reg.name}: ${club.name} finished ${ordinal(pIdx + 1)} (+${reg.results[pIdx].points} pts).`)
  state.week++
  if (state.week >= state.regattas.length) { state.phase = 'done'; state.offer = null; state.awards = seasonAwards(state); judgeSponsor(state); seasonHonours(state); return }
  weekly(state)
  state.events = [...(reqNews ? [reqNews] : []), ...hurtNews, ...(state.events || [])]
}

export function weekly(state) {
  const r = rnd(state)
  const club = state.player
  const coxT = club.cox && P(state, club.cox).trait
  const notes = []
  for (const id of club.roster) {
    const p = P(state, id)
    const seated = club.seats.includes(id)
    const plan = club.training[id] || (seated ? 'technique' : 'rest')
    const t = TRAINING[plan]
    const gym = upg(state, 'gym')
    const gain = () => (r() < 0.75 ? 1 : 0) + (r() < 0.35 ? 1 : 0) + (r() < 0.12 ? 1 : 0) + (r() < 0.2 * gym ? 1 : 0)
    let g = 0
    if (plan !== 'rest') {
      g = gain() * (p.trait === 'rookie' ? 2 : 1) * (p.age > 32 ? 0.5 : 1)
      g = Math.round(g * (0.5 + p.fresh / 200))
      p[plan] = clamp(p[plan] + g, 1, 99)
    }
    let f = t.fresh
    if (f > 0 && p.trait === 'veteran') f = Math.round(f * 0.6)
    p.fresh = clamp(p.fresh + f + 15, 0, 100)
    if (p.trait === 'diva' && club.seats.indexOf(id) !== 7) { p.morale = clamp(p.morale - 15, 0, 100); notes.push(`${p.name} is sulking about not being at stroke.`) }
    if (coxT === 'motivator') p.morale = clamp(p.morale + 8, 0, 100)
    p.morale = Math.round(p.morale + (65 - p.morale) * 0.1)
    if (g > 0) notes.push(`${p.name} +${g} ${plan}.`)
  }
  const cox = club.cox && P(state, club.cox)
  if (cox) cox.fresh = 100
  state.events = crewEvents(state, r)
  // AI clubs train and occasionally shop
  for (const c of state.clubs) {
    for (const id of c.roster) {
      const p = P(state, id)
      const k = pick(r, ['power', 'technique', 'endurance'])
      if (r() < 0.45 + c.level * 0.1 + diff(state).grow) p[k] = clamp(p[k] + 1 + (p.trait === 'rookie' ? 1 : 0), 1, 99)
      p.fresh = clamp(p.fresh + 20, 0, 100)
    }
    if (r() < 0.35) aiShop(state, c, r)
  }
  refreshMarket(state)
  state.lastWeek = notes
  rollOffer(state, r)
  rollRequest(state, r)
}

// ---- Requests from the squad ----
// Now and then a rower asks for something before the next race. Meet it and they're pleased;
// ignore it and they're put out. Judged on race day, from the lineup and training you race with.
export const REQUEST_CHANCE = 0.35
function rollRequest(state, r) {
  state.request = null
  if (state.week < 1 || state.week >= state.regattas.length || r() >= REQUEST_CHANCE) return
  const club = state.player
  const squad = club.roster.map(id => P(state, id)).filter(p => p.kind === 'rower' && !p.injured)
  const adjacent = (a, b) => Math.abs(club.seats.indexOf(a) - club.seats.indexOf(b)) === 1
  const options = []
  for (const b of state.bonds || []) {
    if (b.kind !== 'friends' || !club.roster.includes(b.a) || !club.roster.includes(b.b)) continue
    if (!club.seats.includes(b.a) || adjacent(b.a, b.b) || P(state, b.a).injured || P(state, b.b).injured) continue
    options.push({ kind: 'friend', id: b.a, other: b.b })
  }
  for (const p of squad) {
    const seated = club.seats.includes(p.id)
    if (p.fresh < 55 && (club.training[p.id] || (seated ? 'technique' : 'rest')) !== 'rest') options.push({ kind: 'rest', id: p.id })
    if (!seated && (p.benched || 0) >= 1 && !p.wantsOut) options.push({ kind: 'race', id: p.id })
  }
  if (options.length) state.request = pick(r, options)
}
export function requestText(state, q = state.request) {
  if (!q) return ''
  const p = P(state, q.id)
  if (!p) return ''
  if (q.kind === 'friend') return `${p.name} wants to sit next to their friend ${P(state, q.other).name} at the next race.`
  if (q.kind === 'rest') return `${p.name} is worn out and asks for a rest week. Set their training to Rest before the next race.`
  if (q.kind === 'race') return `${p.name} is tired of watching and wants a seat at the next race.`
  return ''
}
function judgeRequest(state) {
  const q = state.request
  state.request = null
  if (!q || !state.player.roster.includes(q.id)) return null
  const club = state.player, p = P(state, q.id), fn = x => x.name.split(' ')[0]
  const mood = (x, d) => { x.morale = clamp(x.morale + d, 0, 100) }
  if (q.kind === 'friend') {
    const o = P(state, q.other)
    if (!club.roster.includes(q.other)) return null
    const met = Math.abs(club.seats.indexOf(q.id) - club.seats.indexOf(q.other)) === 1 && club.seats.includes(q.id)
    if (met) { mood(p, 8); mood(o, 8); return { good: true, text: `${fn(p)} and ${fn(o)} got to row side by side, as asked. Both are happy.` } }
    mood(p, -5); return { good: false, text: `${fn(p)} asked to sit next to ${fn(o)} and didn't get to. Mood down.` }
  }
  if (q.kind === 'rest') {
    const seated = club.seats.includes(q.id)
    const met = (club.training[q.id] || (seated ? 'technique' : 'rest')) === 'rest'
    if (met) { mood(p, 6); return { good: true, text: `${fn(p)} got the rest week they asked for and feels looked after.` } }
    mood(p, -6); return { good: false, text: `${fn(p)} asked for a rest week and didn't get one. Mood down.` }
  }
  if (q.kind === 'race') {
    if (club.seats.includes(q.id)) { mood(p, 10); return { good: true, text: `${fn(p)} got the race they asked for. Big smile.` } }
    mood(p, -4); return { good: false, text: `${fn(p)} asked for a race and stayed on the bench. Mood down.` }
  }
  return null
}

// ---- Talking to the crew after a race ----
// One talk per race. What lands depends on the result and on each rower's personality.
export const TALKS = {
  praise: { name: 'Praise the crew', desc: 'Everyone feels good, more so after a good result.' },
  demand: { name: 'Demand more', desc: 'Fires up the competitors and rattles the sensitive ones. Lands best after a poor result.' },
  calm: { name: 'Keep it calm', desc: 'Steady words that Veterans, Metronomes, Rookies and Diesels like.' },
}
const FIERY = ['hothead', 'engine', 'closer', 'captain', 'storm']
const TENDER = ['diva', 'rookie', 'joker']
const STEADY = ['veteran', 'metronome', 'rookie', 'diesel']
export function talkEffect(k, p, place) {
  const good = place <= 3
  if (k === 'praise') return (good ? 6 : 2) + (p.trait === 'joker' ? 2 : 0) - (!good && FIERY.includes(p.trait) ? 4 : 0)
  if (k === 'demand') {
    if (good) return FIERY.includes(p.trait) ? 2 : -4
    return FIERY.includes(p.trait) ? 8 : TENDER.includes(p.trait) ? -6 : 2
  }
  if (k === 'calm') return STEADY.includes(p.trait) ? 6 : 1
  return 0
}
export function crewTalk(state, k) {
  if (!TALKS[k]) return 'Pick a talk.'
  if (!state.talkDue) return 'You have already spoken to the crew after this race.'
  state.talkDue = false
  const place = state.lastPlace || 8
  // first names, unless two rowers share one
  const firsts = state.player.roster.map(id => P(state, id).name.split(' ')[0])
  const fn = p => { const f = p.name.split(' ')[0]; return firsts.filter(x => x === f).length > 1 ? p.name : f }
  const up = [], down = []
  for (const id of state.player.roster) {
    const p = P(state, id)
    const d = talkEffect(k, p, place) * (p.trait === 'hothead' ? 2 : 1)
    p.morale = clamp(p.morale + d, 0, 100)
    if (d >= 6) up.push(fn(p)); else if (d < 0) down.push(fn(p))
  }
  const list = a => a.length > 3 ? `${a.slice(0, 3).join(', ')} and ${a.length - 3} more` : a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0]
  const parts = []
  if (up.length) parts.push(`${list(up)} took it well`)
  if (down.length) parts.push(`${list(down)} didn't like it`)
  state.talkLine = `${TALKS[k].name}: ${parts.length ? parts.join(', and ') + '.' : 'a small lift for the whole squad.'}`
  state.log.unshift(state.talkLine)
  return null
}

// ---- Transfer offers ----
// Now and then a rival club bids for one of your rowers. Selling brings in club funds for
// upgrades but weakens the boat; turning it down pleases loyal rowers and annoys ambitious ones.
export const OFFER_CHANCE = 0.25
const OFFER_AMBITIOUS = ['diva', 'hothead', 'engine', 'closer']
const OFFER_LOYAL = ['captain', 'veteran', 'diesel']
export const offerMood = p => OFFER_AMBITIOUS.includes(p.trait) ? -12 : OFFER_LOYAL.includes(p.trait) ? 8 : 3
export function offerFee(p) { return Math.max(4000, Math.round((p.salary * 1.3 + (overall(p) - 55) * 400) / 500) * 500) }
function rollOffer(state, r) {
  const old = state.offer
  if (old) {
    const c = state.clubs.find(x => x.short === old.club)
    if (state.player.roster.includes(old.id)) state.log.unshift(`${c ? c.name : 'A rival'} withdrew its offer for ${P(state, old.id).name}.`)
    state.offer = null
  }
  if (state.week < 1 || state.week >= state.regattas.length || r() >= OFFER_CHANCE) return
  const club = state.player
  const pool = club.roster.map(id => P(state, id)).filter(p => p.kind === 'rower' && !p.injured).sort((a, b) => overall(b) - overall(a)).slice(0, 5)
  if (!pool.length) return
  const p = pick(r, pool)
  const buyers = state.clubs.filter(c => {
    const v = styleValue(c)
    const worst = c.roster.map(id => P(state, id)).sort((a, b) => v(a) - v(b))[0]
    return worst && payroll(state, c) - worst.salary + p.salary <= CAP && v(p) > v(worst)
  })
  if (!buyers.length) return
  const c = pick(r, buyers)
  state.offer = { club: c.short, id: p.id, fee: offerFee(p) }
}
export function answerOffer(state, accept) {
  const o = state.offer
  if (!o) return 'That offer has gone.'
  state.offer = null
  const club = state.player, p = P(state, o.id), c = state.clubs.find(x => x.short === o.club)
  if (!c || !club.roster.includes(o.id)) return 'That offer has gone.'
  const fn = p.name.split(' ')[0]
  if (accept && club.roster.filter(id => P(state, id).kind === 'rower').length <= 8) { state.offer = o; return `You'd drop below 8 rowers. Sign a spare in the Market first, then sell ${fn}.` }
  if (!accept) {
    const d = offerMood(p)
    p.morale = clamp(p.morale + d, 0, 100)
    state.log.unshift(d < 0
      ? `You turned down ${c.name}'s offer for ${p.name}. ${fn} wanted the move and is unhappy about it.`
      : `You turned down ${c.name}'s offer for ${p.name}. ${fn} is glad to stay.`)
    return null
  }
  // the rower joins the rival, which lets its weakest rower go to the market
  const v = styleValue(c)
  const worst = c.roster.map(id => P(state, id)).sort((a, b) => v(a) - v(b))[0]
  c.roster = c.roster.filter(x => x !== worst.id).concat(p.id)
  c.seats = c.seats.map(x => x === worst.id ? p.id : x)
  state.market = state.market.filter(x => x !== p.id).concat(worst.id)
  club.roster = club.roster.filter(x => x !== p.id)
  const si = club.seats.indexOf(p.id)
  if (si >= 0) club.seats[si] = club.roster.find(x => P(state, x).kind === 'rower' && !club.seats.includes(x))
  delete club.training[p.id]
  p.benched = 0; p.wantsOut = false; p.morale = 70
  state.funds = (state.funds || 0) + o.fee
  state.log.unshift(`Sold ${p.name} to ${c.name} for $${(o.fee / 1000).toFixed(1)}k. ${c.name} let ${worst.name} go.`)
  return null
}

// Things the personalities get up to between regattas.
function crewEvents(state, r) {
  const club = state.player, out = []
  const squad = club.roster.map(id => P(state, id))
  const mood = (p, d) => { p.morale = clamp(p.morale + d, 0, 100) }
  const nb = id => { const i = club.seats.indexOf(id); return i < 0 ? [] : [club.seats[i - 1], club.seats[i + 1]].filter(Boolean).map(x => P(state, x)) }
  const fn = p => p.name.split(' ')[0]
  for (const p of squad) {
    if (out.length >= 3) break
    const x = r()
    switch (p.trait) {
      case 'hothead': {
        const v = nb(p.id).filter(o => o.trait !== 'joker' && o.trait !== 'lone')
        if (v.length && x < 0.25) { const o = pick(r, v); mood(p, -8); mood(o, -8); out.push({ good: false, text: `${fn(p)} and ${fn(o)} had a shouting match on the dock. Both lose mood.` }) }
        break
      }
      case 'joker': if (x < 0.3) { squad.forEach(o => mood(o, 4)); out.push({ good: true, text: `${fn(p)} filled the coach's launch with rubber ducks. The whole squad is in a better mood.` }) } break
      case 'captain': if ((state.lastPlace || 0) > 4 && x < 0.6) { squad.forEach(o => mood(o, 6)); out.push({ good: true, text: `${fn(p)} called a crew meeting after the last result. Spirits are up.` }) } break
      case 'rookie': if (x < 0.18) { p.technique = clamp(p.technique + 3, 1, 99); out.push({ good: true, text: `Something clicked for ${fn(p)} in practice: +3 technique.` }) } break
      case 'veteran': if (x < 0.12) { p.fresh = clamp(p.fresh - 20, 0, 100); out.push({ good: false, text: `${fn(p)}'s back is stiff this week: freshness down.` }) } break
      case 'diva': if (club.seats.indexOf(p.id) === 7 && x < 0.3) { mood(p, 6); out.push({ good: true, text: `${fn(p)} gave an interview about "their" crew. Insufferable, but happy.` }) } break
      case 'storm': if (x < 0.15) { p.endurance = clamp(p.endurance + 2, 1, 99); out.push({ good: true, text: `${fn(p)} went out alone in a gale and came back tougher: +2 endurance.` }) } break
      case 'diesel': if (x < 0.1) { p.endurance = clamp(p.endurance + 2, 1, 99); out.push({ good: true, text: `${fn(p)} quietly logged an extra 40 km: +2 endurance.` }) } break
      case 'engine': if (x < 0.12) { p.power = clamp(p.power + 2, 1, 99); p.fresh = clamp(p.fresh - 10, 0, 100); out.push({ good: true, text: `${fn(p)} set a new erg record: +2 power, but they're tired.` }) } break
    }
  }
  for (const b of state.bonds || []) {
    if (out.length >= 4) break
    if (!club.roster.includes(b.a) || !club.roster.includes(b.b)) continue
    const a = P(state, b.a), c = P(state, b.b)
    if (b.kind === 'rivals' && r() < 0.2) { mood(a, -6); mood(c, -6); out.push({ good: false, text: `${fn(a)} and ${fn(c)} are feuding again.` }) }
    if (b.kind === 'friends' && r() < 0.15) { mood(a, 5); mood(c, 5); out.push({ good: true, text: `${fn(a)} and ${fn(c)} went fishing together. Both in good spirits.` }) }
  }
  // unhappy bench rowers ask to leave, then go if nothing changes
  for (const p of squad) {
    if (p.kind !== 'rower' || p.injured || club.seats.includes(p.id) || (p.benched || 0) < 2 || p.morale >= 25) { p.wantsOut = false; continue }
    if (p.wantsOut && club.roster.length > 8 && r() < 0.6) {
      club.roster = club.roster.filter(x => x !== p.id)
      delete club.training[p.id]
      p.wantsOut = false; p.benched = 0; p.morale = 55
      state.market.push(p.id)
      out.push({ good: false, text: `${p.name} was tired of the bench and has left the club. They're on the market now.` })
    } else if (!p.wantsOut) {
      p.wantsOut = true
      out.push({ good: false, text: `${p.name} has asked for a seat in the boat or a move elsewhere. Race them soon or they may leave.` })
    }
  }
  return out
}

function aiShop(state, c, r) {
  const v = styleValue(c)
  const worst = c.roster.map(id => P(state, id)).sort((a, b) => v(a) - v(b))[0]
  const room = CAP - payroll(state, c) + worst.salary
  const cand = state.market.map(id => P(state, id)).filter(p => p.kind === 'rower' && p.salary <= room && overall(p) > overall(worst) + 3 && v(p) > v(worst))
  if (!cand.length) return
  const p = pick(r, cand)
  c.roster = c.roster.filter(x => x !== worst.id).concat(p.id)
  c.seats = c.seats.map(x => x === worst.id ? p.id : x)
  state.market = state.market.filter(x => x !== p.id).concat(worst.id)
  state.log.unshift(`${c.name} signed ${p.name} and let ${worst.name} go.`)
}

export function newSeason(state) {
  state.season++
  state.week = 0
  state.offer = null
  state.request = null
  state.talkDue = false
  state.talkLine = null
  state.phase = 'week'
  const r = rnd(state)
  for (const p of Object.values(state.people)) {
    p.age++
    if (p.age > 33) for (const k of ['power', 'endurance']) if (p[k]) p[k] = clamp(p[k] - between(r, 0, 2), 1, 99)
    if (p.trait === 'rookie' && p.age > 22) p.trait = pick(r, ['closer', 'joker', 'metronome', 'storm', 'captain', 'diesel'])
    p.fresh = 100
    p.salary = salary(p)
  }
  for (const c of state.clubs) c.level++
  retirements(state, r)
  applyCamp(state)
  contractTalks(state)
  state.regattas = REGATTAS.map(([name, prestige]) => ({ name, prestige, cond: rollCond(r), results: null }))
  state.standings = Object.fromEntries(allClubs(state).map(c => [c.short, 0]))
  refreshMarket(state)
  universityClass(state, r)
  snapshot(state)
  state.sponsor = pickSponsorGoal(state, r)
  state.derby = pickDerby(state, r)
  state.awards = null
  state.log.unshift(`Season ${state.season} begins.`)
}

export function table(state) {
  return allClubs(state).map(c => ({ short: c.short, name: c.name, color: c.color, pts: state.standings[c.short], isPlayer: !!c.isPlayer }))
    .sort((a, b) => b.pts - a.pts)
}
export const ordinal = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th')

// ---- Awards and records ----
function snapshot(state) {
  for (const id of [...state.player.roster, state.player.cox]) { const p = P(state, id); p.ovr0 = overall(p); p.statsAtStart = p.stats ? { ...p.stats } : null }
}

export function seasonAwards(state) {
  const t = table(state)
  const me = t.findIndex(x => x.isPlayer)
  const club = state.player
  const crew = club.roster.map(id => P(state, id))
  const aw = []
  aw.push({ title: 'League champions', who: t[0].name, why: `${t[0].pts} points` })
  // fastest time of the season
  let fast = null
  for (const r of state.regattas) if (r.results && (!fast || r.results[0].time < fast.time)) fast = { ...r.results[0], regatta: r.name }
  if (fast) aw.push({ title: 'Fastest crew of the year', who: fast.name, why: `${fmtTime(fast.time)} at the ${fast.regatta}` })
  const gain = p => overall(p) - (p.ovr0 ?? overall(p))
  const imp = crew.slice().sort((a, b) => gain(b) - gain(a))[0]
  if (imp && gain(imp) > 0) aw.push({ title: 'Most improved', who: imp.name, why: `up ${gain(imp)} overall this season`, mine: true })
  const seasonRaces = p => (p.stats ? p.stats.races : 0) - (p.statsAtStart ? p.statsAtStart.races : 0)
  const iron = crew.slice().sort((a, b) => seasonRaces(b) - seasonRaces(a) || overall(b) - overall(a))[0]
  if (iron && seasonRaces(iron) > 0) aw.push({ title: 'Iron seat', who: iron.name, why: `rowed ${seasonRaces(iron)} of ${state.regattas.length} races`, mine: true })
  const seasonStars = p => ((p.stats && p.stats.stars) || 0) - ((p.statsAtStart && p.statsAtStart.stars) || 0)
  const mvp = crew.slice().sort((a, b) => seasonStars(b) - seasonStars(a) || overall(b) - overall(a))[0]
  if (mvp && seasonStars(mvp) > 0) aw.push({ title: 'Crew MVP', who: mvp.name, why: `rower of the race ${seasonStars(mvp)} time${seasonStars(mvp) > 1 ? 's' : ''} this season`, mine: true })
  const fav = crew.slice().sort((a, b) => b.morale - a.morale)[0]
  if (fav) aw.push({ title: 'Boathouse favourite', who: fav.name, why: `the happiest rower in the club`, mine: true })
  state.history = state.history || []
  state.history.push({ season: state.season, place: me + 1, pts: t[me].pts, champion: t[0].name })
  return aw
}

// Rower of the race: whoever pulled hardest for their seat on the day, with a little left in the tank.
export function starOfRace(state, me) {
  const R = me.boat.rowers
  const score = R.map((p, i) => p.power * me.a.seatMult[i] * me.form[i] * (p.injured ? 0.85 : 1) * (0.85 + 0.15 * me.energy[i] / 100) + 0.25 * p.technique)
  const i = score.indexOf(Math.max(...score))
  const p = P(state, state.player.seats[i])
  p.stats.stars = (p.stats.stars || 0) + 1
  p.morale = clamp(p.morale + 4, 0, 100)
  state.lastStar = { name: p.name, seat: i + 1 }
}

// ---- Retirements and new rookies (new season) ----
const retires = (p, r) => p.kind === 'cox' ? p.age >= 41 || (p.age >= 38 && r() < 0.35) : p.age >= 37 || (p.age >= 35 && r() < 0.35)

function freshRower(state, r, season) {
  resetIds(state.nextId)
  const p = makeRower(r, (season - 1) * 2)
  if (p.trait !== 'rookie') { p.trait = 'rookie'; p.age = between(r, 18, 21); p.power -= 6; p.technique -= 6 }
  p.salary = salary(p)
  state.people[p.id] = p
  state.nextId = peekId()
  return p
}

function retirements(state, r) {
  state.retired = []
  const gone = new Set()
  for (const p of Object.values(state.people)) if (!p.retired && retires(p, r)) { p.retired = true; gone.add(p.id) }
  if (!gone.size) return
  state.market = state.market.filter(id => !gone.has(id))
  for (const c of allClubs(state)) {
    const mine = !!c.isPlayer
    const left = c.roster.filter(id => gone.has(id))
    if (!left.length && !gone.has(c.cox)) continue
    for (const id of left) {
      const p = P(state, id)
      if (mine) state.retired.push(`${p.name} retires at ${p.age}${p.stats ? ` after ${p.stats.races} races and ${p.stats.wins} wins for the club` : ''}.`)
      if (mine && p.stats && p.stats.races) {
        // the club remembers everyone who retired in its colours
        state.legends = state.legends || []
        state.legends.push({ name: p.name, trait: p.trait, age: p.age, season: state.season, races: p.stats.races, wins: p.stats.wins, podiums: p.stats.podiums, stars: p.stats.stars || 0 })
      }
      else state.log.unshift(`${p.name} of ${c.name} retires at ${p.age}.`)
      delete c.training[id]
    }
    c.roster = c.roster.filter(id => !gone.has(id))
    // keep at least 8 rowers: bring someone up from the university squad
    while (c.roster.length < 8) {
      const n = freshRower(state, r, state.season)
      c.roster.push(n.id)
      if (mine) state.retired.push(`${n.name} joins from the university squad to fill the gap.`)
    }
    // fill empty seats with whoever is not already seated, keeping everyone else where they were
    c.seats = c.seats.map(id => gone.has(id) ? null : id)
    for (let i = 0; i < c.seats.length; i++) if (!c.seats[i]) c.seats[i] = c.roster.find(x => !c.seats.includes(x))
    if (gone.has(c.cox)) {
      const old = P(state, c.cox)
      if (mine) state.retired.push(`Your cox ${old.name} retires at ${old.age}.`)
      resetIds(state.nextId)
      const n = makeCox(r, (state.season - 1) * 2)
      state.people[n.id] = n
      state.nextId = peekId()
      c.cox = n.id
      if (mine) state.retired.push(`${n.name} steps in as your new cox.`)
    }
  }
  for (const t of state.retired.slice().reverse()) state.log.unshift(t)
}

// Pre-season camp, picked on the season-end screen and run before contract talks.
export const CAMPS = {
  altitude: { name: 'Altitude camp', desc: 'Every rower gains 2 endurance.' },
  technique: { name: 'Technique camp', desc: 'Every rower gains 2 technique.' },
  bonding: { name: 'Team-building week', desc: 'Everyone gains 12 mood, and neighbours in the boat gel as if they had raced together twice more.' },
}
export function applyCamp(state) {
  // rival clubs go to camp too, so a camp keeps you level rather than racing ahead
  const r = rnd(state)
  for (const c of state.clubs) {
    const stat = r() < 0.5 ? 'endurance' : 'technique'
    for (const id of c.roster) { const p = P(state, id); p[stat] = clamp(p[stat] + 2, 1, 99); p.salary = salary(p) }
  }
  const k = state.camp
  state.camp = null
  if (!CAMPS[k]) return
  const club = state.player
  for (const id of club.roster) {
    const p = P(state, id)
    if (k === 'altitude') p.endurance = clamp(p.endurance + 2, 1, 99)
    if (k === 'technique') p.technique = clamp(p.technique + 2, 1, 99)
    if (k === 'bonding') p.morale = clamp(p.morale + 12, 0, 100)
  }
  if (k === 'bonding') {
    state.gel = state.gel || {}
    for (let i = 0; i < 7; i++) { const key = pairKey(club.seats[i], club.seats[i + 1]); state.gel[key] = (state.gel[key] || 0) + 2 }
  }
  for (const p of club.roster.map(id => P(state, id))) p.salary = salary(p)
  const name = CAMPS[k].name.toLowerCase()
  const line = `Pre-season: the squad went on ${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}.`
  state.retired = (state.retired || []).concat(line)
  state.log.unshift(line)
}

// New contracts each season: happy rowers sign on for a little less, unhappy ones ask for more.
export const LOYAL = 0.9, GRUMPY = 1.12
export function contractTalks(state) {
  const club = state.player, happy = [], grumpy = []
  for (const id of [...club.roster, club.cox].filter(Boolean)) {
    const p = P(state, id)
    if (p.morale >= 70) { p.salary = Math.max(800, Math.round(p.salary * (diff(state).loyal ?? LOYAL) / 100) * 100); happy.push(p.name) }
    else if (p.morale < 35) { p.salary = Math.round(p.salary * GRUMPY / 100) * 100; grumpy.push(p.name) }
  }
  const news = []
  if (happy.length) news.push(`Happy to stay: ${happy.join(', ')} signed on for ${Math.round((1 - (diff(state).loyal ?? LOYAL)) * 100)}% less than their market rate.`)
  if (grumpy.length) news.push(`Asking for more: ${grumpy.join(', ')} wanted 12% over their market rate to stay.`)
  const over = payroll(state, club) - capOf(state, club)
  if (over > 0) news.push(`New contracts put you ${'$' + over.toLocaleString('en-US')} over the cap. You can still race, but you can't sign anyone until you're back under.`)
  state.retired = (state.retired || []).concat(news)
  for (const t of news.slice().reverse()) state.log.unshift(t)
}

function universityClass(state, r) {
  for (let i = 0; i < 2; i++) state.market.push(freshRower(state, r, state.season).id)
  state.log.unshift('Two university graduates are on the market.')
}

// ---- Sponsor goals ----
// Each season the club's sponsor sets one goal. Meet it and next season's cap
// grows by SPONSOR_BONUS; miss it and some of that extra money goes away again.
export const SPONSOR_BONUS = 4000
export const SPONSOR_MAX = 16000
const placeOf = (state, short) => table(state).findIndex(r => r.short === short) + 1
const myPlaces = state => state.regattas.filter(g => g.results).map(g => g.results.findIndex(x => x.short === 'YOU') + 1)
const SPONSOR_GOALS = {
  top3: { text: () => 'Finish the season in the top 3.', check: s => placeOf(s, 'YOU') <= 3 },
  win: { text: () => 'Win at least one regatta.', check: s => myPlaces(s).includes(1) },
  podiums: { text: () => 'Finish on the podium (top 3) in at least three regattas.', check: s => myPlaces(s).filter(p => p <= 3).length >= 3 },
  champ: { text: () => 'Finish in the top 3 at the League Championship.', check: s => myPlaces(s)[s.regattas.length - 1] <= 3 },
  beat: { text: (s, g) => `Finish above ${allClubs(s).find(c => c.short === g.club).name} in the final table.`, check: (s, g) => placeOf(s, 'YOU') < placeOf(s, g.club) },
}
export function pickSponsorGoal(state, r) {
  const last = state.sponsor && state.sponsor.id
  const ids = Object.keys(SPONSOR_GOALS).filter(id => id !== last)
  const id = pick(r, ids)
  const g = { id }
  if (id === 'beat') {
    // a club that looks a bit stronger than yours right now
    const cond = { wind: 'calm', water: 'flat' }
    const field = allClubs(state).map(c => ({ c, t: predict(boatOf(state, c), cond) })).sort((a, b) => a.t - b.t)
    const me = field.findIndex(f => f.c.isPlayer)
    g.club = field[Math.max(0, me - 1)].c.isPlayer ? field[me + 1].c.short : field[Math.max(0, me - 1)].c.short
  }
  g.text = SPONSOR_GOALS[id].text(state, g)
  return g
}
export function judgeSponsor(state) {
  const g = state.sponsor
  if (!g || g.met !== undefined) return
  g.met = !!SPONSOR_GOALS[g.id].check(state, g)
  const before = state.capBonus || 0
  state.capBonus = g.met ? Math.min(SPONSOR_MAX, before + SPONSOR_BONUS) : Math.max(0, before - SPONSOR_BONUS / 2)
  g.change = state.capBonus - before
  state.log.unshift(g.met ? `The sponsor is pleased: goal met. Your cap grows to $${(capOf(state, state.player) / 1000).toFixed(1)}k next season.`
    : `The sponsor's goal was missed.${g.change ? ` Your cap drops to $${(capOf(state, state.player) / 1000).toFixed(1)}k.` : ''}`)
}

// ---- Boathouse upgrades, bought with prize money ----
export const PRIZE = 600 // dollars per league point
export const UPGRADES = {
  boat: { name: 'Racing shell', desc: 'A lighter, stiffer boat. Each level makes your crew about 1 second faster over 2,000 m.', cost: [18000, 30000, 45000] },
  gym: { name: 'Boathouse gym', desc: 'Better kit means bigger gains from power, technique and endurance training.', cost: [15000, 28000] },
  physio: { name: 'Club physio', desc: 'Halves the chance of injury and heals injured rowers twice as fast.', cost: [16000] },
}
// Rival clubs buy better boats as seasons go by: from season 2 on Normal, from the start on Hard.
export const rivalGear = state => Math.max(0, Math.min(3, (diff(state).gear ?? -1) + state.season))
export const upg = (state, k) => (state.upgrades && state.upgrades[k]) || 0
export function buyUpgrade(state, k) {
  const u = UPGRADES[k], lvl = upg(state, k)
  if (!u || lvl >= u.cost.length) return 'That is already fully upgraded.'
  const cost = u.cost[lvl]
  if ((state.funds || 0) < cost) return `You need $${(cost / 1000).toFixed(0)}k in club funds for that.`
  state.funds -= cost
  state.upgrades = { ...(state.upgrades || {}), [k]: lvl + 1 }
  if (k === 'boat' && lvl + 1 === u.cost.length) award(state, 'shell')
  state.log.unshift(`Bought ${u.name}${u.cost.length > 1 ? ' level ' + (lvl + 1) : ''}.`)
  return null
}

// ---- Honours board: one-off achievements for the player's club ----
export const HONOURS = {
  firstwin: { name: 'First win', desc: 'Win a regatta.' },
  photo: { name: 'Photo finish', desc: 'Win a regatta by less than half a second.' },
  comeback: { name: 'From the back', desc: 'Win a regatta after being last at 500 m.' },
  wire: { name: 'Wire to wire', desc: 'Lead at every mark and win.' },
  derby: { name: 'Pride of the river', desc: 'Beat your derby rival in every race of a season.' },
  fast: { name: 'Under 5:45', desc: 'Row 2,000 m in under 5 minutes 45 seconds.' },
  hattrick: { name: 'Hat-trick', desc: 'Win three regattas in one season.' },
  champs: { name: 'League champions', desc: 'Win the league.' },
  dynasty: { name: 'Dynasty', desc: 'Win the league twice.' },
  hard: { name: 'Hard as nails', desc: 'Win the league on Hard.' },
  sponsor: { name: "Sponsor's favourite", desc: 'Meet three sponsor goals.' },
  shell: { name: 'Best boat on the river', desc: 'Fully upgrade the racing shell.' },
}
function award(state, id) {
  state.honours = state.honours || {}
  if (state.honours[id]) return
  state.honours[id] = { season: state.season }
  state.newHonours = [...(state.newHonours || []), id]
  state.log.unshift(`Honour earned: ${HONOURS[id].name}.`)
}
function raceHonours(state, order, pIdx) {
  state.newHonours = []
  const me = order[pIdx]
  if (me.finish < 345) award(state, 'fast')
  if (pIdx !== 0) return
  award(state, 'firstwin')
  if (order[1] && order[1].finish - me.finish < 0.5) award(state, 'photo')
  const last500 = Math.max(...order.map(b => b.splits[500] ?? Infinity))
  if (me.splits[500] != null && me.splits[500] >= last500 && order.length > 1) award(state, 'comeback')
  if ([500, 1000, 1500].every(m => order.every(b => b === me || (b.splits[m] ?? Infinity) >= me.splits[m]))) award(state, 'wire')
  const wins = state.regattas.filter(g => g.results && g.results[0].short === 'YOU').length // includes this race
  if (wins >= 3) award(state, 'hattrick')
}
function seasonHonours(state) {
  const titles = (state.history || []).filter(h => h.place === 1).length
  if (titles >= 1) award(state, 'champs')
  if (titles >= 2) award(state, 'dynasty')
  if (titles >= 1 && state.history[state.history.length - 1].place === 1 && state.difficulty === 'hard') award(state, 'hard')
  state.sponsorsMet = (state.sponsorsMet || 0) + (state.sponsor && state.sponsor.met ? 1 : 0)
  if (state.sponsorsMet >= 3) award(state, 'sponsor')
}

// ---- The derby: one rival each season that the whole club wants to beat ----
export function pickDerby(state, r) {
  const avoid = state.sponsor && state.sponsor.club
  const options = state.clubs.filter(c => c.short !== avoid && c.short !== (state.derby && state.derby.club))
  const c = pick(r, options.length ? options : state.clubs)
  return { club: c.short, name: c.name, won: 0, lost: 0 }
}
function derbyResult(state, order, pIdx) {
  const d = state.derby
  state.lastDerby = null
  if (!d) return
  const theirs = order.findIndex(b => b.boat.short === d.club)
  if (theirs < 0) return
  const won = pIdx < theirs
  if (won) d.won++; else d.lost++
  state.lastDerby = { won, name: d.name }
  // the derby result lifts or dents the whole squad's mood
  for (const id of state.player.roster) { const p = P(state, id); p.morale = clamp(p.morale + (won ? 4 : -3), 0, 100) }
  state.log.unshift(won ? `Derby win over ${d.name}. The boathouse is buzzing.` : `Lost the derby to ${d.name}. Quiet bus home.`)
  if (state.week + 1 >= state.regattas.length && d.lost === 0 && d.won >= state.regattas.length) award(state, 'derby')
}
