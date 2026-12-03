// Comet Circuit — configuration: the track shape, the cars, the race rules.
// All numbers are in world units; 1 unit is about 1 metre on the track.

export const RACE_LAPS = 3;
export const ROAD_HALF_WIDTH = 11;
export const GRIP_ROAD = 5.2;
export const GRIP_GRASS = 2.1;

// Harbor Loop control points (closed loop, y grows downwards). The shape is
// deliberately memorable: a long top straight, a fast right kink, a downhill
// S through the middle, a tight hairpin at the bottom, and a sweeping final
// left that throws the cars back onto the start straight.
export const TRACK_POINTS = [
  [0, -168], [118, -176], [208, -142], [252, -62], [224, 18], [262, 92],
  [198, 162], [92, 152], [42, 192], [-62, 186], [-152, 148], [-232, 168],
  [-272, 88], [-238, 2], [-282, -82], [-212, -150], [-112, -186],
];

// Car roster: the player plus three rivals. Each car has its own colour,
// silhouette and pace so the field reads at a glance.
export const CARS = [
  { name: 'Comet GT', driver: 'YOU', color: '#2f7bff', dark: '#174a9e', accent: '#bfe0ff',
    shape: 'gt', pace: 1.0, offset: 0 },
  { name: 'Ember S', driver: 'Rae', color: '#ff4d4d', dark: '#a11f1f', accent: '#ffd2d2',
    shape: 'f1', pace: 0.985, offset: 5 },
  { name: 'Solaris', driver: 'Ivo', color: '#ffc233', dark: '#a1760a', accent: '#fff3c4',
    shape: 'hatch', pace: 0.965, offset: -5 },
  { name: 'Verdant', driver: 'Mio', color: '#37c978', dark: '#177a42', accent: '#d2ffe6',
    shape: 'long', pace: 0.945, offset: 2 },
];

// Physics tuning for the player car (AI uses the same model with capped pace).
export const PHYSICS = {
  accel: 27,          // units / s^2 at full throttle
  brake: 46,          // units / s^2
  reverseAccel: 16,
  maxSpeed: 54,       // ~194 km/h displayed
  maxReverse: 13,
  steerRate: 2.7,     // rad / s at full lock, scaled by speed
  drag: 0.22,         // quadratic-ish drag coefficient
  offroadDrag: 1.35,  // extra drag on grass
  offroadAccel: 0.55, // throttle multiplier on grass
  wallBounce: 0.35,   // speed kept after hitting the track edge barrier
};

// Countdown and timing.
export const COUNTDOWN_MS = 3000;
export const GRID_SPACING = 16;   // units between grid rows
export const GRID_LATERAL = 6;    // units of lateral offset per column
