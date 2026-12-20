// world.js — the archipelago itself: seven lamp-lit islands on a night sea,
// their villages, runways, approach rings and parcel drop circles, plus the
// deterministic scatter (stars, clouds, wave glints) that dresses the scene.
// Everything is generated from fixed seeds so every flight crosses the same
// recognisable terrain, and every position is in metres: x east, z north,
// y up. Sea level is y = 0.

// Small deterministic PRNG (mulberry32) so island shapes, house lights and
// star fields are identical on every load without shipping any assets.
export function seededRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const WORLD_RADIUS = 5200; // soft edge of the chart: warnings, then a gentle turn home
export const SEA_LEVEL = 0;

// The seven stops of Night Route 7. `ring` is the glowing approach ring the
// pilot threads before the drop; `drop` is the village circle on the ground;
// `runway` (heading in radians, length in metres) allows landing to refuel.
const ISLAND_DEFS = [
  { name: 'Pulau Lentera', cargo: 'home depot', x: 0, z: 0, radius: 620, peak: 95, seed: 1103, runwayHeading: 0.0, home: true },
  { name: 'Kampung Kunang', cargo: 'love letters', x: 1450, z: 1150, radius: 430, peak: 70, seed: 2207, runwayHeading: 0.7 },
  { name: 'Teluk Bintang', cargo: 'medicine', x: -1250, z: 1750, radius: 500, peak: 120, seed: 3311, runwayHeading: -0.5 },
  { name: 'Desa Pelita', cargo: 'exam results', x: 2350, z: -650, radius: 380, peak: 55, seed: 4417, runwayHeading: 1.2 },
  { name: 'Bukit Sinyal', cargo: 'radio valves', x: -2150, z: -950, radius: 560, peak: 165, seed: 5521, runwayHeading: 0.3 },
  { name: 'Muara Rembulan', cargo: 'wedding cake', x: 750, z: 2850, radius: 460, peak: 80, seed: 6637, runwayHeading: -1.1 },
  { name: 'Tanjung Fajar', cargo: 'dawn newspapers', x: -450, z: -2550, radius: 520, peak: 105, seed: 7741, runwayHeading: 0.9 },
];

// Build one island: a wobbly coastline ring, a village of lit houses on the
// sheltered side, palm/ pine silhouettes, a runway strip and the mission
// furniture (approach ring + drop circle) derived from its heading.
function buildIsland(def, index) {
  const rand = seededRandom(def.seed);
  const coast = [];
  const lobes = 3 + Math.floor(rand() * 3);
  const phase = rand() * Math.PI * 2;
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const wobble = 1 + 0.16 * Math.sin(a * lobes + phase) + 0.09 * Math.sin(a * 7 + phase * 2);
    coast.push({ angle: a, r: def.radius * wobble });
  }
  const villageAngle = rand() * Math.PI * 2;
  const houses = [];
  for (let i = 0; i < 46; i++) {
    const a = villageAngle + (rand() - 0.5) * 1.5;
    const r = def.radius * (0.25 + rand() * 0.5);
    houses.push({
      x: def.x + Math.sin(a) * r,
      z: def.z + Math.cos(a) * r,
      warm: 0.65 + rand() * 0.35,
      size: 5 + rand() * 7,
      flicker: rand() * Math.PI * 2,
    });
  }
  const trees = [];
  for (let i = 0; i < 70; i++) {
    const a = rand() * Math.PI * 2;
    const r = def.radius * (0.35 + rand() * 0.58);
    trees.push({ x: def.x + Math.sin(a) * r, z: def.z + Math.cos(a) * r, h: 14 + rand() * 20, lean: (rand() - 0.5) * 0.35 });
  }
  const heading = def.runwayHeading;
  const dirX = Math.sin(heading);
  const dirZ = Math.cos(heading);
  const runway = {
    x: def.x, z: def.z, heading, length: Math.min(560, def.radius * 1.15), width: 34,
    thresholdX: def.x - dirX * Math.min(560, def.radius * 1.15) * 0.5,
    thresholdZ: def.z - dirZ * Math.min(560, def.radius * 1.15) * 0.5,
  };
  // Approach ring floats on the runway centreline, out over the water, so a
  // good line through the ring sets up both the drop and a landing.
  const ringDist = def.radius + 420;
  const ring = {
    x: def.x - dirX * ringDist,
    z: def.z - dirZ * ringDist,
    y: 150 + (index % 3) * 35,
    radius: 62,
    heading,
  };
  const drop = {
    x: def.x + Math.sin(villageAngle) * def.radius * 0.42,
    z: def.z + Math.cos(villageAngle) * def.radius * 0.42,
    radius: 95,
  };
  return { ...def, index, coast, houses, trees, runway, ring, drop, villageAngle };
}

export const ISLANDS = ISLAND_DEFS.map(buildIsland);
export const HOME = ISLANDS[0];

