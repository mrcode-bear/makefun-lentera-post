// Lentera Post — flight model, cargo, objectives and scoring.
//
// A forgiving arcade model with honest edges: throttle spools, lift arrives
// with airspeed, banking turns you, pitching trades speed for height, and
// below stall speed the nose drops whether you like it or not. Wind is a real
// vector that pushes both the aeroplane and the falling satchels, which is
// the whole game on the later routes.

'use strict';

const STALL_SPEED = 25;      // m/s, below this the wing gives up
const ROTATE_SPEED = 30;     // m/s, nose can lift off the strip
const MAX_SPEED = 92;

let S = null; // the one live sortie state, built by newSortie()

function newSortie(routeIdx) {
  const route = ROUTES[routeIdx];
  const rw = WORLD.runway;
  S = {
    mode: 'fly',            // fly | paused | done
    route, routeIdx,
    time: 0, score: 0,
    // Aeroplane
    x: rw.x, y: rw.y + 2.2, z: rw.z - rw.halfLen + 55,
    heading: 0, pitch: 0, roll: 0,
    speed: 0, vy: 0, throttle: 0,
    onGround: true, airborneOnce: false,
    fuel: 100, hull: 100,
    stall: false, buffet: 0,
    // Mission
    stopIdx: 0, delivered: 0,
    satchels: route.stops.length + 3,
    cargo: [],              // falling / landed satchels
    particles: [],
    message: '', messageT: 0, radio: '', radioT: 0,
    warnT: 0, scrapeT: 0,
    landing: null,          // filled when the sortie ends on the ground
    finished: false, finishReason: '',
    dropCooldown: 0,
    bestCombo: 0, combo: 0,
    shake: 0,
  };
  say(`Route ${route.id} — ${route.stops.length} satchels, then home.`, 4.5);
  radio(`${ISLANDS[route.stops[0]].name}, mail plane inbound. Watch for our lamp.`);
  return S;
}

function say(text, secs = 3) { S.message = text; S.messageT = secs; }
function radio(text) { S.radio = text; S.radioT = 5.5; Sound.radio(); }

function currentTarget() {
  if (S.stopIdx >= S.route.stops.length) return null; // heading home
  return ISLANDS[S.route.stops[S.stopIdx]];
}
function objectivePoint() {
  const t = currentTarget();
  if (t) return { x: t.dropX, y: t.dropY, z: t.dropZ, name: t.name, home: false };
  return { x: WORLD.runway.x, y: WORLD.runway.y, z: WORLD.runway.z, name: WORLD.homeName, home: true };
}

// Wind right now: route base vector plus slow gusts and, on the storm route,
// sharper squall pulses. Returns m/s in world x/z.
function windAt(t) {
  const w = S.route.wind, g = S.route.gust;
  const squall = S.route.id === 3 ? Math.max(0, Math.sin(t * 0.21)) ** 3 * 5 : 0;
  return {
    x: w.x + Math.sin(t * 0.37) * g + Math.sin(t * 1.31) * g * 0.35 + squall * 0.8,
    z: w.z + Math.cos(t * 0.29) * g + Math.cos(t * 1.07) * g * 0.35 - squall * 0.6,
  };
}

function spawnParticles(x, y, z, n, opts = {}) {
  const { color = '#ffd98a', speed = 9, up = 7, life = 1.1, size = 2.6, grav = -6 } = opts;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, r = Math.random() * speed;
    S.particles.push({
      x, y, z,
      vx: Math.cos(a) * r, vz: Math.sin(a) * r, vy: Math.random() * up,
      life: life * (0.5 + Math.random() * 0.8), maxLife: life,
      color, size: size * (0.6 + Math.random() * 0.9), grav,
    });
  }
  if (S.particles.length > 900) S.particles.splice(0, S.particles.length - 900);
}

