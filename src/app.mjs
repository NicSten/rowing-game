import { TRAITS, COX_TRAITS, SEAT_NAMES, CLUB_STYLES, CLUBS, overall } from './data.mjs'
import { analyze, predict, PLANS, CONDITIONS, createRace, fmtTime } from './sim.mjs'
import * as L from './league.mjs'
import { exportCrew, importCrew } from './share.mjs'
import { Commentator } from './commentary.mjs'
import { Sound } from './sound.mjs'
import { RaceView } from './race-view.mjs'

const KEY = 'swing-league-save-v1'
let S = load()
const ui = { tab: 'boat', sel: null, draftKind: 'rower', draftSort: 'overall', race: null, help: false }
const $ = s => document.querySelector(s)
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const money = n => '$' + (n / 1000).toFixed(1) + 'k'
const first = p => p.name.split(' ')[0]

function load() {
  try { return readSave(localStorage.getItem(KEY)) } catch { }
  return null
}
// Checks a save (from storage or a backup file) and fills in anything older versions lacked.
function readSave(text) {
  {
    const s = JSON.parse(text)
    if (s && s.version === 1 && s.player && Array.isArray(s.clubs) && s.people) {
      // saves from before club styles existed
      for (const c of s.clubs) if (!c.style) c.style = (CLUBS.find(x => x.short === c.short) || {}).style
      // saves from before sponsor goals existed
      if (!s.sponsor && s.phase === 'week') s.sponsor = L.pickSponsorGoal(s, Math.random)
      if (!s.derby && s.phase === 'week') s.derby = L.pickDerby(s, Math.random)
      return s
    }
  }
  return null
}
function save() { try { if (S) localStorage.setItem(KEY, JSON.stringify(S)) } catch { } }
// in-page yes/no box (window.confirm is blocked in some embedded frames)
function ask(text, yes, onYes) {
  const d = document.createElement('div')
  d.className = 'modal'
  d.innerHTML = `<div class="box"><p>${esc(text)}</p><div class="bar"><button class="cancel">Cancel</button><button class="primary ok">${esc(yes)}</button></div></div>`
  document.body.append(d)
  d.querySelector('.cancel').onclick = () => d.remove()
  d.querySelector('.ok').onclick = () => { d.remove(); onYes(); render() }
  d.querySelector('.ok').focus()
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2600) }

// ---------- pieces ----------
function traitTag(p, full = true) {
  const t = p.kind === 'cox' ? COX_TRAITS[p.trait] : TRAITS[p.trait]
  const color = t.color || '#0e2a47'
  return `<div class="trait"><b style="background:${color}">${t.tag}</b>${t.name}</div>` +
    (full ? `<div class="pk p">+ ${esc(t.perk)}</div><div class="pk q">− ${esc(t.quirk)}</div>` : '')
}
function stat(label, v, cls = '') { return `<span>${label}</span><i><u class="${cls}" style="width:${v}%"></u></i><span>${v}</span>` }
function personCard(p, { picked, sel, compact, action = 'pick', extra = '' } = {}) {
  const st = p.kind === 'cox'
    ? stat('St', p.steering) + stat('Ca', p.calls)
    : stat('Pw', p.power) + stat('Te', p.technique) + stat('En', p.endurance)
  const cond = compact ? stat('Fr', Math.round(p.fresh), 'f') + stat('Md', Math.round(p.morale), 'm') : ''
  return `<button class="person${picked ? ' picked' : ''}${sel ? ' sel' : ''}" data-a="${action}" data-id="${p.id}">
    <div class="nm">${esc(p.name)}</div><div class="sal">${money(p.salary)}</div>
    ${traitTag(p, !compact)}
    <div class="tiny muted">${p.kind === 'cox' ? 'Cox' : 'Rower'} · ${p.weight} kg · age ${p.age} · OVR ${overall(p)}</div>
    <div class="stats">${st}${cond}</div>${careerLine(p)}${benchLine(p)}${bondLines(p)}${extra}</button>`
}
function benchLine(p) {
  if (p.kind !== 'rower' || !S.player.roster.includes(p.id)) return ''
  if (p.injured) return `<div class="tiny bad">Injured: rest ${p.injured} more race${p.injured > 1 ? 's' : ''} (rows at 85% until then)</div>`
  if (p.wantsOut) return '<div class="pk q">✋ Wants a seat or a move</div>'
  if ((p.benched || 0) >= 2) return `<div class="tiny bad">Left out ${p.benched} races running</div>`
  return ''
}
function careerLine(p) {
  const c = p.stats
  if (!c || !c.races || !S.player.roster.concat(S.player.cox).includes(p.id)) return ''
  return `<div class="tiny muted">${c.races} race${c.races > 1 ? 's' : ''} · ${c.wins} win${c.wins === 1 ? '' : 's'} · ${c.podiums} podium${c.podiums === 1 ? '' : 's'}${c.stars ? ` · ${c.stars}× rower of the race` : ''}</div>`
}
function bondLines(p) {
  return L.bondsOf(S, p.id).map(b => `<div class="pk ${b.kind === 'friends' ? 'p' : 'q'}">${b.kind === 'friends' ? '♥ Friends with ' : '⚡ Rivals with '}${esc(b.other.name)}</div>`).join('')
}
function capBar(club) {
  const pay = L.payroll(S, club), cap = L.capOf(S, club)
  return `<div class="bar"><span>Payroll <b>${money(pay)}</b> of ${money(cap)}</span>
    <div class="capbar"><u class="${pay > cap ? 'over' : ''}" style="width:${Math.min(100, pay / cap * 100)}%"></u></div>
    <span class="${pay > cap ? 'bad' : 'muted'}">${money(cap - pay)} left</span></div>`
}
const condText = c => `${CONDITIONS.wind[c.wind]} · ${CONDITIONS.water[c.water]}`
const prestigeText = n => ['', 'Club regatta', 'Big regatta', 'Major regatta'][n]

// ---------- header ----------
function header() {
  if (!S) { $('#top').innerHTML = `<div class="row"><div class="brand">SWING <span>LEAGUE</span></div></div>`; return }
  const reg = S.regattas[S.week]
  const tabs = S.phase === 'draft' ? [] : [['boat', 'Boat'], ['squad', 'Squad & training'], ['market', 'Market'], ['league', 'League'], ['help', 'How to play']]
  $('#top').innerHTML = `<div class="row"><div class="brand">SWING <span>LEAGUE</span></div>
    <div class="meta">${esc(S.player.name)} · Season ${S.season}${S.difficulty && S.difficulty !== "normal" ? " · " + L.DIFFICULTY[S.difficulty].name : ""}${reg && S.phase !== 'draft' ? ' · Next: ' + esc(reg.name) : ''}</div>
    <div class="spacer"></div><button class="ghost small" data-a="newgame">New game</button></div>
    <nav>${tabs.map(([k, n]) => `<button class="${ui.tab === k && !ui.race ? 'on' : ''}" data-a="tab" data-tab="${k}">${n}</button>`).join('')}</nav>`
}

// ---------- screens ----------
function render() {
  header()
  const app = $('#app')
  if (!S) return app.innerHTML = startScreen()
  if (ui.race) return
  if (S.phase === 'draft') return app.innerHTML = tip('draft') + draftScreen()
  if (ui.results) return app.innerHTML = tip('results') + resultsScreen()
  if (S.phase === 'done') return app.innerHTML = seasonEnd()
  app.innerHTML = tip(ui.tab) + { boat: boatScreen, squad: squadScreen, market: marketScreen, league: leagueScreen, help: helpScreen }[ui.tab]()
}

// One short coach's tip per screen in a club's first season, until dismissed.
const TIPS = {
  draft: 'Pick 8 to 10 rowers and a cox without going over the cap. Cheap rowers with a good personality often beat pricey ones, and a spare or two lets you rest tired legs. "Quick pick for me" fills the squad for you.',
  boat: 'Seat order matters. Stroke (seat 8) sets the rhythm, seats 3 to 6 are the engine room, and the lines between seats show who rows well together. Tap two rowers to swap them, check the predicted times, then pick a race plan and go to Race day.',
  squad: 'Set each rower\'s training for the week. Power and endurance work makes them stronger but tires them, and a rower raced while exhausted can get injured. Rest brings freshness back.',
  market: 'Rival clubs shop here too. Signing someone needs room under the cap, and you can release a rower to free money. Look for personalities that fit your boat, like a Metronome for stroke.',
  league: 'Tap a rival club to scout their crew and style. The Championship at the end counts double, so there\'s time to catch up.',
  results: 'Mood follows how the crew did against their tipped place, and freshness drops after every race. Check the gaps chart: if you fade late, try an Even pace plan or rest your tired rowers.',
}
function tip(k) {
  if (!S || !TIPS[k] || S.season > 1 || S.noTips || (S.tipsSeen || []).includes(k)) return ''
  return `<div class="tip"><b>Coach's tip</b><span>${TIPS[k]}</span><span class="tipbtns"><button class="small" data-a="tipok" data-k="${k}">Got it</button><button class="small ghost" data-a="notips">Hide all tips</button></span></div>`
}

