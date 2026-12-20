// Lentera Post — boot, input and the main loop.
//
// Screens: menu (with a live attract circuit flying behind it), flying,
// paused, debrief. Keyboard, mouse-drag steering and touch pads all feed the
// same input object. A ?shot= preset (menu|flight|cockpit|drop|landing)
// places the aeroplane mid-scene — handy for screenshots and for showing a
// friend the game without a take-off roll.

'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const input = {
  roll: 0, pitch: 0, rudder: 0,
  throttleUp: false, throttleDown: false, brake: false,
  mouseRoll: 0, mousePitch: 0,
};
const keys = new Set();
let screen = 'menu';          // menu | fly
let selectedRoute = 0;
let attractT = 0;
let padDropHeld = false;
let lastTs = 0;
let elapsed = 0;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(640, Math.round(rect.width * dpr));
  canvas.height = Math.max(360, Math.round(rect.height * dpr));
  VIEW.w = canvas.width; VIEW.h = canvas.height;
  VIEW.focal = VIEW.h * 1.22;
}
window.addEventListener('resize', resize);

// ---- Input ------------------------------------------------------------------
const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
window.addEventListener('keydown', e => {
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  Sound.ensure();
  handlePress(e.code);
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => {
  keys.clear();
  for (const k in touch) touch[k] = false;
});

function handlePress(code) {
  if (screen === 'menu') {
    if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
      selectedRoute = Number(code.slice(-1)) - 1; Sound.click();
    } else if (code === 'ArrowLeft' || code === 'KeyA') {
      selectedRoute = (selectedRoute + 2) % 3; Sound.click();
    } else if (code === 'ArrowRight' || code === 'KeyD') {
      selectedRoute = (selectedRoute + 1) % 3; Sound.click();
    } else if (code === 'Enter' || code === 'Space') {
      startSortie(selectedRoute);
    }
    return;
  }
  // Flying screens.
  if (code === 'KeyV') { const m = Sound.toggleMute(); say(m ? 'Sound off.' : 'Sound on.', 1.6); }
  if (code === 'KeyC') {
    CAM.mode = (CAM.mode + 1) % CAM_NAMES.length;
    say(CAM_NAMES[CAM.mode] + ' camera.', 1.4); Sound.click();
  }
  if (S.mode === 'done') {
    if (code === 'Enter' || code === 'KeyR') startSortie(selectedRoute);
    else if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
      selectedRoute = Number(code.slice(-1)) - 1; startSortie(selectedRoute);
    } else if (code === 'KeyM' || code === 'Escape') toMenu();
    return;
  }
  if (code === 'KeyP' || code === 'Escape') {
    S.mode = S.mode === 'paused' ? 'fly' : 'paused';
    Sound.click();
  } else if (code === 'KeyR') {
    startSortie(selectedRoute);
  } else if (code === 'KeyM') {
    toMenu();
  } else if (code === 'Space' || code === 'KeyF') {
    dropSatchel();
  }
}

function readInput() {
  const left = keys.has('ArrowLeft') || keys.has('KeyA') || touch.left;
  const right = keys.has('ArrowRight') || keys.has('KeyD') || touch.right;
  const up = keys.has('ArrowUp') || touch.up;
  const down = keys.has('ArrowDown') || touch.down;
  input.roll = (right ? 1 : 0) - (left ? 1 : 0);
  input.pitch = (up ? 1 : 0) - (down ? 1 : 0);
  input.rudder = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
  input.throttleUp = keys.has('KeyW') || keys.has('ShiftLeft') || keys.has('ShiftRight') || touch.throttle;
  input.throttleDown = keys.has('KeyS') || keys.has('ControlLeft');
  input.brake = keys.has('KeyB');
  // Gamepad: left stick steers, triggers work the throttle, A drops.
  const pad = navigator.getGamepads && [...navigator.getGamepads()].find(p => p && p.connected);
  if (pad) {
    const dead = v => Math.abs(v) < 0.14 ? 0 : v;
    input.roll = clamp(input.roll + dead(pad.axes[0] || 0), -1, 1);
    input.pitch = clamp(input.pitch - dead(pad.axes[1] || 0), -1, 1);
    if (pad.buttons[7] && pad.buttons[7].pressed) input.throttleUp = true;
    if (pad.buttons[6] && pad.buttons[6].pressed) input.throttleDown = true;
    if (pad.buttons[0] && pad.buttons[0].pressed && !padDropHeld) dropSatchel();
    padDropHeld = !!(pad.buttons[0] && pad.buttons[0].pressed);
  }
  if (!mouse.down) {
    input.mouseRoll = lerp(input.mouseRoll, 0, 0.12);
    input.mousePitch = lerp(input.mousePitch, 0, 0.12);
  }
}