// ---- Cargo -----------------------------------------------------------------
function dropSatchel() {
  if (!S || S.mode !== 'fly' || S.onGround || S.dropCooldown > 0) return;
  if (S.satchels <= 0) { say('No satchels left in the rack!', 2.5); Sound.warning(); return; }
  if (!currentTarget()) { say('All delivered — bring her home.', 2.5); return; }
  S.satchels--; S.dropCooldown = 0.8;
  const fwd = { x: Math.sin(S.heading), z: Math.cos(S.heading) };
  S.cargo.push({
    x: S.x, y: S.y - 2, z: S.z,
    vx: fwd.x * S.speed * Math.cos(S.pitch), vz: fwd.z * S.speed * Math.cos(S.pitch),
    vy: S.vy - 1, age: 0, landed: false, scored: false, chute: 0,
    target: currentTarget(),
  });
  Sound.release();
  say(`Satchel away — ${S.satchels} left in the rack.`, 1.8);
}

// Where a satchel released right now would land, simulated with the same
// drag/chute/wind model as real cargo. The renderer draws it as a small
// cross so the drop is a skill shot, not a guess.
function predictedDropPoint() {
  if (!S || S.onGround || !currentTarget()) return null;
  const wind = windAt(S.time);
  let x = S.x, y = S.y - 2, z = S.z;
  let vx = Math.sin(S.heading) * S.speed * Math.cos(S.pitch);
  let vz = Math.cos(S.heading) * S.speed * Math.cos(S.pitch);
  let vy = S.vy - 1, age = 0;
  const dt = 0.12;
  for (let i = 0; i < 220; i++) {
    age += dt;
    const chute = clamp((age - 0.55) / 0.7, 0, 1);
    const drag = 0.12 + chute * 1.5;
    vx += (wind.x - vx) * drag * dt;
    vz += (wind.z - vz) * drag * dt;
    const terminal = lerp(-46, -12, chute);
    vy = Math.max(terminal, vy - 22 * dt + (chute > 0 ? 14 * chute * dt : 0));
    x += vx * dt; y += vy * dt; z += vz * dt;
    const ground = Math.max(0, heightAt(x, z));
    if (y <= ground + 1) return { x, y: ground + 1, z };
  }
  return { x, y, z };
}

function updateCargo(dt) {
  const wind = windAt(S.time);
  for (const c of S.cargo) {
    if (c.landed) continue;
    c.age += dt;
    c.chute = clamp((c.age - 0.55) / 0.7, 0, 1); // canopy blossoms after a beat
    const drag = 0.12 + c.chute * 1.5;
    c.vx += (wind.x - c.vx) * drag * dt;
    c.vz += (wind.z - c.vz) * drag * dt;
    const terminal = lerp(-46, -12, c.chute);
    c.vy = Math.max(terminal, c.vy - 22 * dt + (c.chute > 0 ? 14 * c.chute * dt : 0));
    c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
    const ground = Math.max(0, heightAt(c.x, c.z));
    if (c.y <= ground + 1) {
      c.y = ground + 1; c.landed = true;
      scoreCargo(c);
    }
  }
}

function scoreCargo(c) {
  const t = c.target;
  const d = Math.hypot(c.x - t.dropX, c.z - t.dropZ);
  c.distance = d;
  let pts = 0, verdict = '';
  if (d <= 42)       { pts = 600; verdict = 'BULLSEYE'; }
  else if (d <= 95)  { pts = 430; verdict = 'On the lamp green'; }
  else if (d <= 170) { pts = 280; verdict = 'Village square delivery'; }
  else if (d <= 270) { pts = 140; verdict = 'Collected from the shore'; }
  if (pts > 0) {
    S.combo++; S.bestCombo = Math.max(S.bestCombo, S.combo);
    const comboBonus = (S.combo - 1) * 60;
    S.score += pts + comboBonus;
    S.delivered++; S.stopIdx++;
    spawnParticles(c.x, c.y + 3, c.z, d <= 42 ? 90 : 46,
      { color: t.lamp, speed: 12, up: 13, life: 1.6, size: 3 });
    if (d <= 42) Sound.bullseye(); else Sound.delivered();
    say(`${verdict} at ${t.name} — ${Math.round(d)} m. +${pts + comboBonus}`, 4);
    const next = currentTarget();
    if (next) radio(`${next.name} here — lamp lit, kettle on. Come when ready.`);
    else radio('All mail delivered. Runway lights are up — bring her home, pilot.');
  } else {
    S.combo = 0;
    Sound.missed();
    spawnParticles(c.x, c.y + 2, c.z, 22, { color: '#9fc4e8', speed: 6, up: 8, life: 1 });
    say(`Satchel lost ${Math.round(d)} m from ${t.name}. ${S.satchels} left — go around again.`, 4);
    if (S.satchels <= 0) radio('Rack is empty, pilot. Bring what you have home.');
  }
  c.scored = true;
}

