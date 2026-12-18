import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rng, makeRower, makeCox, resetIds } from '../src/data.mjs'
import { analyze, predict, runRace, createRace, stepRace, callPower10, pairKey } from '../src/sim.mjs'
import * as L from '../src/league.mjs'
import { exportCrew, importCrew } from '../src/share.mjs'

const calm = { wind: 'calm', water: 'flat', prestige: 1 }
function crew(seed, tweak = () => {}) {
  resetIds(1)
  const r = rng(seed)
  const rowers = Array.from({ length: 8 }, () => ({ ...makeRower(r), trait: 'lone', power: 60, technique: 60, endurance: 60, weight: 85 }))
  const cox = { ...makeCox(r), trait: 'steady', steering: 70, calls: 70, weight: 55 }
  const b = { name: 'T', short: 'T', color: '#000', plan: 'even', rowers, cox }
  tweak(b)
  return b
}

test('same seed gives the same race', () => {
  const s1 = L.newGame(7), s2 = L.newGame(7)
  const r1 = runRace(L.allClubs(s1).slice(1).map(c => L.boatOf(s1, c)), calm, 99)
  const r2 = runRace(L.allClubs(s2).slice(1).map(c => L.boatOf(s2, c)), calm, 99)
  assert.deepEqual(r1.boats.map(b => b.finish), r2.boats.map(b => b.finish))
})

test('race times look like an eight', () => {
  const s = L.newGame(3)
  for (const c of s.clubs) {
    const t = predict(L.boatOf(s, c), calm)
    assert.ok(t > 320 && t < 400, `${c.name} ${t}`)
  }
})

test('a Metronome at stroke helps, elsewhere it does not', () => {
  const base = predict(crew(1), calm)
  const atStroke = predict(crew(1, b => { b.rowers[7].trait = 'metronome' }), calm)
  const atBow = predict(crew(1, b => { b.rowers[0].trait = 'metronome' }), calm)
  assert.ok(atStroke < base - 0.5)
  assert.equal(atBow, base)
})

test('Big Engine wants the engine room', () => {
  const mid = predict(crew(1, b => { b.rowers[4].trait = 'engine' }), calm)
  const bow = predict(crew(1, b => { b.rowers[0].trait = 'engine' }), calm)
  assert.ok(mid < bow)
})

test('a Veteran beside a Rookie removes big-regatta nerves', () => {
  const big = { ...calm, prestige: 3 }
  const alone = crew(1, b => { b.rowers[3].trait = 'rookie'; b.rowers[0].trait = 'veteran' })
  const mentored = crew(1, b => { b.rowers[3].trait = 'rookie'; b.rowers[4].trait = 'veteran' })
  assert.ok(analyze(alone, big).notes.some(n => /nervous/.test(n.text)))
  assert.ok(predict(mentored, big) < predict(alone, big))
})

test('two Hotheads side by side cost chemistry', () => {
  const a = analyze(crew(1, b => { b.rowers[2].trait = 'hothead'; b.rowers[3].trait = 'hothead'; b.rowers[2].trait = 'hothead' }), calm)
  assert.ok(a.chem < 0)
})

test('a Stormrider likes a headwind and a Closer finishes fast', () => {
  const head = { ...calm, wind: 'head' }
  assert.ok(predict(crew(1, b => b.rowers.forEach(p => p.trait = 'storm')), head) < predict(crew(1), head))
  const race = runRace([{ ...crew(1, b => b.rowers.forEach(p => p.trait = 'closer')), isPlayer: true }, { ...crew(1), isPlayer: true }], calm, 1, { noise: false })
  const [c, n] = race.boats
  assert.ok(c.finish - c.splits[1500] < n.finish - n.splits[1500])
})

test('Power 10 speeds the boat up', () => {
  const race = createRace([{ ...crew(1), isPlayer: true }, { ...crew(1), isPlayer: true }], calm, 1, { noise: false })
  while (race.boats[0].dist < 800) stepRace(race)
  callPower10(race, 0)
  for (let i = 0; i < 40; i++) stepRace(race)
  assert.ok(race.boats[0].dist > race.boats[1].dist + 2)
})

