# Swing League

A rowing management game. Draft an eight (8 rowers and a cox) under a salary cap, seat them so their personalities work together, and race a six-regatta season against seven computer clubs.

**Play:** **https://nicsten.github.io/rowing-game/** once GitHub Pages is on (Settings > Pages > Deploy from a branch > `main` / root). It installs as an app from the browser menu and plays offline.

## How it plays
- **Draft:** pick 8 to 10 rowers and 1 cox under the $90k cap. Spares let you rest tired rowers.
- **Seat order:** stroke (seat 8) sets the rhythm, seats 3 to 6 are the engine room, the bow pair keeps the boat level. Similar weights and technique make a better "set".
- **Personalities:** every rower has one of 13 personalities with a perk and a quirk (Closer, Metronome, Hothead, Joker, Diesel, Big Engine, Technician, Prima Donna, Rookie, Veteran, Stormrider, Captain, Lone Wolf). Neighbours affect each other through crew chemistry. Coxes have their own five.
- **Friends and rivals:** some rowers know each other. Friends side by side row better; rivals next to each other cost speed.
- **Race day:** a 2,000 m race with fatigue, wind, water, steering and a crew's form on the day, animated top-down. Pick a race plan, set the pace (ease, steady, push) and call up to two Power 10s.
- **Between races:** per-rower training (power, technique, endurance, rest), mood, freshness, and a weekly transfer market that the rival clubs shop in too.
- **Season:** points 10-8-6-5-4-3-2-1, the Championship counts double. Then a new season: everyone ages, Rookies grow up, rivals get stronger.

## Code
Plain ES modules, no build step.
- `src/data.mjs` people, personalities, names
- `src/sim.mjs` the race model (pure, used by tests and the animation)
- `src/league.mjs` draft, AI clubs, training, market, standings
- `src/app.mjs` screens, `src/race-view.mjs` the animated race
- `node --test test/*.test.mjs` runs the tests
