// Comet Circuit — car physics and the AI drivers. One model drives every
// car: the player through keyboard input, the rivals through a racing-line
// follower, and the autopilot through the same follower on the player car.

import { PHYSICS, GRIP_ROAD, GRIP_GRASS } from './config.js';
import { track, nearestSample, lateralOffset, pointAhead, unwrapProgress } from './track.js';

export function makeCar(def, start) {
  return {
    def,
    name: def.name,
    driver: def.driver,
    x: start.x,
    y: start.y,
    angle: start.angle,
    vx: 0,
    vy: 0,
    speed: 0,          // forward speed along the car's heading
    sample: start.index,
    _prevSample: start.index,
    lapDist: 0,        // distance along the track this lap
    totalDist: 0,      // distance along the track over the whole race
    lap: 1,
    lapStartMs: 0,
    lastLapMs: null,
    bestLapMs: null,
    finished: false,
    finishMs: null,
    offroad: false,
    drifting: false,
    steerVisual: 0,
    aiTargetSpeed: 0,
    prevIndex: start.index,
  };
}

// One physics step. `ctrl` is { throttle 0..1, brake 0..1, steer -1..1,
// handbrake bool }. Returns nothing; the car object is updated in place.
export function stepCar(car, ctrl, dt) {
  const onRoad = car.sample >= 0
    && Math.abs(lateralOffset(car.x, car.y, car.sample)) <= track.halfWidth + 2;
  car.offroad = !onRoad;

  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  const rightX = -forwardY;
  const rightY = forwardX;

  // Split velocity into forward and lateral parts.
  let vForward = car.vx * forwardX + car.vy * forwardY;
  let vLateral = car.vx * rightX + car.vy * rightY;

  // Longitudinal forces.
  const accelMul = car.offroad ? PHYSICS.offroadAccel : 1;
  if (ctrl.throttle > 0) vForward += PHYSICS.accel * accelMul * ctrl.throttle * dt;
  if (ctrl.brake > 0) {
    if (vForward > 0.5) vForward -= PHYSICS.brake * ctrl.brake * dt;
    else vForward -= PHYSICS.reverseAccel * ctrl.brake * dt;
  }
  // Drag grows with speed; grass adds a heavy extra drag.
  const drag = PHYSICS.drag * Math.abs(vForward) + (car.offroad ? PHYSICS.offroadDrag * Math.abs(vForward) : 0);
  vForward -= drag * vForward * dt * 0.12;
  if (vForward > PHYSICS.maxSpeed) vForward = PHYSICS.maxSpeed;
  if (vForward < -PHYSICS.maxReverse) vForward = -PHYSICS.maxReverse;

  // Steering: full lock only at low speed, easing off as speed rises.
  const speedFactor = 1 / (1 + Math.abs(vForward) * 0.055);
  const steerRate = PHYSICS.steerRate * speedFactor * (vForward >= 0 ? 1 : -1);
  const steer = ctrl.steer * steerRate * dt;
  car.angle += steer * Math.min(1, Math.abs(vForward) / 6 + 0.25);
  car.steerVisual += (ctrl.steer - car.steerVisual) * Math.min(1, dt * 10);

  // Lateral grip: the handbrake (or a hard flick at speed) lets the tail out.
  const grip = car.offroad ? GRIP_GRASS : GRIP_ROAD;
  const gripNow = ctrl.handbrake ? grip * 0.28 : grip;
  vLateral *= Math.max(0, 1 - gripNow * dt);
  car.drifting = Math.abs(vLateral) > 4.5 && Math.abs(vForward) > 12;

  // Recompose velocity in the car's (possibly rotated) frame.
  const newForwardX = Math.cos(car.angle);
  const newForwardY = Math.sin(car.angle);
  const newRightX = -newForwardY;
  const newRightY = newForwardX;
  car.vx = newForwardX * vForward + newRightX * vLateral;
  car.vy = newForwardY * vForward + newRightY * vLateral;
  car.speed = vForward;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Track-edge barrier: the world beyond the asphalt is fenced off, so a car
  // that runs wide is bounced back onto the circuit instead of getting lost.
  const near = nearestSample(car.x, car.y, car.sample);
  car.sample = near.index;
  const lat = lateralOffset(car.x, car.y, near.index);
  const limit = track.halfWidth + 26;
  if (Math.abs(lat) > limit) {
    const p = track.points[near.index];
    const h = track.headings[near.index];
    const nx = -Math.sin(h);
    const ny = Math.cos(h);
    const push = Math.abs(lat) - limit;
    const sign = lat > 0 ? -1 : 1;
    car.x += nx * push * sign;
    car.y += ny * push * sign;
    // Kill the velocity component pointing into the fence.
    const into = car.vx * nx * -sign + car.vy * ny * -sign;
    if (into > 0) {
      car.vx += nx * sign * into * (1 + PHYSICS.wallBounce);
      car.vy += ny * sign * into * (1 + PHYSICS.wallBounce);
    }
  }
}

