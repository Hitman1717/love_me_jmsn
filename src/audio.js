// A soft ambient pad made with WebAudio — no audio files needed.
export function createPad() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const master = ctx.createGain();
  master.gain.value = 0;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1100;
  filter.Q.value = 0.4;
  filter.connect(master);
  master.connect(ctx.destination);

  // A major 9 voicing, gently detuned
  const notes = [110, 164.81, 220, 277.18, 329.63, 493.88];
  notes.forEach((f, i) => {
    for (const det of [-6, 6]) {
      const osc = ctx.createOscillator();
      osc.type = i < 2 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      osc.detune.value = det;
      const g = ctx.createGain();
      g.gain.value = 0.05 / (1 + i * 0.35);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.05 + i * 0.023;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = g.gain.value * 0.6;
      lfo.connect(lfoGain).connect(g.gain);
      osc.connect(g).connect(filter);
      osc.start();
      lfo.start();
    }
  });

  let on = false;
  return {
    async toggle() {
      on = !on;
      if (on) await ctx.resume();
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(on ? 0.55 : 0, now + 1.2);
      return on;
    },
    close() {
      ctx.close();
    },
  };
}
