/* =========================================================
   WEBLOX — generative sound (Web Audio, no audio files)
   An ambient A-minor pad that breathes, a wind layer that rises
   with scroll speed, soft UI ticks, scene chimes, and a swell
   while you hold. Off until the visitor turns it on.
   ========================================================= */
(function () {
  'use strict';
  let ctx = null, master, padFilter, wind, windFilter, delay, on = false, noiseBuf, lastTick = 0;

  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3;
    master.connect(comp); comp.connect(ctx.destination);

    // a soft feedback delay acts as space/reverb
    delay = ctx.createDelay(1.2);
    delay.delayTime.value = .34;
    const fb = ctx.createGain(); fb.gain.value = .38;
    const wet = ctx.createGain(); wet.gain.value = .32;
    const damp = ctx.createBiquadFilter(); damp.type = 'lowpass'; damp.frequency.value = 2400;
    delay.connect(damp); damp.connect(fb); fb.connect(delay); damp.connect(wet); wet.connect(master);

    // pad: Am(add9) voiced low, each voice drifting in volume
    padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass'; padFilter.frequency.value = 620; padFilter.Q.value = .7;
    const padGain = ctx.createGain(); padGain.gain.value = .55;
    padFilter.connect(padGain); padGain.connect(master); padGain.connect(delay);
    [[110, 'sine', .2], [164.81, 'sine', .13], [220, 'triangle', .07], [246.94, 'triangle', .05], [329.63, 'sine', .045]].forEach(([f, type, g], i) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = i % 2 ? 7 : -7;
      const vg = ctx.createGain(); vg.gain.value = g;
      const l = ctx.createOscillator(); l.frequency.value = .04 + i * .027;
      const lg = ctx.createGain(); lg.gain.value = g * .55;
      l.connect(lg); lg.connect(vg.gain);
      o.connect(vg); vg.connect(padFilter);
      o.start(); l.start();
    });
    const lfo = ctx.createOscillator(); lfo.frequency.value = .06;
    const lfoG = ctx.createGain(); lfoG.gain.value = 220;
    lfo.connect(lfoG); lfoG.connect(padFilter.frequency); lfo.start();

    // wind (filtered noise) driven by motion
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
    windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 420; windFilter.Q.value = .9;
    wind = ctx.createGain(); wind.gain.value = 0;
    n.connect(windFilter); windFilter.connect(wind); wind.connect(master); n.start();
    return true;
  }

  function env(node, peak, a, r) {
    const t = ctx.currentTime;
    node.gain.cancelScheduledValues(t);
    node.gain.setValueAtTime(0, t);
    node.gain.linearRampToValueAtTime(peak, t + a);
    node.gain.exponentialRampToValueAtTime(.0001, t + a + r);
  }

  window.WebloxSound = {
    get on() { return on; },
    toggle() {
      if (!ctx && !init()) return false;
      if (ctx.state === 'suspended') ctx.resume();
      on = !on;
      master.gain.setTargetAtTime(on ? .6 : 0, ctx.currentTime, on ? .8 : .25);
      return on;
    },
    motion(v, hold) {
      if (!on) return;
      const t = ctx.currentTime;
      const m = Math.min(v, 3);
      wind.gain.setTargetAtTime(m * .045 + hold * .06, t, .2);
      windFilter.frequency.setTargetAtTime(380 + m * 520 + hold * 900, t, .25);
      padFilter.frequency.setTargetAtTime(620 + m * 380 + hold * 1600, t, .35);
    },
    tick() {
      if (!on) return;
      const now = performance.now();
      if (now - lastTick < 60) return;
      lastTick = now;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(2100, ctx.currentTime);
      o.frequency.exponentialRampToValueAtTime(1300, ctx.currentTime + .05);
      o.connect(g); g.connect(master);
      env(g, .028, .004, .07);
      o.start(); o.stop(ctx.currentTime + .1);
    },
    chime(i) {
      if (!on) return;
      const notes = [440, 523.25, 587.33, 659.25, 783.99, 880];
      const f = notes[i % notes.length];
      [1, 2.01, 3.02].forEach((m, k) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f * m;
        o.connect(g); g.connect(master); g.connect(delay);
        env(g, [.05, .018, .008][k], .01, 2.2 - k * .5);
        o.start(); o.stop(ctx.currentTime + 2.4);
      });
    },
    laser(vol, pan, f) {
      if (!on || vol < .02) return;
      const now = performance.now();
      if (now - (this._lz || 0) < 45) return;
      this._lz = now;
      const t = ctx.currentTime, o = ctx.createOscillator(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth';
      const f0 = f ? 1100 : 1650;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * .14, t + .17);
      bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 1.6;
      o.connect(bp); bp.connect(g);
      let out = g;
      if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan || 0; g.connect(p); out = p; }
      out.connect(master); out.connect(delay);
      env(g, .05 * vol, .003, .17);
      o.start(t); o.stop(t + .22);
    },
    boom(vol) {
      if (!on) return;
      const t = ctx.currentTime, s = ctx.createBufferSource(); s.buffer = noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass';
      f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(110, t + 1.6);
      const g = ctx.createGain();
      s.connect(f); f.connect(g); g.connect(master); g.connect(delay);
      env(g, .22 * vol, .004, 1.6);
      s.start(t); s.stop(t + 1.8);
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(28, t + .9);
      o.connect(og); og.connect(master);
      env(og, .3 * vol, .004, 1);
      o.start(t); o.stop(t + 1.1);
    },
    burst(level) {
      if (!on || level < .1) return;
      const s = ctx.createBufferSource(); s.buffer = noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass';
      f.frequency.setValueAtTime(3200, ctx.currentTime);
      f.frequency.exponentialRampToValueAtTime(200, ctx.currentTime + 1.1);
      const g = ctx.createGain();
      s.connect(f); f.connect(g); g.connect(master); g.connect(delay);
      env(g, .16 * level, .005, 1.1);
      s.start(); s.stop(ctx.currentTime + 1.3);
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(160, ctx.currentTime);
      o.frequency.exponentialRampToValueAtTime(42, ctx.currentTime + .6);
      o.connect(og); og.connect(master);
      env(og, .22 * level, .005, .7);
      o.start(); o.stop(ctx.currentTime + .8);
    }
  };
})();