// Update a car's lap progress from its centreline sample. Returns true the
// moment the car crosses the start/finish line having completed a lap.
// NOTE: stepCar also refreshes car.sample every frame, so the previous
// sample is tracked here in car._prevSample — reading car.sample as "the
// previous sample" would always give a zero delta.
export function updateProgress(car, raceStartMs, nowMs) {
  const near = nearestSample(car.x, car.y, car.sample);
  const prev = car._prevSample ?? car.sample;
  car.sample = near.index;
  car._prevSample = near.index;
  const d = unwrapProgress(prev, near.index, car.lapDist);
  const wrapped = d < car.lapDist - track.length * 0.5;
  if (wrapped) {
    car.lapDist = d;
    car._prevLapDist = d;
    const lapMs = nowMs - car.lapStartMs;
    car.lastLapMs = lapMs;
    if (car.bestLapMs === null || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
    car.lapStartMs = nowMs;
    car.lap += 1;
    return true;
  }
  car.lapDist = d;
  // Total progress only ever grows: fold the lap-distance delta into
  // [-length/2, length/2] so reversing back across the start line cannot
  // add a whole lap of phantom progress.
  let delta = d - (car._prevLapDist ?? d);
  if (delta > track.length / 2) delta -= track.length;
  if (delta < -track.length / 2) delta += track.length;
  car.totalDist += Math.max(0, delta);
  car._prevLapDist = d;
  return false;
}

// --- AI -------------------------------------------------------------------
// Follow the racing line: aim at a point ahead on the centreline, brake for
// curvature, and keep a personal lateral offset so rivals do not stack up.
export function driveAI(car, dt, playerTotalDist) {
  const lookAhead = 26 + Math.abs(car.speed) * 0.55;
  const target = pointAhead(car.sample, lookAhead);
  const tx = target.x + -Math.sin(track.headings[car.sample]) * car.def.offset;
  const ty = target.y + Math.cos(track.headings[car.sample]) * car.def.offset;
  const dx = tx - car.x;
  const dy = ty - car.y;
  const targetAngle = Math.atan2(dy, dx);
  let diff = targetAngle - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Corner speed: look at how much the track turns in the next stretch.
  const hNow = track.headings[car.sample];
  const hAhead = track.headings[(car.sample + 60) % track.count];
  let turn = hAhead - hNow;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  const cornerSpeed = 54 - Math.min(30, Math.abs(turn) * 26);

  // Rubber-banding keeps the field close for a whole race: a rival far
  // behind the player gets a little extra pace, one far ahead eases off.
  let pace = car.def.pace;
  const gap = playerTotalDist - car.totalDist;
  if (gap > 60) pace += 0.03;
  else if (gap < -120) pace -= 0.025;

  const targetSpeed = Math.min(PHYSICS.maxSpeed * pace, cornerSpeed * pace + 6);
  car.aiTargetSpeed = targetSpeed;
  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 4 ? 1 : 0;
  const handbrake = Math.abs(diff) > 1.1 && Math.abs(car.speed) > 20;
  return { throttle, brake, steer, handbrake };
}
