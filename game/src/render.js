// render.js — paints the night. A software 3D projection (no library):
// the camera rides behind and above Si Kunang, islands are shaded polygon
// cones with lit villages, runways carry rows of lamps, the approach ring
// glows ahead, and the plane itself is drawn large in frame — banked wings,
// blurred propeller, paper lanterns on the struts, parcels in the bay.
import { ISLANDS, STARS, MOON, CLOUDS, GLINTS, coastRadius, terrainHeight } from './world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Camera basis from the plane's heading/pitch/roll, smoothed so the view
// lags the airframe a little and never fights the pilot.
export class ChaseCamera {
  constructor() {
    this.heading = 0;
    this.pitch = 0;
    this.roll = 0;
    this.shake = 0;
  }
  update(plane, dt) {
    const k = 1 - Math.exp(-dt * 3.4);
    let dh = plane.heading - this.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    this.heading += dh * k;
    this.pitch += (plane.pitch * 0.72 - this.pitch) * k;
    this.roll += (plane.roll * 0.42 - this.roll) * k;
    this.shake = Math.max(0, this.shake - dt * 2.2);
  }
  // World point -> screen point (or null when behind the camera).
  projector(plane, width, height, time) {
    const back = 46;
    const up = 15;
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    const camX = plane.x - fx * back;
    const camZ = plane.z - fz * back;
    const camY = plane.y + up - Math.sin(this.pitch) * back * 0.55;
    // Basis: forward tilts with pitch, right rolls with the bank.
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const fwd = [fx * cp, sp, fz * cp];
    let right = [fz, 0, -fx];
    let upv = [
      fwd[1] * right[2] - fwd[2] * right[1],
      fwd[2] * right[0] - fwd[0] * right[2],
      fwd[0] * right[1] - fwd[1] * right[0],
    ];
    const cr = Math.cos(this.roll);
    const sr = Math.sin(this.roll);
    const rolledRight = right.map((v, i) => v * cr + upv[i] * sr);
    const rolledUp = upv.map((v, i) => v * cr - right[i] * sr);
    right = rolledRight;
    upv = rolledUp;
    const focal = height * 0.98;
    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 14 : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 11 : 0;
    void time;
    return (x, y, z) => {
      const dx = x - camX;
      const dy = y - camY;
      const dz = z - camZ;
      const cz = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
      if (cz < 4) return null;
      const cx = dx * right[0] + dy * right[1] + dz * right[2];
      const cy = dx * upv[0] + dy * upv[1] + dz * upv[2];
      return {
        x: width / 2 + (cx / cz) * focal + shakeX,
        y: height * 0.52 - (cy / cz) * focal + shakeY,
        depth: cz,
        scale: focal / cz,
      };
    };
  }
}

function polygon(ctx, points, fill) {
  if (points.length < 3 || points.some((p) => !p)) return false;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  return true;
}

