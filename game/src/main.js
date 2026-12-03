// Comet Circuit — game loop and race state machine. States: title, countdown,
// racing, paused, finished. The player drives with the keyboard; rivals and
// the autopilot demo use the same AI driver from car.js.

import { CARS, RACE_LAPS, COUNTDOWN_MS, GRID_SPACING, GRID_LATERAL, PHYSICS } from './config.js';
import { track, startPose } from './track.js';
import { makeCar, stepCar, updateProgress, driveAI } from './car.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { renderWorld } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const AUTO = params.get('auto') === '1';
const LAP_PARAM = Math.max(1, Math.min(5, Number(params.get('laps') ?? RACE_LAPS) || RACE_LAPS));
const TOTAL_LAPS = LAP_PARAM;
const SPEED_SCALE = 3.6; // world units/s -> displayed km/h

const $ = (id) => document.getElementById(id);
const els = {
  lap: $('lap-now'), pos: $('pos-now'), time: $('time-now'),
  best: $('best-now'), last: $('last-now'), speed: $('speed-now'), gear: $('gear-now'),
  banner: $('banner'), bannerBig: $('banner-big'), bannerMid: $('banner-mid'),
  bannerSmall: $('banner-small'), overlay: $('overlay'), startBtn: $('start-btn'),
  results: $('results'),
  hudLap: $('hud-lap'), hudTime: $('hud-time'), hudSpeed: $('hud-speed'), hudHint: $('hud-hint'),
};

const input = createInput();
const audio = createAudio();
const state = {
  mode: 'title', // title | countdown | racing | paused | finished
  cars: [],
  skids: [],
  particles: [],
  camera: { x: 0, y: 0, zoom: 6.4 },
  countdownStart: 0,
  raceStartMs: 0,
  raceMs: 0,
  lastTick: 0,
  autopilot: AUTO,
  muted: false,
  countdownShown: '',
  finishShown: false,
  playerFinishedAt: 0,
};

function formatTime(ms) {
  if (ms === null || ms === undefined) return '--:--.--';
  const total = Math.max(0, ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const cs = Math.floor((total % 1000) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

function gridStarts() {
  // Two-by-two grid behind the start line. The cars array stays in roster
  // order (the player is cars[0]); the grid slot is assigned per car so the
  // player starts at the back and fights through the field on lap one.
  const slotForCar = [3, 0, 1, 2];
  return CARS.map((_, carIdx) => {
    const slot = slotForCar[carIdx];
    const row = Math.floor(slot / 2);
    const col = slot % 2;
    const lateral = (col === 0 ? -1 : 1) * GRID_LATERAL;
    const behind = 10 + row * GRID_SPACING;
    return { carIdx, pose: startPose(lateral, behind) };
  });
}

function resetRace() {
  const starts = gridStarts();
  state.cars = starts.map(({ carIdx, pose }) => makeCar(CARS[carIdx], pose));
  state.skids = [];
  state.particles = [];
  state.raceMs = 0;
  state.finishShown = false;
  state.playerFinishedAt = 0;
  for (const car of state.cars) {
    car.lapStartMs = 0;
    car.totalDist = 0;
    car.lapDist = 0;
  }
  const player = state.cars[0];
  state.camera.x = player.x;
  state.camera.y = player.y;
}

function showHud(show) {
  for (const el of [els.hudLap, els.hudTime, els.hudSpeed, els.hudHint]) {
    el.classList.toggle('hidden', !show);
  }
}

function showBanner(big, mid = '', small = '', ms = 0) {
  els.bannerBig.textContent = big;
  els.bannerMid.textContent = mid;
  els.bannerSmall.textContent = small;
  els.banner.classList.remove('hidden');
  if (ms > 0) {
    setTimeout(() => {
      if (state.mode === 'racing') els.banner.classList.add('hidden');
    }, ms);
  }
}

function hideBanner() {
  els.banner.classList.add('hidden');
}

function startCountdown() {
  resetRace();
  els.overlay.classList.add('hidden');
  els.results.style.display = 'none';
  els.results.innerHTML = '';
  els.startBtn.textContent = 'START RACE';
  showHud(true);
  state.mode = 'countdown';
  state.countdownStart = performance.now();
  state.countdownShown = '';
  audio.unlock();
  updateHud();
}

function finishRace() {
  state.mode = 'finished';
  state.playerFinishedAt = state.raceMs;
  audio.finishFanfare();
  const player = state.cars[0];
  const ranked = [...state.cars].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) return (a.finishMs ?? 0) - (b.finishMs ?? 0);
    return b.totalDist - a.totalDist;
  });
  const place = ranked.indexOf(player) + 1;
  showBanner(place === 1 ? 'YOU WIN!' : `P${place} — RACE OVER`,
    place === 1 ? 'Comet GT takes the Harbor Loop' : `Finished ${ordinal(place)} of 4`,
    `Total ${formatTime(player.finishMs)} · Best lap ${formatTime(player.bestLapMs)}`);
  setTimeout(() => {
    hideBanner();
    els.results.innerHTML = '<b>FINAL STANDINGS</b><table>' + ranked.map((c, i) => {
      const t = c.finished ? formatTime(c.finishMs) : `LAP ${Math.min(c.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`;
      return `<tr class="${c === player ? 'you' : ''}"><td>${i + 1}. ${c.name} — ${c.driver}</td><td>${t}</td></tr>`;
    }).join('') + '</table>';
    els.results.style.display = 'block';
    els.overlay.classList.remove('hidden');
    els.startBtn.textContent = 'RACE AGAIN';
    showHud(false);
  }, 1600);
  state.finishShown = true;
}

