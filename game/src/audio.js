// audio.js — every sound is synthesised with WebAudio, no audio files.
// A puttering radial engine (sawtooth + filtered noise, pitch tied to
// throttle), slipstream wind, and small musical cues: a gamelan-ish chime
// for the approach ring, a soft thud and arpeggio for a delivered parcel,
// warning buzzes for stall and low fuel. Starts on the first user gesture.

export class NightAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.windFilter = null;
    this.muted = false;
    this.started = false;
  }

  // Must be called from a click/keypress handler at least once.
  ensureStarted() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);
    this.buildEngine();
    this.buildWind();
    this.started = true;
  }

  buildEngine() {
    const ctx = this.ctx;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 62;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 31;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 2.2;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;
    // Putter: an LFO chopping the gain at firing rate sells the radial.
    const putter = ctx.createOscillator();
    putter.type = 'square';
    putter.frequency.value = 19;
    const putterDepth = ctx.createGain();
    putterDepth.gain.value = 0.35;
    const putterBase = ctx.createConstantSource();
    putterBase.offset.value = 0.75;
    const chop = ctx.createGain();
    chop.gain.value = 0;
    putter.connect(putterDepth).connect(chop.gain);
    putterBase.connect(chop.gain);
    this.engineOsc.connect(filter);
    sub.connect(filter);
    filter.connect(chop).connect(this.engineGain).connect(this.master);
    this.engineSub = sub;
    this.putter = putter;
    this.engineFilter = filter;
    this.engineOsc.start();
    sub.start();
    putter.start();
    putterBase.start();
  }

  buildWind() {
    const ctx = this.ctx;
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28; // pinkish
      data[i] = last * 1.6;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 640;
    this.windFilter.Q.value = 0.55;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    source.connect(this.windFilter).connect(this.windGain).connect(this.master);
    source.start();
  }

  // Called every frame with the plane's state.
  update(plane) {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    const rpm = plane.engineOn ? 0.32 + plane.throttle * 0.95 : 0.06;
    this.engineOsc.frequency.setTargetAtTime(46 + rpm * 74, t, 0.09);
    this.engineSub.frequency.setTargetAtTime(23 + rpm * 37, t, 0.09);
    this.putter.frequency.setTargetAtTime(11 + rpm * 21, t, 0.09);
    this.engineFilter.frequency.setTargetAtTime(300 + rpm * 620, t, 0.12);
    this.engineGain.gain.setTargetAtTime(plane.engineOn ? 0.05 + plane.throttle * 0.085 : 0.012, t, 0.15);
    const windLevel = Math.min(0.16, Math.max(0, (plane.speed - 24)) * 0.0021);
    this.windGain.gain.setTargetAtTime(windLevel, t, 0.25);
    this.windFilter.frequency.setTargetAtTime(480 + plane.speed * 7, t, 0.3);
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.55, this.ctx.currentTime, 0.05);
    return this.muted;
  }

  toggleMute() { return this.setMuted(!this.muted); }

  // A struck bronze key: sine fundamental with inharmonic partials, long tail.
  chime(freq, when = 0, gain = 0.16, decay = 1.6) {
    if (!this.started) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + when;
    for (const [mult, level] of [[1, 1], [2.76, 0.42], [5.4, 0.16], [8.9, 0.05]]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * mult;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain * level, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
      osc.connect(g).connect(this.master);
      osc.start(t0);
      osc.stop(t0 + decay + 0.05);
    }
  }

  ringThreaded() { this.chime(659.25, 0, 0.15); this.chime(987.77, 0.09, 0.11); }
  parcelAway() { this.chime(440, 0, 0.07, 0.5); }
  delivered(perfect) {
    const base = [523.25, 587.33, 659.25, 783.99, 1046.5];
    base.forEach((f, i) => this.chime(f, i * 0.11, 0.14, 1.9));
    if (perfect) this.chime(1567.98, 0.58, 0.13, 2.4);
  }
  missed() { this.chime(196, 0, 0.12, 1.1); this.chime(185, 0.16, 0.1, 1.3); }
  refuelled() { this.chime(392, 0, 0.1, 0.8); this.chime(587.33, 0.12, 0.1, 1.0); }

  thud(strength = 0.5) {
    if (!this.started) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(96, t0);
    osc.frequency.exponentialRampToValueAtTime(38, t0 + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.3 * strength + 0.05, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + 0.35);
  }

  splash() {
    if (!this.started) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const length = ctx.sampleRate * 0.7;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, t0);
    filter.frequency.exponentialRampToValueAtTime(420, t0 + 0.65);
    const g = ctx.createGain();
    g.gain.value = 0.32;
    source.connect(filter).connect(g).connect(this.master);
    source.start(t0);
  }

  warning() {
    if (!this.started) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 880;
      const g = ctx.createGain();
      const start = t0 + i * 0.18;
      g.gain.setValueAtTime(0.045, start);
      g.gain.setValueAtTime(0.045, start + 0.1);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
      osc.connect(g).connect(this.master);
      osc.start(start);
      osc.stop(start + 0.15);
    }
  }

  gearClunk() { this.thud(0.35); this.chime(261.63, 0.05, 0.05, 0.4); this.chime(392, 0.14, 0.035, 0.35); }
  click() { this.chime(1174.66, 0, 0.05, 0.25); }
}
