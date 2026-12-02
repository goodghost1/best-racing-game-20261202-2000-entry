# Sunset Coast GP

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/goodghost1/best-racing-game-20261202-2000-entry/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/goodghost1/best-racing-game-20261202-2000-entry/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

A top-down circuit racer for the [make.fun best racing game bounty](https://make.fun/bounty/best-racing-game-20261202-2000): three laps, eight cars, one sunset harbour circuit.

**What it is.** Sunset Coast GP is an original 2D canvas racer. The circuit is a recognisable harbour loop: a long straight, a tightening Turn 1, the Sunset Esses, the Cliff Hairpin, and a fast Palm Sweeper back to the line. Eight drivers with their own pace race it, with arcade handling that lets the tail step out under hard steering, drift smoke and skid marks, boost pads on the straights, and off-track slowdown on the grass. The HUD keeps live standings, gaps, lap times, a minimap, and a start-lights countdown, and the race ends on a results board. No libraries, no network — plain JavaScript and Canvas, seeded and deterministic, fixed timestep at 60 Hz.

**How to play.** Serve `game/` with any static server (`node serve.ts`, then http://localhost:8080) and drive with arrows or WASD, Space for boost, R to restart, P to pause.

**What is where.**

- `game/` — the playable game: `index.html` plus `src/` modules, one job each. `track.js` builds the circuit, `car.js` drives the physics and the AI, `race.js` owns laps and standings, `render.js` paints the frame and HUD, `shots.js` stages the screenshots.
- `screenshots/` — four real renders of the game's own code, played forward by its autopilot from a fixed seed. The cover is lap 3 in the pack at the hairpin.
- `main.ts` — the entry program: copies `game/` and `screenshots/` to `/output` and writes `dossier.json` with the vendored make.fun library.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.

**Screenshots.** Captured headless in Chromium at 1280×800 from the `?shot=` scenes in `shots.json`: `1-cover.jpg` (lap 3, mid-pack), `2-start.jpg` (lights out), `3-battle.jpg` (lap 2, harbour straight), `4-finish.jpg` (results board).

License: MIT.
