# Swing League

A rowing management game. Draft an eight (8 rowers and a cox) under a salary cap, seat them so their personalities work together, and race a six-regatta season against seven computer clubs.

**Play:** **https://nicsten.github.io/rowing-game/** once GitHub Pages is on (Settings > Pages > Deploy from a branch > `main` / root). It installs as an app from the browser menu and plays offline.

## How it plays
- **Draft:** pick 8 to 10 rowers and 1 cox under the $90k cap. Spares let you rest tired rowers.
- **Seat order:** stroke (seat 8) sets the rhythm, seats 3 to 6 are the engine room, the bow pair keeps the boat level. Similar weights and technique make a better "set".
- **Personalities:** every rower has one of 13 personalities with a perk and a quirk (Closer, Metronome, Hothead, Joker, Diesel, Big Engine, Technician, Prima Donna, Rookie, Veteran, Stormrider, Captain, Lone Wolf). Neighbours affect each other through crew chemistry. Coxes have their own five.
- **Friends and rivals:** some rowers know each other. Friends side by side row better; rivals next to each other cost speed. Neighbours who race together race after race slowly gel.
- **Swap preview:** tap a rower and every seat shows how many seconds swapping them would gain or lose.
- **Saved lineups:** keep three seat orders, say one for a headwind, and swap them in with one tap.
- **Race day:** a 2,000 m race with fatigue, wind, water, steering and a crew's form on the day, animated top-down. Now and then the wind swings round partway through. Pick a race plan, set the pace (ease, steady, push) and call up to two Power 10s.
- **Between races:** per-rower training (power, technique, endurance, rest), mood, freshness, and a weekly transfer market that the rival clubs shop in too. Rowers left on the bench get restless and may ask to leave. Racing exhausted rowers can injure them; injured rowers row at 85% and heal only on the bench.
- **Head race:** the Spring Head is a time trial. Crews start 10 seconds apart and race the clock, and rivals are drawn on the clock beside you.
- **Rival clubs:** each has a style (Technicians, Engine room, Sprinters and so on) that shapes who they sign and how they race. Scout them from the standings, which also show your head-to-head record against each club.
- **Replays:** watch the last race again, with your own calls played back.
- **Race chart:** every result shows how far each crew was behind the leader at each 500 m mark.
- **Commentary and sound:** a live commentary ticker, a start horn, stroke splashes and Power 10 calls (with a mute button).
- **Club legends:** rowers who retire in your colours are listed on the League tab with their career numbers.
- **Season:** points 10-8-6-5-4-3-2-1, the Championship counts double. Season awards, club records and career stats for every rower. Then a new season: everyone ages, Rookies grow up, older rowers retire, new graduates arrive and rivals get stronger. On Normal and Hard, rival clubs also buy faster boats as the seasons go by.
- **Rower of the race:** after every regatta one of your rowers gets the nod and a mood boost; the most-named is the season's Crew MVP.
- **Requests:** now and then a rower asks to sit by a friend, for a rest week or for a race. Meet it by race day and they are pleased; ignore it and they sulk.
- **Tipped places:** before each race the crews are ranked on paper. Mood rises when your crew beats its tipped place and dips when it falls short, so a strong race from the back still counts.
- **Talk to the crew:** after each race, praise them, demand more or keep it calm. Each personality takes it differently, and the result matters.
- **Pre-season camp:** between seasons pick an altitude camp, a technique camp or a team-building week.
- **New contracts:** each season, happy rowers sign on for less (more so on Easy) and unhappy ones ask for 12% more.
- **Transfer offers:** now and then a rival club bids for one of your best rowers. Sell for club funds and cap room, or turn it down: ambitious personalities sulk, loyal ones are glad to stay.
- **Derby:** each season one rival is your derby rival; beating them lifts the squad's mood, losing dents it.
- **Sponsor goals:** each season brings one goal (top 3, a regatta win, beat a named rival and so on). Meeting it raises your cap for next season.
- **Friendly races:** the League tab shows your crew as a code. Send it to a friend; they paste it into their game to race your eight against theirs. Friendlies don't affect the league.
- **Coach's tips:** a short tip on each screen during your first season, which you can dismiss or switch off.
- **Boathouse upgrades:** prize money buys a faster racing shell, a gym and a physio.
- **Honours board:** twelve one-off achievements, from a first win to a Dynasty, shown on the League tab.
- **Backups:** download your save as a file from the Help tab and load it on another device (or from the start screen).
- **Keyboard:** Space calls a Power 10 and 1, 2, 3 set the pace during a race. You can rename your club on the Help tab.
- **Difficulty:** Easy, Normal or Hard, picked when you start.

## Code
Plain ES modules, no build step.
- `src/data.mjs` people, personalities, names
- `src/sim.mjs` the race model (pure, used by tests and the animation)
- `src/league.mjs` draft, AI clubs, training, market, standings
- `src/app.mjs` screens, `src/race-view.mjs` the animated race
- `src/commentary.mjs` race commentary, `src/sound.mjs` synthesised race sounds, `src/share.mjs` crew codes for friendly races
- `node --test test/*.test.mjs` runs the tests
