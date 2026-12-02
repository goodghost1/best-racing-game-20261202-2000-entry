// Sunset Coast GP — cars.
//
// Two jobs live here: the arcade handling model every car shares, and the AI
// wheelman that drives the seven non-player cars. Handling is a forward/lateral
// velocity split: each step the car accelerates along its nose, steers, then
// grip drags the sideways slide back toward the nose. Steer hard at speed and
// the tail steps out (and throws smoke); run wide onto the grass and grip and
// drag both punish you.

import {
  nearestSample,
  sampleAt,
  sampleAtDistance,
  TRACK_HALF_WIDTH,
  TRACK_LENGTH,
} from './track.js';

export const CAR_LENGTH = 30;
export const CAR_WIDTH = 16;

// Handling numbers. A lap at full attack tops out near 540 px/s on the road
// (about 243 km/h on the HUD); boost lifts that to 660 on the straights.
const TUNE = {
  engine: 340, // px/s^2 at full throttle
  brake: 620,
  reverse: 220,
  topSpeed: 540,
  boostTopSpeed: 660,
  boostPush: 260, // extra px/s^2 while boosting
  boostDrain: 55, // meter points per second while boosting
  drag: 0.22, // rolling drag on the road
  grassDrag: 1.15, // rolling drag off the road
  slideDrag: 0.35, // extra drag while sliding
  gripRoad: 7.5, // how fast lateral slide decays on asphalt
  gripGrass: 3.2, // ... and on grass
  steerRate: 2.5, // rad/s at full lock and full authority
  slideLateral: 60, // lateral speed where the car counts as sliding
  slideForward: 200, // forward speed needed before sliding counts
  maxReverse: -120,
};

function clampAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

function clamp01(v) {
  return Math.max(-1, Math.min(1, v));
}

export function makeCar(driver, slot) {
  return {
    driver,
    // Staging can scale the car's pace: the screenshot autopilot runs a touch
    // slower than a human at full attack, so the staged race stays in the pack.
    paceScale: 1,
    x: slot.x,
    y: slot.y,
    heading: slot.heading,
    vx: 0,
    vy: 0,
    speed: 0,
    steer: 0,
    throttle: 0,
    brake: false,
    boosting: false,
    boost: 45,
    offTrack: false,
    sliding: false,
    sampleIndex: 0,
    // Distance along the loop that never wraps: lap * length + s.
    sContinuous: 0,
    sPrev: 0,
    lap: 0,
    checkpoints: 0,
    progress: 0,
    finished: false,
    finishTime: 0,
    bestLap: Infinity,
    lapStart: 0,
    lastLapTime: 0,
    hitPad: -1,
    overtakeOffset: driver.overtakeOffset,
  };
}

// Where the car is on the road, refreshed every step: nearest centreline
// sample, whether it is off the asphalt, and the unwrapped along-track distance
// (growing monotonically across the start line instead of wrapping to zero).
function refreshRoadState(car) {
  const near = nearestSample(car.x, car.y, car.sampleIndex);
  car.sampleIndex = near.index;
  car.offTrack = Math.abs(near.lateral) > TRACK_HALF_WIDTH - 4;
  let ds = near.distance - car.sPrev;
  if (ds > TRACK_LENGTH / 2) ds -= TRACK_LENGTH;
  if (ds < -TRACK_LENGTH / 2) ds += TRACK_LENGTH;
  car.sPrev = near.distance;
  car.sContinuous += ds;
}

// Split velocity into forward (along the nose) and lateral (sideways) parts.
function splitVelocity(car) {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  return {
    fx,
    fy,
    rx: -fy,
    ry: fx,
    forward: car.vx * fx + car.vy * fy,
    lateral: car.vx * -fy + car.vy * fx,
  };
}

// Throttle, brake and boost, applied to the forward speed. Returns the new
// forward speed and whether the boost flame is lit this step.
function applyPedals(car, ctl, dt, forward) {
  const ceiling = ctl.boost && car.boost > 0 ? TUNE.boostTopSpeed : TUNE.topSpeed;
  let speed = forward;
  if (ctl.throttle > 0 && speed < ceiling) {
    speed += TUNE.engine * ctl.throttle * dt * (car.offTrack ? 0.55 : 1);
  }
  if (ctl.brake) {
    speed -= (speed > 20 ? TUNE.brake : -TUNE.reverse) * dt;
    if (speed < TUNE.maxReverse) speed = TUNE.maxReverse;
  }
  let boosting = false;
  if (ctl.boost && car.boost > 0 && speed > 60) {
    boosting = true;
    speed += TUNE.boostPush * dt;
    car.boost = Math.max(0, car.boost - TUNE.boostDrain * dt);
  }
  return { speed, boosting, ceiling };
}

// Steering and grip: the nose turns (harder the faster the car goes, up to a
// point), grip bleeds the sideways slide away, and a hard slide flags smoke.
function applySteering(car, ctl, dt, forward, lateral) {
  const authority = Math.min(1, Math.abs(forward) / 140);
  car.heading += ctl.steer * TUNE.steerRate * authority * dt * (forward < 0 ? -1 : 1);
  const grip = car.offTrack ? TUNE.gripGrass : TUNE.gripRoad;
  const kept = lateral * Math.exp(-grip * dt);
  car.sliding = Math.abs(kept) > TUNE.slideLateral && Math.abs(forward) > TUNE.slideForward;
  return kept;
}

