// Comet Circuit — keyboard and mouse input. Tracks held keys and exposes
// edge-triggered actions (pause, restart, mute, autopilot) for the main loop.

export function createInput() {
  const keys = new Set();
  const pressed = new Set();
  let onAction = null;

  const ACTION_KEYS = {
    KeyP: 'pause',
    KeyR: 'restart',
    KeyM: 'mute',
    KeyA: 'autopilot',
    Enter: 'start',
    Space: 'start',
  };

  function down(e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (!e.repeat) {
      keys.add(e.code);
      pressed.add(e.code);
      const action = ACTION_KEYS[e.code];
      if (action && onAction) onAction(action);
    }
  }
  function up(e) {
    keys.delete(e.code);
  }
  function blur() {
    keys.clear();
  }

  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', blur);

  return {
    // Read the driving controls for this frame.
    drive() {
      const up = keys.has('ArrowUp') || keys.has('KeyW');
      const downKey = keys.has('ArrowDown') || keys.has('KeyS');
      const left = keys.has('ArrowLeft') || keys.has('KeyA');
      const right = keys.has('ArrowRight') || keys.has('KeyD');
      return {
        throttle: up ? 1 : 0,
        brake: downKey ? 1 : 0,
        steer: (left ? -1 : 0) + (right ? 1 : 0),
        handbrake: keys.has('Space'),
      };
    },
    anyDriveKey() {
      return ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD']
        .some((c) => keys.has(c));
    },
    setActionHandler(fn) { onAction = fn; },
  };
}