test('AI clubs stay under the cap and a full season plays out', () => {
  const s = L.newGame(11)
  for (const c of s.clubs) assert.ok(L.payroll(s, c) <= L.CAP, c.name)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 9)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  for (let w = 0; w < 6; w++) {
    const { cond, seed, boats } = L.prepareRace(s)
    L.applyResults(s, runRace(boats, cond, seed))
  }
  assert.equal(s.phase, 'done')
  const total = Object.values(s.standings).reduce((a, b) => a + b, 0)
  assert.equal(total, L.POINTS.reduce((a, b) => a + b) * 7)
  assert.ok(s.awards.length >= 3, 'season awards handed out')
  assert.equal(s.history.length, 1)
  assert.ok(s.records.best.time > 300)
  const seated = s.people[s.player.seats[0]]
  assert.ok(seated.stats.races >= 1)
  L.newSeason(s)
  assert.equal(s.season, 2)
  assert.equal(s.awards, null)
})

test('every difficulty keeps rival crews under the cap', () => {
  for (const d of Object.keys(L.DIFFICULTY)) for (let seed = 1; seed < 25; seed++) {
    const s = L.newGame(seed, 'x', d)
    assert.equal(s.difficulty, d)
    for (const c of s.clubs) {
      assert.ok(L.payroll(s, c) <= L.CAP, `${d} ${seed} ${c.name}`)
      assert.ok(c.roster.length >= 8)
    }
  }
})

test('old rowers retire and every club still has a full, valid crew', () => {
  const s = L.newGame(4)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 9)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  let retiredSeen = 0
  for (let season = 1; season <= 6; season++) {
    for (let w = 0; w < 6; w++) {
      const { cond, seed, boats } = L.prepareRace(s)
      L.applyResults(s, runRace(boats, cond, seed))
    }
    L.newSeason(s)
    retiredSeen += Object.values(s.people).filter(p => p.retired).length
    for (const c of L.allClubs(s)) {
      assert.ok(c.roster.length >= 8, c.name)
      assert.equal(new Set(c.seats).size, 8, c.name)
      for (const id of [...c.seats, c.cox]) { assert.ok(s.people[id], c.name); assert.ok(!s.people[id].retired, c.name) }
      for (const id of c.seats) assert.ok(c.roster.includes(id), c.name)
    }
    for (const id of s.market) assert.ok(!s.people[id].retired)
  }
  assert.ok(retiredSeen > 0)
})

test('head race times are measured from each crew\'s own start', () => {
  const boats = [{ ...crew(1), isPlayer: true }, { ...crew(1), isPlayer: true }]
  const plain = runRace(boats, calm, 3, { noise: false })
  const head = runRace(boats, calm, 3, { noise: false, starts: [0, 40] })
  assert.ok(Math.abs(head.boats[1].finish - plain.boats[1].finish) < 0.5)
  assert.ok(head.t > plain.t + 30)
})

test('a rower left on the bench gets unhappy, asks to leave, then goes', () => {
  const s = L.newGame(21)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 9)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  const spare = s.player.roster.find(id => !s.player.seats.includes(id))
  const p = s.people[spare]
  p.trait = 'diva'
  const start = p.morale
  let asked = false
  for (let w = 0; w < 5 && s.player.roster.includes(spare); w++) {
    p.morale = Math.min(p.morale, 20)
    const { cond, seed, boats } = L.prepareRace(s)
    L.applyResults(s, runRace(boats, cond, seed))
    if (p.wantsOut) asked = true
  }
  assert.ok(p.benched > 0 || !s.player.roster.includes(spare))
  assert.ok(asked, 'asked to leave')
  assert.ok(start > 20)
  assert.ok(s.player.roster.length >= 8)
})

test('sponsor goals are judged at season end and move the cap', () => {
  const s = L.newGame(5)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 9)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  assert.ok(s.sponsor && s.sponsor.text)
  for (let w = 0; w < 6; w++) { const { cond, seed, boats } = L.prepareRace(s); L.applyResults(s, runRace(boats, cond, seed)) }
  assert.equal(typeof s.sponsor.met, 'boolean')
  assert.equal(L.capOf(s, s.player), L.CAP + (s.capBonus || 0))
  assert.equal(L.capOf(s, s.clubs[0]), L.CAP)
  if (s.sponsor.met) assert.equal(s.capBonus, L.SPONSOR_BONUS)
  else assert.equal(s.capBonus, 0)
  const old = s.sponsor.id
  L.newSeason(s)
  assert.notEqual(s.sponsor.id, old)
  assert.equal(s.sponsor.met, undefined)
  // every goal type can be set up and judged
  for (let k = 0; k < 30; k++) {
    const g = L.pickSponsorGoal(s, Math.random)
    assert.ok(g.text.length > 10)
    if (g.id === 'beat') assert.notEqual(g.club, 'YOU')
  }
})