// One fixed physics step. `ctl` is { steer: -1..1, throttle: 0..1, brake, boost }.
export function stepCar(car, ctl, dt) {
  refreshRoadState(car);
  const split = splitVelocity(car);
  const pedals = applyPedals(car, ctl, dt, split.forward);
  let forward = pedals.speed;
  const lateral = applySteering(car, ctl, dt, forward, split.lateral);
  car.boosting = pedals.boosting;

  // Drag: heavier off the road, heavier still while sliding; never let the car
  // sit above its ceiling for long after a boost ends.
  const drag = (car.offTrack ? TUNE.grassDrag : TUNE.drag) + (car.sliding ? TUNE.slideDrag : 0);
  forward *= Math.exp(-drag * dt);
  if (forward > pedals.ceiling) forward = Math.max(pedals.ceiling, forward - 500 * dt);

  const nfx = Math.cos(car.heading);
  const nfy = Math.sin(car.heading);
  car.vx = nfx * forward + -nfy * lateral;
  car.vy = nfy * forward + nfx * lateral;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);
  car.steer = ctl.steer;
  car.throttle = ctl.throttle;
  car.brake = ctl.brake;
}

// Push two overlapping cars apart and trade a little speed along the contact
// normal, so the field can lean on each other through a corner instead of
// ghosting through.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const minGap = CAR_LENGTH * 0.82;
  if (d >= minGap || d < 0.001) return false;
  const push = (minGap - d) / 2;
  const nx = dx / d;
  const ny = dy / d;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (closing < 0) {
    const kick = -closing * 0.4;
    a.vx -= nx * kick;
    a.vy -= ny * kick;
    b.vx += nx * kick;
    b.vy += ny * kick;
  }
  return true;
}

// --- AI wheelman ------------------------------------------------------------

// Corner speed from the sharpest bend in the lookahead window:
// v = sqrt(lateral grip / curvature). Lateral grip here is what full steering
// can hold, about 1100 px/s^2.
function bendSpeedLimit(car, lookAhead) {
  let limit = TUNE.topSpeed;
  const steps = Math.ceil(lookAhead / 90);
  for (let i = 1; i <= steps; i += 1) {
    const sample = sampleAtDistance(car.sContinuous + i * 90);
    const bend = Math.abs(sample.curvature);
    if (bend > 0.0001) limit = Math.min(limit, Math.sqrt(1100 / bend));
  }
  return limit;
}

// Rubber band, kept small: a car a long way back gets a nudge, a runaway leader
// gets a small lift of the throttle, so the field stays a race.
function rubberBand(car, race) {
  const best = Math.max(...race.cars.map((c) => c.progress));
  const rest = Math.max(...race.cars.filter((c) => c !== car).map((c) => c.progress));
  const behind = best - car.progress;
  if (behind > 500) return 1.03;
  if (behind > 250) return 1.015;
  if (car.progress > rest + 500) return 0.985;
  return 1;
}

// Pick a sideways dodge for a slower car directly ahead, held for the whole
// encounter so the line never flickers; ease back to the racing line after.
function passingLane(car, race, dt) {
  let dodge = 0;
  for (const other of race.cars) {
    if (other === car || other.finished) continue;
    if (other.progress - car.progress <= 0 || other.progress - car.progress >= 150) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const aheadDist = dx * Math.cos(car.heading) + dy * Math.sin(car.heading);
    const sideDist = dx * -Math.sin(car.heading) + dy * Math.cos(car.heading);
    if (aheadDist > 0 && aheadDist < 120 && Math.abs(sideDist) < 34) {
      dodge = sideDist > 0 ? -30 : 30;
    }
  }
  if (dodge !== 0) car.overtakeOffset = dodge;
  else if (Math.abs(car.overtakeOffset) > 1) car.overtakeOffset *= Math.exp(-dt);
}

// Drive a car down the road: hold the racing line with a road-frame controller
// (lateral error plus heading error, with a curvature feed-forward so the car
// already steers for the bend instead of discovering it a second late), brake
// for the corner after it, and shift sideways to pass a slower car in front.
export function driveAi(car, race, dt) {
  const near = nearestSample(car.x, car.y, car.sampleIndex);
  const road = sampleAt(near.index);
  const look = sampleAtDistance(car.sContinuous + 120 + car.speed * 0.35);
  const targetLateral = look.raceOffset + car.overtakeOffset;
  const lateralError = near.lateral - targetLateral;
  const headingError = clampAngle(car.heading - road.heading);
  const feedForward = Math.max(-0.9, Math.min(0.9, (car.speed * look.curvature) / TUNE.steerRate));
  const steer = clamp01(-(0.022 * lateralError + 2.2 * headingError) + feedForward);

  const cornerLimit = bendSpeedLimit(car, 260);
  const target = Math.min(
    TUNE.topSpeed * car.driver.pace * (car.paceScale ?? 1) * rubberBand(car, race),
    cornerLimit,
  );
  const throttle = car.speed < target ? 1 : 0;
  const brake = car.speed > target + 40;

  passingLane(car, race, dt);
  const boost = car.boost > 80 && Math.abs(look.curvature) < 0.0004 && car.speed > 300;
  return { steer, throttle, brake, boost };
}

// Distance along the track for this car's current sample (used by the AI lookahead).
export function carTrackDistance(car) {
  return car.sContinuous;
}
