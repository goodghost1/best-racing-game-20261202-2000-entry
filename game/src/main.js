// Boot and game loop for Sunset Coast GP. Interactive play runs on a fixed
// timestep accumulator (the simulation never depends on frame rate); a ?shot=
// URL stages one screenshot scene synchronously and paints it once, so a headless
// capture is deterministic.
import { makeRace, stepRace, playerCar, STEP } from './race.js';
import { renderRace, VIEW_WIDTH, VIEW_HEIGHT } from './render.js';
import { bindKeyboard, readKeyboard, describeControls } from './input.js';
import { ensureAudio, engineSound, lightsBeeps, finishFanfare } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
canvas.width = VIEW_WIDTH;
canvas.height = VIEW_HEIGHT;

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || '7') || 7;

let race;
let paused = false;
let lastLight = -1;
let fanfarePlayed = false;

function announce(text) {
  if (statusLine) statusLine.textContent = text;
}

if (shotName) {
  // Staged capture: play the scene forward, paint once, and stop. No loop, no
  // audio, no input — the frame is exactly what the simulation produced.
  const staged = stageShot(shotName, seed);
  race = staged.race;
  renderRace(ctx, race);
  document.title = `Sunset Coast GP — ${shotName} (P${staged.position}, lap ${staged.lap})`;
  announce(`Sunset Coast GP, ${shotName} scene: lap ${staged.lap}, position ${staged.position} of 8.`);
} else {
  race = makeRace(seed);
  bindKeyboard();
  announce(`Sunset Coast GP. ${describeControls()}.`);
  let last = performance.now();
  let accumulator = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (paused) return;
    accumulator += elapsed;
    while (accumulator >= STEP) {
      accumulator -= STEP;
      const player = playerCar(race);
      const control = readKeyboard();
      if (!race.started) {
        const light = Math.min(3, Math.floor((3 - race.lights) / 1) + 1);
        if (light !== lastLight && light > 0) {
          ensureAudio();
          lightsBeeps(light);
          lastLight = light;
        }
      }
      stepRace(race, control, STEP);
      if (player.finished && !fanfarePlayed) {
        ensureAudio();
        finishFanfare();
        fanfarePlayed = true;
      }
      engineSound(player.speed, player.boosting);
    }
    renderRace(ctx, race);
    const player = playerCar(race);
    if (player.finished) {
      announce(`Finished. Position ${race.results.indexOf(player) + 1} of 8. Best lap ${player.bestLap.toFixed(3)} seconds.`);
    }
  }

  window.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() === 'r') {
      race = makeRace(seed);
      lastLight = -1;
      fanfarePlayed = false;
      announce('Race restarted.');
    }
    if (event.key.toLowerCase() === 'p') {
      paused = !paused;
      announce(paused ? 'Paused.' : 'Resumed.');
    }
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(event.key.toLowerCase())) {
      ensureAudio();
    }
  });

  requestAnimationFrame(frame);
}
