// Sunset Coast GP — the race itself: laps, checkpoints, positions, gaps, timing
// and the start lights. The race owns the clock; the cars own their physics.
// Everything here is plain arithmetic on car progress, so a replay from a fixed
// seed lands on the same board every time.

import {
  makeCar,
  stepCar,
  collideCars,
  driveAi,
} from './car.js';
import {
  gridSlot,
  nearestSample,
  TRACK_LENGTH,
  BOOST_PADS,
  padPosition,
  CORNER_NAMES,
} from './track.js';
import { makeRng } from './rng.js';

export const TOTAL_LAPS = 3;
export const STEP = 1 / 60;
export const LIGHTS_SECONDS = 3.0;

// The eight drivers. The player starts sixth: mid-pack, with a fight in both
// directions from the first corner. Pace spreads the field without stringing
// it out.
export const DRIVERS = [
  { name: 'YOU', full: 'K. Ray — You', color: '#22d3ee', dark: '#0e7490', pace: 0.985, player: true, overtakeOffset: 0 },
  { name: 'VOSS', full: 'M. Voss', color: '#ef4444', dark: '#991b1b', pace: 1.0, player: false, overtakeOffset: 0 },
  { name: 'SATO', full: 'A. Sato', color: '#facc15', dark: '#a16207', pace: 0.998, player: false, overtakeOffset: 0 },
  { name: 'DUARTE', full: 'L. Duarte', color: '#fb923c', dark: '#9a3412', pace: 0.994, player: false, overtakeOffset: 0 },
  { name: 'OKAFOR', full: 'N. Okafor', color: '#4ade80', dark: '#166534', pace: 0.99, player: false, overtakeOffset: 0 },
  { name: 'LINDQVIST', full: 'S. Lindqvist', color: '#c084fc', dark: '#6b21a8', pace: 0.986, player: false, overtakeOffset: 0 },
  { name: 'MARINO', full: 'T. Marino', color: '#f472b6', dark: '#9d174d', pace: 0.982, player: false, overtakeOffset: 0 },
  { name: 'KOVAC', full: 'J. Kovac', color: '#e2e8f0', dark: '#64748b', pace: 0.978, player: false, overtakeOffset: 0 },
];

// A lap only counts once the car has passed all three checkpoints, so cutting
// the hairpin cannot bank a lap.
const CHECKPOINTS = [0.25, 0.5, 0.75];

// Seeded grid: the player is sixth, the other seven shuffle around them.
function shuffledGrid(rng) {
  const others = [1, 2, 3, 4, 5, 6, 7];
  for (let i = others.length - 1; i > 0; i -= 1) {
    const j = rng.below(i + 1);
    [others[i], others[j]] = [others[j], others[i]];
  }
  return [...others.slice(0, 5), 0, ...others.slice(5)];
}

function spawnField(grid) {
  const cars = [];
  for (let slot = 0; slot < 8; slot += 1) {
    const driver = DRIVERS[grid[slot]];
    const car = makeCar(driver, gridSlot(slot));
    const near = nearestSample(car.x, car.y, 0);
    car.sampleIndex = near.index;
    car.sPrev = near.distance;
    // Start behind the line: progress is negative until the lights go out and
    // the car crosses s = 0 for the first time.
    car.sContinuous = near.distance - TRACK_LENGTH;
    car.progress = car.sContinuous;
    cars.push(car);
  }
  return cars;
}

export function makeRace(seed) {
  const rng = makeRng(seed);
  return {
    seed,
    cars: spawnField(shuffledGrid(rng)),
    time: 0,
    lights: LIGHTS_SECONDS,
    started: false,
    finished: false,
    results: [],
    events: [],
    pads: BOOST_PADS.map((p) => ({ ...padPosition(p), taken: -1 })),
    smoke: [],
    sparks: [],
    skids: [],
    leadChanges: 0,
    lastLeader: null,
  };
}

export function playerCar(race) {
  return race.cars.find((c) => c.driver.player);
}

// Standings right now, best progress first. Progress is laps * length +
// distance, so a car a lap down can never outrank one ahead of it.
export function standings(race) {
  return [...race.cars].sort((a, b) => b.progress - a.progress);
}

export function positionOf(race, car) {
  return standings(race).indexOf(car) + 1;
}

// Gap in seconds from `car` to the car directly ahead of it.
export function gapToAhead(race, car) {
  const order = standings(race);
  const i = order.indexOf(car);
  if (i <= 0) return 0;
  const ahead = order[i - 1];
  const speed = Math.max(120, car.speed);
  return (ahead.progress - car.progress) / speed;
}

function noteEvent(race, text) {
  race.events.push({ time: race.time, text });
  if (race.events.length > 6) race.events.shift();
}

// --- per-step bookkeeping ---------------------------------------------------

