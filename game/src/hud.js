// hud.js — the lit instrument panel and mission readouts drawn over the
// chase view: airspeed, altimeter and heading dials with amber backlight,
// a compass tape, fuel and hull bars, parcel count, the current delivery
// card, a miniature archipelago chart, and warnings that flash like real
// annunciators. Everything is canvas-drawn so screenshots show one scene.
import { headingDegrees, compassPoint, angleDelta } from './flight.js';
import { ISLANDS, HOME, distanceTo, bearingTo } from './world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const AMBER = '#ffb84d';
const CREAM = '#f4e9d4';
const DIM = '#c9b896';

function panel(ctx, x, y, w, h, radius = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = 'rgba(8,15,32,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,77,0.4)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

// One round gauge: bezel, lit face, tick ring, needle, digital readout.
function gauge(ctx, cx, cy, r, { label, value, min, max, unit, format, redFrom, ticks = 10 }) {
  const glow = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.25);
  glow.addColorStop(0, 'rgba(255,184,77,0.20)');
  glow.addColorStop(1, 'rgba(255,184,77,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#101c36';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#8a6a34';
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255,217,138,0.65)';
  ctx.beginPath();
  ctx.arc(cx, cy, r - 3.5, 0, Math.PI * 2);
  ctx.stroke();

  const start = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  const frac = clamp((value - min) / (max - min), 0, 1);
  if (redFrom !== undefined) {
    const redFrac = clamp((redFrom - min) / (max - min), 0, 1);
    ctx.beginPath();
    ctx.arc(cx, cy, r - 8, start + sweep * redFrac, start + sweep);
    ctx.strokeStyle = 'rgba(255,84,64,0.85)';
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.fillStyle = DIM;
  ctx.font = `${Math.max(9, r * 0.21)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= ticks; i++) {
    const a = start + sweep * (i / ticks);
    const inner = i % 5 === 0 ? r - 15 : r - 11;
    ctx.strokeStyle = 'rgba(244,233,212,0.8)';
    ctx.lineWidth = i % 5 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
    ctx.stroke();
    if (i % 5 === 0) {
      const tickValue = min + (max - min) * (i / ticks);
      ctx.fillText(String(Math.round(tickValue)), cx + Math.cos(a) * (r - 24), cy + Math.sin(a) * (r - 24));
    }
  }
  // Needle with a counterweight tail.
  const na = start + sweep * frac;
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(na) * r * 0.18, cy - Math.sin(na) * r * 0.18);
  ctx.lineTo(cx + Math.cos(na) * (r - 13), cy + Math.sin(na) * (r - 13));
  ctx.stroke();
  ctx.fillStyle = '#d8c49a';
  ctx.beginPath();
  ctx.arc(cx, cy, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.font = `600 ${Math.max(13, r * 0.34)}px Georgia, serif`;
  ctx.fillText(format(value), cx, cy + r * 0.46);
  ctx.fillStyle = DIM;
  ctx.font = `${Math.max(8.5, r * 0.19)}px Georgia, serif`;
  ctx.fillText(`${label} ${unit}`, cx, cy + r * 0.72);
}

// Compass tape across the top centre with the target bearing bug.
function compassTape(ctx, width, plane, targetBearingDeg) {
  const w = Math.min(460, width * 0.42);
  const x = width / 2 - w / 2;
  const y = 14;
  panel(ctx, x, y, w, 44, 10);
  const heading = headingDegrees(plane);
  const pxPerDeg = w / 110;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, w - 6, 38, 8);
  ctx.clip();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((Math.round(heading / 5) * 5 + d) % 360 + 360) % 360;
    const offset = ((deg - heading + 540) % 360) - 180;
    const tx = width / 2 + offset * pxPerDeg;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? CREAM : 'rgba(201,184,150,0.6)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(tx, y + 30);
    ctx.lineTo(tx, y + (major ? 20 : 25));
    ctx.stroke();
    if (major) {
      ctx.fillStyle = deg % 90 === 0 ? AMBER : CREAM;
      ctx.font = `${deg % 90 === 0 ? '600 ' : ''}13px Georgia, serif`;
      ctx.fillText(deg % 90 === 0 ? compassPoint(deg) : String(deg / 10).padStart(2, '0'), tx, y + 12);
    }
  }
  if (targetBearingDeg !== null && targetBearingDeg !== undefined) {
    const offset = ((targetBearingDeg - heading + 540) % 360) - 180;
    const bx = clamp(width / 2 + offset * pxPerDeg, x + 12, x + w - 12);
    ctx.fillStyle = '#7dffb0';
    ctx.beginPath();
    ctx.moveTo(bx, y + 40);
    ctx.lineTo(bx - 6, y + 31);
    ctx.lineTo(bx + 6, y + 31);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // Centre lubber line and digital heading.
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(width / 2, y + 44);
  ctx.lineTo(width / 2 - 7, y + 56);
  ctx.lineTo(width / 2 + 7, y + 56);
  ctx.closePath();
  ctx.fill();
  ctx.font = '600 15px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${String(Math.round(heading)).padStart(3, '0')}° ${compassPoint(heading)}`, width / 2, y + 70);
}

