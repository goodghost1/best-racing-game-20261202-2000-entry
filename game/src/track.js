// Sunset Coast circuit: a closed loop built from control points with a
// Catmull-Rom spline, sampled into a dense centreline. The track answers the
// only questions the rest of the game asks: where is the road here, which way
// does it point, how sharp is it, and where is the racing line through it.
import { makeRng } from './rng.js';

export const TRACK_HALF_WIDTH = 56;
export const WORLD_WIDTH = 3600;
export const WORLD_HEIGHT = 2400;

// Control points of the loop, clockwise from the start/finish straight. The
// shape is the circuit's identity: a long harbour straight, a tightening
// right-hander, the Sunset Esses, the cliff hairpin, and a fast left sweeper
// back to the straight.
const CONTROL_POINTS = [
  [620, 1920], [1350, 1970], [2150, 1920], [2850, 1780],
  [3220, 1380], [3180, 900], [2820, 560], [2220, 620],
  [1780, 420], [1250, 460], [820, 760], [470, 1160],
  [380, 1560], [470, 1850],
];

// Named corners, for the HUD's corner callouts and the results screen.
export const CORNER_NAMES = [
  { at: 0.06, name: 'Harbour Straight' },
  { at: 0.20, name: 'Turn 1 — Anchor' },
  { at: 0.36, name: 'Sunset Esses' },
  { at: 0.52, name: 'Cliff Hairpin' },
  { at: 0.68, name: 'Palm Sweeper' },
  { at: 0.86, name: 'Final Bend' },
];

const SAMPLES_PER_SEGMENT = 48;

// One Catmull-Rom point between p1 and p2, shaped by its neighbours.
function splinePoint(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const blend = (a0, a1, a2, a3) =>
    0.5 * (2 * a1 + (a2 - a0) * t + (2 * a0 - 5 * a1 + 4 * a2 - a3) * t2 + (3 * a1 - a0 - 3 * a2 + a3) * t3);
  return [blend(p0[0], p1[0], p2[0], p3[0]), blend(p0[1], p1[1], p2[1], p3[1])];
}

// Sample the spline into raw points, one per segment step around the loop.
function sampleSpline() {
  const points = [];
  const n = CONTROL_POINTS.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let k = 0; k < SAMPLES_PER_SEGMENT; k += 1) {
      points.push(splinePoint(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT));
    }
  }
  return points;
}

// Turn raw points into centreline samples with position, heading, curvature,
// distance along the loop, and the racing line's lateral offset.
function assembleLoop() {
  const points = sampleSpline();
  const count = points.length;
  const samples = points.map(([x, y], i) => {
    const prev = points[(i - 1 + count) % count];
    const next = points[(i + 1) % count];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    return { x, y, heading: Math.atan2(dy, dx), curvature: 0, s: 0, raceOffset: 0 };
  });
  // Distance along the loop.
  let total = 0;
  let run = 0;
  for (let i = 0; i < count; i += 1) {
    if (i > 0) {
      const step = Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y);
      total += step;
      run += step;
    }
    samples[i].s = run;
  }
  // Curvature from heading change per step.
  const stepLen = total / count;
  for (let i = 0; i < count; i += 1) {
    const prev = samples[(i - 1 + count) % count];
    const next = samples[(i + 1) % count];
    let dh = next.heading - prev.heading;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    samples[i].curvature = dh / (2 * stepLen);
  }
  // Racing line: hug the inside of each corner, smoothed so the line never jerks.
  const raw = samples.map((s) => Math.max(-30, Math.min(30, -s.curvature * 2600)));
  const span = 24;
  for (let i = 0; i < count; i += 1) {
    let sum = 0;
    for (let k = -span; k <= span; k += 1) sum += raw[(i + k + count) % count];
    samples[i].raceOffset = sum / (2 * span + 1);
  }
  return { samples, length: total };
}

const loop = assembleLoop();
export const TRACK_LENGTH = loop.length;
export const SAMPLE_COUNT = loop.samples.length;