test('rowing exhausted can injure, injured rowers are slower and heal on the bench', () => {
  const s = L.newGame(8)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 10)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  const before = predict(L.boatOf(s, s.player), L.raceCond(s))
  s.people[s.player.seats[4]].injured = 1
  assert.ok(predict(L.boatOf(s, s.player), L.raceCond(s)) > before + 0.3, 'an injured rower slows the boat')
  delete s.people[s.player.seats[4]].injured
  for (const id of s.player.seats) s.people[id].fresh = 5
  const { cond, seed, boats } = L.prepareRace(s)
  L.applyResults(s, runRace(boats, cond, seed))
  const hurt = s.player.roster.filter(id => s.people[id].injured)
  assert.ok(hurt.length >= 2, 'exhausted crews pick up injuries')
  assert.ok(s.events.some(e => /niggle/.test(e.text)))
  const p = s.people[hurt[0]]
  const n = p.injured
  s.player.seats = s.player.seats.map(id => id === p.id ? s.player.roster.find(x => !s.player.seats.includes(x)) : id)
  const r2 = L.prepareRace(s)
  L.applyResults(s, runRace(r2.boats, r2.cond, r2.seed))
  assert.equal(p.injured, n - 1, 'heals while resting')
})

test('crew codes round-trip, reject junk and race', () => {
  const s = L.newGame(3)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 8)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  const code = exportCrew(s.player, s.people)
  assert.ok(code.startsWith('SWING1-') && code.length < 900, code.length)
  const boat = importCrew('  ' + code.slice(0, 40) + '\n' + code.slice(40) + ' ')
  assert.equal(boat.rowers.length, 8)
  assert.deepEqual(boat.rowers.map(p => p.power), s.player.seats.map(id => s.people[id].power))
  assert.equal(boat.cox.name, s.people[s.player.cox].name)
  const cond = L.raceCond(s)
  const mine = L.boatOf(s, s.player)
  assert.ok(Math.abs(predict(boat, cond) - predict({ ...mine, isPlayer: false }, cond)) < 1.5, 'an imported crew is as fast as the original')
  const race = runRace([mine, boat], cond, 9)
  assert.ok(race.boats.every(b => b.finish > 300))
  assert.throws(() => importCrew('hello'), /doesn't look like/)
  assert.throws(() => importCrew('SWING1-@@@'), /damaged/)
  const evil = 'SWING1-' + Buffer.from(JSON.stringify({ n: '<img src=x>', r: Array(8).fill(['<b>x', 'nope', 500, -4, 'a', 300]), x: ['c', 'zz', 1, 1, 1] })).toString('base64')
  const b2 = importCrew(evil)
  assert.ok(!b2.name.includes('<') && b2.rowers.every(p => p.power === 99 && p.technique === 1 && p.weight === 110 && !p.name.includes('<')))
})

test('prize money buys upgrades, and a better boat is faster', () => {
  const s = L.newGame(4)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 9)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  const { cond, seed, boats } = L.prepareRace(s)
  L.applyResults(s, runRace(boats, cond, seed))
  assert.equal(s.funds, L.PRIZE * L.POINTS[s.lastPlace - 1])
  assert.match(L.buyUpgrade(s, 'boat'), /need/)
  s.funds = 100000
  const c = L.raceCond(s)
  const before = predict(L.boatOf(s, s.player), c)
  assert.equal(L.buyUpgrade(s, 'boat'), null)
  assert.equal(s.funds, 100000 - L.UPGRADES.boat.cost[0])
  const after = predict(L.boatOf(s, s.player), c)
  assert.ok(before - after > 0.6 && before - after < 2, `${before} -> ${after}`)
  assert.equal(L.buyUpgrade(s, 'physio'), null)
  assert.match(L.buyUpgrade(s, 'physio'), /fully/)
})

