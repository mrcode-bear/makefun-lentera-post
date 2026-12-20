// Lentera Post — renderer.
//
// A small software 3D pipeline on a 2D canvas: yaw/pitch/roll camera,
// painter-sorted terrain quads, billboarded villages and palms, and a
// hand-drawn mail plane for the chase view. Night is the point — gradient
// sky, a moon with a glitter path on the sea, lit windows, rotating
// lighthouse beams, runway edge lights and fog that eats the far islands.

'use strict';

const CAM = { x: 0, y: 60, z: -400, heading: 0, pitch: 0, roll: 0, mode: 0 };
const CAM_NAMES = ['Chase', 'Cockpit', 'Nose', 'Orbit'];
let VIEW = { w: 1280, h: 720, focal: 900 };

function updateCamera(dt, t) {
  const mode = CAM.mode;
  let tx, ty, tz, th, tp, tr;
  const fwdX = Math.sin(S.heading), fwdZ = Math.cos(S.heading);
  if (mode === 1) {            // cockpit: at the pilot's eyes
    tx = S.x + fwdX * 3; tz = S.z + fwdZ * 3; ty = S.y + 2.6;
    th = S.heading; tp = S.pitch * 0.92; tr = S.roll * 0.9;
  } else if (mode === 2) {     // nose: low and fast, no airframe
    tx = S.x + fwdX * 9; tz = S.z + fwdZ * 9; ty = S.y + 1.2;
    th = S.heading; tp = S.pitch; tr = S.roll;
  } else if (mode === 3) {     // orbit: slow cinematic circle
    const a = S.heading + Math.sin(t * 0.16) * 1.15;
    tx = S.x - Math.sin(a) * 62; tz = S.z - Math.cos(a) * 62; ty = S.y + 17;
    th = Math.atan2(S.x - tx, S.z - tz); tp = -0.16; tr = S.roll * 0.25;
  } else {                     // chase: behind and above, lags in turns
    const back = S.onGround ? 46 : 58, up = S.onGround ? 13 : 16;
    tx = S.x - fwdX * back; tz = S.z - fwdZ * back; ty = S.y + up;
    th = S.heading; tp = S.pitch * 0.55 - 0.10; tr = S.roll * 0.55;
  }
  const k = mode === 0 || mode === 3 ? 1 - Math.exp(-dt * 4.2) : 1;
  CAM.x = lerp(CAM.x, tx, k); CAM.y = lerp(CAM.y, ty, k); CAM.z = lerp(CAM.z, tz, k);
  CAM.heading += angDiff(CAM.heading, th) * (mode === 0 ? 1 - Math.exp(-dt * 3.4) : 1);
  CAM.pitch = lerp(CAM.pitch, tp, mode === 0 ? 1 - Math.exp(-dt * 3.4) : 1);
  CAM.roll = lerp(CAM.roll, tr, mode === 0 ? 1 - Math.exp(-dt * 3.4) : 1);
  // Never let the camera sink into a hillside.
  const floor = Math.max(0, heightAt(CAM.x, CAM.z)) + 3.5;
  if (CAM.y < floor) CAM.y = floor;
  // Buffet and impact shake live in the camera, not the aeroplane.
  const shakeAmp = S.buffet * 0.012 + S.shake * 0.03;
  if (shakeAmp > 0.0005) {
    CAM.pitch += (Math.random() - 0.5) * shakeAmp;
    CAM.roll += (Math.random() - 0.5) * shakeAmp * 1.4;
  }
}

// Project a world point. Returns {x, y, z(depth), s(scale)} or null behind.
function project(x, y, z) {
  const dx = x - CAM.x, dy = y - CAM.y, dz = z - CAM.z;
  const sh = Math.sin(CAM.heading), ch = Math.cos(CAM.heading);
  const right = dx * ch - dz * sh;
  const fwd = dx * sh + dz * ch;
  const cp = Math.cos(CAM.pitch), sp = Math.sin(CAM.pitch);
  const up = dy * cp - fwd * sp;
  const depth = dy * sp + fwd * cp;
  if (depth < 2.5) return null;
  const cr = Math.cos(CAM.roll), sr = Math.sin(CAM.roll);
  const rx = right * cr - up * sr;
  const ry = right * sr + up * cr;
  const s = VIEW.focal / depth;
  return { x: VIEW.w / 2 + rx * s, y: VIEW.h / 2 - ry * s, z: depth, s };
}

