# makefun-lentera-post

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/mrcode-bear/makefun-lentera-post/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/mrcode-bear/makefun-lentera-post/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

**Lentera Post — Night Mail over the Archipelago.** The ferries sleep, but
the letters cannot wait. Pilot *Si Kunang*, a little lantern-lit mail plane,
on Night Route 7 between seven lamp-lit islands: thread each glowing
approach ring, drop the parcel into the village circle, mind your fuel and
hull, land on any lit runway to refuel and reload, and bring her home to
Pulau Lentera before dawn.

## How it plays

- **Chase view over real terrain** — a software 3D projection (no library)
  paints volcanic island cones with lit villages, tree silhouettes, moon-
  glitter sea, drifting cloud and a dawn glow in the east. The aircraft
  fills the lower frame: banked teal wings, blurred propeller, paper
  lanterns swaying on the struts, parcels visible in the bay.
- **Instruments lit** — amber-backlit airspeed, altitude and climb gauges,
  a compass tape with a target bearing bug, fuel/hull/throttle bars,
  gear/flaps/lamp annunciators, a miniature route chart, and flashing
  stall / low-fuel / gear-up warnings.
- **Flying that rewards discipline** — throttle and pitch trade speed for
  height, banking turns the nose, flaps lower the stall, gear drags, fuel
  burns with throttle, wind drifts both plane and parcels, and touchdown
  is judged on sink rate, bank, alignment, gear and speed.
- **Six deliveries, six cargos** — love letters, medicine, exam results,
  radio valves, a wedding cake and the dawn newspapers. Each stop is
  ring-then-drop, scored on ring centring and parcel accuracy, with a
  predicted-landing reticle that turns green over the village circle.
- **Synthesised sound** — a puttering radial engine and slipstream tied to
  throttle and speed, gamelan-ish bronze chimes for rings and deliveries,
  thuds, splashes and warning buzzes, all WebAudio with no audio files.

## Controls

| Input | Action |
|---|---|
| ↑ / ↓ | pitch (push / pull) |
| ← / → or A / D | bank and turn |
| W / S (or Shift / Ctrl) | throttle up / down |
| Space or mouse click | drop parcel |
| Mouse move | steer (bank & pitch) |
| G | landing gear |
| F | flaps |
| L | strut lanterns |
| M | mute |
| P / Esc | pause |
| R | restart the route |

## Layout

Static files, no build step, no network requests — serve `game/` with any
static HTTP server and open `index.html` in desktop Chrome.

- `game/src/world.js` — the archipelago: islands, villages, runways,
  approach rings, drop circles, terrain height, wind, sky dressing.
- `game/src/flight.js` — the flight model: energy, stall, ground roll,
  touchdown judgement, parcel ballistics and drop prediction.
- `game/src/render.js` — chase camera and projection; sky, sea, islands,
  runways, ring, drop zone, clouds, parcels, and Si Kunang herself.
- `game/src/hud.js` — gauges, compass tape, mission/score cards, chart,
  annunciators and the off-screen objective arrow.
- `game/src/audio.js` — WebAudio engine, wind and musical cues.
- `game/src/main.js` — game loop, input, mission logic and scoring.
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`.

MIT licensed. An original game: its own islands, aircraft, cargos, art and
sounds. Selamat terbang — happy flying, and mind the wedding cake.
