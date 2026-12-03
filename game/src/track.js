// Comet Circuit — track geometry: a closed Catmull-Rom spline through the
// control points, sampled into a dense centreline. Everything the race needs
// (lap progress, off-track checks, the racing line, the minimap) reads off
// this centreline.

import { TRACK_POINTS, ROAD_HALF_WIDTH } from './config.js';

// Sample the closed Catmull-Rom spline. `perSegment` samples between each
// pair of control points gives a smooth, evenly spaced centreline.
function sampleSpline(points, perSegment) {
  const n = points.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let j = 0; j < perSegment; j++) {
      const t = j / perSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t
        + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
        + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t
        + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
        + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push({ x, y });
    }
  }
  return out;
}

// Even out the spacing so distance along the track is uniform per sample.
function resampleEven(points, step) {
  const dense = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const count = Math.max(1, Math.round(dist / step));
    for (let j = 0; j < count; j++) {
      const t = j / count;
      dense.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return dense;
}

const raw = sampleSpline(TRACK_POINTS, 24);
const centre = resampleEven(raw, 1.6);
const N = centre.length;

// Per-sample heading and cumulative distance along the track.
const headings = new Float32Array(N);
const distances = new Float32Array(N + 1);
let totalLength = 0;
for (let i = 0; i < N; i++) {
  const a = centre[i];
  const b = centre[(i + 1) % N];
  headings[i] = Math.atan2(b.y - a.y, b.x - a.x);
  distances[i] = totalLength;
  totalLength += Math.hypot(b.x - a.x, b.y - a.y);
}
distances[N] = totalLength;

export const track = {
  points: centre,
  count: N,
  headings,
  distances,
  length: totalLength,
  halfWidth: ROAD_HALF_WIDTH,
};

// World bounds of the track (for the camera and the minimap).
export const trackBounds = (() => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of centre) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
})();

// Find the centreline sample nearest to (x, y), searching a window around a
// previous guess so each frame costs almost nothing; falls back to a full
// scan when the guess is stale (a respawn, a big teleport).
export function nearestSample(x, y, hint) {
  const window = 48;
  let best = hint;
  let bestD = Infinity;
  const scan = (i) => {
    const p = centre[(i + N) % N];
    const dx = p.x - x;
    const dy = p.y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = (i + N) % N; }
  };
  if (hint >= 0 && hint < N) {
    for (let k = -window; k <= window; k++) scan(hint + k);
    if (bestD < 900) return { index: best, dist: Math.sqrt(bestD) };
  }
  for (let i = 0; i < N; i++) scan(i);
  return { index: best, dist: Math.sqrt(bestD) };
}

// Signed lateral offset from the centreline at a sample: positive is to the
// left of the direction of travel.
export function lateralOffset(x, y, index) {
  const p = centre[index];
  const h = headings[index];
  const dx = x - p.x;
  const dy = y - p.y;
  return -Math.sin(h) * dx + Math.cos(h) * dy;
}

// Advance a progress value (distance along track) from one sample to the next.
export function unwrapProgress(prevIndex, nextIndex, prevDist) {
  let delta = nextIndex - prevIndex;
  if (delta > N / 2) delta -= N;
  if (delta < -N / 2) delta += N;
  let d = prevDist + delta * (totalLength / N);
  if (d < 0) d += totalLength;
  if (d >= totalLength) d -= totalLength;
  return d;
}

// A point on the centreline a given distance ahead of a sample index.
export function pointAhead(index, aheadUnits) {
  const steps = Math.round(aheadUnits / (totalLength / N));
  return centre[(index + steps + N) % N];
}

// The start/finish line sits at sample 0, on the top straight.
export function startPose(lateral, behind) {
  const idx = ((-behind % N) + N) % N;
  const p = centre[idx];
  const h = headings[idx];
  return {
    x: p.x + -Math.sin(h) * lateral,
    y: p.y + Math.cos(h) * lateral,
    angle: h,
    index: idx,
  };
}
