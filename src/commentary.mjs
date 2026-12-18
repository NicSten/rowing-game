// Race commentary: watches the race state and produces short lines as it unfolds.
import { COURSE, fmtTime, standing, adjDist, HEAD_SPEED } from './sim.mjs'

const WIND_LINES = {
  head: 'The wind has swung round into a headwind. Heads down!',
  tail: 'A tailwind has picked up behind the crews. Fast water now.',
  cross: 'A crosswind is blowing across the course. The coxes will be busy.',
  calm: 'The wind has dropped away to nothing.',
}
const say = (r, lines) => lines[Math.floor(r * lines.length) % lines.length]

export class Commentator {
  constructor(race, playerIdx, regattaName, tip = null) {
    this.race = race; this.pi = playerIdx; this.name = regattaName; this.tip = tip
    this.lines = []; this.marks = new Set(); this.leader = null; this.seen = race.boats.map(() => 0)
    this.finished = new Set(); this.lowEnergy = false; this.n = 0
    this.add(race.head ? `The ${regattaName} is a head race: crews start 10 seconds apart and race the clock.` : `And they're away at the ${regattaName}!`)
  }
  add(text, kind = '') { this.lines.push({ text, kind, t: this.race.t }); this.n++ }
  nm(i) { return i === this.pi ? this.race.boats[i].boat.name : this.race.boats[i].boat.name }
  order() { return standing(this.race) }
  gapText(m) { return this.race.head ? `${(m / HEAD_SPEED).toFixed(1)} s` : `${m.toFixed(1)} m` }
  headFinishes() {
    const B = this.race.boats
    B.forEach((s, i) => {
      if (!s.finish || this.finished.has(i)) return
      this.finished.add(i)
      const best = Math.min(...[...this.finished].map(j => B[j].finish))
      if (i === this.pi) {
        const pl = [...this.finished].filter(j => B[j].finish < s.finish).length + 1
        this.add(`You stop the clock at ${fmtTime(s.finish)}, ${pl === 1 ? 'fastest so far' : ord(pl) + ' so far'}.`, pl <= 3 ? 'good' : '')
      } else if (s.finish === best) this.add(`${this.nm(i)} set the fastest time: ${fmtTime(s.finish)}.`)
    })
    if (this.race.done && !this.marks.has('won')) {
      this.marks.add('won')
      const w = this.order()[0]
      this.add(w === this.pi ? `Nobody beats your time. You win the ${this.name}!` : `${this.nm(w)} win the ${this.name} in ${fmtTime(B[w].finish)}.`, w === this.pi ? 'good' : '')
    }
  }
  tick() {
    const race = this.race, B = race.boats, o = this.order(), lead = o[0], me = B[this.pi]
    const myPlace = o.indexOf(this.pi) + 1
    const x = (race.t * 7.3) % 1
    // events from the sim (steering errors, rallies, Power 10s)
    B.forEach((s, i) => {
      for (; this.seen[i] < s.events.length; this.seen[i]++) {
        const e = s.events[this.seen[i]]
        const pl = o.indexOf(i) + 1
        if (i !== this.pi && e.t > 0 && pl !== 1 && Math.abs(pl - myPlace) > 1) continue // only the leader and your neighbours
        if (e.t === 0) { if (i === this.pi) this.add(e.text.startsWith('Feeling') ? 'Your crew look sharp on the start line.' : 'Your crew look a bit flat this morning.', i === this.pi && e.text.startsWith('Feeling') ? 'good' : 'bad'); continue }
        if (e.text === 'Steered off line') this.add(i === this.pi ? 'Your cox has drifted off line. That costs a few metres.' : `${this.nm(i)} wander off their line.`, i === this.pi ? 'bad' : '')
        else if (e.text === 'Power 10!') this.add(i === this.pi ? 'Power 10 from your cox. The boat lifts!' : `${this.nm(i)} go for a Power 10${Math.abs(pl - myPlace) === 1 ? ' right beside you' : ''}.`, i === this.pi ? 'good' : '')
        else if (e.wind) { if (i !== this.pi) continue; const w = e.wind; this.add(WIND_LINES[w] || 'The wind has changed.', w === 'tail' ? 'good' : w === 'calm' ? '' : 'bad') }
        else if (e.text.startsWith('Captain')) this.add(i === this.pi ? 'Your captain rallies the crew at halfway.' : `${this.nm(i)}'s captain is roaring at them.`, i === this.pi ? 'good' : '')
      }
    })
    if (race.t > 4 + (race.head ? 70 : 0) && this.leader === null) { this.leader = lead; this.add(say(x, [`${this.nm(lead)} have the quickest start.`, `${this.nm(lead)} jump out to an early lead.`])) }
    // distance marks
    for (const m of [500, 1000, 1500]) {
      if (this.marks.has(m) || B[lead].dist < m) continue
      this.marks.add(m)
      const gap = adjDist(B[lead]) - adjDist(B[o[1]])
      const mine = myPlace === 1 ? `You lead by ${this.gapText(gap)}.` : `You're ${ord(myPlace)}, ${this.gapText(adjDist(B[lead]) - adjDist(me))} down.`
      this.add(`${m} m: ${this.nm(lead)} lead${this.race.head ? ' on the clock' : ''}${m === 1000 ? ' at halfway' : ''}. ${mine}`, myPlace <= 3 ? 'good' : myPlace >= 6 ? 'bad' : '')
    }
    if (!this.marks.has(1750) && B[lead].dist >= 1750) { this.marks.add(1750); this.add(say(x, ['Into the last 250 and the rate is coming up!', 'Here comes the sprint!'])) }
    // lead changes (not too chatty)
    if (this.leader !== null && lead !== this.leader && !B[lead].finish && race.t - (this.lastLead || 0) > 8) {
      this.lastLead = race.t
      this.add(lead === this.pi ? 'You take the lead!' : this.leader === this.pi ? `${this.nm(lead)} go past you into the lead.` : `${this.nm(lead)} move into the lead.`, lead === this.pi ? 'good' : this.leader === this.pi ? 'bad' : '')
      this.leader = lead
    }
    // a close fight for your place in the last 400 m
    if (!me.finish && me.dist > COURSE - 400 && myPlace > 1 && !this.marks.has('chase')) {
      const ahead = B[o[myPlace - 2]]
      if (!this.race.head && !ahead.finish && ahead.dist - me.dist < 2.5) { this.marks.add('chase'); this.add(`You're closing on ${ahead.boat.name}. Less than a length in it!`, 'good') }
    }
    if (!me.finish && me.dist > COURSE - 400 && myPlace < B.length && !this.marks.has('held')) {
      const behind = B[o[myPlace]]
      if (!this.race.head && behind.dist > me.dist - 2.5 && !this.marks.has('chase')) { this.marks.add('held'); this.add(`${behind.boat.name} are right on your stern!`, 'bad') }
    }
    // energy
    const en = me.energy.reduce((a, b) => a + b, 0) / 8
    if (!this.lowEnergy && !me.finish && en < 28 && me.dist < COURSE - 150) { this.lowEnergy = true; this.add('Your crew are running out of energy. Ease off or they will fade.', 'bad') }
    // finishes
    if (race.head) return this.headFinishes()
    o.forEach((i, k) => {
      if (!B[i].finish || this.finished.has(i)) return
      this.finished.add(i)
      if (this.finished.size === 2 && B[i].finish - B[o[0]].finish < 0.6) this.add(`Photo finish! ${this.nm(o[0])} take it by ${(B[i].finish - B[o[0]].finish).toFixed(2)} seconds.`)
      if (this.finished.size === 1) this.add(i === this.pi ? `You win the ${this.name} in ${fmtTime(B[i].finish)}!` : `${this.nm(i)} win in ${fmtTime(B[i].finish)}.`, i === this.pi ? 'good' : '')
      else if (i === this.pi) this.add(`You cross the line ${ord(this.finished.size)} in ${fmtTime(B[i].finish)}.`, this.finished.size <= 3 ? 'good' : '')
      // against the form book
      if (i === this.pi && this.tip) {
        const d = this.tip - this.finished.size
        if (d >= 2) this.add(`Tipped ${ord(this.tip)} on paper, and they've beaten it by ${d} places!`, 'good')
        else if (d <= -2) this.add(`They came here tipped ${ord(this.tip)}. That one got away.`, 'bad')
      }
      // a blanket finish with the crew either side of you (the race for the win has its own line)
      const prev = o[k - 1]
      if (k > 1 && B[i].finish - B[prev].finish < 0.15) {
        const gap = (B[i].finish - B[prev].finish).toFixed(2)
        if (i === this.pi) this.add(`Agonising! ${this.nm(prev)} pip you on the line by ${gap} seconds.`, 'bad')
        else if (prev === this.pi) this.add(`You hold off ${this.nm(i)} by ${gap} seconds. What a finish!`, 'good')
      }
    })
  }
}
const ord = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th')