test('honours are earned once and the board fills over seasons', () => {
  const s = L.newGame(12)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => b.power - a.power).slice(0, 8)) L.toggleDraft(s, p.id)
  // make the crew far too good so it wins everything
  for (const id of s.player.roster) Object.assign(s.people[id], { power: 99, technique: 99, endurance: 99 })
  s.capBonus = 1e6 // strongest rowers may not fit the normal cap
  assert.ok(L.finishDraft(s))
  for (let w = 0; w < 6; w++) { const { cond, seed, boats } = L.prepareRace(s); L.applyResults(s, runRace(boats, cond, seed)) }
  for (const id of ['firstwin', 'wire', 'hattrick', 'champs']) assert.ok(s.honours[id], id)
  const n = Object.keys(s.honours).length
  assert.ok(Object.keys(s.honours).every(id => L.HONOURS[id]))
  L.newSeason(s)
  for (const id of s.player.roster) Object.assign(s.people[id], { power: 99, technique: 99, endurance: 99 })
  for (let w = 0; w < 6; w++) { const { cond, seed, boats } = L.prepareRace(s); L.applyResults(s, runRace(boats, cond, seed)) }
  assert.ok(s.honours.dynasty)
  assert.equal(s.honours.firstwin.season, 1, 'first honour keeps its season')
  assert.ok(Object.keys(s.honours).length > n)
})

test('a settled lineup gels: neighbours who race together gain a little chemistry', () => {
  const s = L.newGame(14)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 8)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  const c = L.raceCond(s)
  const chem0 = analyze(L.boatOf(s, s.player), c).chem
  for (let w = 0; w < 3; w++) { const { cond, seed, boats } = L.prepareRace(s); L.applyResults(s, runRace(boats, cond, seed)) }
  const [a, b] = s.player.seats
  assert.equal(s.gel[pairKey(a, b)], 3)
  const chem3 = analyze(L.boatOf(s, s.player), c).chem
  const lone = s.player.seats.filter(id => s.people[id].trait === 'lone').length
  assert.ok(chem3 > chem0 || lone > 0, `${chem0} -> ${chem3}`)
  assert.ok(chem3 - chem0 <= 0.7 + 1e-9)
  assert.ok(analyze(L.boatOf(s, s.player), c).pairs.some(p => p.why.some(w => /side by side/.test(w))) || lone > 0)
})

test('a derby rival is set each season and its result moves the squad mood', () => {
  const s = L.newGame(15)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 9)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  assert.ok(s.derby && s.clubs.some(c => c.short === s.derby.club))
  for (let w = 0; w < 6; w++) { const { cond, seed, boats } = L.prepareRace(s); L.applyResults(s, runRace(boats, cond, seed)) }
  assert.equal(s.derby.won + s.derby.lost, 6)
  const first = s.derby.club
  L.newSeason(s)
  assert.notEqual(s.derby.club, first)
  assert.equal(s.derby.won + s.derby.lost, 0)
})

test('happy rowers sign on for less and unhappy ones ask for more', () => {
  const s = L.newGame(21)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 8)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  const [a, b, c] = s.player.roster.map(id => s.people[id])
  a.morale = 90; b.morale = 10; c.morale = 50
  const [sa, sb, sc] = [a.salary, b.salary, c.salary]
  L.contractTalks(s)
  assert.ok(a.salary < sa || a.salary === 800)
  assert.ok(b.salary > sb)
  assert.equal(c.salary, sc)
  assert.ok(s.retired.some(t => /Happy to stay/.test(t)) && s.retired.some(t => /Asking for more/.test(t)))
})

test('a mid-race wind shift slows a crew that rows into it', () => {
  const b = { ...crew(4), isPlayer: true }
  const run = shift => {
    const race = createRace([b], calm, 5, { noise: false })
    if (shift) race.shift = { t: 150, wind: 'head', done: false }
    while (!race.done) stepRace(race)
    return race
  }
  const plain = run(false), windy = run(true)
  assert.ok(windy.boats[0].finish > plain.boats[0].finish + 1, `${plain.boats[0].finish} ${windy.boats[0].finish}`)
  assert.equal(windy.cond.wind, 'head')
  assert.ok(windy.boats[0].events.some(e => e.wind === 'head'))
})

test('each race names a rower of the race from your boat', () => {
  const s = L.newGame(23)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 8)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  for (let w = 0; w < 6; w++) { const { cond, seed, boats } = L.prepareRace(s); L.applyResults(s, runRace(boats, cond, seed)) }
  const stars = s.player.roster.map(id => s.people[id].stats?.stars || 0)
  assert.equal(stars.reduce((a, b) => a + b, 0), 6)
  assert.ok(s.lastStar && s.lastStar.seat >= 1 && s.lastStar.seat <= 8)
  assert.ok(s.awards.some(a => a.title === 'Crew MVP' && /rower of the race/.test(a.why)))
  console.log('stars spread', stars.filter(Boolean).length)
})

