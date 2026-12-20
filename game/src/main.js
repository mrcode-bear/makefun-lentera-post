// main.js — Lentera Post game loop and mission logic. Wires the world,
// flight model, renderer, HUD and audio together: a six-stop night route
// where each delivery is ring-then-drop, fuel and hull turn the sortie into
// decisions, and any lit runway is a chance to refuel, reload and repair a
// little. Keyboard first, mouse steering as a courtesy.
import { ISLANDS, HOME, buildRoute, windAt, terrainHeight, distanceTo } from './world.js';
import { createPlane, stepFlight, dropParcel, stepParcel, predictDropPoint, angleDelta, PLANE } from './flight.js';
import { ChaseCamera, Particles, drawSky, drawSea, drawIsland, drawApproachRing, drawDropZone, drawClouds, drawParcels, drawPlane } from './render.js';
import { drawHud } from './hud.js';
import { NightAudio } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const briefing = document.getElementById('briefing');
const debrief = document.getElementById('debrief');
const debriefTitle = document.getElementById('debrief-title');
const debriefBody = document.getElementById('debrief-body');
const toastEl = document.getElementById('toast');

const audio = new NightAudio();
const camera = new ChaseCamera();
const particles = new Particles();

const game = {
  state: 'briefing', // briefing | flying | ended
  paused: false,
  plane: createPlane(),
  route: buildRoute(),
  routeIndex: 0,
  target: null,
  phase: 'ring', // ring | drop | return | refuel
  ringThreaded: false,
  parcelsInFlight: [],
  delivered: 0,
  routeDone: new Set(),
  score: 0,
  elapsed: 0,
  wind: windAt(0),
  edgeWarning: false,
  edgeToastAt: -99,
  stallWarnAt: -99,
  fuelWarnAt: -99,
  parkedAt: null,
  message: '',
};
game.target = game.route[0];

const keys = new Set();
const mouse = { active: false, x: 0.5, y: 0.5, downAt: 0 };
let toastTimer = 0;

function toast(text, seconds = 3.2) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), seconds * 1000);
}

function resetGame() {
  game.plane = createPlane();
  game.route = buildRoute();
  game.routeIndex = 0;
  game.target = game.route[0];
  game.phase = 'ring';
  game.ringThreaded = false;
  game.parcelsInFlight = [];
  game.delivered = 0;
  game.routeDone = new Set();
  game.score = 0;
  game.elapsed = 0;
  game.paused = false;
  game.edgeWarning = false;
  camera.heading = game.plane.heading;
  camera.pitch = 0;
  camera.roll = 0;
}

function startFlight() {
  audio.ensureStarted();
  audio.click();
  resetGame();
  game.state = 'flying';
  briefing.hidden = true;
  debrief.hidden = true;
  toast(`Route 7: first delivery — ${game.target.name} (${game.target.cargo})`, 4.5);
}

function endFlight(title, body) {
  game.state = 'ended';
  debriefTitle.textContent = title;
  debriefBody.textContent = body;
  debrief.hidden = false;
  briefing.hidden = true;
}

function routeSummary(extra) {
  const mins = Math.floor(game.elapsed / 60);
  const secs = Math.floor(game.elapsed % 60);
  return [
    extra,
    `Deliveries: ${game.delivered} of ${game.route.length} · Score: ${game.score}`,
    `Time aloft: ${mins}:${String(secs).padStart(2, '0')} · Fuel left: ${Math.round(game.plane.fuel)}% · Hull: ${Math.round(game.plane.hull)}%`,
  ].join('\n');
}

