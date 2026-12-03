// Comet Circuit — all drawing. The world is rendered on one canvas with a
// camera that follows the player; the HUD lives in the DOM (see index.html).

import { track, trackBounds } from './track.js';

const TAU = Math.PI * 2;

// Deterministic decoration: trees, grandstands and tyre stacks placed once,
// off the asphalt, so the world looks the same every race.
function scatterDecorations() {
  const items = [];
  let seed = 20261202;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // A couple of fixed grandstands beside the hairpin and the far straight.
  items.push({ kind: 'stand', x: -60, y: 218, w: 110, h: 16, angle: 0 });
  items.push({ kind: 'stand', x: 312, y: 30, w: 70, h: 16, angle: 0 });
  for (let i = 0; i < 90; i++) {
    const x = trackBounds.minX - 30 + rnd() * (trackBounds.maxX - trackBounds.minX + 60);
    const y = trackBounds.minY - 30 + rnd() * (trackBounds.maxY - trackBounds.minY + 60);
    // Keep decorations off the road.
    let clear = true;
    for (let s = 0; s < track.count; s += 8) {
      const p = track.points[s];
      if (Math.hypot(p.x - x, p.y - y) < track.halfWidth + 16) { clear = false; break; }
    }
    if (clear) items.push({ kind: rnd() < 0.75 ? 'tree' : 'tyres', x, y, r: 4 + rnd() * 5 });
  }
  return items;
}

const decorations = scatterDecorations();