test('a pre-season camp changes the squad for next season', () => {
  const s = L.newGame(25)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 8)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  const id = s.player.seats[3], before = s.people[id].technique
  s.camp = 'technique'
  L.applyCamp(s)
  assert.equal(s.people[id].technique, Math.min(99, before + 2))
  assert.equal(s.camp, null)
  s.camp = 'bonding'; const m = s.people[id].morale
  L.applyCamp(s)
  assert.equal(s.people[id].morale, Math.min(100, m + 12))
  assert.equal(s.gel[pairKey(s.player.seats[0], s.player.seats[1])], 2)
})

test('a saved lineup comes back, and says who has left', () => {
  const s = L.newGame(27)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 9)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  const saved = s.player.seats.slice()
  L.saveLineup(s, 'A')
  L.swapSeats(s.player, saved[0], saved[7])
  assert.notDeepEqual(s.player.seats, saved)
  assert.equal(L.loadLineup(s, 'A'), null)
  assert.deepEqual(s.player.seats, saved)
  assert.match(L.loadLineup(s, 'B'), /Nothing saved/)
  const gone = saved[2]
  s.player.roster = s.player.roster.filter(id => id !== gone)
  assert.match(L.loadLineup(s, 'A'), /left the club/)
})

test('head-to-head records count every rival in every race', () => {
  const s = L.newGame(29)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 8)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  for (let w = 0; w < 2; w++) { const { cond, seed, boats } = L.prepareRace(s); L.applyResults(s, runRace(boats, cond, seed)) }
  assert.equal(Object.keys(s.h2h).length, 7)
  for (const h of Object.values(s.h2h)) assert.equal(h.w + h.l, 2)
  const placeSum = Object.values(s.h2h).reduce((a, h) => a + h.l, 0)
  assert.ok(placeSum >= 0 && placeSum <= 14)
})

test('a replay with the recorded calls finishes exactly like the race', () => {
  const s = L.newGame(31)
  const boats = s.clubs.map(c => L.boatOf(s, c)); boats[0] = { ...boats[0], isPlayer: true }
  const snap = JSON.parse(JSON.stringify(boats))
  const live = createRace(boats, calm, 77), script = []
  while (!live.done) {
    if (Math.abs(live.t - 60) < 1e-9) { live.boats[0].pace = 1.04; script.push({ t: live.t, k: 'pace', i: 0, v: 1.04 }) }
    if (Math.abs(live.t - 200) < 1e-9 && callPower10(live, 0)) script.push({ t: live.t, k: 'p10', i: 0 })
    stepRace(live)
  }
  const again = createRace(snap, calm, 77); again.script = script.map(e => ({ ...e }))
  while (!again.done) stepRace(again)
  assert.deepEqual(again.boats.map(b => b.finish), live.boats.map(b => b.finish))
  const plain = createRace(JSON.parse(JSON.stringify(snap)), calm, 77)
  while (!plain.done) stepRace(plain)
  assert.notEqual(plain.boats[0].finish, live.boats[0].finish)
})