function bar(ctx, x, y, w, label, fraction, colour, warn) {
  ctx.fillStyle = DIM;
  ctx.font = '11px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y);
  const bx = x + 46;
  const bw = w - 46;
  ctx.beginPath();
  ctx.roundRect(bx, y - 6, bw, 12, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(bx + 1.5, y - 4.5, Math.max(0, (bw - 3) * clamp(fraction, 0, 1)), 9, 4.5);
  ctx.fillStyle = warn ? '#ff6a55' : colour;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(bx, y - 6, bw, 12, 6);
  ctx.stroke();
}

// Miniature chart of the archipelago, north up, plane as a lit arrow.
function miniChart(ctx, x, y, size, plane, target, routeDone) {
  panel(ctx, x, y, size, size + 24, 12);
  ctx.fillStyle = DIM;
  ctx.font = '11px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('ROUTE 7 CHART', x + 12, y + 15);
  ctx.fillStyle = AMBER;
  ctx.textAlign = 'right';
  ctx.fillText('N ↑', x + size - 12, y + 15);
  const scale = (size - 26) / 7600;
  const toMap = (wx, wz) => [x + size / 2 + wx * scale, y + 26 + size / 2 - wz * scale];
  for (const island of ISLANDS) {
    const [ix, iy] = toMap(island.x, island.z);
    const r = Math.max(4, island.radius * scale);
    const isTarget = target && island === target;
    const done = routeDone.has(island.name);
    ctx.beginPath();
    ctx.arc(ix, iy, r, 0, Math.PI * 2);
    ctx.fillStyle = isTarget ? 'rgba(255,184,77,0.5)' : done ? 'rgba(110,220,160,0.35)' : 'rgba(90,140,110,0.4)';
    ctx.fill();
    ctx.strokeStyle = isTarget ? AMBER : 'rgba(201,184,150,0.55)';
    ctx.lineWidth = isTarget ? 2 : 1;
    ctx.stroke();
    ctx.fillStyle = isTarget ? '#ffe2a8' : CREAM;
    ctx.beginPath();
    ctx.arc(ix, iy, 2.2, 0, Math.PI * 2);
    ctx.fill();
    if (island === HOME) {
      ctx.fillStyle = DIM;
      ctx.font = '10px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('HOME', ix, iy + r + 9);
    }
  }
  if (target) {
    const [tx, ty] = toMap(target.x, target.z);
    const [px, py] = toMap(plane.x, plane.z);
    ctx.strokeStyle = 'rgba(125,255,176,0.55)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const [px, py] = toMap(plane.x, plane.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#ffe2a8';
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5.5, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-5.5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// Delivery card: where to, what cargo, how far, and the phase of the job.
function missionCard(ctx, x, y, game) {
  const w = 268;
  panel(ctx, x, y, w, 118, 12);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = DIM;
  ctx.font = '11px Georgia, serif';
  ctx.fillText(game.phase === 'return' ? 'FINAL LEG' : `DELIVERY ${game.delivered + 1} OF ${game.route.length}`, x + 14, y + 17);
  ctx.fillStyle = CREAM;
  ctx.font = '600 19px Georgia, serif';
  const title = game.target ? game.target.name : 'Pulau Lentera';
  ctx.fillText(title, x + 14, y + 42);
  ctx.fillStyle = AMBER;
  ctx.font = 'italic 13.5px Georgia, serif';
  const cargo = game.phase === 'return' ? 'bring Si Kunang home' : `cargo: ${game.target.cargo}`;
  ctx.fillText(cargo, x + 14, y + 64);
  const dest = game.target || HOME;
  const dist = distanceTo(game.plane, dest);
  const bearing = ((bearingTo(game.plane, dest) * 180 / Math.PI) % 360 + 360) % 360;
  ctx.fillStyle = CREAM;
  ctx.font = '14px Georgia, serif';
  ctx.fillText(`${(dist / 1000).toFixed(2)} km · steer ${String(Math.round(bearing)).padStart(3, '0')}°`, x + 14, y + 86);
  ctx.fillStyle = '#7dffb0';
  ctx.font = '13px Georgia, serif';
  const instruction = {
    ring: 'Thread the glowing approach ring',
    drop: 'Drop the parcel in the village circle',
    return: 'Land on the home runway',
    refuel: 'Roll to a stop to refuel & reload',
  }[game.phase] || '';
  ctx.fillText(instruction, x + 14, y + 104);
}

// Score block, top right: score, parcels aboard, route clock, wind.
function scoreCard(ctx, width, game) {
  const w = 218;
  const x = width - w - 16;
  panel(ctx, x, 14, w, 104, 12);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = DIM;
  ctx.font = '11px Georgia, serif';
  ctx.fillText('SCORE', x + 14, 31);
  ctx.fillStyle = CREAM;
  ctx.font = '600 27px Georgia, serif';
  ctx.fillText(String(game.score).padStart(6, '0'), x + 14, 56);
  ctx.font = '13.5px Georgia, serif';
  ctx.fillStyle = AMBER;
  const parcels = '▣'.repeat(game.plane.parcels) + '▢'.repeat(Math.max(0, 3 - game.plane.parcels));
  ctx.fillText(`parcels ${parcels}`, x + 14, 82);
  const mins = Math.floor(game.elapsed / 60);
  const secs = Math.floor(game.elapsed % 60);
  ctx.fillStyle = DIM;
  ctx.textAlign = 'right';
  ctx.fillText(`${mins}:${String(secs).padStart(2, '0')}`, x + w - 14, 82);
  const windDeg = ((game.wind.direction * 180 / Math.PI) % 360 + 360) % 360;
  ctx.fillText(`wind ${String(Math.round(windDeg)).padStart(3, '0')}°/${game.wind.strength.toFixed(0)}`, x + w - 14, 102);
  ctx.textAlign = 'left';
  ctx.fillText(`delivered ${game.delivered}/${game.route.length}`, x + 14, 102);
}

function annunciators(ctx, width, height, game, time) {
  const warnings = [];
  if (game.plane.stalled && !game.plane.onGround) warnings.push(['STALL', '#ff5040']);
  if (game.plane.fuel < 22 && game.plane.engineOn) warnings.push(['LOW FUEL', '#ffb84d']);
  if (!game.plane.engineOn && !game.plane.onGround) warnings.push(['ENGINE OUT — GLIDE!', '#ff5040']);
  if (game.plane.hull < 45) warnings.push(['HULL DAMAGED', '#ff8a5c']);
  if (game.edgeWarning) warnings.push(['TURN BACK — OPEN SEA', '#ffb84d']);
  if (!game.plane.gearDown && game.plane.y < 150 && game.plane.verticalSpeed < -2 && !game.plane.onGround) {
    warnings.push(['GEAR UP', '#ffd98a']);
  }
  warnings.forEach(([text, colour], i) => {
    const flash = Math.sin(time * 7) > -0.25;
    const w = 250;
    const x = width / 2 - w / 2;
    const y = height * 0.2 + i * 40;
    ctx.globalAlpha = flash ? 1 : 0.45;
    panel(ctx, x, y, w, 32, 8);
    ctx.fillStyle = colour;
    ctx.font = '600 16px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, y + 17);
    ctx.globalAlpha = 1;
  });
}

// Direction arrow at screen edge pointing to the current objective when it
// is off-view, so the pilot is never lost over a dark sea.
function objectiveArrow(ctx, width, height, game) {
  const dest = game.phase === 'ring' && game.target ? game.target.ring
    : game.phase === 'drop' && game.target ? game.target.drop
    : (game.target || HOME);
  const relative = angleDelta(game.plane.heading, bearingTo(game.plane, dest));
  if (Math.abs(relative) < 0.62) return;
  const side = relative > 0 ? 1 : -1;
  const x = width / 2 + side * Math.min(width * 0.36, 470);
  const y = height * 0.42;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(side * Math.PI / 2 + clamp(relative - side * Math.PI / 2, -0.7, 0.7));
  ctx.fillStyle = 'rgba(125,255,176,0.92)';
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.lineTo(13, 12);
  ctx.lineTo(0, 5);
  ctx.lineTo(-13, 12);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#7dffb0';
  ctx.font = '13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${(distanceTo(game.plane, dest) / 1000).toFixed(1)} km`, x, y + 34);
}

export function drawHud(ctx, width, height, game, time) {
  const plane = game.plane;
  const dest = game.target || HOME;
  const targetBearing = ((bearingTo(plane, dest) * 180 / Math.PI) % 360 + 360) % 360;
  compassTape(ctx, width, plane, targetBearing);
  missionCard(ctx, 16, 14, game);
  scoreCard(ctx, width, game);
  objectiveArrow(ctx, width, height, game);

  // Bottom-left instrument cluster: speed, altitude, vertical speed.
  const r = clamp(Math.min(width, height) * 0.085, 44, 66);
  const baseY = height - r - 18;
  panel(ctx, 12, baseY - r - 12, r * 6 + 44, r * 2 + 24, 16);
  gauge(ctx, 24 + r, baseY, r, {
    label: 'SPEED', unit: 'km/h', min: 0, max: 360, redFrom: 300, ticks: 12,
    value: plane.speed * 3.6, format: (v) => String(Math.round(v)),
  });
  gauge(ctx, 36 + r * 3, baseY, r, {
    label: 'ALTITUDE', unit: 'm', min: 0, max: 1000, ticks: 10,
    value: plane.y, format: (v) => String(Math.round(v)),
  });
  gauge(ctx, 48 + r * 5, baseY, r, {
    label: 'CLIMB', unit: 'm/s', min: -20, max: 20, ticks: 8,
    value: clamp(plane.verticalSpeed, -20, 20),
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}`,
  });

  // Bottom-right: fuel, hull, throttle, configuration lights, chart above.
  const chartSize = clamp(Math.min(width, height) * 0.24, 132, 196);
  miniChart(ctx, width - chartSize - 16, height - chartSize - 132, chartSize, plane, game.target, game.routeDone);
  const bx = width - 252;
  const by = height - 104;
  panel(ctx, bx - 12, by - 16, 252, 104, 14);
  bar(ctx, bx, by, 228, 'FUEL', plane.fuel / 100, '#ffb84d', plane.fuel < 22);
  bar(ctx, bx, by + 26, 228, 'HULL', plane.hull / 100, '#7dffb0', plane.hull < 45);
  bar(ctx, bx, by + 52, 228, 'THR', plane.throttle, '#8ac6ff', false);
  ctx.font = '11.5px Georgia, serif';
  ctx.textAlign = 'left';
  const lights = [
    ['GEAR', plane.gearDown, '#7dffb0'],
    ['FLAPS', plane.flaps, '#8ac6ff'],
    ['LAMP', plane.lampOn, '#ffb84d'],
  ];
  lights.forEach(([label, on, colour], i) => {
    const lx = bx + i * 76;
    ctx.beginPath();
    ctx.arc(lx + 6, by + 76, 5, 0, Math.PI * 2);
    ctx.fillStyle = on ? colour : 'rgba(255,255,255,0.16)';
    ctx.fill();
    ctx.fillStyle = on ? CREAM : DIM;
    ctx.fillText(label, lx + 16, by + 77);
  });

  annunciators(ctx, width, height, game, time);

  if (game.paused) {
    ctx.fillStyle = 'rgba(4,8,20,0.55)';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = CREAM;
    ctx.font = '600 44px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('Paused — the lanterns wait', width / 2, height / 2 - 10);
    ctx.font = '17px Georgia, serif';
    ctx.fillStyle = DIM;
    ctx.fillText('Press P to resume · arrows pitch & bank · W/S throttle · Space drops', width / 2, height / 2 + 30);
  }
}