// ---- Flight ----------------------------------------------------------------
function updateFlight(dt, input) {
  if (S.mode !== 'fly') return;
  S.time += dt;
  S.messageT = Math.max(0, S.messageT - dt);
  S.radioT = Math.max(0, S.radioT - dt);
  S.dropCooldown = Math.max(0, S.dropCooldown - dt);
  S.shake = Math.max(0, S.shake - dt * 2.2);

  // Throttle: W/S or Shift/Ctrl, spooling rather than snapping.
  if (input.throttleUp) S.throttle = clamp(S.throttle + dt * 0.55, 0, 1);
  if (input.throttleDown) S.throttle = clamp(S.throttle - dt * 0.7, 0, 1);
  if (S.fuel <= 0) S.throttle = Math.max(0, S.throttle - dt * 0.4);

  const groundHere = Math.max(0, heightAt(S.x, S.z));
  const agl = S.y - groundHere;

  // Controls. Mouse drag adds to the same axes as the keys.
  const rollIn = clamp(input.roll + input.mouseRoll, -1, 1);
  const pitchIn = clamp(input.pitch + input.mousePitch, -1, 1);
  const authority = S.onGround ? clamp(S.speed / ROTATE_SPEED, 0, 1) : clamp(S.speed / 34, 0.25, 1);

  if (S.onGround) {
    // Ground roll: steer with rudder/bank keys, nose lifts when fast enough.
    S.heading += rollIn * dt * clamp(S.speed / 26, 0, 1) * 0.55;
    S.roll = lerp(S.roll, rollIn * 0.06, dt * 6);
    S.pitch = lerp(S.pitch, pitchIn > 0.15 && S.speed > ROTATE_SPEED ? 0.16 : 0, dt * 3);
    const accel = S.throttle * 13.5 - S.speed * 0.055 - (input.brake ? 9 : 0);
    S.speed = clamp(S.speed + accel * dt, 0, MAX_SPEED);
    if (S.speed > ROTATE_SPEED + 4 && pitchIn > 0.12) {
      S.onGround = false; S.airborneOnce = true; S.vy = 3.2;
      say('Airborne. Mind the lamps, mind the wind.', 3);
    }
  } else {
    S.roll = lerp(S.roll, rollIn * 0.92, dt * 3.4);
    const targetPitch = pitchIn * 0.42;
    S.pitch = lerp(S.pitch, targetPitch, dt * (pitchIn !== 0 ? 2.6 : 0.55));
    S.heading += Math.sin(S.roll) * dt * clamp(S.speed / 46, 0.35, 1.5) * 0.62;
    S.heading += input.rudder * dt * 0.35 * authority;

    // Energy: thrust, drag, and gravity along the flight path.
    const thrust = S.throttle * 15.5;
    const drag = 0.0038 * S.speed * S.speed + Math.abs(S.roll) * 2.2;
    S.speed = clamp(S.speed + (thrust - drag - Math.sin(S.pitch) * 17.5) * dt, 6, MAX_SPEED);

    S.stall = S.speed < STALL_SPEED;
    let climb = Math.sin(S.pitch) * S.speed;
    if (S.stall) {
      climb -= (STALL_SPEED - S.speed) * 0.85;
      S.pitch = lerp(S.pitch, -0.22, dt * 1.6); // nose drops on its own
      S.buffet = clamp(S.buffet + dt * 3, 0, 1);
      if (S.time - S.warnT > 1.4) { S.warnT = S.time; Sound.warning(); }
    } else {
      S.buffet = clamp(S.buffet - dt * 2.5, 0, 1);
      // Gentle lift bonus in ground effect makes flares feel right.
      if (agl < 14 && S.vy < 0) climb += (14 - agl) * 0.14;
    }
    S.vy = lerp(S.vy, climb, dt * 2.4);
  }

  // Move, with the wind as a true addition to ground track.
  const wind = windAt(S.time);
  const fwdX = Math.sin(S.heading), fwdZ = Math.cos(S.heading);
  const airX = fwdX * S.speed * Math.cos(S.pitch);
  const airZ = fwdZ * S.speed * Math.cos(S.pitch);
  if (S.onGround) {
    S.x += fwdX * S.speed * dt;
    S.z += fwdZ * S.speed * dt;
    S.y = Math.max(0, heightAt(S.x, S.z)) + 2.2;
    S.vy = 0;
    if (S.speed > 8 && Math.random() < dt * 22) {
      spawnParticles(S.x - fwdX * 6, S.y - 1.6, S.z - fwdZ * 6, 2,
        { color: '#cbb98f', speed: 2, up: 1.6, life: 0.7, size: 2.2, grav: -1 });
    }
  } else {
    S.x += (airX + wind.x) * dt;
    S.z += (airZ + wind.z) * dt;
    S.y += S.vy * dt;
    // Wingtip vapour when pulling hard in damp night air.
    if (Math.abs(S.roll) > 0.55 && S.speed > 48 && Math.random() < dt * 30) {
      const rx = Math.cos(S.heading), rz = -Math.sin(S.heading);
      spawnParticles(S.x + rx * 11, S.y, S.z + rz * 11, 1,
        { color: '#dfeaff', speed: 0.6, up: 0.2, life: 0.9, size: 2.4, grav: 0 });
      spawnParticles(S.x - rx * 11, S.y, S.z - rz * 11, 1,
        { color: '#dfeaff', speed: 0.6, up: 0.2, life: 0.9, size: 2.4, grav: 0 });
    }
  }

  // Soft world edge: a polite headwind turns you back rather than a wall.
  const edge = Math.hypot(S.x, S.z);
  if (edge > WORLD.bound) {
    const push = (edge - WORLD.bound) / 500;
    S.x -= (S.x / edge) * push * 26 * dt;
    S.z -= (S.z / edge) * push * 26 * dt;
    if (S.messageT <= 0) say('Open sea that way — the archipelago is behind you.', 2.5);
  }
  if (S.y > WORLD.ceiling) { S.y = WORLD.ceiling; S.vy = Math.min(S.vy, 0); }

  // Fuel burn: cruise sips, full throttle drinks.
  if (!S.onGround || S.throttle > 0.05) {
    S.fuel = Math.max(0, S.fuel - dt * (0.10 + S.throttle * 0.30));
    if (S.fuel < 18 && S.fuel > 0 && S.time - S.warnT > 6) {
      S.warnT = S.time; say(`Fuel low — ${Math.round(S.fuel)}% in the tanks.`, 3); Sound.warning();
    }
    if (S.fuel <= 0 && S.messageT <= 0) say('Tanks dry. Glide her home, pilot.', 3.5);
  }

  updateCargo(dt);
  updateParticles(dt);
  checkGroundContact(groundHere);
}