// Mouse: hold and drag — horizontal banks, vertical pitches (pull = climb,
// like a stick). Clicking menu cards selects / launches them.
const mouse = { down: false, x: 0, y: 0 };
canvas.addEventListener('pointerdown', e => {
  Sound.ensure();
  canvas.focus();
  const rect = canvas.getBoundingClientRect();
  const mx = (e.clientX - rect.left) / rect.width * VIEW.w;
  const my = (e.clientY - rect.top) / rect.height * VIEW.h;
  if (screen === 'menu') {
    const cardW = 330 * VIEW.w / 1280, cardH = 168 * VIEW.h / 720, gap = 26 * VIEW.w / 1280;
    const totalW = cardW * 3 + gap * 2;
    for (let i = 0; i < 3; i++) {
      const x = VIEW.w / 2 - totalW / 2 + i * (cardW + gap);
      const y = VIEW.h * 0.40;
      if (mx >= x && mx <= x + cardW && my >= y && my <= y + cardH) {
        if (selectedRoute === i) startSortie(i);
        else { selectedRoute = i; Sound.click(); }
        return;
      }
    }
    return;
  }
  mouse.down = true; mouse.x = e.clientX; mouse.y = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (!mouse.down) return;
  const dx = e.clientX - mouse.x, dy = e.clientY - mouse.y;
  input.mouseRoll = clamp(dx / 130, -1, 1);
  input.mousePitch = clamp(dy / 130, -1, 1); // pull down to climb
});
const endDrag = () => { mouse.down = false; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('dblclick', () => { if (screen === 'fly') dropSatchel(); });

// Touch pads (shown by CSS on coarse pointers).
const touch = { left: false, right: false, up: false, down: false, throttle: false };
document.querySelectorAll('#touch button').forEach(btn => {
  const k = btn.dataset.k;
  const on = e => {
    e.preventDefault(); Sound.ensure();
    if (screen === 'menu') { startSortie(selectedRoute); return; }
    if (k === 'drop') dropSatchel();
    else touch[k] = true;
  };
  const off = e => { e.preventDefault(); if (k !== 'drop') touch[k] = false; };
  btn.addEventListener('pointerdown', on);
  btn.addEventListener('pointerup', off);
  btn.addEventListener('pointerleave', off);
  btn.addEventListener('pointercancel', off);
});

// ---- Screen flow --------------------------------------------------------------
function startSortie(routeIdx) {
  selectedRoute = routeIdx;
  newSortie(routeIdx);
  CAM.mode = 0;
  // Snap the chase camera behind the strip so the first frame is composed.
  CAM.x = S.x; CAM.y = S.y + 14; CAM.z = S.z - 52;
  CAM.heading = 0; CAM.pitch = -0.08; CAM.roll = 0;
  screen = 'fly';
  Sound.ensure(); Sound.click();
  canvas.focus();
}

function toMenu() {
  screen = 'menu';
  setupAttract();
  Sound.click();
}

// The menu backdrop: the mail plane circling home island at dusk, autopilot
// simple enough to trust — constant bank, gentle height keeping.
function setupAttract() {
  newSortie(0);
  S.mode = 'fly';
  S.x = -620; S.z = 240; S.y = 300;
  S.heading = 0.9; S.speed = 54; S.throttle = 0.62;
  S.onGround = false; S.airborneOnce = true;
  S.message = ''; S.messageT = 0; S.radio = ''; S.radioT = 0;
  CAM.mode = 0;
  CAM.x = S.x - Math.sin(S.heading) * 58;
  CAM.z = S.z - Math.cos(S.heading) * 58;
  CAM.y = S.y + 16; CAM.heading = S.heading;
}

function updateAttract(dt) {
  attractT += dt;
  // Steer toward a point circling the home island.
  const a = attractT * 0.055;
  const tx = Math.sin(a) * 780, tz = Math.cos(a) * 780;
  const want = Math.atan2(tx - S.x, tz - S.z);
  const diff = angDiff(S.heading, want);
  input.roll = clamp(diff * 1.6, -0.72, 0.72);
  input.pitch = clamp((305 + Math.sin(attractT * 0.4) * 36 - S.y) / 90, -0.4, 0.4);
  input.mouseRoll = 0; input.mousePitch = 0;
  input.throttleUp = S.speed < 54; input.throttleDown = S.speed > 58;
  input.brake = false; input.rudder = 0;
  const keepFuel = S.fuel, keepHull = S.hull;
  updateFlight(dt, input);
  S.fuel = keepFuel; S.hull = keepHull; S.time = attractT;
  S.messageT = 0; S.radioT = 0;
}

// Screenshot / demo presets: ?shot=flight|cockpit|drop|landing|menu
function applyShotPreset() {
  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  if (!shot) return false;
  const route = clamp(Number(params.get('route') || 1) - 1, 0, 2);
  if (shot === 'menu') { selectedRoute = route; setupAttract(); screen = 'menu'; return true; }
  startSortie(route);
  const target = ISLANDS[S.route.stops[0]];
  const place = (x, y, z, heading, speed) => {
    S.x = x; S.y = y; S.z = z; S.heading = heading;
    S.speed = speed; S.throttle = 0.72; S.onGround = false; S.airborneOnce = true;
    S.vy = 0; S.pitch = 0.02; S.roll = 0.12;
    CAM.x = x - Math.sin(heading) * 58; CAM.z = z - Math.cos(heading) * 58;
    CAM.y = y + 16; CAM.heading = heading; CAM.pitch = -0.08; CAM.roll = 0.06;
  };
  if (shot === 'cockpit') {
    place(target.dropX - 900, target.dropY + 240, target.dropZ - 900,
      Math.atan2(900, 900), 58);
    CAM.mode = 1;
  } else if (shot === 'drop') {
    place(target.dropX - 260, target.dropY + 190, target.dropZ - 430,
      Math.atan2(260, 430), 52);
    S.cargo.push({
      x: target.dropX - 150, y: target.dropY + 128, z: target.dropZ - 210,
      vx: 6, vz: 9, vy: -7, age: 2.2, landed: false, scored: false, chute: 1, target,
    });
    S.satchels--;
  } else if (shot === 'landing') {
    S.stopIdx = S.route.stops.length; S.delivered = S.route.stops.length;
    S.satchels = 1; S.score = 1750;
    place(6, WORLD.runway.y + 68, -880, 0.01, 44);
    S.throttle = 0.28; S.pitch = -0.06;
  } else { // flight
    place(-780, 330, 620, 0.85, 60);
    S.roll = 0.34;
  }
  S.messageT = 0; S.radioT = 0;
  return true;
}

// ---- Loop ---------------------------------------------------------------------
function frame(ts) {
  requestAnimationFrame(frame);
  if (!lastTs) lastTs = ts;
  let dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  if (dt <= 0) dt = 0.016;
  elapsed += dt;

  if (screen === 'menu') {
    updateAttract(dt);
    updateCamera(dt, elapsed);
    render(ctx, elapsed, input);
    drawMenu(ctx, elapsed, selectedRoute);
    Sound.update(S, false);
    return;
  }

  readInput();
  if (S.mode === 'fly') updateFlight(dt, input);
  else updateParticles(dt);
  updateCamera(dt, elapsed);
  render(ctx, elapsed, input);
  if (S.mode !== 'done') drawHUD(ctx, elapsed);
  if (S.mode === 'paused') drawPaused(ctx);
  if (S.mode === 'done') drawDebrief(ctx, elapsed);
  Sound.update(S, S.mode === 'fly');
}

// Boot: attract scene behind the menu, unless a shot preset says otherwise.
resize();
setupAttract();
applyShotPreset();
canvas.tabIndex = 0;
requestAnimationFrame(frame);

// Exposed for automated smoke tests and curious pilots in the console.
window.LenteraPost = { get state() { return S; }, startSortie, dropSatchel, ROUTES, ISLANDS };
