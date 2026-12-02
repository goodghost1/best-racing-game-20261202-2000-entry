// Sunset Coast GP — rendering.
//
// One static backdrop of the whole circuit (grass, asphalt, curbs, stands,
// trees) is painted once per seed, then cars, particles and the HUD are drawn
// over it every frame. The camera stays north-up and follows the player with
// a look-ahead along their velocity, so the shape of the circuit reads in a
// single frame.

import {
  TRACK_HALF_WIDTH,
  WORLD_WIDTH,
  WORLD_HEIGHT,
  SAMPLE_COUNT,
  sampleAt,
  buildDecoration,
} from './track.js';
import {
  standings,
  positionOf,
  gapToAhead,
  formatTime,
  kmh,
  cornerNameAt,
  TOTAL_LAPS,
  playerCar,
  LIGHTS_SECONDS,
} from './race.js';
import { CAR_LENGTH, CAR_WIDTH } from './car.js';

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 800;

const FONT = 'Arial, sans-serif';

function pill(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Trace the centreline as a path, so strokes follow the loop.
function traceCentreline(ctx, upto) {
  ctx.beginPath();
  for (let i = 0; i <= upto; i += 1) {
    const s = sampleAt(i);
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  }
  ctx.closePath();
}

// --- the static backdrop ----------------------------------------------------

function paintGrass(ctx) {
  ctx.fillStyle = '#3f7a37';
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  // Mow stripes.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  for (let x = 0; x < WORLD_WIDTH; x += 160) ctx.fillRect(x, 0, 80, WORLD_HEIGHT);
  // A warm sunset tint low on the map.
  const sunset = ctx.createLinearGradient(0, WORLD_HEIGHT - 700, 0, WORLD_HEIGHT);
  sunset.addColorStop(0, 'rgba(251, 146, 60, 0)');
  sunset.addColorStop(1, 'rgba(251, 146, 60, 0.22)');
  ctx.fillStyle = sunset;
  ctx.fillRect(0, WORLD_HEIGHT - 700, WORLD_WIDTH, 700);
}

function paintAsphalt(ctx) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  traceCentreline(ctx, SAMPLE_COUNT);
  // Wide dark base, then the lighter driving surface on top.
  ctx.strokeStyle = '#3a3f4a';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 14;
  ctx.stroke();
  ctx.strokeStyle = '#4b515e';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2;
  ctx.stroke();
  // Centre dashes.
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.5)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  ctx.stroke();
  ctx.setLineDash([]);
  // Edge lines, both sides.
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
  ctx.lineWidth = 3;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= SAMPLE_COUNT; i += 1) {
      const s = sampleAt(i);
      const x = s.x + -Math.sin(s.heading) * side * (TRACK_HALF_WIDTH - 2);
      const y = s.y + Math.cos(s.heading) * side * (TRACK_HALF_WIDTH - 2);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }
}

function paintCurbs(ctx) {
  // Red/white curbs on the outside of the sharp corners, in short segments.
  for (let i = 0; i < SAMPLE_COUNT; i += 1) {
    const s = sampleAt(i);
    if (Math.abs(s.curvature) < 0.0009) continue;
    const side = s.curvature > 0 ? 1 : -1;
    const next = sampleAt(i + 1);
    const red = Math.floor(i / 3) % 2 === 0;
    ctx.strokeStyle = red ? '#dc2626' : '#f8fafc';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(
      s.x + -Math.sin(s.heading) * side * (TRACK_HALF_WIDTH + 5),
      s.y + Math.cos(s.heading) * side * (TRACK_HALF_WIDTH + 5),
    );
    ctx.lineTo(
      next.x + -Math.sin(next.heading) * side * (TRACK_HALF_WIDTH + 5),
      next.y + Math.cos(next.heading) * side * (TRACK_HALF_WIDTH + 5),
    );
    ctx.stroke();
  }
}

function paintStartLine(ctx) {
  // A checkered band across the road at s = 0, plus the gantry is the stands.
  const s0 = sampleAt(0);
  const cols = 8;
  const rows = 2;
  const cellW = (TRACK_HALF_WIDTH * 2) / cols;
  const cellH = 9;
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(s0.heading);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#0f172a' : '#f8fafc';
      ctx.fillRect(-TRACK_HALF_WIDTH + c * cellW, -cellH + r * cellH, cellW, cellH);
    }
  }
  ctx.restore();
}

