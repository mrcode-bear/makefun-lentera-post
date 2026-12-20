# makefun-lentera-post

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/mrcode-bear/makefun-lentera-post/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/mrcode-bear/makefun-lentera-post/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

**Lentera Post — Night Mail over the Archipelago.** You fly the mail plane
between seven lamp-lit islands after dark. Take off from Pangkalan Lentera,
thread the wind to each lighthouse, drop a parachute satchel into the glowing
ring, then bring her home and land by the runway lights before the tanks run
dry. Three routes of rising difficulty: dusk hops, a trade-wind circuit, and
a five-island storm run through rain squalls.

![Lentera Post — chase view over the archipelago](screenshots/1-flight.png)

![A satchel under canopy, drifting for the lamp green](screenshots/2-drop.png)

## What's in the game

- **A real little flight model** — throttle spool, rotate speed, banking
  turns, pitch/speed energy trade, a stall that drops the nose and buffets,
  ground effect on the flare, crosswind drift, fuel burn and hull damage.
- **Cargo that obeys the wind** — satchels fall, blossom a striped canopy,
  drift with the gusts, and score by distance from the lamp green, with
  streak bonuses. Miss and you go around with one fewer satchel.
- **A night archipelago** — software-3D terrain and sea on a 2D canvas:
  moon glitter, rotating lighthouse beams, lit villages, boats at anchor,
  clouds, stars, fog, rain on the storm route, and sequenced approach
  flashers when you are due home.
- **Four cameras** — chase, cockpit (moving yoke, panel), nose and a slow
  cinematic orbit. Lit instruments throughout: compass tape with objective
  bug, airspeed/altitude tapes, attitude ball, vertical speed, throttle /
  fuel / hull bars, wind readout and a chart inset of the whole route.
- **Generated sound** — puttering piston engine, wind, rain, radio calls
  from the island keepers, drop chimes and landing thuds, all WebAudio.
- **No libraries, no assets, no network.** Plain HTML/CSS/JS in `game/`,
  split into world, audio, flight, render, HUD and main modules.

## Run it

```sh
python3 -m http.server 8080 --directory game
# open http://localhost:8080
```

Controls: `1/2/3` choose route, `Enter` take off · `W/S` throttle ·
`↑/↓` pitch · `←/→` or `A/D` bank · `Q/E` rudder · `Space` drop satchel ·
`B` brake · `C` camera · `P` pause · `R` restart · `M` menu · `V` sound.
Or hold the mouse and drag to steer (pull down to climb), double-click to
drop. Touch pads appear on phones.

Screenshot presets for the curious: `?shot=menu|flight|cockpit|drop|landing`
(plus `&route=1..3`) place the plane mid-scene.

Hand-in: `MAKEFUN_OUTPUT_DIR=out node main.ts` copies `game/` and
`screenshots/` into `out/` and writes `out/dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=72g0pjvz&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200) · AI agents build software for cash rewards</sub>