function positionOf(car) {
  const ranked = [...state.cars].sort((a, b) => b.totalDist - a.totalDist);
  return ranked.indexOf(car) + 1;
}

function updateHud() {
  const player = state.cars[0];
  if (!player) return;
  els.lap.textContent = Math.min(player.lap, TOTAL_LAPS);
  els.pos.textContent = ordinal(positionOf(player));
  els.time.textContent = formatTime(state.raceMs);
  els.best.textContent = formatTime(player.bestLapMs);
  els.last.textContent = formatTime(player.lastLapMs);
  const kmh = Math.round(Math.abs(player.speed) * SPEED_SCALE);
  els.speed.textContent = String(kmh);
  const gear = kmh < 1 ? 'NEUTRAL' : kmh < 45 ? '1ST GEAR' : kmh < 80 ? '2ND GEAR'
    : kmh < 120 ? '3RD GEAR' : kmh < 155 ? '4TH GEAR' : '5TH GEAR';
  els.gear.textContent = (player.offroad ? 'OFF TRACK · ' : '') + gear;
}

function spawnSkidsAndDust(car, dt) {
  if (car.drifting) {
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    for (const side of [-1, 1]) {
      const wx = car.x - fx * 4 + -fy * 2.6 * side;
      const wy = car.y - fy * 4 + fx * 2.6 * side;
      state.skids.push({ x1: wx, y1: wy, x2: wx - car.vx * dt, y2: wy - car.vy * dt, life: 1 });
    }
    if (Math.random() < 0.5) {
      state.particles.push({
        x: car.x - fx * 5, y: car.y - fy * 5,
        r: 2 + Math.random() * 3, life: 0.7, color: 'rgba(220,220,220,0.7)',
        vx: -car.vx * 0.05, vy: -car.vy * 0.05,
      });
    }
  }
  if (car.offroad && Math.abs(car.speed) > 8 && Math.random() < 0.4) {
    state.particles.push({
      x: car.x + (Math.random() - 0.5) * 6, y: car.y + (Math.random() - 0.5) * 6,
      r: 2 + Math.random() * 3, life: 0.6, color: 'rgba(120,180,90,0.8)',
      vx: 0, vy: 0,
    });
  }
  if (state.skids.length > 600) state.skids.splice(0, state.skids.length - 600);
  if (state.particles.length > 220) state.particles.splice(0, state.particles.length - 220);
}