function updateParticles(dt) {
  for (let i = S.particles.length - 1; i >= 0; i--) {
    const p = S.particles[i];
    p.life -= dt;
    if (p.life <= 0) { S.particles.splice(i, 1); continue; }
    p.vy += p.grav * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
  }
}

function checkGroundContact() {
  if (S.onGround || S.finished) return;
  const ground = Math.max(0, heightAt(S.x, S.z));
  if (S.y > ground + 2.2) return;
  S.y = ground + 2.2;
  const sink = -S.vy;
  const onStrip = isOnRunway(S.x, S.z, 6);
  const inWater = heightAt(S.x, S.z) < 1.5;
  const aligned = Math.abs(Math.sin(S.heading)) < 0.38; // roughly along the strip
  const gentle = sink < 4.2 && Math.abs(S.roll) < 0.34;
  const survivable = sink < 8.5 && Math.abs(S.roll) < 0.62;

  if (inWater) {
    if (S.speed < 34 && gentle) finishSortie('ditched', 'A textbook ditching beside the boats. The mail is damp but safe.');
    else finishSortie('crashed', 'The sea took the aeroplane. The lamps will keep burning without you tonight.');
    Sound.splash(); S.shake = 1;
    spawnParticles(S.x, S.y + 2, S.z, 110, { color: '#bfe6ff', speed: 13, up: 16, life: 1.4, size: 3 });
    return;
  }
  if (!survivable) {
    finishSortie('crashed', sink >= 8.5
      ? 'Came down far too hard. The archipelago keeps its secrets.'
      : 'A wingtip dug in and she cartwheeled. Walk away from that one, pilot.');
    Sound.thud(true); S.shake = 1.4;
    spawnParticles(S.x, S.y + 2, S.z, 90, { color: '#ffb08a', speed: 12, up: 11, life: 1.5, size: 3.2 });
    return;
  }
  if (!gentle) {
    S.hull = Math.max(0, S.hull - (sink * 4 + Math.abs(S.roll) * 22));
    S.shake = Math.max(S.shake, 0.7);
    Sound.thud(false); Sound.scrape();
    spawnParticles(S.x, S.y, S.z, 40, { color: '#d8c9a3', speed: 8, up: 6, life: 1, size: 2.6 });
    if (S.hull <= 0) { finishSortie('crashed', 'The airframe gave up on that arrival.'); return; }
    say('Heavy arrival — she bounced. Hull ' + Math.round(S.hull) + '%.', 3);
    S.vy = 2.4; S.speed *= 0.82; // bounce back into the air for another try
    return;
  }
  // A proper touchdown.
  Sound.thud(false);
  spawnParticles(S.x, S.y - 1, S.z, 26, { color: '#e8ddc0', speed: 5, up: 3, life: 0.9, size: 2.4 });
  if (onStrip && aligned && S.airborneOnce) {
    const done = S.stopIdx >= S.route.stops.length;
    const grade = sink < 1.6 ? 'greased it on' : sink < 2.8 ? 'a smooth arrival' : 'a firm but fair landing';
    finishSortie(done ? 'complete' : 'landed-early',
      done ? `Home, and you ${grade}. Every lamp in the archipelago is lit tonight.`
           : `Back on the strip — you ${grade}, but mail is still in the rack.`);
  } else if (onStrip && !aligned) {
    S.hull = Math.max(0, S.hull - 12);
    say('Across the strip, not along it — that cost some paint. Go around.', 3.5);
    S.vy = 2.0; S.speed *= 0.85;
  } else {
    // Rough-field landing: survivable, slow, and you can take off again.
    S.onGround = true; S.vy = 0; S.pitch = 0; S.roll = 0;
    S.hull = Math.max(0, S.hull - 6);
    say('Rough-field landing. Throttle up to climb out again — or taxi home in your head.', 4);
    Sound.scrape();
  }
}