// Pairwise contact: lean on each other, throw a spark where they touch.
function resolveContact(race) {
  for (let i = 0; i < race.cars.length; i += 1) {
    for (let j = i + 1; j < race.cars.length; j += 1) {
      const a = race.cars[i];
      const b = race.cars[j];
      if (collideCars(a, b)) {
        race.sparks.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, life: 0.25 });
      }
    }
  }
}

// Checkpoints, then the line: count the lap, bank the lap time, and finish the
// car once it has done all three laps.
function checkLapLine(race, car) {
  const lapFraction = ((((car.sContinuous % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH) / TRACK_LENGTH);
  const nextCheckpoint = CHECKPOINTS[car.checkpoints % CHECKPOINTS.length];
  if (
    car.checkpoints < CHECKPOINTS.length &&
    lapFraction >= nextCheckpoint &&
    lapFraction < nextCheckpoint + 0.2
  ) {
    car.checkpoints += 1;
  }
  if (car.sContinuous < (car.lap + 1) * TRACK_LENGTH || car.checkpoints < CHECKPOINTS.length) return;
  car.lap += 1;
  car.checkpoints = 0;
  const lapTime = race.time - car.lapStart;
  car.lapStart = race.time;
  if (lapTime < car.bestLap) car.bestLap = lapTime;
  car.lastLapTime = lapTime;
  if (car.lap >= TOTAL_LAPS && !car.finished) {
    car.finished = true;
    car.finishTime = race.time;
    race.results.push(car);
    noteEvent(race, `${car.driver.name} finishes P${race.results.length}`);
    if (car.driver.player) race.finished = true;
  } else if (car.driver.player) {
    noteEvent(race, car.lap === TOTAL_LAPS - 1 ? 'Final lap!' : `Lap ${car.lap + 1} of ${TOTAL_LAPS}`);
  }
}

// Boost pads refill the meter, once per pass: armed again once the car is
// clear of the pad.
function checkBoostPads(race, car) {
  for (let p = 0; p < race.pads.length; p += 1) {
    const pad = race.pads[p];
    const d = Math.hypot(car.x - pad.x, car.y - pad.y);
    if (d < 30 && car.hitPad !== p) {
      car.hitPad = p;
      car.boost = Math.min(100, car.boost + 45);
    } else if (d >= 60 && car.hitPad === p) {
      car.hitPad = -1;
    }
  }
}

// Smoke while sliding or off the road, skid marks while sliding hard.
function emitTrail(race, car) {
  if (car.sliding || car.offTrack) {
    race.smoke.push({ x: car.x, y: car.y, life: 0.7, big: car.offTrack });
    if (race.smoke.length > 240) race.smoke.shift();
  }
  if (car.sliding) {
    race.skids.push({ x: car.x, y: car.y, heading: car.heading, life: 2.5 });
    if (race.skids.length > 400) race.skids.shift();
  }
}

function ageParticles(race, dt) {
  for (const list of [race.smoke, race.sparks, race.skids]) {
    for (let i = list.length - 1; i >= 0; i -= 1) {
      list[i].life -= dt;
      if (list[i].life <= 0) list.splice(i, 1);
    }
  }
}

// Watch the lead for the HUD ticker.
function watchLead(race) {
  const leader = standings(race)[0];
  if (race.lastLeader && leader !== race.lastLeader) {
    race.leadChanges += 1;
    noteEvent(race, `${leader.driver.name} takes the lead`);
  }
  race.lastLeader = leader;
}

// One fixed step of the race. `playerControl` is the player's input (or the
// autopilot's); AI cars drive themselves. Returns true while the race is live.
export function stepRace(race, playerControl, dt) {
  race.time += dt;
  if (!race.started) {
    race.lights -= dt;
    if (race.lights <= 0) {
      race.started = true;
      for (const car of race.cars) car.lapStart = race.time;
      noteEvent(race, 'Lights out — GO!');
    } else {
      return true;
    }
  }
  const player = playerCar(race);
  for (const car of race.cars) {
    const control = car.driver.player ? playerControl : driveAi(car, race, dt);
    stepCar(car, control, dt);
  }
  resolveContact(race);
  for (const car of race.cars) {
    car.progress = car.sContinuous;
    checkLapLine(race, car);
    checkBoostPads(race, car);
    emitTrail(race, car);
  }
  watchLead(race);
  ageParticles(race, dt);
  return !race.finished || race.results.length < race.cars.length;
}

// Corner name for the stretch the player is on, for the HUD callout.
export function cornerNameAt(car) {
  const frac = (((car.sContinuous % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH) / TRACK_LENGTH;
  let best = CORNER_NAMES[0];
  for (const c of CORNER_NAMES) {
    if (frac >= c.at - 0.03 && c.at >= best.at) best = c;
  }
  return best.name;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function kmh(speedPx) {
  return Math.round(speedPx * 0.45);
}