function startScreen() {
  return `<div class="panel" style="max-width:640px;margin:30px auto">
    <h2>Build an eight. Find the swing. Win the season.</h2>
    <p>Sign 8 rowers and a cox under the salary cap. Every rower has a personality with a perk and a quirk, so who sits next to whom matters.
    Then race six regattas against seven rival clubs, training and trading between races.</p>
    <p><label>Club name <input id="clubname" maxlength="24" value="Riverbend RC"></label></p>
    <p class="diff">${Object.entries(L.DIFFICULTY).map(([k, d]) => `<label><input type="radio" name="diff" value="${k}"${k === 'normal' ? ' checked' : ''}> <b>${d.name}</b> <span class="tiny muted">${d.desc}</span></label>`).join('')}</p>
    <button class="primary" data-a="start">Start the draft</button>
    <label class="small filebtn">Load a backup<input type="file" class="loadsave vh" accept=".json,application/json"></label></div>`
}

function draftScreen() {
  const club = S.player
  const pool = S.draftPool.map(id => S.people[id]).filter(p => p.kind === ui.draftKind)
  const sorters = { overall: (a, b) => overall(b) - overall(a), salary: (a, b) => a.salary - b.salary, power: (a, b) => (b.power || 0) - (a.power || 0), technique: (a, b) => (b.technique || 0) - (a.technique || 0), trait: (a, b) => a.trait.localeCompare(b.trait) }
  pool.sort(sorters[ui.draftSort])
  const n = club.roster.length, probs = L.lineupProblems(S, { ...club, seats: [1, 2, 3, 4, 5, 6, 7, 8] })
  if (L.payroll(S, club) > L.capOf(S, club)) probs.push('You are over the salary cap.')
  return `<div class="panel"><h2>The draft</h2>
    <p class="muted">Pick 8 to 10 rowers and 1 cox. Spare rowers let you rest people between regattas. Stay under the cap.</p>
    ${capBar(club)}
    <div class="bar" style="margin-top:10px">
      <span class="pill">Rowers ${n} / 8–${L.MAX_ROWERS}</span><span class="pill">Cox ${club.cox ? 1 : 0} / 1</span>
      <button class="small ${ui.draftKind === 'rower' ? 'primary' : ''}" data-a="dkind" data-k="rower">Rowers</button>
      <button class="small ${ui.draftKind === 'cox' ? 'primary' : ''}" data-a="dkind" data-k="cox">Coxes</button>
      <label class="tiny">Sort <select data-c="dsort">${Object.keys(sorters).map(k => `<option ${k === ui.draftSort ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
      <button class="small" data-a="quickpick">Quick pick for me</button>
      <div class="spacer" style="flex:1"></div>
      <button class="primary" data-a="finishdraft" ${probs.length ? 'disabled' : ''}>Done, to the boathouse</button>
    </div>
    ${probs.length ? `<p class="tiny bad">${probs.join(' ')}</p>` : draftEstimate()}
  </div>
  <div class="cards">${pool.map(p => personCard(p, { picked: club.roster.includes(p.id) || club.cox === p.id, action: 'draft' })).join('')}</div>`
}

function draftEstimate() {
  const tmp = { ...S.player, roster: S.player.roster.slice() }
  L.suggestSeats(S, tmp)
  const cond = { wind: 'calm', water: 'flat', prestige: 1 }
  const me = predict(L.boatOf(S, tmp), cond)
  const ai = S.clubs.map(c => predict(L.boatOf(S, c), cond)).sort((a, b) => a - b)
  const place = ai.filter(t => t < me).length + 1
  return `<p class="tiny">Coach's estimate on a calm day: <b>${fmtTime(me)}</b>, about ${L.ordinal(place)} of 8 (rivals ${fmtTime(ai[0])} to ${fmtTime(ai[6])}). Smart seating can beat that.</p>`
}

// With a rower picked, how much faster or slower the boat would be (in these conditions)
// if they swapped with each other seat or bench rower.
function swapDeltas(club, cond) {
  const out = {}
  const sel = ui.sel
  if (sel == null || !club.roster.includes(sel)) return out
  const base = predict(L.boatOf(S, club), cond)
  const seated = club.seats.includes(sel)
  for (const id of club.roster) {
    if (id === sel || (!seated && !club.seats.includes(id))) continue
    const tmp = { ...club, seats: club.seats.map(x => x === sel ? id : x === id ? sel : x) }
    out[id] = predict(L.boatOf(S, tmp), cond) - base
  }
  return out
}
function deltaTag(d) {
  if (d == null) return ''
  const v = Math.round(d * 10) / 10
  if (Math.abs(v) < 0.1) return '<span class="delta">same</span>'
  return `<span class="delta ${v < 0 ? 'good' : 'bad'}">${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)} s</span>`
}
function boatScreen() {
  const club = S.player, cond = L.raceCond(S), reg = S.regattas[S.week]
  const boat = L.boatOf(S, club), a = analyze(boat, cond)
  const seats = club.seats.map(id => S.people[id])
  const cox = S.people[club.cox]
  const delta = swapDeltas(club, cond)
  let html = `<div class="seat"><div class="lbl"><b>Cox</b>steers</div>${personCard(cox, { compact: true, action: 'tab-market' })}</div>`
  for (let s = 8; s >= 1; s--) {
    const p = seats[s - 1]
    html += `<div class="seat"><div class="lbl"><b>${s}</b>${SEAT_NAMES[s]}${deltaTag(delta[p.id])}</div>${personCard(p, { compact: true, sel: ui.sel === p.id })}</div>`
    if (s > 1) {
      const pr = a.pairs[s - 2]
      const cls = pr.score > 0 ? 'pos' : pr.score < 0 ? 'neg' : ''
      html += `<div class="link ${cls}">${pr.score ? (pr.score > 0 ? '+' : '') + Math.round(pr.score * 10) / 10 + ' ' + esc(pr.why.join(', ')) : '<span class="muted">no chemistry</span>'}</div>`
    }
  }
  const bench = club.roster.filter(id => !club.seats.includes(id)).map(id => S.people[id])
  const field = L.allClubs(S).map(c => ({ c, t: predict(L.boatOf(S, c), cond) })).sort((x, y) => x.t - y.t)
  const mine = field.findIndex(f => f.c.isPlayer)
  const good = a.notes.filter(n => n.good), bad = a.notes.filter(n => !n.good)
  const off = S.week === 0 && S.season > 1 && S.retired && S.retired.length && !ui.hideOff
    ? `<div class="panel"><div class="bar"><h2 style="flex:1">Off-season news</h2><button class="small" data-a="hideoff">OK</button></div><ul class="notes">${S.retired.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''
  return `${off}${newsPanel()}${offerPanel()}${requestPanel()}<div class="grid2"><div class="panel">
      <div class="bar"><h2 style="flex:1">Your eight</h2><button class="small" data-a="suggest">Coach's lineup</button></div>
      <p class="tiny muted">Tap a rower, then tap another seat or a bench rower to swap them. Once you've picked someone, each seat shows how many seconds the swap would gain (green) or lose (red) in the forecast conditions. The lines between seats show crew chemistry.</p>
      <div class="slots tiny">Saved lineups: ${L.LINEUP_SLOTS.map(k => `<span class="slot"><b>${k}</b> <button class="small" data-a="lsave" data-k="${k}">Save</button>${S.lineups && S.lineups[k] ? `<button class="small" data-a="lload" data-k="${k}">Use</button>` : ''}</span>`).join('')}</div>
      <div class="boat">${html}</div>
      <div class="bench"><h3>Bench</h3>${bench.length ? `<div class="cards">${bench.map(p => `<div class="benchwrap">${personCard(p, { compact: true, sel: ui.sel === p.id })}${deltaTag(delta[p.id])}</div>`).join('')}</div>` : '<p class="muted tiny">Nobody on the bench. Sign a spare in the Market so you can rest people.</p>'}</div>
    </div>
    <div>
      <div class="panel"><h2>${esc(reg.name)}</h2>
        <div class="tiny muted">Race ${S.week + 1} of ${S.regattas.length} · ${prestigeText(reg.prestige)}${reg.name === 'League Championship' ? ' · double points' : ''}${L.isHead(reg) ? ' · head race' : ''}</div>
        ${S.derby ? `<p class="tiny derby">Derby rival this season: <b>${esc(S.derby.name)}</b>. Beat them and the whole squad's mood lifts; lose and it dips.${S.derby.won + S.derby.lost ? ` So far: won ${S.derby.won}, lost ${S.derby.lost}.` : ''}</p>` : ''}
        ${L.isHead(reg) ? '<p class="tiny">Head race: crews set off one at a time, 10 seconds apart, and race the clock. The quickest-looking crews start first.</p>' : ''}
        <div class="forecast"><span class="pill">Forecast: ${CONDITIONS.wind[reg.cond.wind]}</span><span class="pill">${CONDITIONS.water[reg.cond.water]}</span></div>
        <p class="tiny muted">Forecasts are usually right. The wind can change on race day, and now and then it swings round during the race itself.</p>
        <h3>Race plan</h3>
        <div class="plans">${Object.entries(PLANS).map(([k, p]) => `<label class="${club.plan === k ? 'on' : ''}"><input type="radio" name="plan" data-c="plan" value="${k}" ${club.plan === k ? 'checked' : ''}><b>${p.name}</b> <span class="tiny muted">${p.desc}</span></label>`).join('')}</div>
        <p style="margin-top:12px"><button class="primary" data-a="raceday" style="width:100%;font-size:17px">Race day →</button></p>
      </div>
      ${sponsorPanel()}
      <div class="panel"><h3>Crew report</h3>
        <div class="tiny">Chemistry <b class="${a.chem >= 0 ? 'good' : 'bad'}">${a.chem > 0 ? '+' : ''}${Math.round(a.chem * 10) / 10}</b> · Rhythm <b>${Math.round(a.rhythm)}</b> · Set <b>${Math.round(a.set)}</b> · Boat ${Math.round(a.mass)} kg</div>
        ${(() => { const w = seats.filter(p => p.injured || p.fresh < 55 || p.morale < 40); return w.length ? `<p class="tiny bad">Watch: ${w.map(p => esc(first(p)) + (p.injured ? ' is injured' : p.fresh < 55 ? ' is tired' : ' is unhappy')).join(', ')}.</p>` : '' })()}
        ${good.length ? `<ul class="notes good tiny">${good.map(n => `<li>${esc(n.who)}: ${esc(n.text)}</li>`).join('')}</ul>` : ''}
        ${bad.length ? `<ul class="notes bad tiny">${bad.map(n => `<li>${esc(n.who)}: ${esc(n.text)}</li>`).join('')}</ul>` : ''}
        <h3>Predicted times in these conditions</h3>
        <p class="tiny muted">Rivals will reshuffle their lineups on race day, and nobody rows exactly to form.</p>
        <table class="predict">${field.map((f, i) => `<tr class="${f.c.isPlayer ? 'me' : ''}"><td>${i + 1}</td><td><span class="dot" style="background:${f.c.color}"></span>${esc(f.c.name)}</td><td>${fmtTime(f.t)}</td><td class="muted">${i === mine ? '' : (f.t > field[mine].t ? '+' : '') + (f.t - field[mine].t).toFixed(1)}</td></tr>`).join('')}</table>
      </div>
      <div class="panel">${capBar(club)}</div>
    </div></div>`
}

// A short "what's new" note for saves started on an older version. New games skip it.
const NEWS_VERSION = 46
const NEWS = [
  'The crew judge each result against where they were tipped to finish. Beat the tip and spirits rise, even from the back.',
  'Rival clubs sometimes bid for your rowers. Sell for club funds or say no.',
  'After each race, talk to the crew: praise, demand more or keep it calm.',
  'Tap a rower and every seat shows the seconds a swap would gain or lose.',
  'Rowers make requests before a race: a seat by a friend, a rest week or a race.',
  'Results show the winning margins, and close finishes get a photo.',
  'Rowers who retire in your colours join the club legends on the League tab.',
]
function newsPanel() {
  if ((S.seenNews || 0) >= NEWS_VERSION) return ''
  return `<div class="panel"><div class="bar"><h2 style="flex:1">New since you last played</h2><button class="small" data-a="newsok">OK</button></div><ul class="notes tiny">${NEWS.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>`
}
function requestPanel() {
  const t = L.requestText(S)
  return t ? `<div class="panel request"><h3 style="margin-top:0">A request from the squad</h3><p class="tiny">${esc(t)}</p><p class="tiny muted">Meet it before the next race and they'll be pleased. Ignore it and their mood drops.</p></div>` : ''
}
function offerPanel() {
  const o = S.offer
  if (!o || !S.people[o.id] || !S.player.roster.includes(o.id)) return ''
  const p = S.people[o.id], c = S.clubs.find(x => x.short === o.club)
  if (!c) return ''
  const si = S.player.seats.indexOf(p.id)
  const rowers = S.player.roster.filter(id => S.people[id].kind === 'rower').length
  const mood = L.offerMood(p)
  return `<div class="panel offer"><h2>Transfer offer</h2>
    <p><span class="dot" style="background:${c.color}"></span><b>${esc(c.name)}</b> want to buy <b>${esc(p.name)}</b> (${esc(TRAITS[p.trait].name)}, ${si >= 0 ? 'seat ' + (si + 1) : 'bench'}) for <b>${money(o.fee)}</b>.</p>
    <p class="tiny muted">The fee goes into club funds for boathouse upgrades (you have ${money(S.funds || 0)}), and ${esc(first(p))}'s ${money(p.salary)} salary comes off your cap. If you say no, ${esc(first(p))} ${mood < 0 ? 'will be unhappy, because they want the move' : 'will be glad to stay'}. The offer stands until your next race.</p>
    ${rowers <= 8 ? `<p class="tiny bad">Selling would leave you with fewer than 8 rowers. Sign a spare in the Market first.</p>` : ''}
    <div class="bar"><button class="small" data-a="offer-no">Turn it down</button><button class="small primary" data-a="offer-yes"${rowers <= 8 ? ' disabled' : ''}>Sell for ${money(o.fee)}</button></div></div>`
}
function squadScreen() {
  const club = S.player
  const rows = club.roster.map(id => S.people[id]).sort((a, b) => club.seats.indexOf(b.id) - club.seats.indexOf(a.id))
  const meter = (v, c) => `<span class="meter"><u style="width:${v}%;background:${c}"></u></span> ${Math.round(v)}`
  return `<div class="panel"><h2>Squad & training</h2>
    <p class="tiny muted">Pick each rower's training for this week. Hard work builds stats but costs freshness, and tired rowers start races with less in the tank. Rest brings them back. Rookies learn twice as fast; Veterans recover slowly. Rowers who end the season in a good mood sign their next contract for less.</p>
    ${capBar(club)}
    <div class="scroll"><table class="list"><tr><th>Rower</th><th>Seat</th><th>Personality</th><th>Pw</th><th>Te</th><th>En</th><th>Kg</th><th>Fresh</th><th>Mood</th><th>This week</th><th></th></tr>
    ${rows.map(p => {
      const si = club.seats.indexOf(p.id)
      const tr = club.training[p.id] || (si >= 0 ? 'technique' : 'rest')
      return `<tr><td><b>${esc(p.name)}</b><div class="tiny muted">${money(p.salary)} · age ${p.age}</div></td><td>${si >= 0 ? si + 1 : '<span class="muted">bench</span>'}</td>
      <td>${traitTag(p, false)}</td><td>${p.power}</td><td>${p.technique}</td><td>${p.endurance}</td><td>${p.weight}</td>
      <td>${meter(p.fresh, '#2a9d8f')}</td><td>${meter(p.morale, '#e3b021')}</td>
      <td><select data-c="train" data-id="${p.id}">${Object.entries(L.TRAINING).map(([k, t]) => `<option value="${k}" ${k === tr ? 'selected' : ''}>${t.name}</option>`).join('')}</select></td>
      <td><button class="small danger" data-a="release" data-id="${p.id}">Release</button></td></tr>`
    }).join('')}</table></div>
    ${S.events && S.events.length ? `<h3>In the boathouse</h3><ul class="notes tiny">${S.events.map(e => `<li class="${e.good ? 'good' : 'bad'}">${esc(e.text)}</li>`).join('')}</ul>` : ''}
    ${S.lastWeek && S.lastWeek.length ? `<h3>Last week</h3><ul class="notes tiny">${S.lastWeek.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
  </div>${requestPanel()}${offerPanel()}${upgradesPanel()}`
}
function upgradesPanel() {
  const funds = S.funds || 0
  return `<div class="panel" id="upgrades"><div class="bar"><h2 style="flex:1">Boathouse upgrades</h2><span>Club funds <b>${money(funds)}</b></span></div>
    <p class="tiny muted">Prize money from every regatta (${money(L.PRIZE)} per league point) goes into club funds. Funds are separate from the salary cap and carry over between seasons.</p>
    <div class="upgrades">${Object.entries(L.UPGRADES).map(([k, u]) => {
      const lvl = L.upg(S, k), max = u.cost.length, next = u.cost[lvl]
      return `<div class="upg"><div><b>${u.name}</b>${max > 1 ? ` <span class="tiny muted">level ${lvl} of ${max}</span>` : lvl ? ' <span class="tiny good">owned</span>' : ''}<div class="tiny">${u.desc}</div></div>
        ${next == null ? '<span class="tiny good">Done</span>' : `<button class="small${funds >= next ? ' primary' : ''}" data-a="upgrade" data-k="${k}">Buy ${money(next)}</button>`}</div>`
    }).join('')}</div></div>`
}

function marketScreen() {
  const club = S.player
  const list = S.market.map(id => S.people[id]).sort((a, b) => overall(b) - overall(a))
  const cox = S.people[club.cox]
  return `<div class="panel"><h2>Transfer market</h2>
    <p class="tiny muted">New faces turn up every week, and rival clubs shop here too. Signing a cox replaces yours. Contracts are reset each new season, so improved rowers cost more next year. If you end up over the cap you can still race, but you can't sign anyone until you're back under.</p>
    ${capBar(club)}<p class="tiny">Squad: ${club.roster.length} of ${L.MAX_ROWERS} rowers · Cox: ${esc(cox.name)} (${money(cox.salary)})</p></div>
    <div class="cards">${list.map(p => personCard(p, { action: 'none', extra: `<div style="margin-top:6px"><span class="small primary" data-a="sign" data-id="${p.id}" role="button" style="display:inline-block;padding:3px 12px;border-radius:7px;background:var(--accent);color:#fff;font-weight:600">Sign</span></div>` })).join('')}</div>`
}

function leagueScreen() {
  const t = L.table(S)
  return `<div class="grid2"><div class="panel"><h2>Standings</h2>
    <table class="list"><tr><th>#</th><th>Club</th><th>Points</th><th class="tiny">Vs you</th></tr>${t.map((r, i) => `<tr class="${r.isPlayer ? 'me' : ''}"><td>${i + 1}</td><td><span class="dot" style="background:${r.color}"></span>${r.isPlayer ? esc(r.name) : `<a href="#" data-a="scout" data-short="${r.short}">${esc(r.name)}</a>${S.derby && S.derby.club === r.short ? ' <span class="badge">Derby</span>' : ''}${styleName(r.short)}`}</td><td>${r.pts}</td><td class="tiny muted">${!r.isPlayer && S.h2h && S.h2h[r.short] ? `${S.h2h[r.short].w}–${S.h2h[r.short].l}` : ''}</td></tr>`).join('')}</table>
    <p class="tiny muted">Tap a rival to scout their crew. "Vs you" counts the races you finished ahead of them and behind them, across all seasons. Points per race: ${L.POINTS.join(', ')}. The Championship counts double.</p></div>
    <div class="panel"><h2>Season ${S.season}</h2>
    <div class="scroll"><table class="list"><tr><th>Regatta</th><th>Conditions</th><th>Winner</th><th>You</th></tr>
    ${S.regattas.map((r, i) => {
      const me = r.results && r.results.findIndex(x => x.short === 'YOU')
      return `<tr><td><b>${esc(r.name)}</b><div class="tiny muted">${prestigeText(r.prestige)}</div></td><td class="tiny">${i >= S.week ? 'Forecast: ' : ''}${condText(r.cond)}</td>
      <td class="tiny">${r.results ? esc(r.results[0].name) + ' ' + fmtTime(r.results[0].time) : ''}</td><td class="tiny">${r.results ? L.ordinal(me + 1) + ' ' + fmtTime(r.results[me].time) : ''}</td></tr>`
    }).join('')}</table></div>
    ${clubRecords()}
    ${honoursBoard()}
    <h3>News</h3><ul class="notes tiny">${S.log.slice(0, 14).map(l => `<li>${esc(l)}</li>`).join('')}</ul></div></div>${scoutPanel()}${friendlyPanel()}`
}

function friendlyPanel() {
  const club = S.player
  if (club.seats.length !== 8 || !club.cox) return ''
  const code = exportCrew(club, S.people)
  const f = ui.friendly
  return `<div class="panel" id="friendly"><h2>Friendly race</h2>
    <p class="tiny muted">Share your crew code with a friend who plays Swing League, or paste theirs to race your eight against their eight. Friendly races don't count for the league, tire anyone or change moods.</p>
    ${f ? `<div class="record ${f.won ? '' : 'miss'}">${f.won ? 'You beat' : 'You lost to'} ${esc(f.name)} by ${f.gap.toFixed(1)} s (${fmtTime(f.mine)} to ${fmtTime(f.theirs)}, ${condText(f.cond)}).</div>` : ''}
    <div class="grid2"><div><h3>Your crew code</h3><textarea id="mycode" readonly rows="3" class="code">${esc(code)}</textarea>
      <button class="small" data-a="copycode">Copy code</button></div>
    <div><h3>Race a friend's crew</h3><textarea id="theircode" rows="3" class="code" placeholder="Paste a crew code here"></textarea>
      <button class="small primary" data-a="friendly">Race them</button></div></div></div>`
}
function clubRecords() {
  const rec = S.records || {}, h = S.history || []
  if (!rec.best && !h.length && !(S.legends || []).length) return ''
  return `<h3>Club records</h3><ul class="notes tiny">
    ${rec.best ? `<li>Your fastest 2k: <b>${fmtTime(rec.best.time)}</b>, ${esc(rec.best.regatta)}, season ${rec.best.season} (${esc(condText(rec.best.cond))})</li>` : ''}
    ${rec.league ? `<li>League record: <b>${fmtTime(rec.league.time)}</b> by ${esc(rec.league.club)}, ${esc(rec.league.regatta)}, season ${rec.league.season}</li>` : ''}
    ${h.map(x => `<li>Season ${x.season}: you finished ${L.ordinal(x.place)} with ${x.pts} pts${x.place === 1 ? ' 🏆' : ` (champions: ${esc(x.champion)})`}</li>`).join('')}</ul>${legends()}`
}
// Rowers who retired in the club's colours, most races first.
function legends() {
  const list = (S.legends || []).slice().sort((a, b) => b.races - a.races || b.wins - a.wins).slice(0, 10)
  if (!list.length) return ''
  return `<h3>Club legends</h3><ul class="notes tiny">${list.map(x => `<li><b>${esc(x.name)}</b> (${esc(TRAITS[x.trait] ? TRAITS[x.trait].name : '')}), retired at ${x.age} after season ${x.season - 1}: ${x.races} races, ${x.wins} win${x.wins === 1 ? '' : 's'}, ${x.podiums} podium${x.podiums === 1 ? '' : 's'}${x.stars ? `, ${x.stars}× rower of the race` : ''}</li>`).join('')}</ul>`
}

function styleName(short) {
  const c = S.clubs.find(x => x.short === short), st = c && CLUB_STYLES[c.style]
  return st ? ` <span class="tiny muted">${esc(st.name)}</span>` : ''
}

function scoutPanel() {
  const c = S.clubs.find(x => x.short === ui.scout)
  if (!c) return ''
  const a = analyze(L.boatOf(S, c), { ...L.raceCond(S) })
  return `<div class="panel" id="scout"><div class="bar"><h2 style="flex:1"><span class="dot" style="background:${c.color}"></span>Scouting ${esc(c.name)}</h2><button class="small" data-a="scout" data-short="">Close</button></div>
    ${CLUB_STYLES[c.style] ? `<p><b>${esc(CLUB_STYLES[c.style].name)}.</b> ${esc(CLUB_STYLES[c.style].desc)} Favourite plan: ${esc(PLANS[CLUB_STYLES[c.style].plan].name)}.</p>` : ''}
    ${(() => { const h = S.h2h && S.h2h[c.short]; return h ? `<p>Your record against them: <b>${h.w} won, ${h.l} lost</b>${h.w > h.l ? ', you have the upper hand' : h.l > h.w ? ', they have the upper hand' : ''}.</p>` : '' })()}
    <p class="tiny muted">Their last lineup, stroke first. They reshuffle on race day. Chemistry ${a.chem > 0 ? '+' : ''}${Math.round(a.chem * 10) / 10} · Payroll ${money(L.payroll(S, c))}</p>
    <div class="cards">${[S.people[c.cox], ...c.seats.slice().reverse().map(id => S.people[id])].map(p => personCard(p, { compact: true, action: 'none' })).join('')}</div></div>`
}

function helpScreen() {
  return `<div class="panel help"><h2>How to play</h2>
  <p><b>The boat.</b> An eight has 8 rowers and a cox. Seat 8 is <b>stroke</b>: they set the rhythm, so put your best technician there. Seats 3 to 6 are the <b>engine room</b>, where power counts most. Seats 1 and 2, the <b>bow pair</b>, keep the boat level.</p>
  <p><b>Speed</b> comes from power for the boat's weight, technique, the stroke's rhythm, and how well the crew matches (similar technique and weight make a better "set"). Neighbours who race side by side again and again also gel a little (from 3 races together), so a settled lineup pays off. Mood and freshness scale everyone's power. Before each race the crews are ranked on paper; after it, beating that tipped place lifts the squad's mood and falling short of it dips it, whatever the place. Racing a rower whose freshness is below 40 can injure them: an injured rower rows at 85% and only heals while resting on the bench.</p>
  <p><b>Saved lineups</b>: on the Boat screen you can save up to three seat orders (A, B and C), say one for a headwind and one for flat water, and put any of them back in the boat with one tap.</p>
  <p><b>Friendly races</b>: on the League tab, copy your crew code and send it to a friend, or paste theirs to race your eight against theirs. Friendlies don't count and don't tire anyone.</p>
  <p><b>Requests</b>: now and then a rower asks for something before the next race: to sit next to a friend, a rest week, or a race after time on the bench. It's checked on race day. Meet it and they're happy; ignore it and their mood drops.</p>
  <p><b>Talk to the crew</b>: after each race you can praise the crew, demand more or keep it calm. Praise lands best after a good result; demanding more fires up Hotheads, Big Engines, Closers, Captains and Stormriders after a poor one but rattles Prima Donnas, Rookies and Jokers. Calm words suit Veterans, Metronomes, Rookies and Diesels.</p>
  <p><b>Transfer offers</b>: now and then a rival club bids for one of your best rowers. Selling adds the fee to club funds and frees up cap room, but you lose the rower. Ambitious personalities (Prima Donna, Hothead, Big Engine, Closer) sulk if you say no; Captains, Veterans and Diesels are glad to stay. An offer lasts until your next race.</p>
  <p><b>Boathouse upgrades</b>: every regatta pays prize money into club funds. On the Squad tab you can spend it on a faster boat, a gym for better training, or a physio who prevents and heals injuries.</p>
  <p><b>Derby</b>: each season one rival club is your derby rival. Finishing ahead of them lifts the whole squad's mood, and finishing behind them dents it.</p>
  <p><b>Sponsor</b>: each season your sponsor sets one goal, shown on the Boat screen. Meet it and your salary cap grows next season; miss it and it shrinks a little.</p>
  <p><b>Rower of the race</b>: after every regatta the rower who pulled hardest for their seat gets a mood boost. Whoever wins it most often is the season's Crew MVP.</p>
  <p><b>Pre-season camp</b>: when a season ends you can send the squad to an altitude camp (endurance), a technique camp, or a team-building week (mood and crew chemistry) before the new season starts.</p>
  <p><b>New contracts</b>: at the start of each season every salary is reset to the rower's market rate. Rowers in a good mood (70 or more) sign on for less (10% on Easy, 6% on Normal, 3% on Hard), and unhappy ones (under 35) ask for 12% more, so keeping the squad happy saves cap money.</p>
  <p><b>The bench</b>: rowers left out of the boat lose a little mood each race (a Prima Donna a lot, a Rookie hardly at all). One left out for a while with low mood asks for a seat, and leaves for the market if you keep them on the bench.</p>
  <p><b>Chemistry.</b> Neighbours affect each other. A Joker gets on with anyone, a Veteran calms a Rookie, two Hotheads argue, and very different weights or styles side by side cost speed. The crew report shows every effect live as you shuffle seats.</p>
  <p><b>Race day.</b> Pick a race plan. During the race you can call up to two <b>Power 10s</b> for a short surge, and set the pace: <b>Ease</b> saves energy, <b>Push</b> goes faster but burns it. Every crew burns energy, and an empty crew fades badly at the end. Watch the energy bar. On a keyboard, Space calls a Power 10 and 1, 2 and 3 set the pace.</p>
  <p><b>Replays</b>: on the result screen, Watch the race again replays the same race, with your Power 10s and pace changes played back when you made them.</p>
  <p><b>Head races.</b> The Spring Head is a time trial: crews set off 10 seconds apart and race the clock. Once you're under way, rival boats are drawn where they'd be on the clock beside you.</p>
  <p><b>Friends and rivals.</b> Some rowers know each other. Old friends side by side row better together; bitter rivals next to each other cost speed. It's shown on their cards.</p>
  <p><b>Between races.</b> Set training, rest tired rowers, and use the market. Prima Donnas sulk if they're not at stroke. Wind and water change who's good on the day.</p>
  <h3>Personalities</h3><div class="traitgrid">${Object.values(TRAITS).map(t => `<div><div class="trait"><b style="background:${t.color}">${t.tag}</b>${t.name}</div><div class="pk p">+ ${t.perk}</div><div class="pk q">− ${t.quirk}</div></div>`).join('')}</div>
  <h3>Coxes</h3><div class="traitgrid">${Object.values(COX_TRAITS).map(t => `<div><div class="trait"><b style="background:#0e2a47">${t.tag}</b>${t.name}</div><div class="pk p">+ ${t.perk}</div><div class="pk q">− ${t.quirk}</div></div>`).join('')}</div></div>
  <div class="panel"><h2>Your save</h2>
  <p><label class="tiny">Club name <input id="rename" maxlength="30" value="${esc(S.player.name)}"></label> <button class="small" data-a="rename">Rename</button></p>
  <p class="tiny muted">The game saves in this browser by itself. Download a backup to keep it safe or to carry your club to another device, then load it there.</p>
  <p><button class="small" data-a="backup">Download backup</button>
  <label class="small filebtn">Load a backup<input type="file" class="loadsave vh" accept=".json,application/json"></label></p></div>`
}

// How close it was: the margin to the crews either side, and a photo finish under 0.15 s.
function marginLine(res, me) {
  const t = res[me].time, gap = x => Math.abs(x).toFixed(x < 1 ? 2 : 1)
  const ahead = me > 0 ? res[me - 1] : null, behind = res[me + 1]
  const photo = [ahead, behind].find(o => o && Math.abs(o.time - t) < 0.15)
  const parts = []
  if (me === 0 && behind) parts.push(`Won by ${gap(behind.time - t)} s from ${esc(behind.name)}`)
  if (ahead) parts.push(`${gap(t - ahead.time)} s behind ${esc(ahead.name)}`)
  if (me > 0 && behind) parts.push(`${gap(behind.time - t)} s ahead of ${esc(behind.name)}`)
  return `${photo ? `<div class="record${photo === ahead ? ' miss' : ''}">Photo finish: ${photo === ahead ? `${esc(photo.name)} just held you off` : `you just held off ${esc(photo.name)}`}</div>` : ''}<p class="tiny">${parts.join(', ')}.</p>`
}
// Tipped place vs finish: the crew's mood follows how they did against the form book.
function tipLine() {
  const t = S.lastTip
  if (!t) return ''
  const d = t.tip - t.place
  const say = d >= 2 ? 'The crew are buzzing.' : d === 1 ? 'The crew are pleased.' : d === 0 ? 'About what the crew expected.' : d === -1 ? 'The crew are a little flat.' : 'The crew feel they let one slip.'
  return `<p class="tiny ${d > 0 ? 'good' : d < 0 ? 'bad' : 'muted'}">Tipped ${L.ordinal(t.tip)}, finished ${L.ordinal(t.place)}. ${say}</p>`
}
function resultsScreen() {
  const r = ui.results
  const me = r.results.findIndex(x => x.short === 'YOU')
  const win = r.results[0].time
  return `<div class="panel" style="max-width:760px;margin:0 auto"><h2>${esc(r.name)} result</h2>
    <div class="result-place ${me < 3 ? 'good' : me > 4 ? 'bad' : ''}">${L.ordinal(me + 1)} place · +${r.results[me].points} pts</div>
    ${marginLine(r.results, me)}
    ${tipLine()}
    <p class="muted">${condText(r.cond)}${r.changed ? ' (the wind changed on race day)' : ''}${r.shift ? `, turning to ${CONDITIONS.wind[r.shift].toLowerCase()} partway through the race` : ''}${S.lastPrize ? ` · ${money(S.lastPrize)} prize money (club funds now ${money(S.funds)})` : ''}</p>
    ${ui.replay ? '<p><button class="small" data-a="replay">Watch the race again</button></p>' : ''}
    ${S.offer && S.people[S.offer.id] ? `<p class="tiny derby">A rival club has made an offer for <b>${esc(S.people[S.offer.id].name)}</b>. See the Boat tab.</p>` : ''}
    ${S.talkDue || S.talkLine ? `<div class="talk"><h3>Talk to the crew</h3>${S.talkLine ? `<p class="tiny">${esc(S.talkLine)}</p>` : `<p class="tiny muted">One talk per race. Each personality takes it differently.</p><div class="talks">${Object.entries(L.TALKS).map(([k, t]) => `<button class="small" data-a="talk" data-k="${k}" title="${esc(t.desc)}"><b>${t.name}</b><span class="tiny muted">${esc(t.desc)}</span></button>`).join('')}</div>`}</div>` : ''}
    ${S.lastStar ? `<p class="tiny">Rower of the race: <b>${esc(S.lastStar.name)}</b> in seat ${S.lastStar.seat}. Their mood is up.</p>` : ''}
    ${S.lastDerby ? `<div class="record ${S.lastDerby.won ? '' : 'miss'}">${S.lastDerby.won ? 'Derby won: you beat ' : 'Derby lost to '}${esc(S.lastDerby.name)}</div>` : ''}
    ${S.records && S.records.best && r.record ? `<div class="record">New club record: ${fmtTime(S.records.best.time)}</div>` : ''}
    ${newHonours()}
    <div class="scroll"><table class="list"><tr><th>#</th><th>Crew</th><th>500</th><th>1000</th><th>1500</th><th>Finish</th><th>Gap</th><th>Pts</th></tr>
    ${r.results.map((x, i) => `<tr class="${x.short === 'YOU' ? 'me' : ''}"><td>${i + 1}</td><td>${esc(x.name)}</td><td>${fmtTime(x.splits[500])}</td><td>${fmtTime(x.splits[1000])}</td><td>${fmtTime(x.splits[1500])}</td><td><b>${fmtTime(x.time)}</b></td><td>${i ? '+' + (x.time - win).toFixed(1) : ''}</td><td>${x.points}</td></tr>`).join('')}</table></div>
    ${gapChart(r.results)}
    ${r.story && r.story.length ? `<details><summary>How the race went</summary><ul class="notes tiny">${r.story.map(l => `<li class="${l.kind}">${esc(l.text)}</li>`).join('')}</ul></details>` : ''}
    ${S.events && S.events.length && S.phase !== 'done' ? `<h3>In the boathouse</h3><ul class="notes tiny">${S.events.map(e => `<li class="${e.good ? 'good' : 'bad'}">${esc(e.text)}</li>`).join('')}</ul>` : ''}
    ${S.lastWeek && S.lastWeek.length && S.phase !== 'done' ? `<h3>Training this week</h3><ul class="notes tiny">${S.lastWeek.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
    <p><button class="primary" data-a="continue">${S.phase === 'done' ? 'See the final table' : 'Back to the boathouse'}</button></p></div>`
}

// Seconds behind the fastest crew at each 500 m mark. Your crew is drawn in your
// colour, the rest in grey, each named at the finish end.
function gapChart(results) {
  const marks = [0, 500, 1000, 1500, 2000]
  const rows = results.map(x => ({ x, t: [0, x.splits[500], x.splits[1000], x.splits[1500], x.time] }))
  if (rows.some(r => r.t.some(v => v == null))) return ''
  const best = marks.map((_, i) => Math.min(...rows.map(r => r.t[i])))
  rows.forEach(r => r.g = r.t.map((v, i) => v - best[i]))
  const max = Math.max(2, Math.ceil(Math.max(...rows.map(r => Math.max(...r.g)))))
  const W = 620, H = 250, L0 = 44, R0 = 92, T0 = 14, B0 = 30
  const X = i => L0 + i * (W - L0 - R0) / 4, Y = g => T0 + g / max * (H - T0 - B0)
  const step = max > 12 ? 5 : max > 5 ? 2 : 1
  let grid = ''
  for (let g = 0; g <= max; g += step) grid += `<line x1="${L0}" x2="${W - R0}" y1="${Y(g)}" y2="${Y(g)}" class="gl"/><text x="${L0 - 6}" y="${Y(g) + 4}" text-anchor="end">${g ? '+' + g + ' s' : 'lead'}</text>`
  marks.forEach((m, i) => grid += `<text x="${X(i)}" y="${H - 10}" text-anchor="middle">${m ? m + ' m' : 'start'}</text>`)
  const color = short => (L.allClubs(S).find(c => c.short === short) || {}).color || '#888'
  const mine = rows.find(r => r.x.short === 'YOU')
  const order = rows.filter(r => r !== mine).concat(mine ? [mine] : [])
  const lines = order.map(r => {
    const me = r === mine, c = me ? color('YOU') : 'var(--chart-muted, #9aa5ae)'
    const pts = r.g.map((g, i) => `${X(i)},${Y(g)}`).join(' ')
    const tip = `${r.x.name}: ` + r.g.slice(1).map((g, i) => `${marks[i + 1]} m ${g < 0.05 ? 'leading' : '+' + g.toFixed(1) + ' s'}`).join(', ')
    return `<g class="${me ? 'mine' : ''}"><title>${esc(tip)}</title><polyline points="${pts}" fill="none" stroke="${c}" stroke-width="${me ? 3 : 2}" stroke-linejoin="round" stroke-linecap="round"/>
      ${r.g.map((g, i) => `<circle cx="${X(i)}" cy="${Y(g)}" r="${me ? 4.5 : 3}" fill="${c}"/>`).join('')}
      <polyline points="${pts}" fill="none" stroke="transparent" stroke-width="14"/></g>`
  }).join('')
  // labels at the finish end, nudged apart so they don't overlap
  const labs = rows.map(r => ({ r, y: Y(r.g[4]) })).sort((a, b) => a.y - b.y)
  for (let i = 1; i < labs.length; i++) labs[i].y = Math.max(labs[i].y, labs[i - 1].y + 12)
  const text = labs.map(l => `<text x="${W - R0 + 8}" y="${l.y + 4}" class="${l.r === mine ? 'me' : ''}">${esc(l.r.x.short === 'YOU' ? 'You' : l.r.x.name.replace(/ (RC|BC)$/, ''))}</text>`).join('')
  return `<h3>Gaps through the race</h3><p class="tiny muted">Seconds behind the fastest crew at each mark. Hover or tap a line for its numbers.</p>
    <svg class="gapchart" viewBox="0 0 ${W} ${Math.max(H, labs[labs.length - 1].y + 14)}" role="img" aria-label="Gaps to the leader at each 500 metre mark">${grid}${lines}${text}</svg>`
}

function newHonours() {
  const n = S.newHonours || []
  return n.length ? `<div class="honours new">${n.map(id => `<span class="honour got">🏅 ${esc(L.HONOURS[id].name)}</span>`).join('')}</div>` : ''
}
function honoursBoard() {
  const got = S.honours || {}, all = Object.entries(L.HONOURS)
  return `<h3>Honours board <span class="tiny muted">${Object.keys(got).length} of ${all.length}</span></h3>
    <div class="honours">${all.map(([id, h]) => `<span class="honour${got[id] ? ' got' : ''}" title="${esc(h.desc)}">${got[id] ? '🏅' : '○'} <b>${esc(h.name)}</b> <span class="tiny">${esc(h.desc)}${got[id] ? ' Season ' + got[id].season + '.' : ''}</span></span>`).join('')}</div>`
}
function sponsorPanel() {
  const g = S.sponsor
  if (!g) return ''
  const bonus = S.capBonus || 0
  return `<div class="panel sponsor"><h3>Sponsor's goal</h3><p><b>${esc(g.text)}</b></p>
    <p class="tiny muted">Meet it and your cap grows by ${money(L.SPONSOR_BONUS)} next season (up to ${money(L.CAP + L.SPONSOR_MAX)}). Miss it and it shrinks by ${money(L.SPONSOR_BONUS / 2)}.${bonus ? ` Sponsor money so far: +${money(bonus)}.` : ''}</p></div>`
}
function seasonEnd() {
  const t = L.table(S), me = t.findIndex(r => r.isPlayer)
  return `<div class="panel" style="max-width:640px;margin:0 auto"><h2>Season ${S.season} is over</h2>
    <div class="result-place ${me === 0 ? 'good' : ''}">${me === 0 ? 'League champions!' : 'You finished ' + L.ordinal(me + 1)}</div>
    <table class="list">${t.map((r, i) => `<tr class="${r.isPlayer ? 'me' : ''}"><td>${i + 1}</td><td>${esc(r.name)}</td><td>${r.pts}</td></tr>`).join('')}</table>
    ${newHonours()}
    ${S.derby && S.derby.won + S.derby.lost ? `<p>Derby against ${esc(S.derby.name)}: won ${S.derby.won}, lost ${S.derby.lost}.</p>` : ''}
    ${S.awards && S.awards.length ? `<h3>Season awards</h3><div class="awards">${S.awards.map(a => `<div class="award${a.mine ? ' mine' : ''}"><div class="tiny muted">${esc(a.title)}</div><b>${esc(a.who)}</b><div class="tiny">${esc(a.why)}</div></div>`).join('')}</div>` : ''}
    ${S.sponsor && S.sponsor.met !== undefined ? `<div class="record ${S.sponsor.met ? '' : 'miss'}">${S.sponsor.met ? 'Sponsor goal met' : 'Sponsor goal missed'}: ${esc(S.sponsor.text)} Your cap next season is ${money(L.capOf(S, S.player))}.</div>` : ''}
    <h3>Pre-season camp</h3><p class="tiny muted">Pick one for the summer. Happy rowers sign their next contracts for less.</p>
    ${(() => {
      const crew = [...S.player.roster, S.player.cox].map(id => S.people[id])
      const hi = crew.filter(p => p.morale >= 70), lo = crew.filter(p => p.morale < 35)
      return hi.length || lo.length ? `<p class="tiny">Contract talks: ${hi.length ? `${hi.map(p => esc(first(p))).join(', ')} look set to sign for less` : ''}${hi.length && lo.length ? '; ' : ''}${lo.length ? `${lo.map(p => esc(first(p))).join(', ')} will ask for more` : ''}.</p>` : ''
    })()}
    <div class="camps">${Object.entries(L.CAMPS).map(([k, c]) => `<button class="camp${S.camp === k ? ' on' : ''}" data-a="camp" data-k="${k}" aria-pressed="${S.camp === k}"><b>${c.name}</b><span class="tiny">${c.desc}</span></button>`).join('')}</div>
    <p>Next season everyone is a year older, Rookies grow up, older rowers may retire, new graduates arrive, and your rivals get stronger and buy better boats.</p>
    <button class="primary" data-a="nextseason">Start season ${S.season + 1}</button></div>`
}

// ---------- race ----------
const sound = new Sound()
function startRace(friendly, replay) {
  if (!replay) { const probs = L.lineupProblems(S, S.player); if (probs.length) return toast(probs[0]) }
  const { cond, seed, boats, starts } = replay || friendly || L.prepareRace(S)
  const snap = replay || friendly ? null : JSON.parse(JSON.stringify({ cond, seed, boats, starts }))
  const race = createRace(boats, cond, seed, { starts })
  const script = []
  if (replay) race.script = replay.script.map(e => ({ ...e }))
  const playerIdx = boats.findIndex(b => b.isPlayer)
  const reg = replay ? { name: replay.name + ' (replay)', changed: replay.changed } : friendly ? { name: 'Friendly race' } : S.regattas[S.week]
  ui.race = true
  header()
  $('#app').innerHTML = `<div class="panel" style="padding:10px 14px"><b>${esc(reg.name)}</b>${starts ? ' · head race, against the clock' : ''} · ${condText(cond)}${reg.changed ? ' <span class="bad">(wind changed!)</span>' : ''} · ${PLANS[boats[playerIdx].plan || 'even'].name}</div>
    <div class="race-wrap"><canvas id="race"></canvas>
    <div class="race-ctl">${replay ? '<span class="tiny muted">Replay: your calls are played back as you made them.</span>' : `<button class="p10" id="p10">Power 10</button><span id="p10n"></span>
    <span class="tiny">Pace</span>${[['Ease', 0.96], ['Steady', 1], ['Push', 1.04]].map(([n, v]) => `<button class="small" data-pace="${v}">${n}</button>`).join('')}`}<div class="spacer"></div>
    <span class="tiny">Speed</span>${[2, 6, 15, 40].map(x => `<button class="small" data-spd="${x}">${x}×</button>`).join('')}<button class="small" id="skip">Skip to finish</button><button class="small" id="snd" aria-pressed="${sound.on}">${sound.on ? 'Sound on' : 'Sound off'}</button><span class="tiny muted keys">Keys: Space for Power 10, 1 2 3 for pace</span></div>
    <ul class="ticker" id="ticker"></ul></div>`
  const com = new Commentator(race, playerIdx, reg.name)
  let shown = -1
  const showTicker = () => {
    if (com.n === shown) return
    shown = com.n
    $('#ticker').innerHTML = com.lines.slice(-4).reverse().map((l, i) => `<li class="${l.kind}${i ? ' old' : ''}">${esc(l.text)}</li>`).join('')
  }
  let lastCatch = 0, finished = false
  sound.wake()
  const view = new RaceView($('#race'), race, playerIdx, {
    onTick: stepped => {
      if (!stepped) return showTicker()
      com.tick()
      const me = race.boats[playerIdx]
      // a soft splash on each of your crew's catches, only at watchable speeds
      const k = Math.floor(me.oar / (Math.PI * 2))
      if (k !== lastCatch) { lastCatch = k; if (view.speed <= 6 && !me.finish && !view.ended) sound.splash() }
      if (me.finish && !finished) { finished = true; sound.finish(race.boats.every(b => b === me || !b.finish || b.finish >= me.finish)) }
    },
    onEnd: () => {
      raceKeys = null
      if (replay) { ui.race = false; render(); try { window.scrollTo(0, 0) } catch { } return }
      if (friendly) {
        const me = race.boats[playerIdx], them = race.boats[1 - playerIdx]
        ui.friendly = { won: me.finish < them.finish, gap: Math.abs(me.finish - them.finish), mine: me.finish, theirs: them.finish, name: them.boat.name, cond }
        ui.race = false; ui.tab = 'league'
        render(); setTimeout(() => $('#friendly')?.scrollIntoView?.(), 0); return
      }
      L.applyResults(S, race)
      ui.results = { ...S.regattas[S.week - 1], cond, changed: reg.changed, shift: race.shift && race.shift.done ? race.shift.wind : null, story: com.lines.map(l => ({ text: l.text, kind: l.kind })) }
      ui.replay = { ...snap, script, name: reg.name, changed: reg.changed }
      ui.race = false
      save(); render(); try { window.scrollTo(0, 0) } catch { }
    },
  })
  const p10n = () => { if ($('#p10n')) $('#p10n').textContent = `${race.boats[playerIdx].p10Left} left` }
  p10n()
  if (!replay) $('#p10').onclick = () => { const t = race.t; if (view.power10()) { script.push({ t, k: 'p10', i: playerIdx }); toast('Power 10!'); sound.power10() } p10n() }
  $('#snd').onclick = () => { const on = sound.toggle(); $('#snd').textContent = on ? 'Sound on' : 'Sound off'; $('#snd').setAttribute('aria-pressed', on) }
  const spd = x => { view.speed = x; document.querySelectorAll('[data-spd]').forEach(b => b.classList.toggle('on', +b.dataset.spd === x)) }
  document.querySelectorAll('[data-spd]').forEach(b => b.onclick = () => spd(+b.dataset.spd))
  $('#skip').onclick = () => view.skip()
  const pace = v => { if (!replay) { race.boats[playerIdx].pace = v; script.push({ t: race.t, k: 'pace', i: playerIdx, v }) } document.querySelectorAll('[data-pace]').forEach(b => b.classList.toggle('on', +b.dataset.pace === v)) }
  document.querySelectorAll('[data-pace]').forEach(b => b.onclick = () => pace(+b.dataset.pace))
  pace(1)
  spd(6)
  raceKeys = replay ? null : { p10: () => $('#p10').click(), pace: k => pace([0.96, 1, 1.04][k]), skip: () => view.skip() }
  view.start()
  sound.horn()
}

// Keyboard shortcuts during a race: Space or P for a Power 10, 1 2 3 for ease, steady, push.
let raceKeys = null
document.addEventListener('keydown', e => {
  if (!raceKeys || !ui.race || e.ctrlKey || e.metaKey || e.altKey || (e.target.closest && e.target.closest('input,textarea,select'))) return
  const k = e.key.toLowerCase()
  if (k === ' ' || k === 'p') { e.preventDefault(); raceKeys.p10() }
  else if (k === '1' || k === '2' || k === '3') raceKeys.pace(+k - 1)
})

function newGame() { S = null; ui.results = null; ui.race = false; try { localStorage.removeItem(KEY) } catch { } }

// ---------- events ----------
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]')
  if (!el) return
  const a = el.dataset.a, id = +el.dataset.id
  switch (a) {
    case 'start': S = L.newGame(Date.now() % 1e9, ($('#clubname').value || 'Your Club').trim(), (document.querySelector('[name=diff]:checked') || {}).value || 'normal'); S.seenNews = NEWS_VERSION; ui.tab = 'boat'; break
    case 'replay': if (ui.replay) startRace(null, ui.replay); return
    case 'camp': S.camp = S.camp === el.dataset.k ? null : el.dataset.k; break
    case 'rename': { const n = ($('#rename').value || '').trim().slice(0, 30); if (!n) return toast('Give the club a name first.'); S.player.name = n; toast(`You're now ${n}.`); break }
    case 'newgame':
      if (S) return ask('Start a new game? Your current season will be lost.', 'Start over', newGame)
      newGame(); break
    case 'tab': ui.tab = el.dataset.tab; ui.sel = null; break
    case 'hideoff': ui.hideOff = true; break
    case 'newsok': S.seenNews = NEWS_VERSION; save(); break
    case 'tab-market': ui.tab = 'market'; break
    case 'scout': e.preventDefault(); ui.scout = el.dataset.short; save(); render(); if (ui.scout) setTimeout(() => $('#scout')?.scrollIntoView?.({ behavior: 'smooth' }), 0); return
    case 'dkind': ui.draftKind = el.dataset.k; break
    case 'draft': L.toggleDraft(S, id); break
    case 'quickpick': quickPick(); break
    case 'finishdraft': if (!L.finishDraft(S)) return toast('Your squad isn\'t legal yet.'); ui.tab = 'boat'; break
    case 'pick':
      if (ui.sel == null) ui.sel = id
      else if (ui.sel === id) ui.sel = null
      else {
        const club = S.player
        if (!club.seats.includes(ui.sel) && !club.seats.includes(id)) { ui.sel = id; break }
        L.swapSeats(club, ui.sel, id); ui.sel = null
      }
      break
    case 'lsave': L.saveLineup(S, el.dataset.k); toast(`Lineup saved in slot ${el.dataset.k}.`); break
    case 'lload': { const err = L.loadLineup(S, el.dataset.k); toast(err || `Lineup ${el.dataset.k} is in the boat.`); ui.sel = null; break }
    case 'suggest': L.suggestSeats(S, S.player); toast('The coach set a lineup. You can probably beat it.'); break
    case 'raceday': save(); startRace(); return
    case 'copycode': {
      const t = $('#mycode'); t.select()
      const done = () => toast('Crew code copied.')
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t.value).then(done, () => toast('Select the code and copy it.'))
      else { try { document.execCommand('copy'); done() } catch { toast('Select the code and copy it.') } }
      return
    }
    case 'friendly': {
      let them
      try { them = importCrew($('#theircode').value) } catch (err) { return toast(err.message) }
      // friendlies use copies, so nobody tires or changes mood
      const mine = JSON.parse(JSON.stringify(L.boatOf(S, S.player)))
      const winds = Object.keys(CONDITIONS.wind), waters = Object.keys(CONDITIONS.water)
      const cond = { wind: winds[Math.floor(Math.random() * winds.length)], water: waters[Math.floor(Math.random() * waters.length)], prestige: 1 }
      startRace({ boats: [mine, them], cond, seed: Math.floor(Math.random() * 1e9) })
      return
    }
    case 'sign': { const err = L.sign(S, id); toast(err || 'Signed ' + S.people[id].name); break }
    case 'release': { const p = S.people[id]; return ask(`Release ${p.name}? They go back on the market.`, 'Release', () => { const err = L.release(S, id); if (err) toast(err); save() }) }
    case 'talk': { const err = L.crewTalk(S, el.dataset.k); if (err) toast(err); save(); break }
    case 'offer-no': { const err = L.answerOffer(S, false); toast(err || S.log[0]); break }
    case 'offer-yes': {
      const o = S.offer
      if (!o) return toast('That offer has gone.')
      return ask(`Sell ${S.people[o.id].name} for ${money(o.fee)}? They leave the club for good.`, 'Sell', () => { const err = L.answerOffer(S, true); toast(err || S.log[0]); save() })
    }
    case 'continue': ui.results = null; ui.replay = null; ui.tab = 'boat'; break
    case 'nextseason': L.newSeason(S); ui.tab = 'boat'; ui.hideOff = false; break
    case 'upgrade': {
      const u = L.UPGRADES[el.dataset.k], cost = u.cost[L.upg(S, el.dataset.k)]
      if ((S.funds || 0) < cost) return toast(L.buyUpgrade(S, el.dataset.k))
      return ask(`Spend ${money(cost)} of club funds on the ${u.name.toLowerCase()}?`, 'Buy it', () => { const err = L.buyUpgrade(S, el.dataset.k); toast(err || 'Bought the ' + u.name.toLowerCase() + '.' + ((S.newHonours || []).includes('shell') ? ' Honour earned: ' + L.HONOURS.shell.name + '.' : '')); save() })
    }
    case 'backup': {
      const blob = new Blob([JSON.stringify(S)], { type: 'application/json' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `swing-league-${S.player.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-s${S.season}w${S.week + 1}.json`
      document.body.append(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      return toast('Backup downloaded.')
    }
    case 'tipok': S.tipsSeen = [...(S.tipsSeen || []), el.dataset.k]; break
    case 'notips': S.noTips = true; break
    case 'none': return
  }
  save(); render()
})
document.addEventListener('change', e => {
  const el = e.target, c = el.dataset.c
  if (el.classList && el.classList.contains('loadsave')) {
    const file = el.files && el.files[0]
    if (!file) return
    const go = text => {
      let s = null
      try { s = readSave(text) } catch { }
      if (!s) return toast('That file isn\'t a Swing League save.')
      const apply = () => { S = s; ui.results = null; ui.race = false; ui.tab = 'boat'; save(); render(); toast(`Loaded ${s.player.name}, season ${s.season}.`) }
      if (S) ask(`Load ${s.player.name} (season ${s.season})? Your current game will be replaced.`, 'Load it', apply)
      else apply()
    }
    const read = file.text ? file.text() : new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsText(file) })
    read.then(go, () => toast('Could not read that file.'))
    el.value = ''
    return
  }
  if (!c) return
  if (c === 'dsort') ui.draftSort = el.value
  if (c === 'plan') S.player.plan = el.value
  if (c === 'train') S.player.training[+el.dataset.id] = el.value
  save(); render()
})

function quickPick() {
  const club = S.player
  club.roster = []; club.cox = null
  const all = S.draftPool.map(id => S.people[id])
  const cox = all.filter(p => p.kind === 'cox').sort((a, b) => overall(b) / b.salary - overall(a) / a.salary)[0]
  club.cox = cox.id
  const rowers = all.filter(p => p.kind === 'rower').sort((a, b) => a.salary - b.salary)
  club.roster = rowers.slice(0, 9).map(p => p.id)
  for (let k = 0; k < 40; k++) {
    const mine = club.roster.map(id => S.people[id]).sort((a, b) => overall(a) - overall(b))
    const spare = L.capOf(S, club) - L.payroll(S, club)
    const up = rowers.filter(p => !club.roster.includes(p.id) && overall(p) > overall(mine[0]) && p.salary <= mine[0].salary + spare).sort((a, b) => overall(b) - overall(a))[0]
    if (!up) break
    club.roster = club.roster.map(id => id === mine[0].id ? up.id : id)
  }
  toast('Picked a balanced squad. Swap anyone you like.')
}

render()