function drawCarShape(ctx, car, scale) {
  const def = car.def;
  const w = 5.4 * scale;
  const l = 10.6 * scale;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0.6, 1.2, l * 0.52, w * 0.62, 0, 0, TAU);
  ctx.fill();
  // Wheels (front pair steers visually).
  ctx.fillStyle = '#101418';
  const steer = car.steerVisual * 0.35;
  const wheelW = 1.5 * scale;
  const wheelL = 3.0 * scale;
  const wheelPos = [
    { x: l * 0.32, y: -w * 0.52, a: steer },
    { x: l * 0.32, y: w * 0.52, a: steer },
    { x: -l * 0.32, y: -w * 0.52, a: 0 },
    { x: -l * 0.32, y: w * 0.52, a: 0 },
  ];
  for (const wp of wheelPos) {
    ctx.save();
    ctx.translate(wp.x, wp.y);
    ctx.rotate(wp.a);
    ctx.fillRect(-wheelL / 2, -wheelW / 2, wheelL, wheelW);
    ctx.restore();
  }
  // Body: silhouette differs per car shape.
  ctx.fillStyle = def.color;
  ctx.strokeStyle = def.dark;
  ctx.lineWidth = 0.8 * scale;
  ctx.beginPath();
  if (def.shape === 'f1') {
    // Open-wheel single seater: narrow nose, wide rear wing.
    ctx.moveTo(l * 0.5, 0);
    ctx.lineTo(l * 0.28, -w * 0.34);
    ctx.lineTo(-l * 0.28, -w * 0.42);
    ctx.lineTo(-l * 0.5, -w * 0.46);
    ctx.lineTo(-l * 0.5, w * 0.46);
    ctx.lineTo(-l * 0.28, w * 0.42);
    ctx.lineTo(l * 0.28, w * 0.34);
    ctx.closePath();
  } else if (def.shape === 'hatch') {
    // Short hatchback: blunt nose, upright tail.
    ctx.moveTo(l * 0.46, 0);
    ctx.lineTo(l * 0.34, -w * 0.48);
    ctx.lineTo(-l * 0.42, -w * 0.5);
    ctx.lineTo(-l * 0.48, -w * 0.34);
    ctx.lineTo(-l * 0.48, w * 0.34);
    ctx.lineTo(-l * 0.42, w * 0.5);
    ctx.lineTo(l * 0.34, w * 0.48);
    ctx.closePath();
  } else if (def.shape === 'long') {
    // Long-nose GT: stretched bonnet, tapered tail.
    ctx.moveTo(l * 0.52, 0);
    ctx.lineTo(l * 0.3, -w * 0.4);
    ctx.lineTo(-l * 0.3, -w * 0.46);
    ctx.lineTo(-l * 0.5, -w * 0.28);
    ctx.lineTo(-l * 0.5, w * 0.28);
    ctx.lineTo(-l * 0.3, w * 0.46);
    ctx.lineTo(l * 0.3, w * 0.4);
    ctx.closePath();
  } else {
    // Player GT: balanced coupe with a centre stripe.
    ctx.moveTo(l * 0.5, 0);
    ctx.lineTo(l * 0.32, -w * 0.46);
    ctx.lineTo(-l * 0.3, -w * 0.5);
    ctx.lineTo(-l * 0.48, -w * 0.36);
    ctx.lineTo(-l * 0.48, w * 0.36);
    ctx.lineTo(-l * 0.3, w * 0.5);
    ctx.lineTo(l * 0.32, w * 0.46);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
  // Centre stripe on the player car.
  if (def.shape === 'gt') {
    ctx.fillStyle = def.accent;
    ctx.fillRect(-l * 0.42, -w * 0.12, l * 0.84, w * 0.24);
  }
  // Cockpit / windshield.
  ctx.fillStyle = '#0d1b2a';
  ctx.beginPath();
  ctx.ellipse(l * 0.02, 0, l * 0.2, w * 0.3, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(180,220,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(l * 0.14, 0, l * 0.07, w * 0.24, 0, 0, TAU);
  ctx.fill();
  // Rear wing.
  ctx.fillStyle = def.dark;
  ctx.fillRect(-l * 0.52, -w * 0.52, l * 0.07, w * 1.04);
  // Headlights.
  ctx.fillStyle = '#fff6c0';
  ctx.fillRect(l * 0.44, -w * 0.34, l * 0.05, w * 0.12);
  ctx.fillRect(l * 0.44, w * 0.22, l * 0.05, w * 0.12);
  ctx.restore();
}

function drawTrack(ctx, view) {
  const pts = track.points;
  const n = track.count;
  // Asphalt: one thick stroke along the centreline.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i <= n; i++) ctx.lineTo(pts[i % n].x, pts[i % n].y);
  ctx.strokeStyle = '#3a3f46';
  ctx.lineWidth = track.halfWidth * 2;
  ctx.stroke();
  // Lighter inner asphalt.
  ctx.strokeStyle = '#43484f';
  ctx.lineWidth = track.halfWidth * 2 - 6;
  ctx.stroke();
  // Edge lines.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const p = pts[i % n];
    const h = track.headings[i % n];
    const ox = -Math.sin(h) * (track.halfWidth - 1.6);
    const oy = Math.cos(h) * (track.halfWidth - 1.6);
    if (i === 0) ctx.moveTo(p.x + ox, p.y + oy); else ctx.lineTo(p.x + ox, p.y + oy);
  }
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const p = pts[i % n];
    const h = track.headings[i % n];
    const ox = -Math.sin(h) * (track.halfWidth - 1.6);
    const oy = Math.cos(h) * (track.halfWidth - 1.6);
    if (i === 0) ctx.moveTo(p.x - ox, p.y - oy); else ctx.lineTo(p.x - ox, p.y - oy);
  }
  ctx.stroke();
  // Dashed centre line.
  ctx.strokeStyle = 'rgba(255,214,64,0.85)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([10, 14]);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i <= n; i++) ctx.lineTo(pts[i % n].x, pts[i % n].y);
  ctx.stroke();
  ctx.setLineDash([]);
  // Red/white curbs on the tight corners: sample curvature and paint the
  // outside edge where the track turns hardest.
  for (let i = 0; i < n; i += 2) {
    const h0 = track.headings[(i - 6 + n) % n];
    const h1 = track.headings[(i + 6) % n];
    let turn = h1 - h0;
    while (turn > Math.PI) turn -= TAU;
    while (turn < -Math.PI) turn += TAU;
    if (Math.abs(turn) < 0.16) continue;
    const p = pts[i];
    const h = track.headings[i];
    const side = turn > 0 ? 1 : -1;
    const ox = -Math.sin(h) * track.halfWidth * side;
    const oy = Math.cos(h) * track.halfWidth * side;
    ctx.fillStyle = (Math.floor(i / 4) % 2 === 0) ? '#e23b3b' : '#f4f4f4';
    ctx.beginPath();
    ctx.arc(p.x + ox, p.y + oy, 2.6, 0, TAU);
    ctx.fill();
  }
  // Start/finish: a checkered band across the road at sample 0.
  const p0 = pts[0];
  const h0 = track.headings[0];
  const nx = -Math.sin(h0);
  const ny = Math.cos(h0);
  const fx = Math.cos(h0);
  const fy = Math.sin(h0);
  const rows = 2;
  const cols = 8;
  const cellW = (track.halfWidth * 2) / cols;
  const cellL = 5;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8f8f8' : '#111111';
      const cx = p0.x + nx * (-track.halfWidth + c * cellW) + fx * (r * cellL - cellL);
      const cy = p0.y + ny * (-track.halfWidth + c * cellW) + fy * (r * cellL - cellL);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(h0);
      ctx.fillRect(0, 0, cellL, cellW);
      ctx.restore();
    }
  }
  void view;
}