function paintSand(ctx, sands) {
  for (const sand of sands) {
    ctx.save();
    ctx.translate(sand.x, sand.y);
    ctx.rotate(sand.rot);
    ctx.fillStyle = '#d9b380';
    ctx.beginPath();
    ctx.ellipse(0, 0, sand.rx, sand.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.beginPath();
    ctx.ellipse(0, 0, sand.rx * 0.7, sand.ry * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function paintTyres(ctx, tyres) {
  for (const tyre of tyres) {
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.arc(tyre.x, tyre.y, tyre.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#374151';
    ctx.beginPath();
    ctx.arc(tyre.x, tyre.y, tyre.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintStands(ctx) {
  // Grandstand and pit building along the harbour straight.
  ctx.fillStyle = '#1e293b';
  pill(ctx, 900, 2090, 1500, 90, 10);
  ctx.fill();
  ctx.fillStyle = '#f59e0b';
  ctx.font = `700 30px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('SUNSET COAST GP', 1650, 2122);
  for (let i = 0; i < 60; i += 1) {
    ctx.fillStyle = ['#ef4444', '#facc15', '#22d3ee', '#f8fafc'][i % 4];
    ctx.fillRect(930 + (i % 30) * 48, 2136 + Math.floor(i / 30) * 22, 18, 13);
  }
  ctx.fillStyle = '#334155';
  pill(ctx, 2500, 2090, 420, 90, 10);
  ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  ctx.font = `700 26px ${FONT}`;
  ctx.fillText('PITS', 2710, 2148);
}

function paintTrees(ctx, trees) {
  for (const tree of trees) {
    ctx.fillStyle = tree.shade < 0.5 ? '#2d6a2a' : '#35802f';
    ctx.beginPath();
    ctx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.arc(tree.x - tree.r * 0.25, tree.y - tree.r * 0.25, tree.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
}

function buildBackdrop(seed) {
  const canvas = document.createElement('canvas');
  canvas.width = WORLD_WIDTH;
  canvas.height = WORLD_HEIGHT;
  const ctx = canvas.getContext('2d');
  const deco = buildDecoration(seed);
  paintGrass(ctx);
  paintSand(ctx, deco.sands);
  paintAsphalt(ctx);
  paintCurbs(ctx);
  paintStartLine(ctx);
  paintTyres(ctx, deco.tyres);
  paintStands(ctx);
  paintTrees(ctx, deco.trees);
  return canvas;
}

// --- cars and particles -----------------------------------------------------

function paintBoostFlame(ctx, car) {
  if (!car.boosting) return;
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.moveTo(-CAR_LENGTH / 2, -6);
  ctx.lineTo(-CAR_LENGTH / 2 - 20, 0);
  ctx.lineTo(-CAR_LENGTH / 2, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.moveTo(-CAR_LENGTH / 2, -3);
  ctx.lineTo(-CAR_LENGTH / 2 - 11, 0);
  ctx.lineTo(-CAR_LENGTH / 2, 3);
  ctx.closePath();
  ctx.fill();
}

function paintCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.heading);
  paintBoostFlame(ctx, car);
  // Soft shadow, then the body.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  pill(ctx, -CAR_LENGTH / 2 + 2, -CAR_WIDTH / 2 + 3, CAR_LENGTH, CAR_WIDTH, 5);
  ctx.fill();
  ctx.fillStyle = car.driver.color;
  pill(ctx, -CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 5);
  ctx.fill();
  ctx.strokeStyle = car.driver.dark;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Rear wing, cockpit, nose stripe, headlights, number.
  ctx.fillStyle = car.driver.dark;
  ctx.fillRect(-CAR_LENGTH / 2 - 1, -CAR_WIDTH / 2 - 2, 4, CAR_WIDTH + 4);
  ctx.fillStyle = '#0f172a';
  pill(ctx, -4, -6, 12, 12, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(2, -6, 3, 12);
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(CAR_LENGTH / 2 - 2, -5, 2, 0, Math.PI * 2);
  ctx.arc(CAR_LENGTH / 2 - 2, 5, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 9px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(car.driver.name.slice(0, 2), -8, 0);
  ctx.restore();
  // Player marker: a small chevron above the player's car.
  if (car.driver.player) {
    ctx.save();
    ctx.translate(car.x, car.y - 26);
    ctx.fillStyle = '#22d3ee';
    ctx.strokeStyle = '#0e7490';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(-7, -2);
    ctx.lineTo(7, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function paintSkids(ctx, skids) {
  for (const skid of skids) {
    ctx.save();
    ctx.translate(skid.x, skid.y);
    ctx.rotate(skid.heading);
    ctx.fillStyle = `rgba(15, 23, 42, ${Math.min(0.5, skid.life * 0.25)})`;
    ctx.fillRect(-12, -7, 24, 3);
    ctx.fillRect(-12, 4, 24, 3);
    ctx.restore();
  }
}

function paintPads(ctx, race) {
  for (const pad of race.pads) {
    const pulse = 0.55 + 0.45 * Math.sin(race.time * 4 + pad.x);
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.heading);
    ctx.fillStyle = `rgba(34, 211, 238, ${0.75 * pulse})`;
    ctx.beginPath();
    ctx.moveTo(14, -12);
    ctx.lineTo(24, 0);
    ctx.lineTo(14, 12);
    ctx.lineTo(6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `rgba(34, 211, 238, ${0.4 * pulse})`;
    ctx.beginPath();
    ctx.moveTo(-6, -12);
    ctx.lineTo(4, 0);
    ctx.lineTo(-6, 12);
    ctx.lineTo(-14, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function paintSmokeAndSparks(ctx, race) {
  for (const puff of race.smoke) {
    ctx.fillStyle = `rgba(203, 213, 225, ${Math.min(0.5, puff.life * 0.5)})`;
    ctx.beginPath();
    ctx.arc(puff.x, puff.y, puff.big ? 16 : 10, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const spark of race.sparks) {
    ctx.fillStyle = `rgba(253, 224, 71, ${Math.min(1, spark.life * 4)})`;
    ctx.beginPath();
    ctx.arc(spark.x, spark.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

// --- HUD ----------------------------------------------------------------------

function hudPanel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(8, 13, 24, 0.72)';
  pill(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function hudRaceInfo(ctx, race, player, pos) {
  hudPanel(ctx, 14, 12, 250, 108);
  ctx.fillStyle = '#f59e0b';
  ctx.font = `700 15px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('SUNSET COAST GP', 30, 36);
  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 40px ${FONT}`;
  const lapLabel = player.finished
    ? 'FINISH'
    : player.lap + 1 >= TOTAL_LAPS
      ? 'FINAL LAP'
      : `LAP ${player.lap + 1}/${TOTAL_LAPS}`;
  ctx.fillText(lapLabel, 30, 78);
  ctx.font = `700 22px ${FONT}`;
  ctx.fillStyle = pos === 1 ? '#fde047' : '#22d3ee';
  ctx.fillText(`P${pos} / 8`, 30, 106);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = `400 13px ${FONT}`;
  ctx.fillText(cornerNameAt(player), 130, 106);
}

function hudSpeed(ctx, race, player, pos, gap) {
  hudPanel(ctx, VIEW_WIDTH - 264, 12, 250, 108);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 46px ${FONT}`;
  ctx.fillText(`${kmh(player.speed)}`, VIEW_WIDTH - 84, 62);
  ctx.font = `700 16px ${FONT}`;
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('km/h', VIEW_WIDTH - 30, 62);
  ctx.font = `400 15px ${FONT}`;
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(`TIME ${formatTime(Math.max(0, race.time - 3))}`, VIEW_WIDTH - 30, 88);
  ctx.fillStyle = pos === 1 ? '#4ade80' : '#fca5a5';
  ctx.fillText(pos === 1 ? `LEAD +${gap.toFixed(1)}s` : `GAP +${gap.toFixed(1)}s`, VIEW_WIDTH - 30, 110);
}

function hudStandings(ctx, race, order) {
  hudPanel(ctx, 14, 132, 208, 224);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = `700 13px ${FONT}`;
  ctx.fillText('STANDINGS', 28, 154);
  order.forEach((car, i) => {
    const y = 176 + i * 22;
    const isPlayer = car.driver.player;
    if (isPlayer) {
      ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
      pill(ctx, 20, y - 15, 196, 20, 5);
      ctx.fill();
    }
    ctx.fillStyle = i === 0 ? '#fde047' : '#e2e8f0';
    ctx.font = `700 14px ${FONT}`;
    ctx.fillText(`${i + 1}`, 28, y);
    ctx.fillStyle = car.driver.color;
    ctx.beginPath();
    ctx.arc(58, y - 4, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isPlayer ? '#ffffff' : '#cbd5e1';
    ctx.font = `${isPlayer ? '700 ' : '400 '}14px ${FONT}`;
    ctx.fillText(car.driver.name, 72, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.font = `400 12px ${FONT}`;
    const gapText = i === 0
      ? 'LEADER'
      : car.finished
        ? formatTime(car.finishTime - 3)
        : `+${((order[0].progress - car.progress) / Math.max(120, car.speed)).toFixed(1)}s`;
    ctx.fillText(gapText, 208, y);
    ctx.textAlign = 'left';
  });
}

function hudBoost(ctx, player) {
  hudPanel(ctx, 14, VIEW_HEIGHT - 74, 250, 60);
  ctx.fillStyle = '#94a3b8';
  ctx.font = `700 12px ${FONT}`;
  ctx.fillText('BOOST — SPACE', 28, VIEW_HEIGHT - 52);
  ctx.fillStyle = '#1e293b';
  pill(ctx, 28, VIEW_HEIGHT - 42, 222, 12, 6);
  ctx.fill();
  const boostW = 222 * (player.boost / 100);
  ctx.fillStyle = player.boost > 25 ? '#22d3ee' : '#f59e0b';
  if (boostW > 0) {
    pill(ctx, 28, VIEW_HEIGHT - 42, boostW, 12, 6);
    ctx.fill();
  }
}

function hudMinimap(ctx, race) {
  const mapW = 230;
  const mapH = 150;
  const mapX = VIEW_WIDTH - mapW - 14;
  const mapY = VIEW_HEIGHT - mapH - 14;
  hudPanel(ctx, mapX, mapY, mapW, mapH);
  const scaleX = (mapW - 24) / WORLD_WIDTH;
  const scaleY = (mapH - 24) / WORLD_HEIGHT;
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= SAMPLE_COUNT; i += 8) {
    const s = sampleAt(i);
    const x = mapX + 12 + s.x * scaleX;
    const y = mapY + 12 + s.y * scaleY;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const car of race.cars) {
    ctx.fillStyle = car.driver.color;
    ctx.beginPath();
    ctx.arc(mapX + 12 + car.x * scaleX, mapY + 12 + car.y * scaleY, car.driver.player ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.driver.player) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#94a3b8';
  ctx.font = `700 11px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('SUNSET COAST', mapX + 12, mapY + mapH - 8);
}

function hudTicker(ctx, race) {
  const lastEvent = race.events[race.events.length - 1];
  if (!lastEvent) return;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(8, 13, 24, 0.72)';
  const w = ctx.measureText(lastEvent.text).width + 28;
  pill(ctx, VIEW_WIDTH / 2 - w / 2, VIEW_HEIGHT - 44, w, 28, 14);
  ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.font = `700 14px ${FONT}`;
  ctx.fillText(lastEvent.text, VIEW_WIDTH / 2, VIEW_HEIGHT - 25);
}

function hudLights(ctx, race) {
  if (race.started) {
    // "GO!" flashes for just over a second after the lights go out.
    if (race.time - 3 < 1.2 && !playerCar(race).finished) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#4ade80';
      ctx.font = `700 64px ${FONT}`;
      ctx.fillText('GO!', VIEW_WIDTH / 2, 220);
    }
    return;
  }
  const lit = Math.min(3, Math.floor((LIGHTS_SECONDS - race.lights) / 1) + 1);
  ctx.fillStyle = 'rgba(8, 13, 24, 0.78)';
  pill(ctx, VIEW_WIDTH / 2 - 110, 150, 220, 74, 12);
  ctx.fill();
  for (let i = 0; i < 3; i += 1) {
    const cx = VIEW_WIDTH / 2 - 70 + i * 70;
    ctx.fillStyle = i < lit ? '#ef4444' : '#334155';
    ctx.beginPath();
    ctx.arc(cx, 187, 24, 0, Math.PI * 2);
    ctx.fill();
    if (i < lit) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
      ctx.beginPath();
      ctx.arc(cx, 187, 30, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function hudResults(ctx, race, player, order) {
  if (!player.finished) return;
  ctx.fillStyle = 'rgba(8, 13, 24, 0.82)';
  pill(ctx, VIEW_WIDTH / 2 - 260, 150, 520, 330, 14);
  ctx.fill();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fde047';
  ctx.font = `700 40px ${FONT}`;
  ctx.fillText(`FINISH — P${positionOf(race, player)}`, VIEW_WIDTH / 2, 205);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = `400 16px ${FONT}`;
  ctx.fillText(`Best lap ${formatTime(player.bestLap)}  ·  ${race.leadChanges} lead changes`, VIEW_WIDTH / 2, 235);
  const results = race.results.length > 0 ? race.results : order;
  results.slice(0, 8).forEach((car, i) => {
    const y = 268 + i * 24;
    ctx.textAlign = 'left';
    ctx.fillStyle = car.driver.player ? '#22d3ee' : '#e2e8f0';
    ctx.font = `${car.driver.player ? '700 ' : '400 '}16px ${FONT}`;
    ctx.fillText(`${i + 1}.  ${car.driver.full}`, VIEW_WIDTH / 2 - 220, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(car.finished ? formatTime(car.finishTime - 3) : '—', VIEW_WIDTH / 2 + 220, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94a3b8';
  ctx.font = `400 13px ${FONT}`;
  ctx.fillText('Press R to race again', VIEW_WIDTH / 2, 462);
}

function drawHud(ctx, race) {
  const player = playerCar(race);
  const pos = positionOf(race, player);
  const order = standings(race);
  const gap = gapToAhead(race, player);
  ctx.textBaseline = 'alphabetic';
  hudRaceInfo(ctx, race, player, pos);
  hudSpeed(ctx, race, player, pos, gap);
  hudStandings(ctx, race, order);
  hudBoost(ctx, player);
  hudMinimap(ctx, race);
  hudTicker(ctx, race);
  hudLights(ctx, race);
  hudResults(ctx, race, player, order);
}

// --- frame ----------------------------------------------------------------------

let backdrop = null;
let backdropSeed = -1;

export function renderRace(ctx, race) {
  if (backdropSeed !== race.seed) {
    backdrop = buildBackdrop(race.seed);
    backdropSeed = race.seed;
  }
  const player = playerCar(race);
  const zoom = 0.92;
  // Camera follows the player with a look-ahead along their velocity, clamped
  // so it never shows past the edge of the world.
  let camX = player.x + player.vx * 0.28;
  let camY = player.y + player.vy * 0.28;
  camX = Math.max(VIEW_WIDTH / 2 / zoom, Math.min(WORLD_WIDTH - VIEW_WIDTH / 2 / zoom, camX));
  camY = Math.max(VIEW_HEIGHT / 2 / zoom, Math.min(WORLD_HEIGHT - VIEW_HEIGHT / 2 / zoom, camY));
  // A little shake when the player rattles across the grass at speed.
  const shake = player.offTrack && player.speed > 120 ? 2 : 0;
  const shX = shake ? Math.sin(race.time * 47) * shake : 0;
  const shY = shake ? Math.cos(race.time * 39) * shake : 0;

  ctx.save();
  ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.translate(VIEW_WIDTH / 2, VIEW_HEIGHT / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX + shX, -camY + shY);
  ctx.drawImage(backdrop, 0, 0);
  paintSkids(ctx, race.skids);
  paintPads(ctx, race);
  paintSmokeAndSparks(ctx, race);
  // Player last, on top of the pack.
  const drawOrder = [...race.cars].sort((a, b) => (a.driver.player ? 1 : 0) - (b.driver.player ? 1 : 0));
  for (const car of drawOrder) paintCar(ctx, car);
  ctx.restore();

  drawHud(ctx, race);
}