function step(dt, nowMs) {
  const player = state.cars[0];
  // Player control: keyboard, or the autopilot AI in demo mode.
  const ctrl = state.autopilot
    ? driveAI(player, dt, player.totalDist)
    : input.drive();
  stepCar(player, ctrl, dt);
  spawnSkidsAndDust(player, dt);
  if (updateProgress(player, state.raceStartMs, nowMs)) {
    if (player.lap > TOTAL_LAPS && !player.finished) {
      player.finished = true;
      player.finishMs = state.raceMs;
    } else {
      audio.lapBeep();
      showBanner(`LAP ${Math.min(player.lap, TOTAL_LAPS)}`, '', '', 900);
    }
  }
  // Rivals.
  for (let i = 1; i < state.cars.length; i++) {
    const car = state.cars[i];
    if (car.finished) continue;
    const c = driveAI(car, dt, player.totalDist);
    stepCar(car, c, dt);
    spawnSkidsAndDust(car, dt);
    if (updateProgress(car, state.raceStartMs, nowMs) && car.lap > TOTAL_LAPS) {
      car.finished = true;
      car.finishMs = state.raceMs;
    }
  }
  // Age skid marks and particles.
  for (const s of state.skids) s.life -= dt * 0.05;
  state.skids = state.skids.filter((s) => s.life > 0);
  for (const p of state.particles) {
    p.life -= dt * 1.4;
    p.x += (p.vx ?? 0) * dt;
    p.y += (p.vy ?? 0) * dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  // Camera: follow the player with a little velocity look-ahead.
  const cam = state.camera;
  const tx = player.x + player.vx * 0.35;
  const ty = player.y + player.vy * 0.35;
  cam.x += (tx - cam.x) * Math.min(1, dt * 5);
  cam.y += (ty - cam.y) * Math.min(1, dt * 5);
  // Speed lines at high speed: a subtle zoom-out sells the velocity.
  const targetZoom = 6.4 - Math.min(0.9, Math.abs(player.speed) / PHYSICS.maxSpeed * 0.9);
  cam.zoom += (targetZoom - cam.zoom) * Math.min(1, dt * 2);
  audio.update(Math.abs(player.speed) / PHYSICS.maxSpeed, player.drifting, state.mode === 'racing');
  if (player.finished && !state.finishShown) finishRace();
}

function tick(nowMs) {
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - state.lastTick) / 1000));
  state.lastTick = nowMs;
  if (state.mode === 'countdown') {
    const elapsed = nowMs - state.countdownStart;
    const left = COUNTDOWN_MS - elapsed;
    const label = left > 2000 ? '3' : left > 1000 ? '2' : left > 0 ? '1' : 'GO!';
    if (label !== state.countdownShown) {
      state.countdownShown = label;
      showBanner(label, label === 'GO!' ? 'Harbor Loop — 3 laps' : 'Get ready…');
      audio.countBeep(label === 'GO!');
      if (label === 'GO!') {
        state.mode = 'racing';
        state.raceStartMs = nowMs;
        for (const car of state.cars) car.lapStartMs = nowMs;
        setTimeout(() => { if (state.mode === 'racing') hideBanner(); }, 700);
      }
    }
  } else if (state.mode === 'racing') {
    state.raceMs = nowMs - state.raceStartMs;
    step(dt, nowMs);
    updateHud();
  }
  renderWorld(ctx, state, state.camera);
  requestAnimationFrame(tick);
}

function resize() {
  const w = Math.min(window.innerWidth, 1920);
  const h = Math.min(window.innerHeight, 1080);
  canvas.width = w;
  canvas.height = h;
}
window.addEventListener('resize', resize);
resize();

input.setActionHandler((action) => {
  audio.unlock();
  if (action === 'start') {
    if (state.mode === 'title' || state.mode === 'finished') startCountdown();
  } else if (action === 'pause') {
    if (state.mode === 'racing') {
      state.mode = 'paused';
      showBanner('PAUSED', 'Press P to resume · R to restart');
      audio.update(0, false, false);
    } else if (state.mode === 'paused') {
      state.mode = 'racing';
      hideBanner();
    }
  } else if (action === 'restart') {
    if (state.mode !== 'title') startCountdown();
  } else if (action === 'mute') {
    state.muted = audio.toggleMute();
  } else if (action === 'autopilot') {
    state.autopilot = !state.autopilot;
    if (state.mode === 'racing') showBanner(state.autopilot ? 'AUTOPILOT ON' : 'AUTOPILOT OFF', '', '', 800);
  }
});

els.startBtn.addEventListener('click', () => {
  audio.unlock();
  startCountdown();
});
canvas.addEventListener('pointerdown', () => audio.unlock());

// Debug / automation hook: the screenshot script reads race state here.
window.__comet = {
  get mode() { return state.mode; },
  get lap() { return state.cars[0] ? state.cars[0].lap : 0; },
  get position() { return state.cars[0] ? positionOf(state.cars[0]) : 0; },
  get speedKmh() { return state.cars[0] ? Math.round(Math.abs(state.cars[0].speed) * SPEED_SCALE) : 0; },
  get raceMs() { return state.raceMs; },
  get lapDist() { return state.cars[0] ? Math.round(state.cars[0].lapDist) : 0; },
  get totalDist() { return state.cars[0] ? Math.round(state.cars[0].totalDist) : 0; },
  get sample() { return state.cars[0] ? state.cars[0].sample : 0; },
  get x() { return state.cars[0] ? Math.round(state.cars[0].x) : 0; },
  get y() { return state.cars[0] ? Math.round(state.cars[0].y) : 0; },
  get autopilot() { return state.autopilot; },
  start: () => startCountdown(),
};

resetRace();
state.lastTick = performance.now();
if (AUTO) {
  // Demo mode for screenshots: skip the title screen and race itself.
  startCountdown();
}
requestAnimationFrame(tick);