test('a transfer offer can be sold or turned down', () => {
  const s = L.newGame(31)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 9)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  const seated = s.player.seats[3], buyer = s.clubs[0]
  // sell a seated rower: the bench rower takes the seat, the fee lands in funds
  s.offer = { club: buyer.short, id: seated, fee: 9000 }
  const funds = s.funds || 0
  assert.equal(L.answerOffer(s, true), null)
  assert.ok(!s.player.roster.includes(seated))
  assert.ok(buyer.roster.includes(seated))
  assert.equal(s.player.seats.filter(Boolean).length, 8)
  assert.ok(!s.player.seats.includes(seated))
  assert.equal(s.funds, funds + 9000)
  assert.equal(s.offer, null)
  assert.equal(buyer.roster.length, new Set(buyer.roster).size)
  // with only 8 rowers left a sale is refused and the offer stays
  const next = s.player.seats[0]
  s.offer = { club: buyer.short, id: next, fee: 5000 }
  assert.match(L.answerOffer(s, true), /fewer than 8|below 8/)
  assert.ok(s.offer)
  // turning it down changes mood by personality
  const p = s.people[next]
  p.trait = 'diva'; p.morale = 50
  assert.equal(L.answerOffer(s, false), null)
  assert.equal(p.morale, 38)
  assert.ok(s.player.roster.includes(next))
  // offers roll after races and vanish if ignored
  let seen = 0
  for (let i = 0; i < 20; i++) {
    const t = L.newGame(100 + i)
    const tp = t.draftPool.map(id => t.people[id])
    L.toggleDraft(t, tp.find(q => q.kind === 'cox').id)
    for (const q of tp.filter(q => q.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 9)) L.toggleDraft(t, q.id)
    L.finishDraft(t)
    t.week = 1
    L.weekly(t)
    if (t.offer) { seen++; assert.ok(t.offer.fee >= 4000); assert.ok(t.player.roster.includes(t.offer.id)); L.weekly(t); assert.ok(!t.offer || t.offer.id !== undefined) }
  }
  assert.ok(seen > 0, 'some offers appear')
})

test('talking to the crew lands by personality and result', () => {
  const s = L.newGame(41)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 9)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  assert.match(L.crewTalk(s, 'praise'), /already/)
  const [a, b] = s.player.roster.map(id => s.people[id])
  a.trait = 'hothead'; b.trait = 'diva'; a.morale = 50; b.morale = 50
  s.talkDue = true; s.lastPlace = 7
  assert.equal(L.crewTalk(s, 'demand'), null)
  assert.equal(a.morale, 66) // fiery, doubled for a Hothead
  assert.equal(b.morale, 44)
  assert.match(s.talkLine, /didn't like it/)
  assert.match(L.crewTalk(s, 'calm'), /already/)
  assert.equal(L.talkEffect('praise', b, 1), 6)
  assert.equal(L.talkEffect('demand', b, 1), -4)
  assert.equal(L.talkEffect('calm', { trait: 'veteran' }, 5), 6)
})

test('rowers who retire from your club become club legends', () => {
  const s = L.newGame(52)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 9)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  const old = s.people[s.player.roster[0]]
  old.age = 40; old.stats = { races: 14, wins: 3, podiums: 7, stars: 2 }
  const young = s.people[s.player.roster[1]]
  young.age = 36; young.stats = { races: 0, wins: 0, podiums: 0 }
  s.phase = 'done'
  L.newSeason(s)
  assert.ok(!s.player.roster.includes(old.id))
  const leg = (s.legends || []).find(x => x.name === old.name)
  assert.ok(leg)
  assert.equal(leg.races, 14); assert.equal(leg.stars, 2); assert.equal(leg.season, 2)
  assert.ok(!(s.legends || []).some(x => x.name === young.name))
})

test('squad requests are judged on race day', () => {
  const s = L.newGame(63)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 9)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  const club = s.player, [a, b] = [club.seats[0], club.seats[5]]
  const bench = club.roster.find(id => !club.seats.includes(id))
  // a friend request met: sit them side by side
  s.request = { kind: 'friend', id: a, other: b }
  assert.match(L.requestText(s), /sit next to/)
  L.swapSeats(club, club.seats[1], b)
  s.people[a].morale = 50; s.people[b].morale = 50
  const run = () => { const prep = L.prepareRace(s); const race = runRace(prep.boats, prep.cond, prep.seed, { starts: prep.starts }); L.applyResults(s, race) }
  s.week = 1; run()
  assert.ok(s.events.some(e => e.good && /side by side/.test(e.text)))
  // a race request ignored: the bench rower stays out
  s.request = { kind: 'race', id: bench }
  s.people[bench].morale = 50
  run()
  assert.ok(s.events.some(e => !e.good && /stayed on the bench/.test(e.text)))
  // a rest request met
  const r = club.seats[2]
  s.request = { kind: 'rest', id: r }; club.training[r] = 'rest'
  run()
  assert.ok(s.events.some(e => e.good && /rest week/.test(e.text)))
})