// Delivery order for a full route: every island except home, nearest-first
// from the previous stop so the route reads as a sensible night's work.
export function buildRoute() {
  const remaining = ISLANDS.slice(1);
  const route = [];
  let from = HOME;
  while (remaining.length) {
    remaining.sort((a, b) => dist2(from, a) - dist2(from, b));
    from = remaining.shift();
    route.push(from);
  }
  return route;
}

export function dist2(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

export function distanceTo(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function bearingTo(from, to) {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

// Coastline radius of an island in a given direction (interpolated wobble).
export function coastRadius(island, angle) {
  const n = island.coast.length;
  const t = (((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * n;
  const i = Math.floor(t) % n;
  const j = (i + 1) % n;
  const f = t - Math.floor(t);
  return island.coast[i].r * (1 - f) + island.coast[j].r * f;
}

// Ground height at a point: a smooth volcanic cone per island, flattened
// near the runway so landings are possible, 0 over open sea.
export function terrainHeight(x, z) {
  let height = 0;
  for (const island of ISLANDS) {
    const dx = x - island.x;
    const dz = z - island.z;
    const d = Math.hypot(dx, dz);
    if (d > island.radius * 1.35) continue;
    const coast = coastRadius(island, Math.atan2(dx, dz));
    if (d >= coast) continue;
    const t = 1 - d / coast; // 1 at summit, 0 at shoreline
    let h = island.peak * Math.pow(t, 1.6);
    // Flatten a shelf around the runway strip.
    const along = dx * Math.sin(island.runway.heading) + dz * Math.cos(island.runway.heading);
    const across = dx * Math.cos(island.runway.heading) - dz * Math.sin(island.runway.heading);
    if (Math.abs(along) < island.runway.length * 0.62 && Math.abs(across) < 90) {
      const shelf = 14;
      const blend = Math.max(0, 1 - Math.abs(across) / 90);
      h = h * (1 - blend) + shelf * blend;
    }
    if (h > height) height = h;
  }
  return height;
}

export function islandAt(x, z) {
  let best = null;
  let bestD = Infinity;
  for (const island of ISLANDS) {
    const d = Math.hypot(x - island.x, z - island.z);
    if (d < coastRadius(island, Math.atan2(x - island.x, z - island.z)) && d < bestD) {
      best = island;
      bestD = d;
    }
  }
  return best;
}

// Is the point over a runway strip (with a little margin)? Returns the
// island whose runway it is, or null. Used for landing/refuel logic.
export function runwayAt(x, z) {
  for (const island of ISLANDS) {
    const dx = x - island.runway.x;
    const dz = z - island.runway.z;
    const along = dx * Math.sin(island.runway.heading) + dz * Math.cos(island.runway.heading);
    const across = dx * Math.cos(island.runway.heading) - dz * Math.sin(island.runway.heading);
    if (Math.abs(along) <= island.runway.length / 2 && Math.abs(across) <= island.runway.width / 2 + 6) {
      return island;
    }
  }
  return null;
}

export const RUNWAY_ELEVATION = 14;

// ---- Sky dressing -------------------------------------------------------

export const STARS = (() => {
  const rand = seededRandom(90210);
  const stars = [];
  for (let i = 0; i < 420; i++) {
    stars.push({
      azimuth: rand() * Math.PI * 2,
      elevation: Math.asin(rand() * 0.98),
      size: 0.6 + rand() * 1.7,
      twinkle: rand() * Math.PI * 2,
      warm: rand() < 0.22,
    });
  }
  return stars;
})();

export const MOON = { azimuth: 2.35, elevation: 0.62, radius: 0.045 };

// Slow drifting cloud puffs at cruising height; purely visual, they give
// speed cues when the sea below is dark.
export const CLOUDS = (() => {
  const rand = seededRandom(4242);
  const clouds = [];
  for (let i = 0; i < 90; i++) {
    const a = rand() * Math.PI * 2;
    const r = 500 + rand() * 4600;
    clouds.push({
      x: Math.sin(a) * r,
      z: Math.cos(a) * r,
      y: 330 + rand() * 260,
      puff: 90 + rand() * 190,
      drift: 1.5 + rand() * 3,
      seed: rand() * 100,
    });
  }
  return clouds;
})();

// Moon-glitter points scattered on the sea surface.
export const GLINTS = (() => {
  const rand = seededRandom(777);
  const glints = [];
  for (let i = 0; i < 500; i++) {
    const a = rand() * Math.PI * 2;
    const r = 200 + Math.pow(rand(), 0.7) * 4800;
    glints.push({ x: Math.sin(a) * r, z: Math.cos(a) * r, phase: rand() * Math.PI * 2, len: 14 + rand() * 40 });
  }
  return glints;
})();

// Night wind: a gentle, slowly veering breeze that pushes parcels (and, a
// little, the plane) off line. Returns metres/second in x/z.
export function windAt(timeSeconds) {
  const direction = 0.9 + Math.sin(timeSeconds / 90) * 0.5;
  const strength = 3.2 + Math.sin(timeSeconds / 47) * 1.6;
  return { x: Math.sin(direction) * strength, z: Math.cos(direction) * strength, strength, direction };
}
