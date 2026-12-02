// Screenshot scenes: each one plays the real race forward from a fresh start for
// a fixed number of steps, the player's car driven by the autopilot, so the frame
// is what a real race looks like at that moment and the same seed always gives the
// same frame. The cover is the densest late-race state, never the title screen.
import { makeRace, stepRace, playerCar, positionOf, STEP, TOTAL_LAPS } from './race.js';
import { autopilotControl } from './input.js';
import { TRACK_LENGTH } from './track.js';

// Seconds of race each scene plays forward. Tuned so the cover lands on lap 3 in
// the middle of the pack at the hairpin, the battle on lap 2 up the harbour
// straight, and the finish just as the player crosses the line.
const SCENES = {
  start: { seconds: 3.6 },
  battle: { seconds: 30 },
  cover: { seconds: 88 },
  finish: { seconds: 220 },
};

// The player's car gets a patient autopilot for staging: it races the line but
// does not run away with the race, so the staged frames stay in the pack.
export function stageShot(name, seed) {
  const race = makeRace(seed);
  const player = playerCar(race);
  // The staged autopilot runs a touch off full attack, so the frames stay in
  // the pack instead of the player running away with the race.
  player.paceScale = 0.99;
  const scene = SCENES[name] || SCENES.start;
  const maxSteps = Math.ceil(scene.seconds / STEP);
  for (let step = 0; step < maxSteps; step += 1) {
    const control = autopilotControl(race, player);
    stepRace(race, control, STEP);
    if (name === 'finish' && player.finished && race.time > player.finishTime + 1.2) break;
    if (name === 'cover' && player.lap >= TOTAL_LAPS - 1 && player.sContinuous > 0.52 * TRACK_LENGTH + (TOTAL_LAPS - 1) * TRACK_LENGTH) break;
  }
  return { race, screen: 'play', position: positionOf(race, player), lap: player.lap + 1 };
}
