// Lentera Post — generated sound. One small WebAudio graph: a puttering
// piston engine (two detuned saws through a low-pass, chopped by a tremolo at
// prop speed), filtered noise for wind and rain, and short synthesised cues
// for drops, radio calls, warnings and landings. Nothing is loaded; the
// context only starts after the player's first gesture.

'use strict';

const Sound = {
  ctx: null, master: null, engine: null, wind: null, rain: null,
  muted: false, started: false,

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 6;
    this.master.connect(comp); comp.connect(ctx.destination);

    // Engine: saw pair + sub sine, low-passed, amplitude chopped like a prop.
    const engGain = ctx.createGain(); engGain.gain.value = 0;
    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass'; engFilter.frequency.value = 420; engFilter.Q.value = 2.2;
    const chop = ctx.createGain(); chop.gain.value = 0.72;
    const chopOsc = ctx.createOscillator(); chopOsc.frequency.value = 11;
    const chopDepth = ctx.createGain(); chopDepth.gain.value = 0.28;
    chopOsc.connect(chopDepth); chopDepth.connect(chop.gain); chopOsc.start();
    const oscs = [];
    for (const [type, detune, level] of [['sawtooth', 0, 0.5], ['sawtooth', 9, 0.34], ['sine', -1200, 0.55]]) {
      const o = ctx.createOscillator(); o.type = type; o.detune.value = detune;
      const g = ctx.createGain(); g.gain.value = level;
      o.connect(g); g.connect(engFilter); o.start(); oscs.push(o);
    }
    engFilter.connect(chop); chop.connect(engGain); engGain.connect(this.master);
    this.engine = { gain: engGain, filter: engFilter, oscs, chopOsc };

    // Shared noise buffer for wind / rain / splash.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { // slightly pink, less hissy
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28;
      data[i] = last * 1.9;
    }
    this.noiseBuf = buf;
    const mkNoise = (type, freq, q) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(this.master); src.start();
      return { gain: g, filter: f };
    };
    this.wind = mkNoise('bandpass', 620, 0.55);
    this.rain = mkNoise('highpass', 2600, 0.4);
    this.started = true;
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.8;
    return this.muted;
  },

  // Called every frame with the flight state; smooths everything so there
  // are no zipper noises when the throttle moves.
  update(s, flying) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 0.25 + s.throttle * 0.95 : 0;
    const base = 46 + rpm * 74; // Hz, idle putter to full song
    for (const o of this.engine.oscs) o.frequency.setTargetAtTime(base, t, 0.08);
    this.engine.chopOsc.frequency.setTargetAtTime(8 + rpm * 26, t, 0.08);
    this.engine.filter.frequency.setTargetAtTime(320 + rpm * 900, t, 0.1);
    // A dry tank makes the engine cough and sag before it quits entirely.
    const sputter = flying && s.fuel <= 0
      ? 0.35 + 0.65 * Math.abs(Math.sin(t * 9.7)) * (Math.random() < 0.3 ? 0.3 : 1)
      : 1;
    this.engine.gain.gain.setTargetAtTime(flying ? (0.05 + s.throttle * 0.11) * sputter : 0, t, 0.05);
    const air = flying ? clamp((s.speed - 18) / 75, 0, 1) : 0;
    this.wind.gain.gain.setTargetAtTime(air * air * 0.16, t, 0.15);
    this.wind.filter.frequency.setTargetAtTime(420 + air * 900, t, 0.15);
    const rainLevel = flying && s.route && s.route.id === 3 ? 0.045 : 0;
    this.rain.gain.gain.setTargetAtTime(rainLevel, t, 0.4);
  },

  tone(freq, dur, { type = 'sine', level = 0.16, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(level, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  },

  burst(dur, { freq = 800, type = 'lowpass', level = 0.25, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.7 + Math.random() * 0.5;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, t0);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0); src.stop(t0 + dur + 0.05);
  },

  // ---- Cues ---------------------------------------------------------------
  click()    { this.tone(880, 0.07, { type: 'triangle', level: 0.08 }); },
  radio()    { this.tone(1240, 0.06, { type: 'square', level: 0.035 });
               this.tone(1560, 0.06, { type: 'square', level: 0.035, delay: 0.09 }); },
  release()  { this.burst(0.18, { freq: 1400, type: 'bandpass', level: 0.12 });
               this.tone(520, 0.22, { slideTo: 260, level: 0.07 }); },
  bullseye() { [784, 988, 1175, 1568].forEach((f, i) =>
                 this.tone(f, 0.34, { type: 'triangle', level: 0.13, delay: i * 0.09 })); },
  delivered(){ [659, 880, 1109].forEach((f, i) =>
                 this.tone(f, 0.3, { type: 'triangle', level: 0.12, delay: i * 0.1 })); },
  missed()   { this.tone(330, 0.35, { type: 'triangle', level: 0.1, slideTo: 220 }); },
  warning()  { this.tone(1046, 0.11, { type: 'square', level: 0.045 });
               this.tone(1046, 0.11, { type: 'square', level: 0.045, delay: 0.16 }); },
  thud(hard) { this.burst(hard ? 0.5 : 0.25, { freq: hard ? 220 : 380, level: hard ? 0.5 : 0.28 });
               this.tone(hard ? 58 : 74, 0.3, { level: 0.3, slideTo: 40 }); },
  splash()   { this.burst(0.9, { freq: 900, type: 'bandpass', level: 0.4 });
               this.burst(0.5, { freq: 2400, type: 'highpass', level: 0.14, delay: 0.08 }); },
  scrape()   { this.burst(0.3, { freq: 3000, type: 'highpass', level: 0.1 }); },
  fanfare()  { [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
                 this.tone(f, 0.42, { type: 'triangle', level: 0.13, delay: i * 0.14 })); },
};
