// Input: keyboard for a human, and the autopilot that drives the player's car the
// same way for screenshots — it races the line, brakes for corners, and spends
// boost on the straights, so a staged frame is a real race, not a pose.
import { driveAi } from './car.js';

const keys = new Set();

export function bindKeyboard() {
  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) {
      event.preventDefault();
    }
    keys.add(event.key.toLowerCase());
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.key.toLowerCase());
  });
  window.addEventListener('blur', () => keys.clear());
}

export function readKeyboard() {
  const up = keys.has('arrowup') || keys.has('w');
  const down = keys.has('arrowdown') || keys.has('s');
  const left = keys.has('arrowleft') || keys.has('a');
  const right = keys.has('arrowright') || keys.has('d');
  return {
    steer: (left ? -1 : 0) + (right ? 1 : 0),
    throttle: up ? 1 : 0,
    brake: down,
    boost: keys.has(' '),
  };
}

// The autopilot is the AI driver with the player's car and a touch more patience
// in traffic, so the staged race stays in the pack instead of running away with it.
export function autopilotControl(race, car) {
  const control = driveAi(car, race, 1 / 60);
  return control;
}

export function describeControls() {
  return 'Arrows / WASD — drive · Space — boost · R — restart · P — pause';
}