function glowDot(ctx, x, y, radius, colour, alpha = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, colour);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Sky gradient, stars, moon with halo, and the first blush of dawn low in
// the east — the route is flown against the coming morning.
export function drawSky(ctx, width, height, camera, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, '#050d24');
  grad.addColorStop(0.42, '#0b1e42');
  grad.addColorStop(0.68, '#17315e');
  grad.addColorStop(0.82, '#274a72');
  grad.addColorStop(1, '#0a1c33');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const horizonY = height * 0.52 + Math.sin(camera.pitch) * height * 0.75;
  // Dawn glow in the east (azimuth PI/2).
  let dawnDelta = Math.PI / 2 - camera.heading;
  while (dawnDelta > Math.PI) dawnDelta -= Math.PI * 2;
  while (dawnDelta < -Math.PI) dawnDelta += Math.PI * 2;
  if (Math.abs(dawnDelta) < 1.5) {
    const dx = width / 2 + Math.tan(dawnDelta) * height * 0.98;
    glowDot(ctx, dx, horizonY, width * 0.55, 'rgba(255,140,70,0.34)');
    glowDot(ctx, dx, horizonY, width * 0.26, 'rgba(255,190,110,0.30)');
  }

  for (const star of STARS) {
    let dAz = star.azimuth - camera.heading;
    while (dAz > Math.PI) dAz -= Math.PI * 2;
    while (dAz < -Math.PI) dAz += Math.PI * 2;
    if (Math.abs(dAz) > 1.25) continue;
    const sx = width / 2 + Math.tan(dAz) * height * 0.98 - Math.sin(camera.roll) * 40;
    const sy = horizonY - Math.tan(star.elevation - camera.pitch * 0.72) * height * 0.98;
    if (sy < -4 || sy > height) continue;
    const tw = 0.55 + 0.45 * Math.sin(time * 2.2 + star.twinkle);
    ctx.globalAlpha = tw * clamp(1 - star.elevation * 0.25, 0.35, 1);
    ctx.fillStyle = star.warm ? '#ffd9a0' : '#dfe9ff';
    ctx.beginPath();
    ctx.arc(sx, sy, star.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Moon: disc, halo, a few maria, and a thin cloud veil.
  let mAz = MOON.azimuth - camera.heading;
  while (mAz > Math.PI) mAz -= Math.PI * 2;
  while (mAz < -Math.PI) mAz += Math.PI * 2;
  if (Math.abs(mAz) < 1.3) {
    const mx = width / 2 + Math.tan(mAz) * height * 0.98;
    const my = horizonY - Math.tan(MOON.elevation - camera.pitch * 0.72) * height * 0.98;
    const mr = height * MOON.radius;
    glowDot(ctx, mx, my, mr * 5.2, 'rgba(210,225,255,0.30)');
    const moonGrad = ctx.createRadialGradient(mx - mr * 0.35, my - mr * 0.35, mr * 0.2, mx, my, mr);
    moonGrad.addColorStop(0, '#fdf6df');
    moonGrad.addColorStop(0.8, '#e8ddba');
    moonGrad.addColorStop(1, '#cbbd94');
    ctx.fillStyle = moonGrad;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(160,148,112,0.35)';
    for (const [ox, oy, r] of [[-0.3, 0.1, 0.22], [0.25, -0.28, 0.16], [0.1, 0.38, 0.13]]) {
      ctx.beginPath();
      ctx.arc(mx + ox * mr, my + oy * mr, r * mr, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return horizonY;
}

// The sea: a deep gradient below the horizon, moon-glitter, and faint
// latitude/longitude swell lines that give speed and height cues.
export function drawSea(ctx, width, height, project, plane, time) {
  const grad = ctx.createLinearGradient(0, height * 0.4, 0, height);
  grad.addColorStop(0, '#123258');
  grad.addColorStop(0.35, '#0b2447');
  grad.addColorStop(1, '#051426');
  ctx.fillStyle = grad;
  ctx.fillRect(0, height * 0.4, width, height * 0.6);

  ctx.lineWidth = 1;
  const step = 420;
  const baseX = Math.round(plane.x / step) * step;
  const baseZ = Math.round(plane.z / step) * step;
  ctx.strokeStyle = 'rgba(120,175,235,0.13)';
  for (let i = -7; i <= 7; i++) {
    for (const vertical of [true, false]) {
      ctx.beginPath();
      let pen = false;
      for (let j = -7; j <= 7; j++) {
        const wx = vertical ? baseX + i * step : baseX + j * step;
        const wz = vertical ? baseZ + j * step : baseZ + i * step;
        const p = project(wx, 0, wz);
        if (!p || p.depth > 5200) { pen = false; continue; }
        if (!pen) { ctx.moveTo(p.x, p.y); pen = true; } else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
  }
  for (const glint of GLINTS) {
    const d = Math.hypot(glint.x - plane.x, glint.z - plane.z);
    if (d > 3400) continue;
    const p = project(glint.x, 0.4, glint.z);
    if (!p) continue;
    const shimmer = 0.25 + 0.75 * Math.max(0, Math.sin(time * 1.7 + glint.phase));
    const len = clamp(glint.len * p.scale * 0.12, 1, 26);
    ctx.strokeStyle = `rgba(190,215,255,${0.34 * shimmer * clamp(1 - d / 3400, 0, 1)})`;
    ctx.beginPath();
    ctx.moveTo(p.x - len / 2, p.y);
    ctx.lineTo(p.x + len / 2, p.y);
    ctx.stroke();
  }
}

// One island: dark volcanic cone in three shaded bands, a pale beach rim,
// village lights, tree silhouettes, and its lamp-edged runway.
export function drawIsland(ctx, project, island, plane, time, isTarget) {
  const distance = Math.hypot(island.x - plane.x, island.z - plane.z);
  if (distance > 6400) return;
  const segments = 40;
  const ringPoints = (fraction, lift) => {
    const pts = [];
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const r = coastRadius(island, a) * fraction;
      const x = island.x + Math.sin(a) * r;
      const z = island.z + Math.cos(a) * r;
      const y = fraction >= 1 ? -2 : terrainHeight(x, z) + lift;
      pts.push(project(x, y, z));
    }
    return pts;
  };
  // Beach rim, lower slopes, upper slopes, summit cap.
  polygon(ctx, ringPoints(1.04, 0), '#8a7a55');
  polygon(ctx, ringPoints(1.0, 0), '#1d3a2e');
  polygon(ctx, ringPoints(0.72, 0), '#26503a');
  polygon(ctx, ringPoints(0.45, 0), '#2f6247');
  polygon(ctx, ringPoints(0.2, 0), '#3a7350');
  const summit = project(island.x, island.peak + 4, island.z);
  if (summit && distance < 3800) {
    // The island's signal lantern on the summit, blinking its own rhythm.
    const blink = 0.45 + 0.55 * Math.max(0, Math.sin(time * 1.4 + island.index * 1.7));
    glowDot(ctx, summit.x, summit.y, clamp(46 * summit.scale * 0.14, 6, 60), 'rgba(255,180,80,0.8)', blink);
    ctx.fillStyle = '#ffe2a8';
    ctx.beginPath();
    ctx.arc(summit.x, summit.y, clamp(2.6 * summit.scale * 0.14, 1.4, 4.5), 0, Math.PI * 2);
    ctx.fill();
  }
  if (distance > 4200) return;
  // Trees as dark cones on the slopes.
  ctx.fillStyle = 'rgba(10,34,24,0.9)';
  for (const tree of island.trees) {
    const baseY = terrainHeight(tree.x, tree.z);
    const base = project(tree.x, baseY, tree.z);
    const top = project(tree.x + tree.lean * tree.h, baseY + tree.h, tree.z);
    if (!base || !top || base.depth > 3000) continue;
    const w = clamp(7 * base.scale * 0.12, 0.7, 9);
    ctx.beginPath();
    ctx.moveTo(base.x - w, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.lineTo(base.x + w, base.y);
    ctx.closePath();
    ctx.fill();
  }
  drawRunway(ctx, project, island, time, isTarget);
  // Village: warm windows with halo, brighter when this is the delivery.
  for (const house of island.houses) {
    const y = terrainHeight(house.x, house.z) + 3;
    const p = project(house.x, y, house.z);
    if (!p || p.depth > 3600) continue;
    const flicker = 0.8 + 0.2 * Math.sin(time * 3 + house.flicker);
    const r = clamp(house.size * p.scale * 0.11, 1, 7);
    glowDot(ctx, p.x, p.y, r * 3.4, 'rgba(255,170,70,0.55)', house.warm * flicker * (isTarget ? 1 : 0.75));
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(p.x - r * 0.32, p.y - r * 0.32, r * 0.64, r * 0.64);
  }
}

export function drawRunway(ctx, project, island, time, highlight) {
  const { runway } = island;
  const dirX = Math.sin(runway.heading);
  const dirZ = Math.cos(runway.heading);
  const sideX = Math.cos(runway.heading);
  const sideZ = -Math.sin(runway.heading);
  const half = runway.length / 2;
  const halfW = runway.width / 2;
  const corner = (along, across) => project(
    runway.x + dirX * along + sideX * across,
    14.6,
    runway.z + dirZ * along + sideZ * across,
  );
  polygon(ctx, [corner(-half, -halfW), corner(half, -halfW), corner(half, halfW), corner(-half, halfW)], '#2c3444');
  polygon(ctx, [corner(-half, -halfW * 0.82), corner(half, -halfW * 0.82), corner(half, halfW * 0.82), corner(-half, halfW * 0.82)], '#39435a');
  // Threshold piano keys and centreline dashes.
  ctx.fillStyle = 'rgba(240,238,225,0.85)';
  for (let i = -2; i <= 2; i++) {
    polygon(ctx, [
      corner(-half + 8, i * 6 - 1.8), corner(-half + 42, i * 6 - 1.8),
      corner(-half + 42, i * 6 + 1.8), corner(-half + 8, i * 6 + 1.8),
    ], 'rgba(240,238,225,0.8)');
  }
  for (let along = -half + 80; along < half - 40; along += 72) {
    polygon(ctx, [
      corner(along, -1.1), corner(along + 34, -1.1), corner(along + 34, 1.1), corner(along, 1.1),
    ], 'rgba(255,240,200,0.75)');
  }
  // Edge lamps, chasing toward the far end on the target island.
  for (let along = -half; along <= half; along += 56) {
    for (const side of [-1, 1]) {
      const p = corner(along, side * (halfW + 4));
      if (!p) continue;
      const chase = highlight ? 0.55 + 0.45 * Math.sin(time * 6 - along * 0.045) : 0.8;
      glowDot(ctx, p.x, p.y, clamp(15 * p.scale * 0.13, 3, 20), 'rgba(255,190,90,0.85)', chase);
      ctx.fillStyle = '#ffe9bb';
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(1.9 * p.scale * 0.13, 1, 3.2), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // PAPI-style glide lights beside the threshold: two red, two white.
  for (let i = 0; i < 4; i++) {
    const p = corner(-half + 60, -halfW - 14 - i * 7);
    if (!p) continue;
    glowDot(ctx, p.x, p.y, clamp(11 * p.scale * 0.13, 2.5, 14), i < 2 ? 'rgba(255,80,60,0.9)' : 'rgba(255,255,240,0.9)', 0.95);
  }
}

// The glowing approach ring ahead, with a light pillar down to the sea and
// a pulsing halo; turns green once threaded.
export function drawApproachRing(ctx, project, island, threaded, time) {
  const { ring } = island;
  const centre = project(ring.x, ring.y, ring.z);
  if (!centre) return;
  const sideX = Math.cos(ring.heading);
  const sideZ = -Math.sin(ring.heading);
  const pulse = 1 + Math.sin(time * 3.2) * 0.035;
  const points = [];
  for (let i = 0; i <= 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    const x = ring.x + sideX * Math.cos(a) * ring.radius * pulse;
    const z = ring.z + sideZ * Math.cos(a) * ring.radius * pulse;
    const y = ring.y + Math.sin(a) * ring.radius * pulse;
    points.push(project(x, y, z));
  }
  if (points.some((p) => !p)) return;
  const colour = threaded ? '120,255,170' : '255,184,77';
  for (const [widthScale, alpha] of [[7, 0.16], [3.4, 0.4], [1.6, 0.95]]) {
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.strokeStyle = `rgba(${colour},${alpha})`;
    ctx.lineWidth = clamp(widthScale * centre.scale * 0.16, 1, 13);
    ctx.stroke();
  }
  // Lanterns strung around the ring.
  for (let i = 0; i < 12; i++) {
    const p = points[Math.floor(i * points.length / 12)];
    glowDot(ctx, p.x, p.y, clamp(17 * centre.scale * 0.15, 3, 22), `rgba(${colour},0.8)`, 0.85);
  }
  const foot = project(ring.x, 0, ring.z);
  if (foot) {
    const grad = ctx.createLinearGradient(centre.x, centre.y, foot.x, foot.y);
    grad.addColorStop(0, `rgba(${colour},0.34)`);
    grad.addColorStop(1, `rgba(${colour},0)`);
    ctx.strokeStyle = grad;
    ctx.lineWidth = clamp(9 * centre.scale * 0.15, 1, 16);
    ctx.beginPath();
    ctx.moveTo(centre.x, centre.y + ring.radius * centre.scale * 0.14);
    ctx.lineTo(foot.x, foot.y);
    ctx.stroke();
  }
}

// The village drop circle on the ground, with a beacon so it reads from
// altitude, and the predicted landing reticle when a parcel is ready.
export function drawDropZone(ctx, project, island, time, predicted) {
  const { drop } = island;
  const groundY = Math.max(terrainHeight(drop.x, drop.z), 0);
  const points = [];
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const x = drop.x + Math.sin(a) * drop.radius;
    const z = drop.z + Math.cos(a) * drop.radius;
    points.push(project(x, Math.max(terrainHeight(x, z), 0) + 2.5, z));
  }
  if (!points.some((p) => !p)) {
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,184,77,0.14)';
    ctx.fill();
    ctx.strokeStyle = `rgba(255,205,110,${0.65 + 0.3 * Math.sin(time * 4)})`;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([10, 7]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const centre = project(drop.x, groundY + 3, drop.z);
  const top = project(drop.x, groundY + 190, drop.z);
  if (centre && top) {
    const grad = ctx.createLinearGradient(centre.x, centre.y, top.x, top.y);
    grad.addColorStop(0, 'rgba(255,190,90,0.5)');
    grad.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = clamp(7 * centre.scale * 0.14, 1, 12);
    ctx.beginPath();
    ctx.moveTo(centre.x, centre.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    glowDot(ctx, centre.x, centre.y, clamp(34 * centre.scale * 0.14, 5, 44), 'rgba(255,190,90,0.75)', 0.9);
  }
  if (predicted && !predicted.landed) {
    const inside = Math.hypot(predicted.x - drop.x, predicted.z - drop.z) <= drop.radius;
    const p = project(predicted.x, predicted.y + 2, predicted.z);
    if (p) {
      const r = clamp(20 * p.scale * 0.15, 6, 30);
      ctx.strokeStyle = inside ? 'rgba(130,255,175,0.95)' : 'rgba(255,120,100,0.9)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p.x - r * 1.5, p.y); ctx.lineTo(p.x - r * 0.4, p.y);
      ctx.moveTo(p.x + r * 0.4, p.y); ctx.lineTo(p.x + r * 1.5, p.y);
      ctx.moveTo(p.x, p.y - r * 1.5); ctx.lineTo(p.x, p.y - r * 0.4);
      ctx.moveTo(p.x, p.y + r * 0.4); ctx.lineTo(p.x, p.y + r * 1.5);
      ctx.stroke();
    }
  }
}

export function drawClouds(ctx, project, plane, time) {
  const sorted = CLOUDS
    .map((cloud) => ({ cloud, d: Math.hypot(cloud.x - plane.x, cloud.z - plane.z) }))
    .filter((entry) => entry.d < 4200)
    .sort((a, b) => b.d - a.d);
  for (const { cloud, d } of sorted) {
    const driftX = ((time * cloud.drift) % 9000) - 4500;
    const p = project(cloud.x + driftX * 0.12, cloud.y, cloud.z);
    if (!p) continue;
    const r = clamp(cloud.puff * p.scale * 0.16, 6, 260);
    const alpha = clamp(0.34 * (1 - d / 4200), 0.03, 0.34);
    for (let i = 0; i < 5; i++) {
      const ox = Math.sin(cloud.seed + i * 2.1) * r * 0.55;
      const oy = Math.cos(cloud.seed * 1.7 + i * 1.3) * r * 0.16;
      glowDot(ctx, p.x + ox, p.y + oy, r * (0.55 + 0.12 * i), 'rgba(168,190,230,0.55)', alpha);
    }
  }
}

export function drawParcels(ctx, project, parcels, time) {
  for (const parcel of parcels) {
    const p = project(parcel.x, parcel.y, parcel.z);
    if (!p) continue;
    const s = clamp(9 * p.scale * 0.16, 2.5, 20);
    if (!parcel.landed && parcel.age > 0.9) {
      // Paper parachute canopy.
      ctx.fillStyle = 'rgba(245,230,200,0.92)';
      ctx.beginPath();
      ctx.arc(p.x, p.y - s * 1.7, s * 1.25, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(230,215,185,0.8)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.x - s * 1.25, p.y - s * 1.7); ctx.lineTo(p.x, p.y);
      ctx.moveTo(p.x + s * 1.25, p.y - s * 1.7); ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(parcel.landed ? 0.2 : Math.sin(parcel.spin) * 0.35);
    ctx.fillStyle = '#b9854d';
    ctx.fillRect(-s * 0.55, -s * 0.42, s * 1.1, s * 0.84);
    ctx.fillStyle = '#8a5a2e';
    ctx.fillRect(-s * 0.55, -s * 0.09, s * 1.1, s * 0.18);
    ctx.fillRect(-s * 0.09, -s * 0.42, s * 0.18, s * 0.84);
    ctx.fillStyle = '#f6ecd4';
    ctx.fillRect(s * 0.14, -s * 0.3, s * 0.3, s * 0.24);
    ctx.restore();
    glowDot(ctx, p.x, p.y, s * 2.6, 'rgba(255,190,90,0.5)', parcel.landed ? 0.35 + 0.2 * Math.sin(time * 4) : 0.8);
  }
}

// Si Kunang herself, drawn big in the lower centre: cream fuselage, teal
// wings with lamp tips, red tail, blurred propeller disc, strut lanterns,
// parcel bay, and gear/flap states that read at a glance. Bank and pitch
// come straight from the flight model.
export function drawPlane(ctx, width, height, plane, time) {
  const cx = width / 2;
  const cy = height * 0.665 + Math.sin(time * 2.1) * 2.2 - plane.pitch * height * 0.045;
  const unit = Math.min(width, height) / 520;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.82);
  ctx.scale(unit, unit);
  const pitchSquash = 1 - Math.abs(plane.pitch) * 0.22;
  ctx.scale(1, pitchSquash);

  // Lamp wash under the plane.
  glowDot(ctx, 0, 34, 190, 'rgba(255,180,80,0.20)');

  // Tailplane and fin (behind the fuselage from this chase angle).
  ctx.fillStyle = '#b8433a';
  ctx.beginPath();
  ctx.moveTo(-58, 44); ctx.lineTo(-14, 30); ctx.lineTo(14, 30); ctx.lineTo(58, 44);
  ctx.lineTo(50, 56); ctx.lineTo(-50, 56);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d4574c';
  ctx.beginPath();
  ctx.moveTo(-7, 52); ctx.lineTo(0, 6); ctx.lineTo(9, 50); ctx.lineTo(3, 60); ctx.lineTo(-4, 60);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2d492';
  ctx.beginPath();
  ctx.arc(1, 30, 5.5, 0, Math.PI * 2);
  ctx.fill();

  // Main wing: one broad teal plank with cream tips and rib lines.
  const wingGrad = ctx.createLinearGradient(-235, 0, 235, 0);
  wingGrad.addColorStop(0, '#155e63');
  wingGrad.addColorStop(0.5, '#1f7a7d');
  wingGrad.addColorStop(1, '#155e63');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-238, 6);
  ctx.quadraticCurveTo(-120, -16, -26, -12);
  ctx.lineTo(26, -12);
  ctx.quadraticCurveTo(120, -16, 238, 6);
  ctx.quadraticCurveTo(242, 20, 226, 24);
  ctx.quadraticCurveTo(110, 12, 24, 14);
  ctx.lineTo(-24, 14);
  ctx.quadraticCurveTo(-110, 12, -226, 24);
  ctx.quadraticCurveTo(-242, 20, -238, 6);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(8,40,44,0.55)';
  ctx.lineWidth = 1.6;
  for (let i = -5; i <= 5; i++) {
    if (i === 0) continue;
    ctx.beginPath();
    ctx.moveTo(i * 40, -11 + Math.abs(i) * 1.6);
    ctx.lineTo(i * 40 + (i > 0 ? 4 : -4), 15 + Math.abs(i) * 1.4);
    ctx.stroke();
  }
  // Cream wing tips with the registration stripe.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#f2e3c2';
    ctx.beginPath();
    ctx.moveTo(side * 196, -2);
    ctx.quadraticCurveTo(side * 232, 2, side * 238, 7);
    ctx.quadraticCurveTo(side * 240, 19, side * 224, 23);
    ctx.quadraticCurveTo(side * 206, 18, side * 196, 16);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b8433a';
    ctx.fillRect(side > 0 ? 204 : -214, 2, 10, 17);
  }
  // Flaps droop when deployed.
  if (plane.flaps) {
    ctx.fillStyle = '#124e52';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 34, 15);
      ctx.lineTo(side * 128, 18);
      ctx.lineTo(side * 124, 31);
      ctx.lineTo(side * 36, 27);
      ctx.closePath(); ctx.fill();
    }
  }

  // Fuselage: cream teardrop tapering to the tail, teal cheatline.
  const bodyGrad = ctx.createLinearGradient(-30, 0, 30, 0);
  bodyGrad.addColorStop(0, '#c9b48c');
  bodyGrad.addColorStop(0.42, '#f6ecd4');
  bodyGrad.addColorStop(0.62, '#efe0bd');
  bodyGrad.addColorStop(1, '#bfa87e');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(0, -64);
  ctx.quadraticCurveTo(27, -52, 29, -14);
  ctx.quadraticCurveTo(28, 26, 12, 58);
  ctx.quadraticCurveTo(0, 68, -12, 58);
  ctx.quadraticCurveTo(-28, 26, -29, -14);
  ctx.quadraticCurveTo(-27, -52, 0, -64);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#1f7a7d';
  ctx.beginPath();
  ctx.moveTo(-28, 2);
  ctx.quadraticCurveTo(0, 10, 28, 2);
  ctx.lineTo(25, 14);
  ctx.quadraticCurveTo(0, 21, -25, 14);
  ctx.closePath(); ctx.fill();

  // Cockpit glass with the pilot's silhouette and a lit instrument glow.
  const glass = ctx.createLinearGradient(0, -52, 0, -18);
  glass.addColorStop(0, '#bfe0f2');
  glass.addColorStop(0.55, '#4d7fa8');
  glass.addColorStop(1, '#274a6e');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -34, 17, 21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(20,26,40,0.88)';
  ctx.beginPath();
  ctx.arc(0, -31, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-8, -26, 16, 12);
  ctx.fillStyle = '#e8b34b';
  ctx.fillRect(-8, -38.5, 16, 3.4); // flying cap band
  glowDot(ctx, 0, -16, 15, 'rgba(255,190,90,0.75)', 0.85);
  ctx.strokeStyle = 'rgba(240,250,255,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, -34, 17, 21, 0, Math.PI * 1.05, Math.PI * 1.55);
  ctx.stroke();

  // Engine cowling and the blurred propeller disc ahead of the nose.
  ctx.fillStyle = '#8c3a34';
  ctx.beginPath();
  ctx.ellipse(0, -62, 19, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  if (plane.engineOn || plane.speed > 12) {
    ctx.save();
    ctx.translate(0, -70);
    ctx.scale(1, 0.34);
    const disc = ctx.createRadialGradient(0, 0, 8, 0, 0, 88);
    disc.addColorStop(0, 'rgba(230,225,210,0.05)');
    disc.addColorStop(0.78, 'rgba(230,225,210,0.16)');
    disc.addColorStop(0.96, 'rgba(240,235,220,0.34)');
    disc.addColorStop(1, 'rgba(240,235,220,0)');
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(0, 0, 88, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(plane.propAngle);
    ctx.fillStyle = 'rgba(70,48,30,0.55)';
    for (let i = 0; i < 2; i++) {
      ctx.rotate(Math.PI);
      ctx.beginPath();
      ctx.ellipse(44, 0, 44, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.fillStyle = '#5a4632';
  ctx.beginPath();
  ctx.arc(0, -70, 6, 0, Math.PI * 2);
  ctx.fill();

  // Struts with paper lanterns — the Lentera Post signature.
  ctx.strokeStyle = 'rgba(60,44,28,0.9)';
  ctx.lineWidth = 3;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 16, 16);
    ctx.lineTo(side * 92, 2);
    ctx.stroke();
    const sway = Math.sin(time * 2.6 + side) * 3 - plane.roll * 9 * side;
    const lx = side * 92 + sway;
    const ly = 20;
    ctx.strokeStyle = 'rgba(60,44,28,0.8)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(side * 92, 4);
    ctx.lineTo(lx, ly - 11);
    ctx.stroke();
    if (plane.lampOn) glowDot(ctx, lx, ly, 44, 'rgba(255,176,72,0.85)', 0.95);
    const lampGrad = ctx.createRadialGradient(lx - 4, ly - 5, 2, lx, ly, 15);
    lampGrad.addColorStop(0, plane.lampOn ? '#ffe9bb' : '#9a8a6a');
    lampGrad.addColorStop(0.7, plane.lampOn ? '#ffb84d' : '#77694f');
    lampGrad.addColorStop(1, plane.lampOn ? '#e07f24' : '#57492f');
    ctx.fillStyle = lampGrad;
    ctx.beginPath();
    ctx.ellipse(lx, ly, 12.5, 14.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,80,20,0.55)';
    ctx.lineWidth = 1;
    for (const rib of [-7, 0, 7]) {
      ctx.beginPath();
      ctx.ellipse(lx, ly, Math.max(2, 12.5 - Math.abs(rib) * 0.9), 14.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      void rib;
    }
    ctx.fillStyle = '#7a3b1e';
    ctx.fillRect(lx - 5, ly - 17, 10, 4);
    ctx.fillRect(lx - 5, ly + 13, 10, 4);
  }

  // Navigation lights: red left, green right, white tail strobe.
  const strobe = (time % 1.4) < 0.09;
  glowDot(ctx, -236, 12, 26, 'rgba(255,70,60,0.9)', 0.9);
  glowDot(ctx, 236, 12, 26, 'rgba(80,255,150,0.9)', 0.9);
  if (strobe) glowDot(ctx, 0, 62, 30, 'rgba(255,255,255,0.95)', 1);
  ctx.fillStyle = '#ff5040';
  ctx.beginPath(); ctx.arc(-236, 12, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#50ff96';
  ctx.beginPath(); ctx.arc(236, 12, 4, 0, Math.PI * 2); ctx.fill();

  // Parcel bay: stacked parcels visible under the fuselage.
  for (let i = 0; i < plane.parcels; i++) {
    const px = (i - (plane.parcels - 1) / 2) * 17;
    ctx.fillStyle = '#b9854d';
    ctx.fillRect(px - 8, 34, 16, 13);
    ctx.fillStyle = '#8a5a2e';
    ctx.fillRect(px - 8, 39.5, 16, 2.6);
    ctx.fillRect(px - 1.3, 34, 2.6, 13);
  }

  // Fixed gear legs and spats when the gear is down.
  if (plane.gearDown) {
    ctx.strokeStyle = '#3c3428';
    ctx.lineWidth = 4.5;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 14, 26);
      ctx.lineTo(side * 34, 58);
      ctx.stroke();
      ctx.fillStyle = '#1f7a7d';
      ctx.beginPath();
      ctx.ellipse(side * 36, 63, 9, 13, side * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22252c';
      ctx.beginPath();
      ctx.ellipse(side * 36, 70, 7, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// Exhaust puffs and speed streaks trailing the plane.
export class Particles {
  constructor() { this.items = []; }
  emit(plane, dt, width, height) {
    const rate = plane.engineOn ? 26 * plane.throttle + 4 : 2;
    if (Math.random() < rate * dt) {
      this.items.push({
        x: width / 2 + (Math.random() - 0.5) * 26,
        y: height * 0.665 + 30,
        vx: (Math.random() - 0.5) * 22 - plane.roll * 60,
        vy: 66 + Math.random() * 40,
        life: 0, maxLife: 0.9 + Math.random() * 0.7,
        size: 5 + Math.random() * 8,
      });
    }
    if (plane.speed > 66 && Math.random() < dt * 22) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.items.push({
        x: width / 2 + side * (120 + Math.random() * width * 0.32),
        y: Math.random() * height * 0.75,
        vx: side * (140 + plane.speed * 2.4),
        vy: 190 + plane.speed * 2.2,
        life: 0, maxLife: 0.34,
        size: 1.6, streak: true,
      });
    }
  }
  draw(ctx, dt) {
    this.items = this.items.filter((p) => (p.life += dt) < p.maxLife);
    for (const p of this.items) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const t = p.life / p.maxLife;
      if (p.streak) {
        ctx.strokeStyle = `rgba(205,225,255,${0.4 * (1 - t)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.055, p.y - p.vy * 0.055);
        ctx.stroke();
      } else {
        glowDot(ctx, p.x, p.y, p.size * (1 + t * 2.4), 'rgba(190,200,220,0.5)', 0.16 * (1 - t));
      }
    }
  }
  burst(width, height, colour = 'rgba(255,190,90,0.8)') {
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 60 + Math.random() * 260;
      this.items.push({
        x: width / 2, y: height * 0.6,
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 60,
        life: 0, maxLife: 0.7 + Math.random() * 0.8,
        size: 3 + Math.random() * 5, colour,
      });
    }
  }
}

export { ISLANDS };