function drawDecorations(ctx) {
  for (const d of decorations) {
    if (d.kind === 'tree') {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(d.x + 1.5, d.y + 2, d.r, d.r * 0.8, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#1e6b34';
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#2f8f4a';
      ctx.beginPath();
      ctx.arc(d.x - d.r * 0.25, d.y - d.r * 0.25, d.r * 0.6, 0, TAU);
      ctx.fill();
    } else if (d.kind === 'tyres') {
      ctx.fillStyle = '#15181c';
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.arc(d.x + (k - 1) * d.r * 1.1, d.y, d.r * 0.55, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#2a2f36';
        ctx.beginPath();
        ctx.arc(d.x + (k - 1) * d.r * 1.1, d.y, d.r * 0.22, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#15181c';
      }
    } else if (d.kind === 'stand') {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.fillStyle = '#24344a';
      ctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h);
      // Crowd dots.
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (let k = 0; k < 12; k++) {
        const px = -d.w / 2 + 6 + (k % 6) * ((d.w - 12) / 6);
        const py = -d.h / 2 + 5 + Math.floor(k / 6) * 5;
        ctx.fillRect(px, py, 2, 2);
      }
      // Yellow header band with the name in dark type.
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(-d.w / 2, d.h / 2 - 6, d.w, 6);
      ctx.fillStyle = '#1a2a3a';
      ctx.font = 'bold 5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('GRANDSTAND', 0, d.h / 2 - 3);
      ctx.restore();
    }
  }
}

function drawSkids(ctx, skids) {
  ctx.strokeStyle = 'rgba(12,12,14,0.4)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  for (const s of skids) {
    ctx.globalAlpha = Math.max(0, s.life);
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawMinimap(ctx, cars, viewW, viewH) {
  const mw = 168;
  const mh = 118;
  const x0 = 14;
  const y0 = viewH - mh - 14;
  const spanX = trackBounds.maxX - trackBounds.minX;
  const spanY = trackBounds.maxY - trackBounds.minY;
  const scale = Math.min((mw - 16) / spanX, (mh - 34) / spanY);
  const ox = x0 + 8 + ((mw - 16) - spanX * scale) / 2;
  const oy = y0 + 20 + ((mh - 34) - spanY * scale) / 2;
  const toMap = (x, y) => [ox + (x - trackBounds.minX) * scale, oy + (y - trackBounds.minY) * scale];
  ctx.save();
  ctx.fillStyle = 'rgba(8,16,28,0.66)';
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x0, y0, mw, mh, 10);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(...toMap(track.points[0].x, track.points[0].y));
  for (let i = 1; i <= track.count; i++) ctx.lineTo(...toMap(track.points[i % track.count].x, track.points[i % track.count].y));
  ctx.strokeStyle = '#8b939e';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#d7dde4';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Start/finish tick.
  const [sx, sy] = toMap(track.points[0].x, track.points[0].y);
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.arc(sx, sy, 3, 0, TAU);
  ctx.fill();
  for (let i = 0; i < cars.length; i++) {
    const [cx, cy] = toMap(cars[i].x, cars[i].y);
    ctx.fillStyle = cars[i].def.color;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, i === 0 ? 5 : 3.6, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('HARBOR LOOP', x0 + 8, y0 + 6);
  ctx.restore();
}

export function renderWorld(ctx, state, camera) {
  const viewW = ctx.canvas.width;
  const viewH = ctx.canvas.height;
  // Grass background with a subtle mow pattern.
  ctx.fillStyle = '#2c6b34';
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.save();
  ctx.translate(viewW / 2, viewH / 2);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);
  // Mow stripes in world space (cheap: a few wide translucent bands).
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  for (let y = -320; y < 320; y += 64) ctx.fillRect(-420, y, 840, 32);
  drawTrack(ctx, { w: viewW, h: viewH });
  drawDecorations(ctx);
  drawSkids(ctx, state.skids);
  drawParticles(ctx, state.particles);
  // Cars, furthest first so the player draws on top when overlapped.
  const order = [...state.cars].sort((a, b) => (a === state.cars[0] ? 1 : 0) - (b === state.cars[0] ? 1 : 0));
  for (const car of order) drawCarShape(ctx, car, camera.zoom < 6 ? 1 : 1);
  ctx.restore();
  drawMinimap(ctx, state.cars, viewW, viewH);
}
