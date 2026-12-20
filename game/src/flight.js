// flight.js — how Si Kunang flies. A forgiving arcade flight model with
// enough real behaviour to reward discipline: throttle and pitch trade
// speed for height, banking turns the nose, flaps lower the stall, gear
// drags, fuel burns with throttle, and the ground is unforgiving about
// sink rate. Parcels fall with the plane's velocity and drift on the wind.
import { terrainHeight, runwayAt, RUNWAY_ELEVATION, windAt, WORLD_RADIUS } from './world.js';

export const PLANE = {
  maxSpeed: 92,        // m/s at full throttle, level
  cruiseSpeed: 58,
  stallSpeed: 26,      // clean
  stallSpeedFlaps: 19,
  rotateSpeed: 30,
  maxPitch: 0.62,      // radians
  maxRoll: 1.05,
  turnRate: 0.85,      // rad/s at full bank, scaled by speed
  climbRate: 16,       // m/s at best climb
  fuelCapacity: 100,   // litres, shown as percent
  fuelBurnCruise: 0.42, // per second at cruise throttle; full throttle roughly triples it
  hullMax: 100,
  parcelBay: 3,
};

export function createPlane() {
  return {
    x: 0, z: -1500, y: 260,          // airborne south of home, heading north
    heading: 0,                       // radians, 0 = north, clockwise
    pitch: 0, roll: 0,
    speed: 56,                        // m/s along the flight path
    verticalSpeed: 0,
    throttle: 0.62,
    fuel: PLANE.fuelCapacity,
    hull: PLANE.hullMax,
    parcels: PLANE.parcelBay,
    gearDown: false,
    flaps: false,
    lampOn: true,
    engineOn: true,
    onGround: false,
    stalled: false,
    propAngle: 0,
    dropCooldown: 0,
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const approach = (v, target, rate, dt) => v + clamp(target - v, -rate * dt, rate * dt);

// One physics step. `input` carries pitch/roll axes in [-1, 1] and throttle
// delta; `events` collects one-shot happenings (touchdown, crash, splash…)
// for the caller to score and sonify. Returns nothing; mutates the plane.
export function stepFlight(plane, input, dt, timeSeconds, events) {
  const wind = windAt(timeSeconds);
  plane.propAngle += dt * (plane.engineOn ? 14 + plane.throttle * 46 : 2);
  plane.dropCooldown = Math.max(0, plane.dropCooldown - dt);

  if (plane.onGround) return stepGroundRoll(plane, input, dt, events);

  // Throttle lever moves at a human pace; an empty tank kills the engine.
  plane.throttle = clamp(plane.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  if (plane.fuel <= 0) {
    if (plane.engineOn) { plane.engineOn = false; events.push({ type: 'engine-out' }); }
    plane.throttle = 0;
  }
  const burn = PLANE.fuelBurnCruise * (0.25 + plane.throttle * plane.throttle * 1.7);
  plane.fuel = Math.max(0, plane.fuel - burn * dt);

  // Attitude: pitch and roll chase the stick, with stability pulling the
  // wings level when the stick is centred.
  const pitchTarget = clamp(input.pitch, -1, 1) * PLANE.maxPitch;
  plane.pitch = approach(plane.pitch, pitchTarget, 1.15, dt);
  const rollTarget = clamp(input.roll, -1, 1) * PLANE.maxRoll;
  plane.roll = approach(plane.roll, rollTarget, input.roll === 0 ? 1.5 : 2.1, dt);

  // Energy: engine thrust versus drag, gravity along the flight path, and
  // extra drag from gear, flaps and a hard bank.
  const thrust = plane.engineOn ? plane.throttle * 26 : 0;
  const drag = 0.0042 * plane.speed * plane.speed
    + (plane.gearDown ? 2.6 : 0)
    + (plane.flaps ? 1.8 : 0)
    + Math.abs(plane.roll) * 1.1;
  const gravityAlongPath = -9.81 * Math.sin(plane.pitch) * 0.92;
  plane.speed = clamp(plane.speed + (thrust - drag + gravityAlongPath) * dt, 8, 118);

  // Stall: below the wing's speed the nose drops and lift fades.
  const stallSpeed = plane.flaps ? PLANE.stallSpeedFlaps : PLANE.stallSpeed;
  const wasStalled = plane.stalled;
  plane.stalled = plane.speed < stallSpeed;
  if (plane.stalled && !wasStalled) events.push({ type: 'stall' });
  const liftFactor = clamp(plane.speed / (stallSpeed * 1.45), 0.25, 1);

  // Heading follows bank, more eagerly at speed; wind nudges the track.
  const turn = Math.sin(plane.roll) * PLANE.turnRate * clamp(plane.speed / 55, 0.45, 1.25);
  plane.heading = wrapAngle(plane.heading + turn * dt);

  const forwardX = Math.sin(plane.heading);
  const forwardZ = Math.cos(plane.heading);
  const horizontal = plane.speed * Math.cos(plane.pitch);
  plane.x += (forwardX * horizontal + wind.x * 0.35) * dt;
  plane.z += (forwardZ * horizontal + wind.z * 0.35) * dt;

  // Vertical: pitch climbs, stall sinks, ground effect cushions the flare.
  let vy = plane.speed * Math.sin(plane.pitch) * liftFactor;
  if (plane.stalled) vy -= (stallSpeed - plane.speed) * 0.55 + 4;
  const ground = terrainHeight(plane.x, plane.z);
  const heightAboveGround = plane.y - Math.max(ground, 0);
  if (heightAboveGround < 26 && vy < 0) vy *= 0.55 + 0.45 * (heightAboveGround / 26);
  plane.verticalSpeed = vy;
  plane.y += vy * dt;

  // Soft world edge: a warning, and a gentle push back toward the islands.
  const range = Math.hypot(plane.x, plane.z);
  if (range > WORLD_RADIUS) {
    events.push({ type: 'edge' });
    const home = Math.atan2(-plane.x, -plane.z);
    plane.heading = wrapAngle(plane.heading + angleDelta(plane.heading, home) * dt * 0.35);
  }

  checkGroundContact(plane, ground, events);
}

function stepGroundRoll(plane, input, dt, events) {
  plane.throttle = clamp(plane.throttle + input.throttleDelta * dt * 0.7, 0, 1);
  if (plane.fuel <= 0) plane.throttle = 0;
  plane.fuel = Math.max(0, plane.fuel - PLANE.fuelBurnCruise * plane.throttle * dt);
  const accel = plane.throttle * 17 - 0.006 * plane.speed * plane.speed - (plane.speed > 0 ? 1.6 : 0);
  plane.speed = clamp(plane.speed + accel * dt, 0, 80);
  // Rudder steering on the ground, and the nosewheel follows the runway.
  plane.heading = wrapAngle(plane.heading + clamp(input.roll, -1, 1) * dt * clamp(plane.speed / 22, 0, 0.55));
  plane.x += Math.sin(plane.heading) * plane.speed * dt;
  plane.z += Math.cos(plane.heading) * plane.speed * dt;
  plane.roll = approach(plane.roll, 0, 2.5, dt);
  plane.pitch = approach(plane.pitch, 0, 2.5, dt);
  plane.verticalSpeed = 0;
  const island = runwayAt(plane.x, plane.z);
  plane.y = island ? RUNWAY_ELEVATION + 2.2 : Math.max(terrainHeight(plane.x, plane.z), 0) + 2.2;

  // Rotate: pull back past flying speed and she lifts off.
  if (input.pitch > 0.45 && plane.speed >= PLANE.rotateSpeed) {
    plane.onGround = false;
    plane.pitch = 0.16;
    plane.y += 1.5;
    events.push({ type: 'liftoff' });
  } else if (!island && plane.speed > 12) {
    // Rolled off the strip into rough ground: bumps and damage.
    plane.hull = Math.max(0, plane.hull - dt * 9);
    plane.speed = Math.max(0, plane.speed - dt * 14);
    if (plane.hull <= 0) events.push({ type: 'crash', reason: 'rough ground' });
  }
  if (plane.speed < 0.6 && plane.throttle < 0.05 && island) {
    events.push({ type: 'parked', island });
  }
}

function checkGroundContact(plane, ground, events) {
  const runwayIsland = runwayAt(plane.x, plane.z);
  const surface = runwayIsland ? RUNWAY_ELEVATION : Math.max(ground, 0);
  if (plane.y > surface + 2.2) return;
  const sink = -plane.verticalSpeed;
  const overWater = !runwayIsland && ground <= 0.5;
  if (overWater) {
    plane.hull = 0;
    events.push({ type: 'crash', reason: 'ditched in the sea' });
    plane.y = 1;
    plane.speed = 0;
    return;
  }
  if (!runwayIsland) {
    // Hillside arrival: survivable only slow, shallow and lucky.
    if (sink > 7 || plane.speed > 52 || Math.abs(plane.roll) > 0.5) {
      plane.hull = 0;
      events.push({ type: 'crash', reason: 'flew into the hillside' });
    } else {
      plane.hull = Math.max(0, plane.hull - 34);
      plane.onGround = true;
      plane.y = surface + 2.2;
      plane.speed = Math.min(plane.speed, 18);
      events.push({ type: 'rough-landing', damage: 34 });
    }
    return;
  }
  // Runway touchdown: judge the sink, the bank, the gear and the alignment.
  const alignment = Math.abs(Math.cos(angleDelta(plane.heading, runwayIsland.runway.heading)));
  let damage = 0;
  if (sink > 4.5) damage += (sink - 4.5) * 7;
  if (Math.abs(plane.roll) > 0.28) damage += (Math.abs(plane.roll) - 0.28) * 55;
  if (!plane.gearDown) damage += 26;
  if (alignment < 0.86) damage += 18;
  if (plane.speed > 74) damage += (plane.speed - 74) * 0.8;
  plane.y = RUNWAY_ELEVATION + 2.2;
  plane.onGround = true;
  plane.verticalSpeed = 0;
  plane.hull = Math.max(0, plane.hull - damage);
  if (plane.hull <= 0 || sink > 13) {
    plane.hull = 0;
    events.push({ type: 'crash', reason: sink > 13 ? 'slammed onto the runway' : 'broke up on landing' });
  } else {
    events.push({ type: 'touchdown', island: runwayIsland, damage: Math.round(damage), sink });
  }
}

// Release a parcel: it keeps the plane's velocity, falls under gravity,
// opens a little paper parachute after a second, and drifts on the wind.
export function dropParcel(plane, timeSeconds) {
  if (plane.parcels <= 0 || plane.dropCooldown > 0 || plane.onGround) return null;
  plane.parcels -= 1;
  plane.dropCooldown = 0.8;
  const wind = windAt(timeSeconds);
  return {
    x: plane.x, z: plane.z, y: plane.y - 3,
    vx: Math.sin(plane.heading) * plane.speed * Math.cos(plane.pitch),
    vz: Math.cos(plane.heading) * plane.speed * Math.cos(plane.pitch),
    vy: plane.verticalSpeed - 1,
    windX: wind.x, windZ: wind.z,
    age: 0, landed: false, splash: false, spin: Math.random() * Math.PI * 2,
  };
}

export function stepParcel(parcel, dt) {
  if (parcel.landed) return;
  parcel.age += dt;
  const chute = parcel.age > 0.9;
  const dragK = chute ? 1.9 : 0.12;
  parcel.vx += (parcel.windX - parcel.vx) * dragK * dt * 0.55;
  parcel.vz += (parcel.windZ - parcel.vz) * dragK * dt * 0.55;
  const terminal = chute ? -11 : -46;
  parcel.vy = Math.max(terminal, parcel.vy - 9.81 * dt * (chute ? 0.55 : 1));
  parcel.x += parcel.vx * dt;
  parcel.z += parcel.vz * dt;
  parcel.y += parcel.vy * dt;
  parcel.spin += dt * (chute ? 0.8 : 3.2);
  const ground = Math.max(terrainHeight(parcel.x, parcel.z), 0);
  if (parcel.y <= ground + 0.6) {
    parcel.y = ground + 0.6;
    parcel.landed = true;
    parcel.splash = ground <= 0.5;
  }
}

// Where a parcel dropped *now* would roughly land — the aiming reticle the
// HUD projects on the ground, simulated with the same fall model.
export function predictDropPoint(plane, timeSeconds) {
  const ghost = {
    x: plane.x, z: plane.z, y: plane.y - 3,
    vx: Math.sin(plane.heading) * plane.speed * Math.cos(plane.pitch),
    vz: Math.cos(plane.heading) * plane.speed * Math.cos(plane.pitch),
    vy: plane.verticalSpeed - 1,
    windX: windAt(timeSeconds).x, windZ: windAt(timeSeconds).z,
    age: 0, landed: false, splash: false, spin: 0,
  };
  for (let i = 0; i < 1800 && !ghost.landed; i++) stepParcel(ghost, 1 / 30);
  return ghost;
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function angleDelta(from, to) {
  return wrapAngle(to - from);
}

export function headingDegrees(plane) {
  return ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
}

export function compassPoint(degrees) {
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return points[Math.round(degrees / 45) % 8];
}
