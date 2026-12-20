// Lentera Post — the archipelago.
//
// One home strip, seven lamp-lit islands, open sea between them. Terrain is a
// sum of soft island domes, flattened where the runway sits, so heightAt() is
// the single source of truth for rendering, collisions, cargo landings and
// the altimeter. Everything decorative (houses, palms, boats, clouds, stars)
// is placed once from a seeded generator: the same archipelago every night,
// no assets, no network.

'use strict';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const lerp = (a, b, t) => a + (b - a) * t;
const dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
// Shortest signed angle from a to b, in (-PI, PI].
const angDiff = (a, b) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// Deterministic RNG (mulberry32) so the islands never reshuffle between visits.
function mulberry(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORLD = {
  bound: 4700,          // playable square half-extent, metres
  ceiling: 950,         // soft service ceiling
  runway: { x: 0, z: 0, halfLen: 360, halfWid: 26, y: 46, heading: 0 },
  homeName: 'Pangkalan Lentera',
};

// name, centre, dome radius, peak height, lamp colour. The drop point sits a
// little way from the lighthouse so a good approach lines up over the village.
const ISLANDS = [
  { name: 'Pangkalan Lentera', x: 0,     z: 0,     r: 980, h: 62,  lamp: '#ffc46b', home: true },
  { name: 'Pulau Sinar',       x: -1850, z: 1500,  r: 640, h: 96,  lamp: '#ffd98a' },
  { name: 'Pulau Ombak',       x: 1700,  z: 2050,  r: 720, h: 118, lamp: '#9fe8ff' },
  { name: 'Pulau Karang',      x: -2550, z: -950,  r: 580, h: 132, lamp: '#ffb08a' },
  { name: 'Pulau Senyap',      x: 2350,  z: -1400, r: 680, h: 88,  lamp: '#c8ffb0' },
  { name: 'Pulau Bintang',     x: 350,   z: 3050,  r: 600, h: 104, lamp: '#e6c8ff' },
  { name: 'Pulau Arus',        x: -1000, z: -2750, r: 660, h: 92,  lamp: '#8affd8' },
  { name: 'Pulau Timur',       x: 3050,  z: 650,   r: 560, h: 126, lamp: '#ffe28a' },
];

// Lighthouse and drop-zone placement per island, filled in below.
for (let i = 0; i < ISLANDS.length; i++) {
  const isl = ISLANDS[i];
  const a = i * 2.39996; // golden-angle scatter, stable and varied
  isl.lampX = isl.x + Math.cos(a) * isl.r * 0.34;
  isl.lampZ = isl.z + Math.sin(a) * isl.r * 0.34;
  isl.dropX = isl.x + Math.cos(a + 1.9) * isl.r * 0.30;
  isl.dropZ = isl.z + Math.sin(a + 1.9) * isl.r * 0.30;
}

function rawHeight(x, z) {
  let h = -14; // seabed
  for (const isl of ISLANDS) {
    const d2 = dist2(x, z, isl.x, isl.z);
    const rr = isl.r * 1.55;
    if (d2 < rr * rr * 2.2) h += isl.h * Math.exp(-d2 / (isl.r * isl.r * 0.62));
  }
  // Gentle undulation so slopes are not perfect domes.
  h += 5.5 * Math.sin(x * 0.0016 + z * 0.0011) + 3.5 * Math.cos(z * 0.0023 - x * 0.0009);
  return h;
}

function heightAt(x, z) {
  let h = rawHeight(x, z);
  // Flatten a generous apron around the home runway so take-off, landing and
  // the village all share one honest elevation.
  const rw = WORLD.runway;
  const dx = Math.max(0, Math.abs(x - rw.x) - rw.halfWid - 90);
  const dz = Math.max(0, Math.abs(z - rw.z) - rw.halfLen - 130);
  const d = Math.hypot(dx, dz);
  if (d < 420) h = lerp(rw.y, h, smooth(d / 420));
  return h;
}

for (const isl of ISLANDS) {
  isl.lampY = heightAt(isl.lampX, isl.lampZ);
  isl.dropY = Math.max(3, heightAt(isl.dropX, isl.dropZ));
}

// Three sorties of rising difficulty: more stops, stronger wind, darker sky,
// tighter par. Route indices refer to ISLANDS (0 is home).
const ROUTES = [
  {
    id: 1, name: 'Route I — First Lanterns', stops: [1, 2, 5],
    wind: { x: 1.5, z: -1.0 }, gust: 0.6, dark: 0.25, par: 420,
    blurb: 'Three easy drops in the last of the dusk. Learn the satchel.',
  },
  {
    id: 2, name: 'Route II — Trade Wind', stops: [3, 1, 4, 6],
    wind: { x: -4.5, z: 2.5 }, gust: 1.8, dark: 0.55, par: 560,
    blurb: 'Four islands, a real crosswind, and lamps in true dark.',
  },
  {
    id: 3, name: 'Route III — Storm Post', stops: [7, 2, 3, 6, 4],
    wind: { x: 6.5, z: -5.0 }, gust: 4.2, dark: 0.85, par: 720,
    blurb: 'Five drops through rain squalls. The mail still goes through.',
  },
];

// ---- Seeded decoration -----------------------------------------------------
const rng = mulberry(20261220);
const HOUSES = [];   // {x,z,y,rot,size,lit}
const TREES = [];    // {x,z,y,size,hue}
const BOATS = [];    // {x,z,rot,phase}
const CLOUDS = [];   // {x,y,z,size,shade}
const STARS = [];    // {az, el, size, tw}

for (const isl of ISLANDS) {
  const houses = isl.home ? 34 : 20;
  for (let i = 0; i < houses; i++) {
    // Half the village clusters around the drop green and the lighthouse,
    // so the objective reads as a place people live, not a bare ring.
    const clustered = i % 2 === 0;
    const cx = clustered ? (isl.dropX + isl.lampX) / 2 : isl.x;
    const cz = clustered ? (isl.dropZ + isl.lampZ) / 2 : isl.z;
    const a = rng() * TAU, rr = clustered ? 90 + rng() * 260 : isl.r * (0.18 + rng() * 0.5);
    const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
    const y = heightAt(x, z);
    if (y < 5) continue;
    if (isl.home && Math.abs(x) < 120 && Math.abs(z) < 520) continue; // keep strip clear
    if (Math.hypot(x - isl.dropX, z - isl.dropZ) < 70) continue;       // keep the green clear
    HOUSES.push({ x, z, y, rot: rng() * TAU, size: 13 + rng() * 12, lit: 0.45 + rng() * 0.55 });
  }
  for (let i = 0; i < 130; i++) {
    const a = rng() * TAU, rr = isl.r * Math.sqrt(rng()) * 0.95;
    const x = isl.x + Math.cos(a) * rr, z = isl.z + Math.sin(a) * rr;
    const y = heightAt(x, z);
    if (y < 4 || y > 105) continue;
    if (isl.home && Math.abs(x) < 90 && Math.abs(z) < 500) continue;
    TREES.push({ x, z, y, size: 10 + rng() * 14, hue: rng() });
  }
}
for (let i = 0; i < 26; i++) {
  const x = (rng() * 2 - 1) * 4200, z = (rng() * 2 - 1) * 4200;
  if (heightAt(x, z) > -2) continue;
  BOATS.push({ x, z, rot: rng() * TAU, phase: rng() * TAU });
}
for (let i = 0; i < 70; i++) {
  CLOUDS.push({
    x: (rng() * 2 - 1) * 4600, z: (rng() * 2 - 1) * 4600,
    y: 430 + rng() * 320, size: 260 + rng() * 520, shade: rng(),
  });
}
for (let i = 0; i < 420; i++) {
  STARS.push({ az: rng() * TAU, el: Math.pow(rng(), 1.6) * 1.35 + 0.03, size: 0.6 + rng() * 1.7, tw: rng() * TAU });
}

// Runway edge lights, precomputed so the renderer just projects them.
const RUNWAY_LIGHTS = [];
for (let z = -WORLD.runway.halfLen; z <= WORLD.runway.halfLen; z += 60) {
  RUNWAY_LIGHTS.push({ x: -WORLD.runway.halfWid - 4, z });
  RUNWAY_LIGHTS.push({ x: WORLD.runway.halfWid + 4, z });
}

function isOnRunway(x, z, pad = 0) {
  const rw = WORLD.runway;
  return Math.abs(x - rw.x) <= rw.halfWid + pad && Math.abs(z - rw.z) <= rw.halfLen + pad;
}

// Compass label for a heading in radians (0 = north, clockwise).
function compassPoint(h) {
  const pts = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const deg = ((h * 180 / Math.PI) % 360 + 360) % 360;
  return pts[Math.round(deg / 45) % 8];
}
function headingDeg(h) {
  return Math.round(((h * 180 / Math.PI) % 360 + 360) % 360);
}