function finishSortie(kind, text) {
  if (S.finished) return;
  S.finished = true; S.mode = 'done'; S.finishReason = kind;
  const route = S.route;
  const timeBonus = kind === 'complete' ? Math.max(0, Math.round((route.par - S.time) * 2)) : 0;
  const hullBonus = Math.round(S.hull * 2.2);
  const fuelBonus = Math.round(S.fuel * 1.4);
  const allBonus = S.delivered === route.stops.length ? 500 : 0;
  if (kind === 'complete') S.score += timeBonus + hullBonus + fuelBonus + allBonus;
  else if (kind === 'landed-early') S.score += Math.round(hullBonus * 0.5);
  S.landing = { kind, text, timeBonus, hullBonus, fuelBonus, allBonus };
  if (kind === 'complete') Sound.fanfare();
  // Persist the best score per route.
  try {
    const key = 'lentera-post-best-' + route.id;
    const prev = Number(localStorage.getItem(key) || 0);
    S.isBest = S.score > prev;
    if (S.isBest) localStorage.setItem(key, String(S.score));
    S.best = Math.max(prev, S.score);
  } catch (e) { S.best = S.score; S.isBest = true; }
}

function bestScore(routeId) {
  try { return Number(localStorage.getItem('lentera-post-best-' + routeId) || 0); }
  catch (e) { return 0; }
}