test('two busy seasons keep every roster and lineup legal', () => {
  const S = L.newGame(4), club = S.player
  const pool = S.draftPool.map(id => S.people[id])
  L.toggleDraft(S, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 10)) L.toggleDraft(S, p.id)
  assert.ok(L.finishDraft(S))
  let flip = 0
  const check = () => {
    assert.equal(new Set(club.roster).size, club.roster.length)
    assert.equal(new Set(club.seats).size, 8)
    assert.ok(club.seats.every(id => club.roster.includes(id)))
    const owner = {}
    for (const c of L.allClubs(S)) {
      assert.ok(c.seats.every(id => c.roster.includes(id)), c.short)
      for (const id of c.roster) { assert.ok(!owner[id], 'rower in two clubs'); owner[id] = c.short }
    }
    for (const id of S.market) assert.ok(!owner[id], 'market rower on a roster')
  }
  for (let season = 0; season < 2; season++) {
    for (let w = 0; w < 6; w++) {
      if (S.offer) L.answerOffer(S, flip++ % 2 === 0)
      if (S.request && S.request.kind === 'rest') club.training[S.request.id] = 'rest'
      while (club.roster.filter(id => S.people[id].kind === 'rower').length < 8) {
        const m = S.market.find(id => S.people[id].kind === 'rower'); club.roster.push(m); S.market = S.market.filter(x => x !== m)
      }
      if (L.lineupProblems(S, club).length) L.suggestSeats(S, club)
      check()
      const prep = L.prepareRace(S)
      L.applyResults(S, runRace(prep.boats, prep.cond, prep.seed, { starts: prep.starts }))
      if (S.talkDue) L.crewTalk(S, ['praise', 'demand', 'calm'][w % 3])
      check()
    }
    S.camp = 'bonding'
    L.newSeason(S)
    check()
  }
  assert.equal(S.history.length, 2)
})

test('beating the tipped place lifts mood more than missing it', () => {
  const s = L.newGame(21)
  const pool = s.draftPool.map(id => s.people[id])
  L.toggleDraft(s, pool.find(p => p.kind === 'cox').id)
  for (const p of pool.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 9)) L.toggleDraft(s, p.id)
  assert.ok(L.finishDraft(s))
  const { cond, seed, boats } = L.prepareRace(s)
  assert.ok(s.tipped >= 1 && s.tipped <= 8)
  const race = runRace(boats, cond, seed)
  const place = race.boats.slice().sort((a, b) => a.finish - b.finish).findIndex(b => b.boat.isPlayer) + 1
  const moodAfter = tip => {
    const c = JSON.parse(JSON.stringify(s)); c.tipped = tip
    L.applyResults(c, race)
    assert.deepEqual(c.lastTip, { tip, place })
    return c.player.seats.reduce((a, id) => a + c.people[id].morale, 0)
  }
  assert.ok(moodAfter(Math.min(8, place + 3)) > moodAfter(Math.max(1, place - 3)))
})

test('quick pick fits the cap and beats a squad of the cheapest rowers', () => {
  for (const seed of [2, 5]) {
    const s = L.newGame(seed)
    const t = L.quickDraft(s)
    assert.ok(Number.isFinite(t))
    assert.ok(L.payroll(s, s.player) <= L.capOf(s, s.player))
    assert.equal(s.player.roster.length, 9)
    const c = JSON.parse(JSON.stringify(s))
    c.player.roster = c.draftPool.map(id => c.people[id]).filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary).slice(0, 9).map(p => p.id)
    L.suggestSeats(c, c.player)
    assert.ok(t < predict(L.boatOf(c, c.player), { wind: 'calm', water: 'flat' }))
    assert.ok(L.finishDraft(s))
  }
})

test('commentary calls out beating or missing the tipped place', async () => {
  const { Commentator } = await import('../src/commentary.mjs')
  const s = L.newGame(4)
  L.quickDraft(s); assert.ok(L.finishDraft(s))
  const { cond, seed, boats } = L.prepareRace(s)
  const race = createRace(boats, cond, seed)
  const pi = boats.findIndex(b => b.isPlayer)
  const lo = new Commentator(race, pi, 'Test Regatta', 8), hi = new Commentator(race, pi, 'Test Regatta', 1)
  while (race.boats.some(b => !b.finish)) { stepRace(race, 0.25); lo.tick(); hi.tick() }
  const place = race.boats.slice().sort((a, b) => a.finish - b.finish).findIndex(b => b.boat.isPlayer) + 1
  const has = (c, re) => c.lines.some(l => re.test(l.text))
  assert.equal(has(lo, /beaten it by/), place <= 6)
  assert.equal(has(hi, /got away/), place >= 3)
})