export function sampleAt(index) {
  const i = ((index % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT;
  return loop.samples[i];
}

export function sampleAtDistance(s) {
  const wrapped = ((s % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  return sampleAt(Math.floor((wrapped / TRACK_LENGTH) * SAMPLE_COUNT));
}

// Nearest centreline sample to a point, searched around a previous index so
// the common case is a short local walk; falls back to a full scan when the
// hint is stale.
export function nearestSample(x, y, hint) {
  const start = hint === undefined ? 0 : hint;
  let best = start;
  let bestD = Infinity;
  const probe = (i) => {
    const s = sampleAt(i);
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) {
      bestD = d;
      best = ((i % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT;
    }
  };
  for (let k = -60; k <= 60; k += 1) probe(start + k);
  if (bestD > 120 * 120) {
    for (let i = 0; i < SAMPLE_COUNT; i += 4) probe(i);
    for (let k = -4; k <= 4; k += 1) probe(best + k);
  }
  const s = sampleAt(best);
  const dx = x - s.x;
  const dy = y - s.y;
  const lateral = dx * -Math.sin(s.heading) + dy * Math.cos(s.heading);
  return { index: best, distance: s.s, lateral, dist: Math.sqrt(bestD) };
}

// Boost pads: flat plates on the two straights that refill the boost meter.
export const BOOST_PADS = [
  { s: 0.10 * TRACK_LENGTH, side: -18 },
  { s: 0.44 * TRACK_LENGTH, side: 18 },
  { s: 0.78 * TRACK_LENGTH, side: -18 },
];

export function padPosition(pad) {
  const s = sampleAtDistance(pad.s);
  return {
    x: s.x + -Math.sin(s.heading) * pad.side,
    y: s.y + Math.cos(s.heading) * pad.side,
    heading: s.heading,
  };
}

// Fixed decoration, seeded once: trees, tyre stacks, sand traps and
// grandstands. Positions are picked off the road (far from the centreline) so
// they never block a car.
export function buildDecoration(seed) {
  const rng = makeRng(seed);
  const trees = [];
  const tyres = [];
  const sands = [];
  let guard = 0;
  while (trees.length < 90 && guard < 4000) {
    guard += 1;
    const x = rng.range(80, WORLD_WIDTH - 80);
    const y = rng.range(80, WORLD_HEIGHT - 80);
    const near = nearestSample(x, y, 0);
    if (near.dist < TRACK_HALF_WIDTH + 90) continue;
    trees.push({ x, y, r: rng.range(14, 26), shade: rng.next() });
  }
  guard = 0;
  while (tyres.length < 26 && guard < 2000) {
    guard += 1;
    const s = sampleAt(rng.below(SAMPLE_COUNT));
    const side = rng.next() < 0.5 ? -1 : 1;
    const off = TRACK_HALF_WIDTH + rng.range(26, 60);
    tyres.push({
      x: s.x + -Math.sin(s.heading) * side * off,
      y: s.y + Math.cos(s.heading) * side * off,
      r: rng.range(10, 16),
    });
  }
  // Sand traps outside the sharpest corners, on the outside of the bend.
  for (const sample of loop.samples) {
    if (Math.abs(sample.curvature) > 0.0016 && rng.next() < 0.02) {
      const side = sample.curvature > 0 ? -1 : 1;
      const off = TRACK_HALF_WIDTH + 55;
      sands.push({
        x: sample.x + -Math.sin(sample.heading) * side * off,
        y: sample.y + Math.cos(sample.heading) * side * off,
        rx: 70,
        ry: 42,
        rot: sample.heading,
      });
    }
  }
  return { trees, tyres, sands };
}

// The start grid: eight slots in two columns behind the start line.
export function gridSlot(slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const s = sampleAtDistance(-(26 + row * 34));
  const side = col === 0 ? -26 : 26;
  return {
    x: s.x + -Math.sin(s.heading) * side,
    y: s.y + Math.cos(s.heading) * side,
    heading: s.heading,
  };
}
