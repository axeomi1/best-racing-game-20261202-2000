// Comet Circuit — synthesized sound. No audio files: every sound is built
// with the Web Audio API, so the game stays a handful of static files.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let skidGain = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      // Engine: two detuned sawtooths through a low-pass filter.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      const osc2 = ctx.createOscillator();
      osc2.type = 'square';
      osc2.frequency.value = 28;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 700;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter);
      osc2.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      osc2.start();
      // Skid: looped filtered noise.
      const len = ctx.sampleRate * 1;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 900;
      band.Q.value = 0.8;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      noise.connect(band);
      band.connect(skidGain);
      skidGain.connect(ctx.destination);
      noise.start();
      started = true;
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, when, dur, vol, type = 'sine') {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  return {
    unlock() { if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {}); },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (skidGain) skidGain.gain.value = 0;
      return muted;
    },
    // Continuous engine + skid levels, called every frame while racing.
    update(speedNorm, drifting, racing) {
      if (!started || muted || !ctx) return;
      if (!racing) {
        engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
        skidGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
        return;
      }
      engineOsc.frequency.setTargetAtTime(52 + speedNorm * 210, ctx.currentTime, 0.06);
      engineGain.gain.setTargetAtTime(0.045 + speedNorm * 0.05, ctx.currentTime, 0.1);
      skidGain.gain.setTargetAtTime(drifting ? 0.06 : 0, ctx.currentTime, 0.05);
    },
    countBeep(final) {
      if (!ensure()) return;
      beep(final ? 880 : 440, 0, final ? 0.5 : 0.18, 0.22, final ? 'triangle' : 'sine');
    },
    lapBeep() { if (ensure()) { beep(660, 0, 0.12, 0.2); beep(990, 0.1, 0.2, 0.2); } },
    finishFanfare() {
      if (!ensure()) return;
      [523, 659, 784, 1047].forEach((f, i) => beep(f, i * 0.13, 0.28, 0.22, 'triangle'));
    },
    bump() { if (ensure()) beep(120, 0, 0.12, 0.25, 'sawtooth'); },
  };
}