// Colour helpers: mix two [r,g,b] triples, emit a css string.
function mixc(a, b, t) {
  return `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;
}
const FOG = [16, 30, 58];
function fogged(rgb, depth, dark) {
  const t = clamp(1 - Math.exp(-depth / 3400), 0, 0.92);
  const fog = [FOG[0] * (1 - dark * 0.4), FOG[1] * (1 - dark * 0.35), FOG[2] * (1 - dark * 0.25)];
  return mixc(rgb, fog, t);
}

function drawSky(ctx, t) {
  const dark = S.route.dark;
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  g.addColorStop(0, mixc([24, 42, 92], [4, 8, 26], dark));
  g.addColorStop(0.45, mixc([38, 66, 122], [10, 20, 48], dark));
  g.addColorStop(0.72, mixc([196, 110, 78], [40, 44, 84], dark)); // dusk band
  g.addColorStop(1, mixc([70, 60, 84], [14, 24, 52], dark));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);

  // Stars, pinned to the sky by azimuth so they swing as you turn.
  ctx.save();
  for (const st of STARS) {
    const rel = angDiff(CAM.heading, st.az);
    if (Math.abs(rel) > 1.15) continue;
    const x = VIEW.w / 2 + Math.tan(rel) * VIEW.focal * 0.92;
    const y = VIEW.h / 2 - Math.tan(st.el - CAM.pitch) * VIEW.focal * 0.92;
    if (y < -4 || y > VIEW.h * 0.72) continue;
    const tw = 0.55 + 0.45 * Math.sin(t * 2.2 + st.tw);
    ctx.globalAlpha = clamp(dark + 0.25, 0, 1) * tw * clamp(1 - st.el / 1.5, 0.15, 1);
    ctx.fillStyle = '#eaf2ff';
    ctx.fillRect(x, y, st.size, st.size);
  }
  ctx.restore();

  // Moon, fixed in the north-east sky, with a soft halo.
  const moonAz = 0.72, moonEl = 0.52;
  const rel = angDiff(CAM.heading, moonAz);
  if (Math.abs(rel) < 1.25) {
    const mx = VIEW.w / 2 + Math.tan(rel) * VIEW.focal * 0.92;
    const my = VIEW.h / 2 - Math.tan(moonEl - CAM.pitch) * VIEW.focal * 0.92;
    const halo = ctx.createRadialGradient(mx, my, 4, mx, my, 150);
    halo.addColorStop(0, 'rgba(240,246,255,0.5)');
    halo.addColorStop(0.25, 'rgba(190,214,255,0.16)');
    halo.addColorStop(1, 'rgba(190,214,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(mx - 160, my - 160, 320, 320);
    ctx.beginPath(); ctx.arc(mx, my, 27, 0, TAU);
    ctx.fillStyle = '#f4f7ff'; ctx.fill();
    ctx.beginPath(); ctx.arc(mx - 9, my - 5, 5.5, 0, TAU);
    ctx.arc(mx + 8, my + 9, 4, 0, TAU); ctx.arc(mx + 13, my - 11, 3.2, 0, TAU);
    ctx.fillStyle = 'rgba(178,196,226,0.55)'; ctx.fill();
  }
}

// Terrain + sea as painter-sorted quads. Step grows with altitude so the
// frame cost stays flat whether you are on the strip or at the ceiling.
function drawGround(ctx, t) {
  const dark = S.route.dark;
  const step = CAM.y > 520 ? 260 : CAM.y > 260 ? 185 : 130;
  const range = 4600;
  const x0 = Math.floor((CAM.x - range) / step) * step;
  const z0 = Math.floor((CAM.z - range) / step) * step;
  const quads = [];
  for (let x = x0; x < CAM.x + range; x += step) {
    for (let z = z0; z < CAM.z + range; z += step) {
      const cx = x + step / 2, cz = z + step / 2;
      const dCam = Math.hypot(cx - CAM.x, cz - CAM.z);
      if (dCam > range) continue;
      const h00 = heightAt(x, z), h10 = heightAt(x + step, z);
      const h11 = heightAt(x + step, z + step), h01 = heightAt(x, z + step);
      const hMid = (h00 + h10 + h11 + h01) / 4;
      quads.push({ x, z, step, h00, h10, h11, h01, hMid, dCam });
    }
  }
  quads.sort((a, b) => b.dCam - a.dCam);
  const moonDir = { x: Math.sin(0.72), z: Math.cos(0.72) };
  for (const q of quads) {
    const p00 = project(q.x, Math.max(0, q.h00), q.z);
    const p10 = project(q.x + q.step, Math.max(0, q.h10), q.z);
    const p11 = project(q.x + q.step, Math.max(0, q.h11), q.z + q.step);
    const p01 = project(q.x, Math.max(0, q.h01), q.z + q.step);
    if (!p00 || !p10 || !p11 || !p01) continue;
    if (Math.max(p00.x, p10.x, p11.x, p01.x) < -80 || Math.min(p00.x, p10.x, p11.x, p01.x) > VIEW.w + 80) continue;
    if (Math.max(p00.y, p10.y, p11.y, p01.y) < -80 || Math.min(p00.y, p10.y, p11.y, p01.y) > VIEW.h + 80) continue;
    // Per-quad hash so big flat areas break up into fields / wavelets
    // instead of reading as one plastic sheet.
    const hash = Math.abs(Math.sin(q.x * 12.9898 + q.z * 78.233) * 43758.5453) % 1;
    let rgb;
    if (q.hMid < 1.2) {
      // Sea: deep blue, moon glitter where the geometry lines up, slow swell.
      const toCamX = (CAM.x - q.x) / (q.dCam + 1), toCamZ = (CAM.z - q.z) / (q.dCam + 1);
      const glit = Math.pow(Math.max(0, toCamX * moonDir.x + toCamZ * moonDir.z), 6);
      const sparkle = glit * (0.5 + 0.5 * Math.sin(q.x * 0.35 + q.z * 0.41 + t * 2.6));
      const swell = 0.5 + 0.5 * Math.sin(q.x * 0.004 + q.z * 0.006 + t * 0.5);
      const chop = 0.82 + hash * 0.36;
      rgb = [(14 + sparkle * 130 + swell * 7) * chop,
             (38 + sparkle * 140 + swell * 10) * chop,
             (78 + sparkle * 120) * chop];
      if (dark > 0.6) rgb = [rgb[0] * 0.72, rgb[1] * 0.78, rgb[2] * 0.88];
    } else if (q.hMid < 3.4) {
      const v = 0.82 + hash * 0.3;
      rgb = [132 * v, 110 * v, 78 * v];                        // wet sand
    } else if (q.hMid < 34) {
      const v = (0.78 + hash * 0.42) * (0.9 + 0.2 * Math.sin(q.x * 0.02 + q.z * 0.017));
      rgb = [30 * v, 82 * v, 62 * v];                          // low scrub / fields
    } else if (q.hMid < 78) {
      const v = (0.78 + hash * 0.4) * (0.9 + 0.2 * Math.cos(q.x * 0.013 - q.z * 0.019));
      rgb = [22 * v, 68 * v, 56 * v];                          // forest
    } else {
      const v = 0.78 + hash * 0.42;
      rgb = [70 * v, 76 * v, 94 * v];                          // bare rock
    }
    // Slope shading: faces tilted toward the moon catch a little light.
    const slope = clamp(((q.h10 - q.h00) + (q.h11 - q.h01)) / (q.step * 1.4), -0.4, 0.4);
    rgb = rgb.map(v => clamp(v * (1 + slope * 0.55) * (1 - dark * 0.22), 0, 255));
    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y); ctx.lineTo(p10.x, p10.y);
    ctx.lineTo(p11.x, p11.y); ctx.lineTo(p01.x, p01.y);
    ctx.closePath();
    ctx.fillStyle = fogged(rgb, q.dCam, dark);
    ctx.fill();
    // Hairline overlap kills seams between quads.
    ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1; ctx.stroke();
  }
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
}

function drawRunway(ctx, t) {
  const rw = WORLD.runway;
  const corners = [
    project(rw.x - rw.halfWid, rw.y + 0.4, rw.z - rw.halfLen),
    project(rw.x + rw.halfWid, rw.y + 0.4, rw.z - rw.halfLen),
    project(rw.x + rw.halfWid, rw.y + 0.4, rw.z + rw.halfLen),
    project(rw.x - rw.halfWid, rw.y + 0.4, rw.z + rw.halfLen),
  ];
  if (corners.some(p => !p)) return;
  poly(ctx, corners, '#232a38');
  // Centreline dashes and threshold bars.
  ctx.fillStyle = 'rgba(240,244,255,0.85)';
  for (let z = -rw.halfLen + 26; z < rw.halfLen - 20; z += 52) {
    const a = project(rw.x - 1.1, rw.y + 0.55, z), b = project(rw.x + 1.1, rw.y + 0.55, z);
    const c = project(rw.x + 1.1, rw.y + 0.55, z + 26), d = project(rw.x - 1.1, rw.y + 0.55, z + 26);
    if (a && b && c && d) poly(ctx, [a, b, c, d], 'rgba(240,244,255,0.8)');
  }
  for (const endZ of [-rw.halfLen + 8, rw.halfLen - 30]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const x = rw.x + i * 6.4;
      const a = project(x - 1.6, rw.y + 0.55, endZ), b = project(x + 1.6, rw.y + 0.55, endZ);
      const c = project(x + 1.6, rw.y + 0.55, endZ + 22), d = project(x - 1.6, rw.y + 0.55, endZ + 22);
      if (a && b && c && d) poly(ctx, [a, b, c, d], 'rgba(240,244,255,0.85)');
    }
  }
  // Edge lights with halos; green threshold, red far end, amber PAPI pair.
  for (const L of RUNWAY_LIGHTS) {
    const p = project(L.x, rw.y + 1.2, L.z);
    if (!p) continue;
    const r = clamp(2.6 * p.s * 0.14, 1, 5);
    const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4.2);
    halo.addColorStop(0, 'rgba(255,205,120,0.75)');
    halo.addColorStop(1, 'rgba(255,205,120,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(p.x - r * 4.2, p.y - r * 4.2, r * 8.4, r * 8.4);
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.55, 0, TAU);
    ctx.fillStyle = '#ffe2ae'; ctx.fill();
  }
  const home = !currentTarget();
  if (home) { // sequenced approach flashers when you are due home
    for (let i = 0; i < 5; i++) {
      const z = rw.z - rw.halfLen - 40 - i * 55;
      const p = project(rw.x, Math.max(2, heightAt(rw.x, z)) + 2, z);
      if (!p) continue;
      const on = (Math.floor(t * 2.4) + i) % 5 === 0;
      ctx.beginPath(); ctx.arc(p.x, p.y, on ? 4.5 : 1.6, 0, TAU);
      ctx.fillStyle = on ? '#ffffff' : 'rgba(180,200,235,0.5)'; ctx.fill();
    }
  }
}

// One billboarded object list, painter-sorted: villages, palms, boats,
// lighthouses, the drop ring, cargo and particles.
function drawObjects(ctx, t) {
  const items = [];
  const push = (x, y, z, draw) => {
    const d = Math.hypot(x - CAM.x, z - CAM.z);
    if (d < 3600) items.push({ d, draw });
  };
  for (const hse of HOUSES) push(hse.x, hse.y, hse.z, () => drawHouse(ctx, hse, t));
  for (const tr of TREES) push(tr.x, tr.y, tr.z, () => drawTree(ctx, tr));
  for (const b of BOATS) push(b.x, 0, b.z, () => drawBoat(ctx, b, t));
  for (const isl of ISLANDS) push(isl.lampX, isl.lampY, isl.lampZ, () => drawLighthouse(ctx, isl, t));
  items.sort((a, b) => b.d - a.d);
  for (const it of items) it.draw();

  drawTarget(ctx, t);
  for (const c of S.cargo) drawCargo(ctx, c, t);
  drawParticles(ctx);
  drawClouds(ctx, t);
}

function drawHouse(ctx, hse, t) {
  const p = project(hse.x, hse.y, hse.z);
  if (!p) return;
  const w = hse.size * p.s * 0.17, h = w * 0.78;
  if (w < 1.2) { // far away: just the lit window dot
    ctx.fillStyle = `rgba(255,196,107,${0.5 * hse.lit})`;
    ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
    return;
  }
  ctx.fillStyle = fogged([38, 42, 62], p.z, S.route.dark);
  ctx.fillRect(p.x - w / 2, p.y - h, w, h);
  ctx.beginPath(); // roof
  ctx.moveTo(p.x - w * 0.62, p.y - h);
  ctx.lineTo(p.x, p.y - h * 1.55);
  ctx.lineTo(p.x + w * 0.62, p.y - h);
  ctx.closePath();
  ctx.fillStyle = fogged([84, 48, 52], p.z, S.route.dark);
  ctx.fill();
  // Lit windows, a couple flickering like someone is still awake.
  const flick = 0.85 + 0.15 * Math.sin(t * 7 + hse.x);
  ctx.fillStyle = `rgba(255,205,120,${hse.lit * flick})`;
  const ww = Math.max(1.4, w * 0.16), wh = Math.max(1.6, h * 0.24);
  ctx.fillRect(p.x - w * 0.32, p.y - h * 0.66, ww, wh);
  ctx.fillRect(p.x + w * 0.14, p.y - h * 0.66, ww, wh);
  if (hse.lit > 0.75) ctx.fillRect(p.x - w * 0.08, p.y - h * 0.34, ww, wh);
}

function drawTree(ctx, tr) {
  const p = project(tr.x, tr.y, tr.z);
  if (!p) return;
  const h = tr.size * p.s * 0.16;
  if (h < 1.5) return;
  const w = h * 0.42;
  ctx.fillStyle = fogged([16, 52, 44], p.z, S.route.dark);
  ctx.beginPath();
  ctx.moveTo(p.x - w, p.y); ctx.lineTo(p.x, p.y - h); ctx.lineTo(p.x + w, p.y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = fogged([24, 70, 54], p.z, S.route.dark);
  ctx.beginPath();
  ctx.moveTo(p.x - w * 0.7, p.y - h * 0.42); ctx.lineTo(p.x, p.y - h * 1.18); ctx.lineTo(p.x + w * 0.7, p.y - h * 0.42);
  ctx.closePath(); ctx.fill();
}

function drawBoat(ctx, b, t) {
  const bob = Math.sin(t * 0.9 + b.phase) * 0.7;
  const p = project(b.x, bob, b.z);
  if (!p) return;
  const w = 26 * p.s * 0.11;
  if (w < 2) return;
  ctx.fillStyle = fogged([30, 36, 54], p.z, S.route.dark);
  ctx.beginPath();
  ctx.moveTo(p.x - w, p.y); ctx.lineTo(p.x + w, p.y);
  ctx.lineTo(p.x + w * 0.62, p.y + w * 0.22); ctx.lineTo(p.x - w * 0.62, p.y + w * 0.22);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(200,216,245,0.6)'; ctx.lineWidth = Math.max(1, w * 0.05);
  ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - w * 0.95); ctx.stroke();
  // Anchor light, doubled in the water.
  ctx.beginPath(); ctx.arc(p.x, p.y - w * 0.95, Math.max(1.2, w * 0.07), 0, TAU);
  ctx.fillStyle = '#ffe2ae'; ctx.fill();
  ctx.globalAlpha = 0.35;
  ctx.beginPath(); ctx.ellipse(p.x, p.y + w * 0.42, w * 0.3, w * 0.08, 0, 0, TAU);
  ctx.fillStyle = '#ffc46b'; ctx.fill();
  ctx.globalAlpha = 1;
}

function drawLighthouse(ctx, isl, t) {
  const p = project(isl.lampX, isl.lampY, isl.lampZ);
  if (!p) return;
  const h = 64 * p.s * 0.11, w = Math.max(2, 11 * p.s * 0.11);
  if (h < 3) { // distant lamp: a coloured spark on the dark
    ctx.beginPath(); ctx.arc(p.x, p.y - 4, 2.4, 0, TAU);
    ctx.fillStyle = isl.lamp; ctx.fill();
    return;
  }
  // Rotating beam first, so the tower draws over its root.
  const beamA = t * 0.55 + isl.x * 0.001;
  const lampY = p.y - h;
  for (const dir of [0, Math.PI]) {
    const a = beamA + dir;
    const rel = Math.cos(a - CAM.heading);
    if (rel < -0.25) continue;
    const len = h * 7.5;
    const ex = p.x + Math.sin(a - CAM.heading) * len;
    const ey = lampY + Math.sin(a * 0.0) * 0 + len * 0.055;
    const grad = ctx.createLinearGradient(p.x, lampY, ex, ey);
    grad.addColorStop(0, 'rgba(255,240,200,0.34)');
    grad.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.beginPath();
    ctx.moveTo(p.x, lampY);
    ctx.lineTo(ex, ey - len * 0.075);
    ctx.lineTo(ex, ey + len * 0.075);
    ctx.closePath();
    ctx.fillStyle = grad; ctx.fill();
  }
  // Striped tower.
  for (let i = 0; i < 4; i++) {
    const y0 = p.y - (h * i) / 4, y1 = p.y - (h * (i + 1)) / 4;
    const w0 = w * (1 - i * 0.11), w1 = w * (1 - (i + 1) * 0.11);
    ctx.beginPath();
    ctx.moveTo(p.x - w0 / 2, y0); ctx.lineTo(p.x + w0 / 2, y0);
    ctx.lineTo(p.x + w1 / 2, y1); ctx.lineTo(p.x - w1 / 2, y1);
    ctx.closePath();
    ctx.fillStyle = i % 2 ? fogged([196, 84, 72], p.z, S.route.dark)
                          : fogged([232, 230, 222], p.z, S.route.dark);
    ctx.fill();
  }
  // Lamp room and glow.
  const halo = ctx.createRadialGradient(p.x, lampY, 0, p.x, lampY, h * 0.85);
  halo.addColorStop(0, 'rgba(255,238,190,0.85)');
  halo.addColorStop(0.3, 'rgba(255,214,140,0.28)');
  halo.addColorStop(1, 'rgba(255,214,140,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(p.x - h * 0.85, lampY - h * 0.85, h * 1.7, h * 1.7);
  ctx.fillStyle = '#2a3049';
  ctx.fillRect(p.x - w * 0.34, lampY - h * 0.09, w * 0.68, h * 0.09);
  ctx.beginPath(); ctx.arc(p.x, lampY - h * 0.02, Math.max(2, w * 0.24), 0, TAU);
  ctx.fillStyle = isl.lamp; ctx.fill();
}

function drawTarget(ctx, t) {
  const target = currentTarget();
  if (!target) return;
  const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
  // Ground ring, drawn as a projected ellipse of segments.
  for (const [radius, alpha, width] of [[95, 0.85, 3], [48, 0.95, 3.5]]) {
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * TAU;
      const p = project(target.dropX + Math.cos(a) * radius,
                        target.dropY + 1.2,
                        target.dropZ + Math.sin(a) * radius);
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; }
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = `rgba(255,214,140,${alpha * (0.65 + pulse * 0.35)})`;
    ctx.lineWidth = width; ctx.stroke();
  }
  // Light pillar so the drop zone reads from miles out.
  const base = project(target.dropX, target.dropY, target.dropZ);
  const top = project(target.dropX, target.dropY + 210, target.dropZ);
  if (base && top) {
    const grad = ctx.createLinearGradient(base.x, base.y, top.x, top.y);
    grad.addColorStop(0, `rgba(255,214,140,${0.34 + pulse * 0.14})`);
    grad.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = clamp(900 / base.z, 2, 26);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    // Floating diamond marker.
    const bobY = top.y + Math.sin(t * 2.4) * 5;
    ctx.beginPath();
    ctx.moveTo(top.x, bobY - 11); ctx.lineTo(top.x + 8, bobY);
    ctx.lineTo(top.x, bobY + 11); ctx.lineTo(top.x - 8, bobY);
    ctx.closePath();
    ctx.fillStyle = '#ffd98a'; ctx.fill();
    ctx.strokeStyle = 'rgba(60,36,8,0.8)'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  // Predicted satchel landing cross: green inside the ring, amber outside.
  const pred = predictedDropPoint();
  if (pred) {
    const pp = project(pred.x, pred.y + 1.5, pred.z);
    if (pp) {
      const err = Math.hypot(pred.x - target.dropX, pred.z - target.dropZ);
      const col = err <= 95 ? '#9fe8b0' : err <= 270 ? '#ffd98a' : 'rgba(234,242,255,0.75)';
      const r = clamp(160 / pp.z, 5, 15);
      ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pp.x - r, pp.y); ctx.lineTo(pp.x + r, pp.y);
      ctx.moveTo(pp.x, pp.y - r * 0.55); ctx.lineTo(pp.x, pp.y + r * 0.55);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(pp.x, pp.y, r * 0.62, 0, TAU);
      ctx.strokeStyle = col; ctx.lineWidth = 1.3; ctx.stroke();
    }
  }
}

function drawCargo(ctx, c, t) {
  const p = project(c.x, c.y, c.z);
  if (!p) return;
  const s = clamp(p.s * 0.11, 0.35, 2.4);
  if (c.chute > 0.05 && !c.landed) {
    // Canopy: a striped dome that breathes as it falls.
    const w = 30 * s * c.chute, h = 13 * s * c.chute;
    const sway = Math.sin(t * 2.1 + c.x * 0.01) * 3 * s;
    ctx.beginPath();
    ctx.ellipse(p.x + sway, p.y - 20 * s, w, h, 0, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = '#e8e2d2'; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#c8543f';
    for (let i = -2; i <= 2; i += 2) ctx.fillRect(p.x + sway + i * w * 0.34 - w * 0.17, p.y - 20 * s - h, w * 0.34, h);
    ctx.restore();
    ctx.strokeStyle = 'rgba(235,240,255,0.75)'; ctx.lineWidth = 1;
    for (const fx of [-0.92, -0.4, 0.4, 0.92]) {
      ctx.beginPath();
      ctx.moveTo(p.x + sway + fx * w, p.y - 20 * s);
      ctx.lineTo(p.x, p.y - 4 * s);
      ctx.stroke();
    }
  }
  // The satchel itself: canvas bag, leather flap, red mail stripe.
  const w = 11 * s, h = 9 * s;
  ctx.fillStyle = '#8a6b45';
  ctx.fillRect(p.x - w / 2, p.y - h, w, h);
  ctx.fillStyle = '#6d5233';
  ctx.fillRect(p.x - w / 2, p.y - h, w, h * 0.38);
  ctx.fillStyle = '#c8543f';
  ctx.fillRect(p.x - w / 2, p.y - h * 0.52, w, h * 0.16);
  if (c.landed && c.scored && c.distance !== undefined && c.distance <= 270) {
    ctx.beginPath(); ctx.arc(p.x, p.y - h - 7 * s, 2.6 * s, 0, TAU);
    ctx.fillStyle = '#ffd98a'; ctx.fill();
  }
}

function drawParticles(ctx) {
  for (const p of S.particles) {
    const pr = project(p.x, p.y, p.z);
    if (!pr) continue;
    const a = clamp(p.life / p.maxLife, 0, 1);
    ctx.globalAlpha = a * 0.9;
    ctx.fillStyle = p.color;
    const r = clamp(p.size * pr.s * 0.09, 0.7, 7);
    ctx.beginPath(); ctx.arc(pr.x, pr.y, r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawClouds(ctx, t) {
  const dark = S.route.dark;
  const sorted = CLOUDS
    .map(c => ({ c, d: Math.hypot(c.x - CAM.x, c.z - CAM.z) }))
    .filter(o => o.d < 5200)
    .sort((a, b) => b.d - a.d);
  for (const { c } of sorted) {
    const drift = (t * (2 + S.route.wind.x * 0.4)) % 9400;
    const p = project(c.x + drift * 0.12, c.y, c.z);
    if (!p) continue;
    const w = c.size * p.s * 0.11;
    if (w < 8) continue;
    const base = mixc([120, 138, 178], [38, 48, 82], dark * 0.8 + c.shade * 0.2);
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = base;
    for (const [ox, oy, s] of [[0, 0, 1], [-0.45, 0.08, 0.7], [0.48, 0.06, 0.76], [0.1, -0.16, 0.62]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * w, p.y + oy * w * 0.32, w * 0.52 * s, w * 0.17 * s, 0, 0, TAU);
      ctx.fill();
    }
    // Moonlit top edge.
    ctx.globalAlpha = 0.20;
    ctx.fillStyle = '#dfeaff';
    ctx.beginPath();
    ctx.ellipse(p.x + w * 0.08, p.y - w * 0.13, w * 0.42, w * 0.075, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

// Rain streaks on the storm route, angled by the wind.
function drawRain(ctx, t) {
  if (S.route.id !== 3 || S.mode !== 'fly') return;
  const wind = windAt(t);
  ctx.strokeStyle = 'rgba(190,216,255,0.4)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let i = 0; i < 130; i++) {
    const seed = i * 137.5;
    const x = ((seed * 7.3 + t * (wind.x * 26 - 60)) % (VIEW.w + 80) + VIEW.w + 80) % (VIEW.w + 80) - 40;
    const y = ((seed * 3.1 + t * 640) % (VIEW.h + 60)) - 30;
    ctx.moveTo(x, y);
    ctx.lineTo(x - wind.x * 0.9, y + 15);
  }
  ctx.stroke();
}

// The mail plane, drawn from behind for chase/orbit: high wing, striped
// fuselage, spinning prop disc, blinking nav lights, satchel in the rack.
function drawPlane(ctx, t) {
  if (CAM.mode === 1 || CAM.mode === 2) return;
  const p = project(S.x, S.y, S.z);
  if (!p) return;
  const s = clamp(p.s * 0.115, 0.5, 3.2);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(-S.roll * 0.82);
  const W = 118 * s; // wingspan on screen
  // Tailplane and fin.
  ctx.fillStyle = '#31456e';
  ctx.beginPath();
  ctx.moveTo(-W * 0.21, 16 * s); ctx.lineTo(W * 0.21, 16 * s);
  ctx.lineTo(W * 0.15, 25 * s); ctx.lineTo(-W * 0.15, 25 * s);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-3.4 * s, 22 * s); ctx.lineTo(0, -13 * s); ctx.lineTo(3.4 * s, 22 * s);
  ctx.closePath();
  ctx.fillStyle = '#c8543f'; ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(0, -6 * s, 2.6 * s, 0, TAU); ctx.fill();
  // Main wing with slight dihedral and amber tips.
  ctx.beginPath();
  ctx.moveTo(-W / 2, -4 * s); ctx.lineTo(-W * 0.10, -11 * s);
  ctx.lineTo(W * 0.10, -11 * s); ctx.lineTo(W / 2, -4 * s);
  ctx.lineTo(W / 2, 1.5 * s); ctx.lineTo(W * 0.10, -4 * s);
  ctx.lineTo(-W * 0.10, -4 * s); ctx.lineTo(-W / 2, 1.5 * s);
  ctx.closePath();
  const wingGrad = ctx.createLinearGradient(0, -12 * s, 0, 3 * s);
  wingGrad.addColorStop(0, '#7e97c4'); wingGrad.addColorStop(1, '#3c5484');
  ctx.fillStyle = wingGrad; ctx.fill();
  ctx.fillStyle = '#ffc46b';
  ctx.fillRect(-W / 2, -4.6 * s, W * 0.07, 6.4 * s);
  ctx.fillRect(W / 2 - W * 0.07, -4.6 * s, W * 0.07, 6.4 * s);
  // Wing struts.
  ctx.strokeStyle = 'rgba(24,34,58,0.85)'; ctx.lineWidth = 1.8 * s;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 6 * s, 9 * s); ctx.lineTo(side * W * 0.30, -3 * s);
    ctx.stroke();
  }
  // Fuselage.
  const body = ctx.createLinearGradient(-9 * s, 0, 9 * s, 0);
  body.addColorStop(0, '#42598a'); body.addColorStop(0.5, '#93a9d2'); body.addColorStop(1, '#42598a');
  ctx.beginPath();
  ctx.ellipse(0, 3 * s, 9.5 * s, 21 * s, 0, 0, TAU);
  ctx.fillStyle = body; ctx.fill();
  ctx.fillStyle = '#c8543f';
  ctx.fillRect(-9.5 * s, 8 * s, 19 * s, 4.6 * s);
  // Canopy glass with moon glint.
  ctx.beginPath(); ctx.ellipse(0, -6 * s, 6.4 * s, 9 * s, 0, 0, TAU);
  ctx.fillStyle = 'rgba(150,200,240,0.9)'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(-2.2 * s, -10 * s, 2.2 * s, 4.4 * s, -0.4, 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();
  // Mail satchel slung under the belly while any remain.
  if (S.satchels > 0 && !S.onGround) {
    ctx.fillStyle = '#8a6b45';
    ctx.fillRect(-5.5 * s, 15 * s, 11 * s, 8 * s);
    ctx.fillStyle = '#c8543f';
    ctx.fillRect(-5.5 * s, 18.4 * s, 11 * s, 1.8 * s);
  }
  // Prop disc ahead of the nose (seen edge-on from behind as a shimmer).
  if (S.throttle > 0.03 || S.speed > 6) {
    ctx.globalAlpha = 0.16 + S.throttle * 0.14;
    ctx.beginPath(); ctx.ellipse(0, -19 * s, 24 * s, 3.4 * s, 0, 0, TAU);
    ctx.fillStyle = '#dfeaff'; ctx.fill();
    ctx.globalAlpha = 1;
  }
  // Nav lights: red port, green starboard, white tail strobe.
  const blink = (t % 1.15) < 0.09;
  ctx.beginPath(); ctx.arc(-W / 2, -1.5 * s, 2.7 * s, 0, TAU);
  ctx.fillStyle = '#ff5a4e'; ctx.fill();
  ctx.beginPath(); ctx.arc(W / 2, -1.5 * s, 2.7 * s, 0, TAU);
  ctx.fillStyle = '#5aff8a'; ctx.fill();
  if (blink) {
    ctx.beginPath(); ctx.arc(0, 24 * s, 3.4 * s, 0, TAU);
    ctx.fillStyle = '#ffffff'; ctx.fill();
  }
  ctx.restore();
}

// Cockpit furniture for camera 1: glareshield, yoke that moves with input,
// and a little brass compass ball. Gauges themselves live in hud.js.
function drawCockpit(ctx, input) {
  if (CAM.mode !== 1) return;
  const w = VIEW.w, h = VIEW.h;
  ctx.save();
  // Windscreen posts.
  ctx.fillStyle = '#141c30';
  ctx.beginPath();
  ctx.moveTo(0, h); ctx.lineTo(0, h * 0.30); ctx.lineTo(w * 0.075, h * 0.66); ctx.lineTo(w * 0.10, h);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w, h); ctx.lineTo(w, h * 0.30); ctx.lineTo(w * 0.925, h * 0.66); ctx.lineTo(w * 0.90, h);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, w, h * 0.045);
  // Glareshield + panel.
  const panelGrad = ctx.createLinearGradient(0, h * 0.70, 0, h);
  panelGrad.addColorStop(0, '#232f4d'); panelGrad.addColorStop(1, '#0d1526');
  ctx.beginPath();
  ctx.moveTo(w * 0.06, h);
  ctx.lineTo(w * 0.10, h * 0.76);
  ctx.quadraticCurveTo(w * 0.5, h * 0.685, w * 0.90, h * 0.76);
  ctx.lineTo(w * 0.94, h);
  ctx.closePath();
  ctx.fillStyle = panelGrad; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,107,0.35)'; ctx.lineWidth = 1.6; ctx.stroke();
  // Yoke.
  const yokeX = w * 0.5 + input.roll * w * 0.018;
  const yokeY = h * 0.945 - input.pitch * h * 0.018;
  ctx.save();
  ctx.translate(yokeX, yokeY);
  ctx.rotate(input.roll * 0.55);
  ctx.strokeStyle = '#0a101f'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-w * 0.085, 0); ctx.quadraticCurveTo(0, h * 0.035, w * 0.085, 0); ctx.stroke();
  ctx.strokeStyle = '#31456e'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(-w * 0.085, 0); ctx.quadraticCurveTo(0, h * 0.035, w * 0.085, 0); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, h * 0.012, 12, 0, TAU);
  ctx.fillStyle = '#c8543f'; ctx.fill();
  ctx.restore();
  ctx.restore();
}

function render(ctx, t, input) {
  drawSky(ctx, t);
  drawGround(ctx, t);
  drawRunway(ctx, t);
  drawObjects(ctx, t);
  drawPlane(ctx, t);
  drawRain(ctx, t);
  drawCockpit(ctx, input);
  // Vignette to seat the eye in the frame.
  const vg = ctx.createRadialGradient(VIEW.w / 2, VIEW.h / 2, VIEW.h * 0.42, VIEW.w / 2, VIEW.h / 2, VIEW.h * 0.95);
  vg.addColorStop(0, 'rgba(2,6,16,0)');
  vg.addColorStop(1, 'rgba(2,6,16,0.42)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
}
