// Lentera Post — instruments, objective guidance, menu and debrief.
//
// Everything the pilot reads is drawn here: a compass tape, airspeed and
// altitude tapes, an attitude ball, throttle/fuel/hull bars, a chart inset
// of the archipelago, an off-screen objective arrow, radio subtitles, and
// the menu / pause / results screens. Amber on deep blue, like a lamp-lit
// panel; warnings go red and blink.

'use strict';

const INK = '#eaf2ff', AMBER = '#ffc46b', DIM = 'rgba(190,210,245,0.72)';
const PANEL = 'rgba(7,14,32,0.58)', PANEL_EDGE = 'rgba(255,196,107,0.32)';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL; ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1.2; ctx.stroke();
}
function text(ctx, str, x, y, { size = 15, color = INK, align = 'left', weight = 600, spacing = 0 } = {}) {
  ctx.font = `${weight} ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (spacing && 'letterSpacing' in ctx) ctx.letterSpacing = spacing + 'px';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  if (spacing && 'letterSpacing' in ctx) ctx.letterSpacing = '0px';
}
function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
function fmtDist(m) {
  return m >= 1000 ? (m / 1000).toFixed(2) + ' km' : Math.round(m) + ' m';
}

// ---- In-flight HUD ----------------------------------------------------------
function drawHUD(ctx, t) {
  const w = VIEW.w, h = VIEW.h;
  drawCompass(ctx);
  drawTapes(ctx);
  drawAttitude(ctx);
  drawBars(ctx);
  drawObjective(ctx, t);
  drawChart(ctx, t);
  drawMessages(ctx, t);
  // Centre reticle + flight-path marker.
  ctx.strokeStyle = 'rgba(234,242,255,0.55)'; ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 16, h / 2); ctx.lineTo(w / 2 - 5, h / 2);
  ctx.moveTo(w / 2 + 5, h / 2); ctx.lineTo(w / 2 + 16, h / 2);
  ctx.moveTo(w / 2, h / 2 - 12); ctx.lineTo(w / 2, h / 2 - 4);
  ctx.stroke();
  if (!S.onGround && CAM.mode !== 3) {
    const fpmY = h / 2 + clamp(-S.vy * 3.2, -70, 70);
    ctx.strokeStyle = AMBER; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(w / 2, fpmY, 7, 0, TAU); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w / 2 - 15, fpmY); ctx.lineTo(w / 2 - 7, fpmY);
    ctx.moveTo(w / 2 + 7, fpmY); ctx.lineTo(w / 2 + 15, fpmY);
    ctx.stroke();
  }
  if (S.stall && !S.onGround && Math.floor(t * 3) % 2 === 0) {
    text(ctx, 'STALL', w / 2, h * 0.30, { size: 30, color: '#ff6a5e', align: 'center', weight: 800, spacing: 6 });
  }
  if (S.onGround && S.speed < ROTATE_SPEED && S.throttle > 0.4) {
    text(ctx, `Rotate at ${Math.round(ROTATE_SPEED * 1.94)} kt — pull ↑`, w / 2, h * 0.80,
      { size: 16, color: AMBER, align: 'center' });
  }
}

function drawCompass(ctx) {
  const w = VIEW.w, cx = w / 2, y = 34, half = 230;
  panel(ctx, cx - half - 12, 12, half * 2 + 24, 44, 12);
  const pxPerDeg = 4.6;
  const hdg = headingDeg(S.heading);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx - half, 16, half * 2, 36, 9); ctx.clip();
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((hdg + d) % 360 + 360) % 360;
    const x = cx + d * pxPerDeg;
    if (deg % 45 === 0) {
      text(ctx, compassPoint(deg * Math.PI / 180), x, 30, { size: 16, color: AMBER, align: 'center', weight: 800 });
    } else if (deg % 30 === 0) {
      text(ctx, String(deg / 10).padStart(2, '0'), x, 32, { size: 12, color: DIM, align: 'center' });
    } else {
      ctx.fillStyle = DIM; ctx.fillRect(x - 0.75, 42, 1.5, 6);
    }
  }
  // Objective bug on the tape.
  const obj = objectivePoint();
  const bearing = Math.atan2(obj.x - S.x, obj.z - S.z);
  const relDeg = angDiff(S.heading, bearing) * 180 / Math.PI;
  if (Math.abs(relDeg) <= 58) {
    const x = cx + relDeg * pxPerDeg;
    ctx.beginPath();
    ctx.moveTo(x, 50); ctx.lineTo(x - 6, 40); ctx.lineTo(x + 6, 40);
    ctx.closePath(); ctx.fillStyle = '#ffd98a'; ctx.fill();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(cx, 14); ctx.lineTo(cx - 7, 24); ctx.lineTo(cx + 7, 24);
  ctx.closePath(); ctx.fillStyle = INK; ctx.fill();
  text(ctx, `${String(hdg).padStart(3, '0')}°`, cx, 68, { size: 14, color: DIM, align: 'center' });
}

function tape(ctx, x, y, w, h, value, step, fmt, label, dangerBelow = null) {
  panel(ctx, x, y, w, h, 12);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 9); ctx.clip();
  const pxPerUnit = (h * 0.5) / (step * 2.2);
  const base = Math.round(value / step) * step;
  for (let v = base - step * 3; v <= base + step * 3; v += step) {
    const yy = y + h / 2 - (v - value) * pxPerUnit;
    if (yy < y + 8 || yy > y + h - 8) continue;
    const danger = dangerBelow !== null && v < dangerBelow;
    ctx.fillStyle = danger ? '#ff6a5e' : DIM;
    ctx.fillRect(x + w - 16, yy - 0.75, 10, 1.5);
    text(ctx, fmt(v), x + w - 22, yy, { size: 12.5, color: danger ? '#ff6a5e' : DIM, align: 'right' });
  }
  if (dangerBelow !== null) { // red arc below the safe value
    const yy = y + h / 2 - (dangerBelow - value) * pxPerUnit;
    ctx.fillStyle = 'rgba(255,90,78,0.30)';
    ctx.fillRect(x + w - 9, Math.max(y + 4, yy), 5, y + h - 4 - Math.max(y + 4, yy));
  }
  ctx.restore();
  // Readout box.
  ctx.beginPath(); ctx.roundRect(x + 6, y + h / 2 - 15, w - 12, 30, 7);
  ctx.fillStyle = 'rgba(10,20,44,0.92)'; ctx.fill();
  ctx.strokeStyle = AMBER; ctx.lineWidth = 1.4; ctx.stroke();
  text(ctx, fmt(Math.round(value)), x + w / 2, y + h / 2 + 1, { size: 17, align: 'center', weight: 800 });
  text(ctx, label, x + w / 2, y + 15, { size: 10.5, color: AMBER, align: 'center', weight: 700, spacing: 2 });
}

function drawTapes(ctx) {
  const h = VIEW.h;
  const knots = S.speed * 1.944;
  tape(ctx, 18, h * 0.30, 86, h * 0.40, knots, 10, v => String(Math.max(0, v)), 'KNOTS', STALL_SPEED * 1.944);
  const feet = S.y * 3.281;
  tape(ctx, VIEW.w - 104, h * 0.30, 86, h * 0.40, feet, 100, v => String(Math.max(0, v)), 'FEET');
  // Vertical speed, small, above the altimeter so the chart stays clear.
  const fpm = Math.round(S.vy * 196.85 / 50) * 50;
  panel(ctx, VIEW.w - 104, h * 0.30 - 50, 86, 40, 10);
  text(ctx, (fpm > 0 ? '+' : '') + fpm, VIEW.w - 61, h * 0.30 - 35, { size: 15, align: 'center', weight: 800, color: fpm < -700 ? '#ff6a5e' : INK });
  text(ctx, 'FT/MIN', VIEW.w - 61, h * 0.30 - 19, { size: 9.5, color: AMBER, align: 'center', weight: 700, spacing: 1.5 });
}

function drawAttitude(ctx) {
  const cx = 118, cy = VIEW.h - 96, r = 56;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-S.roll);
  const pitchPx = clamp(S.pitch * 130, -r, r);
  ctx.fillStyle = '#2c4a7e'; ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#4a3a28'; ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#ffd98a'; ctx.fillRect(-r * 1.6, pitchPx - 1.2, r * 3.2, 2.4);
  ctx.strokeStyle = 'rgba(234,242,255,0.75)'; ctx.lineWidth = 1.6;
  for (const a of [-20, -10, 10, 20]) {
    const yy = pitchPx - a * 2.27, len = Math.abs(a) === 10 ? 17 : 26;
    ctx.beginPath(); ctx.moveTo(-len, yy); ctx.lineTo(len, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 2; ctx.stroke();
  // Fixed aeroplane symbol.
  ctx.strokeStyle = AMBER; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy); ctx.lineTo(cx - 10, cy); ctx.lineTo(cx - 10, cy + 7);
  ctx.moveTo(cx + 30, cy); ctx.lineTo(cx + 10, cy); ctx.lineTo(cx + 10, cy + 7);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 3, 0, TAU); ctx.fillStyle = AMBER; ctx.fill();
}

function bar(ctx, x, y, w, label, frac, color, valueText) {
  text(ctx, label, x, y, { size: 10.5, color: AMBER, weight: 700, spacing: 1.6 });
  ctx.beginPath(); ctx.roundRect(x + 52, y - 6, w, 12, 6);
  ctx.fillStyle = 'rgba(120,150,205,0.22)'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x + 52, y - 6, Math.max(4, w * clamp(frac, 0, 1)), 12, 6);
  ctx.fillStyle = color; ctx.fill();
  text(ctx, valueText, x + 58 + w, y, { size: 12.5, weight: 700 });
}

function drawBars(ctx) {
  const x = 196, y = VIEW.h - 138;
  panel(ctx, x - 14, y - 22, 300, 128, 12);
  bar(ctx, x, y, 150, 'THR', S.throttle, '#ffd98a', Math.round(S.throttle * 100) + '%');
  bar(ctx, x, y + 30, 150, 'FUEL', S.fuel / 100, S.fuel < 18 ? '#ff6a5e' : '#8ad8ff', Math.round(S.fuel) + '%');
  bar(ctx, x, y + 60, 150, 'HULL', S.hull / 100, S.hull < 35 ? '#ff6a5e' : '#9fe8b0', Math.round(S.hull) + '%');
  const wind = windAt(S.time);
  const windKt = Math.round(Math.hypot(wind.x, wind.z) * 1.944);
  const windFrom = compassPoint(Math.atan2(-wind.x, -wind.z));
  text(ctx, `Wind ${windFrom} ${windKt} kt`, x, y + 90, { size: 12.5, color: DIM });
}

function drawObjective(ctx, t) {
  const obj = objectivePoint();
  const d = Math.hypot(obj.x - S.x, obj.z - S.z);
  const w = VIEW.w;
  panel(ctx, w / 2 - 215, 84, 430, 54, 12);
  const stops = S.route.stops.map((_, i) =>
    i < S.stopIdx ? '●' : i === S.stopIdx ? '◉' : '○').join(' ');
  text(ctx, obj.home ? '✦ RETURN HOME' : `✉ ${obj.name.toUpperCase()}`,
    w / 2, 102, { size: 16.5, color: AMBER, align: 'center', weight: 800, spacing: 1.2 });
  text(ctx, `${stops}   ${fmtDist(d)}   satchels ${S.satchels}   score ${S.score}   ${fmtTime(S.time)}`,
    w / 2, 124, { size: 13.5, color: DIM, align: 'center' });

  // Edge arrow when the objective is off-screen or behind.
  const p = project(obj.x, obj.y + 60, obj.z);
  const bearing = Math.atan2(obj.x - S.x, obj.z - S.z);
  const rel = angDiff(CAM.heading, bearing);
  const onScreen = p && p.x > 70 && p.x < w - 70 && p.y > 150 && p.y < VIEW.h - 70;
  if (!onScreen) {
    // Arrow pinned to an ellipse around the centre, pointing outward toward
    // the objective: rel 0 = ahead (up), +PI/2 = right, PI = behind (down).
    const cx = w / 2, cy = VIEW.h / 2;
    const ex = cx + Math.sin(rel) * (w * 0.40);
    const ey = cy - Math.cos(rel) * (VIEW.h * 0.31);
    ctx.save();
    ctx.translate(clamp(ex, 56, w - 56), clamp(ey, 176, VIEW.h - 96));
    ctx.rotate(Math.atan2(ey - cy, ex - cx));
    const pulse = 1 + 0.12 * Math.sin(t * 4);
    ctx.scale(pulse, pulse);
    ctx.beginPath();
    ctx.moveTo(17, 0); ctx.lineTo(-9, -11); ctx.lineTo(-4, 0); ctx.lineTo(-9, 11);
    ctx.closePath();
    ctx.fillStyle = '#ffd98a'; ctx.fill();
    ctx.strokeStyle = 'rgba(60,36,8,0.85)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.restore();
  } else if (p) {
    text(ctx, fmtDist(d), p.x, p.y - 34, { size: 13, color: '#ffd98a', align: 'center', weight: 800 });
  }
  // Drop cue from the simulated landing point, so it agrees with the cross
  // drawn on the ground: green means the satchel lands in the money.
  if (!obj.home && !S.onGround && d < 1500) {
    const pred = predictedDropPoint();
    if (pred) {
      const err = Math.hypot(pred.x - obj.x, pred.z - obj.z);
      if (err <= 270) {
        const cue = err <= 95 ? 'DROP — SPACE' : 'CLOSE — NUDGE THE CROSS IN';
        text(ctx, cue, w / 2, VIEW.h * 0.66,
          { size: 19, color: err <= 95 ? '#9fe8b0' : AMBER, align: 'center', weight: 800, spacing: 2 });
      }
    }
  }
}

function drawChart(ctx, t) {
  const size = 168, x = VIEW.w - size - 18, y = VIEW.h - size - 18;
  panel(ctx, x, y, size, size, 12);
  const scale = (size - 18) / (WORLD.bound * 2);
  const px = wx => x + size / 2 + wx * scale;
  const pz = wz => y + size / 2 - wz * scale;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, size - 6, size - 6, 10); ctx.clip();
  ctx.fillStyle = 'rgba(10,32,64,0.85)';
  ctx.fillRect(x, y, size, size);
  for (const isl of ISLANDS) {
    ctx.beginPath();
    ctx.ellipse(px(isl.x), pz(isl.z), isl.r * scale * 1.25, isl.r * scale * 1.25, 0, 0, TAU);
    ctx.fillStyle = isl.home ? 'rgba(255,196,107,0.34)' : 'rgba(52,110,92,0.75)';
    ctx.fill();
    ctx.beginPath(); ctx.arc(px(isl.lampX), pz(isl.lampZ), 2.2, 0, TAU);
    ctx.fillStyle = isl.lamp; ctx.fill();
  }
  // Route line through remaining stops.
  ctx.strokeStyle = 'rgba(255,217,138,0.65)'; ctx.lineWidth = 1.4;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(px(S.x), pz(S.z));
  for (let i = S.stopIdx; i < S.route.stops.length; i++) {
    const isl = ISLANDS[S.route.stops[i]];
    ctx.lineTo(px(isl.dropX), pz(isl.dropZ));
  }
  ctx.lineTo(px(0), pz(0));
  ctx.stroke();
  ctx.setLineDash([]);
  const obj = objectivePoint();
  const pulse = 4 + 2 * Math.sin(t * 4);
  ctx.beginPath(); ctx.arc(px(obj.x), pz(obj.z), pulse, 0, TAU);
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 1.8; ctx.stroke();
  // Own ship: a little dart, rotated to heading (north up).
  ctx.save();
  ctx.translate(px(S.x), pz(S.z));
  ctx.rotate(S.heading);
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6);
  ctx.closePath();
  ctx.fillStyle = INK; ctx.fill();
  ctx.restore();
  ctx.restore();
  text(ctx, 'N', x + size - 14, y + 14, { size: 11, color: AMBER, align: 'center', weight: 800 });
}

function drawMessages(ctx, t) {
  const w = VIEW.w;
  if (S.messageT > 0 && S.message) {
    ctx.globalAlpha = clamp(S.messageT / 0.6, 0, 1);
    panel(ctx, w / 2 - 330, VIEW.h - 74, 660, 42, 12);
    text(ctx, S.message, w / 2, VIEW.h - 52, { size: 16.5, align: 'center', weight: 700 });
    ctx.globalAlpha = 1;
  }
  if (S.radioT > 0 && S.radio) {
    ctx.globalAlpha = clamp(S.radioT / 0.8, 0, 1);
    text(ctx, '📻 ' + S.radio, 24, 40, { size: 14.5, color: '#bfe0ff', weight: 600 });
    ctx.globalAlpha = 1;
  }
  text(ctx, CAM_NAMES[CAM.mode] + ' cam · C', w - 24, 40, { size: 12.5, color: DIM, align: 'right' });
}

// ---- Screens ----------------------------------------------------------------
function drawMenu(ctx, t, selected) {
  const w = VIEW.w, h = VIEW.h;
  // Dim the live scene behind (menu flies an attract circuit — see main.js).
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(4,9,24,0.42)');
  g.addColorStop(0.6, 'rgba(4,9,24,0.18)');
  g.addColorStop(1, 'rgba(4,9,24,0.66)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);

  text(ctx, '✦  L E N T E R A   P O S T  ✦', w / 2, h * 0.155,
    { size: 54, color: '#fff3da', align: 'center', weight: 800, spacing: 2 });
  text(ctx, 'Night mail over the archipelago — drop the satchels, ride the wind, land by lamplight.',
    w / 2, h * 0.155 + 46, { size: 17.5, color: DIM, align: 'center' });

  const cardW = 330, cardH = 168, gap = 26;
  const totalW = cardW * 3 + gap * 2;
  ROUTES.forEach((route, i) => {
    const x = w / 2 - totalW / 2 + i * (cardW + gap);
    const y = h * 0.40;
    const active = i === selected;
    ctx.beginPath(); ctx.roundRect(x, y, cardW, cardH, 16);
    ctx.fillStyle = active ? 'rgba(24,38,74,0.92)' : 'rgba(7,14,32,0.78)';
    ctx.fill();
    ctx.strokeStyle = active ? AMBER : PANEL_EDGE;
    ctx.lineWidth = active ? 2.4 : 1.2; ctx.stroke();
    if (active) {
      const glow = ctx.createRadialGradient(x + cardW / 2, y, 10, x + cardW / 2, y, cardW * 0.75);
      glow.addColorStop(0, 'rgba(255,196,107,0.20)');
      glow.addColorStop(1, 'rgba(255,196,107,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 60, y - 70, cardW + 120, cardH + 90);
    }
    text(ctx, route.name, x + cardW / 2, y + 34, { size: 19, color: active ? '#ffd98a' : INK, align: 'center', weight: 800 });
    text(ctx, `${route.stops.length} islands · par ${fmtTime(route.par)}`, x + cardW / 2, y + 62,
      { size: 13.5, color: DIM, align: 'center' });
    wrapText(ctx, route.blurb, x + cardW / 2, y + 92, cardW - 44, 19, { size: 14, color: INK, align: 'center' });
    const best = bestScore(route.id);
    text(ctx, best ? `Best ${best}` : 'Not flown yet', x + cardW / 2, y + cardH - 24,
      { size: 13, color: best ? AMBER : DIM, align: 'center', weight: 700 });
    text(ctx, String(i + 1), x + 24, y + 26, { size: 15, color: AMBER, weight: 800 });
  });

  const blink = 0.72 + 0.28 * Math.sin(t * 3.4);
  panel(ctx, w / 2 - 150, h * 0.40 + 192, 300, 48, 24);
  ctx.globalAlpha = blink;
  text(ctx, 'ENTER — take off', w / 2, h * 0.40 + 217, { size: 21, color: '#ffd98a', align: 'center', weight: 800, spacing: 1.5 });
  ctx.globalAlpha = 1;
  text(ctx, 'W/S throttle · ↑↓ pitch · ←→ / A D bank · Q/E rudder · SPACE drop satchel · B brake',
    w / 2, h - 64, { size: 14.5, color: DIM, align: 'center' });
  text(ctx, 'C camera · P pause · R restart · V sound · or hold the mouse and drag to steer',
    w / 2, h - 38, { size: 14.5, color: DIM, align: 'center' });
}

function wrapText(ctx, str, cx, y, maxW, lineH, opts) {
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    ctx.font = `${opts.weight || 600} ${opts.size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, cx, yy, opts); yy += lineH; line = word;
    } else line = trial;
  }
  if (line) text(ctx, line, cx, yy, opts);
  return yy;
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(4,9,24,0.55)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  text(ctx, 'PAUSED', VIEW.w / 2, VIEW.h * 0.40, { size: 42, color: '#fff3da', align: 'center', weight: 800, spacing: 8 });
  text(ctx, 'The lamps wait. P or ESC to fly on · R restart · M menu', VIEW.w / 2, VIEW.h * 0.40 + 52,
    { size: 16, color: DIM, align: 'center' });
}