function readInput(dt) {
  const input = { pitch: 0, roll: 0, throttleDelta: 0 };
  if (keys.has('ArrowUp')) input.pitch -= 1;    // push: nose down
  if (keys.has('ArrowDown')) input.pitch += 1;  // pull: nose up
  if (keys.has('ArrowLeft') || keys.has('a')) input.roll -= 1;
  if (keys.has('ArrowRight') || keys.has('d')) input.roll += 1;
  if (keys.has('w') || keys.has('Shift')) input.throttleDelta += 1;
  if (keys.has('s') || keys.has('Control')) input.throttleDelta -= 1;
  if (mouse.active && input.pitch === 0 && input.roll === 0) {
    input.roll = clamp((mouse.x - 0.5) * 2.4, -1, 1);
    input.pitch = clamp((mouse.y - 0.52) * 2.2, -1, 1);
    if (Math.abs(input.roll) < 0.08) input.roll = 0;
    if (Math.abs(input.pitch) < 0.08) input.pitch = 0;
  }
  void dt;
  return input;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function tryDrop() {
  if (game.state !== 'flying' || game.paused) return;
  const parcel = dropParcel(game.plane, game.elapsed);
  if (!parcel) {
    if (game.plane.parcels <= 0) toast('Parcel bay empty — land on a runway to reload');
    return;
  }
  game.parcelsInFlight.push(parcel);
  audio.parcelAway();
  toast(game.phase === 'drop' ? 'Parcel away — watch the reticle…' : 'Parcel away');
}

function scoreDelivery(parcel) {
  const target = game.target;
  const dist = Math.hypot(parcel.x - target.drop.x, parcel.z - target.drop.z);
  if (parcel.splash) {
    audio.splash();
    audio.missed();
    toast(`Splash! The ${target.cargo} are swimming. ${game.plane.parcels} parcel(s) left.`, 4);
    return;
  }
  if (dist <= target.drop.radius) {
    const accuracy = 1 - dist / target.drop.radius;
    const points = Math.round(300 + accuracy * 700 + (game.ringThreaded ? 150 : 0));
    game.score += points;
    game.delivered += 1;
    game.routeDone.add(target.name);
    audio.delivered(accuracy > 0.8);
    particles.burst(canvas.width, canvas.height);
    const grade = accuracy > 0.8 ? 'Bullseye in the village circle!' : accuracy > 0.45 ? 'Delivered, right among the lamps.' : 'Delivered — the village scrambles for it.';
    toast(`${grade} +${points} · ${target.name} done`, 4.5);
    advanceRoute();
  } else {
    audio.missed();
    audio.thud(0.4);
    toast(`Missed ${target.name} by ${Math.round(dist - target.drop.radius)} m. ${game.plane.parcels} parcel(s) left.`, 4);
    if (game.plane.parcels <= 0) toast('Bay empty — land anywhere lit to reload, then come back', 5);
  }
}

function advanceRoute() {
  game.routeIndex += 1;
  game.ringThreaded = false;
  if (game.routeIndex >= game.route.length) {
    game.target = null;
    game.phase = 'return';
    toast('All mail delivered! Bring Si Kunang home to Pulau Lentera', 5);
  } else {
    game.target = game.route[game.routeIndex];
    game.phase = 'ring';
    toast(`Next: ${game.target.name} — ${game.target.cargo}, ${(distanceTo(game.plane, game.target) / 1000).toFixed(1)} km`, 4.5);
  }
}

function checkRingThreading(previous) {
  if (game.phase !== 'ring' || !game.target) return;
  const ring = game.target.ring;
  const dirX = Math.sin(ring.heading);
  const dirZ = Math.cos(ring.heading);
  const planeDist = (game.plane.x - ring.x) * dirX + (game.plane.z - ring.z) * dirZ;
  const prevDist = (previous.x - ring.x) * dirX + (previous.z - ring.z) * dirZ;
  if (prevDist === 0 || Math.sign(planeDist) === Math.sign(prevDist)) return;
  const lateral = Math.abs((game.plane.x - ring.x) * dirZ - (game.plane.z - ring.z) * dirX);
  const vertical = Math.abs(game.plane.y - ring.y);
  if (Math.hypot(lateral, vertical) <= ring.radius) {
    game.ringThreaded = true;
    game.phase = 'drop';
    const centred = 1 - Math.hypot(lateral, vertical) / ring.radius;
    const points = Math.round(120 + centred * 180);
    game.score += points;
    audio.ringThreaded();
    toast(`Ring threaded over ${game.target.name}! +${points} — line up the drop`, 4);
  }
}

function handleFlightEvents(events) {
  for (const event of events) {
    if (event.type === 'stall' && game.elapsed - game.stallWarnAt > 4) {
      game.stallWarnAt = game.elapsed;
      audio.warning();
      toast('Stall! Nose down, add throttle');
    } else if (event.type === 'engine-out') {
      audio.warning();
      toast('Engine out — glide to a runway!', 5);
    } else if (event.type === 'edge') {
      game.edgeWarning = true;
      if (game.elapsed - game.edgeToastAt > 9) {
        game.edgeToastAt = game.elapsed;
        toast('Open sea ahead — turn back to the lanterns');
      }
    } else if (event.type === 'touchdown') {
      audio.thud(clamp(0.25 + event.sink * 0.11, 0.25, 1));
      camera.shake = clamp(event.sink * 0.09, 0.15, 0.9);
      const quality = event.damage === 0 ? 'Greased it on' : event.damage < 12 ? 'Firm arrival' : 'Heavy landing';
      toast(`${quality} at ${event.island.name}${event.damage ? ` (−${event.damage} hull)` : ''} — roll to a stop`, 4);
      if (game.phase === 'return' && event.island === HOME && game.plane.speed < 40) {
        // Completion is confirmed once parked; see 'parked'.
      }
    } else if (event.type === 'rough-landing') {
      audio.thud(0.9);
      camera.shake = 1;
      toast('Rough hillside landing! Throttle up and climb away if she still flies', 5);
    } else if (event.type === 'liftoff') {
      audio.chime(587.33, 0, 0.08, 0.7);
      toast('Airborne — gear up with G for speed');
    } else if (event.type === 'parked') {
      onParked(event.island);
    } else if (event.type === 'crash') {
      audio.thud(1);
      if (event.reason.includes('sea')) audio.splash();
      camera.shake = 1.4;
      endFlight('Si Kunang is down', routeSummary(`She ${event.reason}. The villages keep their lanterns lit for the next pilot.`));
    }
  }
}

function onParked(island) {
  const plane = game.plane;
  const now = game.elapsed;
  if (game.parkedAt && now - game.parkedAt < 2.5) return;
  game.parkedAt = now;
  if (game.phase === 'return' && island === HOME) {
    const fuelBonus = Math.round(plane.fuel * 4);
    const hullBonus = Math.round(plane.hull * 3);
    game.score += fuelBonus + hullBonus;
    audio.delivered(true);
    endFlight('Dawn delivery complete', routeSummary(
      `Every letter home before first light. Fuel bonus +${fuelBonus}, gentle-hands bonus +${hullBonus}.`,
    ));
    return;
  }
  const neededFuel = plane.fuel < 99;
  const neededParcels = plane.parcels < PLANE.parcelBay;
  const neededRepair = plane.hull < 100;
  if (!neededFuel && !neededParcels && !neededRepair) return;
  plane.fuel = PLANE.fuelCapacity;
  plane.parcels = PLANE.parcelBay;
  plane.hull = Math.min(PLANE.hullMax, plane.hull + 30);
  plane.engineOn = true;
  audio.refuelled();
  toast(`${island.name}: refuelled, ${PLANE.parcelBay} parcels loaded, hull patched. W + pull back to depart`, 5);
}

function stepGame(dt) {
  game.elapsed += dt;
  game.wind = windAt(game.elapsed);
  game.edgeWarning = false;
  const previous = { x: game.plane.x, z: game.plane.z };
  const events = [];
  stepFlight(game.plane, readInput(dt), dt, game.elapsed, events);
  handleFlightEvents(events);
  checkRingThreading(previous);
  if (game.plane.fuel < 22 && game.plane.engineOn && game.elapsed - game.fuelWarnAt > 14) {
    game.fuelWarnAt = game.elapsed;
    audio.warning();
    toast('Low fuel — any lit runway will refuel you');
  }
  for (const parcel of game.parcelsInFlight) {
    const wasLanded = parcel.landed;
    stepParcel(parcel, dt);
    if (!wasLanded && parcel.landed && game.phase === 'drop' && game.target) scoreDelivery(parcel);
    else if (!wasLanded && parcel.landed && parcel.splash) audio.splash();
  }
  game.parcelsInFlight = game.parcelsInFlight.filter((p) => !p.landed || p.age < 26);
  for (const parcel of game.parcelsInFlight) if (parcel.landed) parcel.age += dt;
  camera.update(game.plane, dt);
  audio.update(game.plane);
}

// Gentle autopilot for the briefing backdrop: circle home island so the
// title sits over a living scene (and screenshots show the real game).
function stepAttract(dt, time) {
  const plane = game.plane;
  const orbit = time * 0.055;
  plane.x = Math.sin(orbit) * 1500;
  plane.z = Math.cos(orbit) * 1500 - 250;
  plane.y = 285 + Math.sin(time * 0.24) * 36;
  plane.heading = orbit + Math.PI / 2 + Math.PI;
  plane.roll = -0.34;
  plane.pitch = Math.cos(time * 0.24) * 0.05;
  plane.speed = 57;
  plane.verticalSpeed = Math.cos(time * 0.24) * 8;
  plane.throttle = 0.62;
  plane.propAngle += dt * 42;
  game.wind = windAt(time);
  camera.update(plane, dt);
}

function draw(time, dt) {
  const width = canvas.width;
  const height = canvas.height;
  const plane = game.plane;
  drawSky(ctx, width, height, camera, time);
  const project = camera.projector(plane, width, height, time);
  drawSea(ctx, width, height, project, plane, time);
  const sorted = [...ISLANDS].sort((a, b) => distanceTo(plane, b) - distanceTo(plane, a));
  for (const island of sorted) {
    drawIsland(ctx, project, island, plane, time, island === game.target);
  }
  if (game.target && game.state !== 'ended') {
    drawApproachRing(ctx, project, game.target, game.ringThreaded, time);
    const predicted = game.phase === 'drop' && plane.parcels > 0 && !plane.onGround
      ? predictDropPoint(plane, game.elapsed)
      : null;
    drawDropZone(ctx, project, game.target, time, predicted);
  }
  if (game.phase === 'return') {
    drawApproachRing(ctx, project, HOME, false, time);
  }
  drawParcels(ctx, project, game.parcelsInFlight, time);
  drawClouds(ctx, project, plane, time);
  particles.emit(plane, dt, width, height);
  drawPlane(ctx, width, height, plane, time);
  particles.draw(ctx, dt);
  // HUD stays lit behind the briefing card too, so the first frame already
  // reads as a complete flight game: gauges, compass, mission, chart.
  drawHud(ctx, width, height, game, time);
  void terrainHeight;
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.min(window.innerWidth, window.innerHeight * 16 / 9);
  const h = w * 9 / 16;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
}
window.addEventListener('resize', resize);
resize();

let lastTimestamp = performance.now();
function frame(now) {
  const dt = clamp((now - lastTimestamp) / 1000, 0.001, 0.05);
  lastTimestamp = now;
  const time = now / 1000;
  if (game.state === 'briefing') stepAttract(dt, time);
  else if (game.state === 'flying' && !game.paused) stepGame(dt);
  else camera.update(game.plane, dt);
  draw(time, game.paused ? 0 : dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.addEventListener('keydown', (event) => {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) event.preventDefault();
  if (event.repeat) { keys.add(key); return; }
  keys.add(key);
  audio.ensureStarted();
  if (game.state === 'briefing' && (event.key === 'Enter' || event.key === ' ')) { startFlight(); return; }
  if (game.state === 'ended' && (key === 'r' || event.key === 'Enter')) { startFlight(); return; }
  if (game.state !== 'flying') return;
  if (event.key === ' ') tryDrop();
  else if (key === 'g') {
    game.plane.gearDown = !game.plane.gearDown;
    audio.gearClunk();
    toast(game.plane.gearDown ? 'Gear down' : 'Gear up');
  } else if (key === 'f') {
    game.plane.flaps = !game.plane.flaps;
    audio.click();
    toast(game.plane.flaps ? 'Flaps down — slower stall, more drag' : 'Flaps up');
  } else if (key === 'l') {
    game.plane.lampOn = !game.plane.lampOn;
    audio.click();
  } else if (key === 'm') {
    toast(audio.toggleMute() ? 'Sound off' : 'Sound on');
  } else if (key === 'p' || event.key === 'Escape') {
    game.paused = !game.paused;
  } else if (key === 'r') {
    startFlight();
  }
});
window.addEventListener('keyup', (event) => {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  keys.delete(key);
});
window.addEventListener('blur', () => keys.clear());

canvas.addEventListener('pointermove', (event) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = (event.clientX - rect.left) / rect.width;
  mouse.y = (event.clientY - rect.top) / rect.height;
  mouse.active = true;
});
canvas.addEventListener('pointerleave', () => { mouse.active = false; });
canvas.addEventListener('pointerdown', () => {
  audio.ensureStarted();
  if (game.state === 'flying' && !game.paused) tryDrop();
});
document.getElementById('takeoff').addEventListener('click', startFlight);
document.getElementById('again').addEventListener('click', startFlight);

// Keep the heading helper referenced for future autopilot work.
void angleDelta;