function drawDebrief(ctx, t) {
  const w = VIEW.w, h = VIEW.h, L = S.landing;
  ctx.fillStyle = 'rgba(4,9,24,0.52)';
  ctx.fillRect(0, 0, w, h);
  const bw = 620, bh = 430, x = w / 2 - bw / 2, y = h / 2 - bh / 2;
  panel(ctx, x, y, bw, bh, 20);
  const titles = {
    complete: '✦ ROUTE COMPLETE ✦',
    'landed-early': 'BACK ON THE STRIP',
    ditched: 'DITCHED, BUT AFLOAT',
    crashed: 'THE SEA KEEPS THE MAIL',
  };
  text(ctx, titles[L.kind] || 'SORTIE OVER', w / 2, y + 52,
    { size: 30, color: L.kind === 'complete' ? '#ffd98a' : INK, align: 'center', weight: 800, spacing: 1.5 });
  wrapText(ctx, L.text, w / 2, y + 96, bw - 110, 23, { size: 16, color: DIM, align: 'center' });

  const rows = [
    ['Satchels delivered', `${S.delivered} / ${S.route.stops.length}`],
    ['Best streak', S.bestCombo > 1 ? `${S.bestCombo} in a row` : '—'],
    ['Flight time', `${fmtTime(S.time)}  (par ${fmtTime(S.route.par)})`],
    ['Hull / fuel remaining', `${Math.round(S.hull)}% / ${Math.round(S.fuel)}%`],
  ];
  if (L.kind === 'complete') {
    rows.push(['Time bonus', '+' + L.timeBonus]);
    rows.push(['Care bonus (hull + fuel)', '+' + (L.hullBonus + L.fuelBonus)]);
    if (L.allBonus) rows.push(['Every lamp lit', '+' + L.allBonus]);
  }
  let ry = y + 150;
  for (const [k, v] of rows) {
    text(ctx, k, x + 64, ry, { size: 15.5, color: DIM });
    text(ctx, v, x + bw - 64, ry, { size: 15.5, align: 'right', weight: 800 });
    ry += 31;
  }
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(x + 64, ry + 2); ctx.lineTo(x + bw - 64, ry + 2); ctx.stroke();
  text(ctx, 'SCORE', x + 64, ry + 34, { size: 15, color: AMBER, weight: 800, spacing: 3 });
  text(ctx, String(S.score), x + bw - 64, ry + 34, { size: 30, color: '#ffd98a', align: 'right', weight: 800 });
  if (S.isBest && S.score > 0) {
    const pulse = 0.75 + 0.25 * Math.sin(t * 4);
    ctx.globalAlpha = pulse;
    text(ctx, '★ NEW BEST FOR THIS ROUTE ★', w / 2, ry + 66, { size: 14.5, color: '#9fe8b0', align: 'center', weight: 800, spacing: 1.5 });
    ctx.globalAlpha = 1;
  }
  text(ctx, 'ENTER fly again · 1/2/3 choose route · M menu', w / 2, y + bh - 30,
    { size: 14.5, color: DIM, align: 'center' });
}
