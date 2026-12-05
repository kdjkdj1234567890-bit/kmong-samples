// ARCADE RUSH — Web Audio. Everything is synthesized; no audio files to load.

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.muted = false;
    this.musicOn = false;
    this._timer = null;
    this._step = 0;
    this._nextTime = 0;
    this._intensity = 0;
    this._noise = null;
    this._bpm = 132;
    this.played = 0;
    this.analyser = null;
  }

  // Must be called from a user gesture (click / touch / key).
  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return this.ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.master.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);

    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 22;
    comp.ratio.value = 5;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    comp.connect(this.master);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.55;
    this.sfxGain.connect(comp);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.0;
    this.musicGain.connect(comp);

    // 1s of noise, reused for percussive textures.
    const len = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this._noise = buf;

    if (this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  }

  setMuted(m) {
    this.muted = m;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(m ? 0 : 0.9, t, 0.02);
  }

  _tone({ type = "sine", f0 = 440, f1 = null, dur = 0.15, gain = 0.3, delay = 0, attack = 0.005, curve = "exp" }) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1) {
      if (curve === "exp") o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
      else o.frequency.linearRampToValueAtTime(f1, t + dur);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfxGain);
    o.start(t);
    o.stop(t + dur + 0.02);
    this.played++;
  }

  _noiseBurst({ dur = 0.12, gain = 0.25, hp = 600, lp = null, delay = 0 }) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise;
    src.playbackRate.value = 1;
    const f = this.ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = hp;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = src.connect(f);
    if (lp) {
      const l = this.ctx.createBiquadFilter();
      l.type = "lowpass";
      l.frequency.value = lp;
      node = node.connect(l);
    }
    node.connect(g).connect(this.sfxGain);
    src.start(t);
    src.stop(t + dur + 0.02);
    this.played++;
  }

  // RMS of what is actually going to the speakers (0..1).
  getLevel() {
    if (!this.analyser) return 0;
    const n = this.analyser.fftSize;
    const buf = new Float32Array(n);
    this.analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += buf[i] * buf[i];
    return Math.sqrt(sum / n);
  }

  shoot() {
    this._tone({ type: "square", f0: 900, f1: 420, dur: 0.06, gain: 0.06 });
  }

  hit() {
    this._noiseBurst({ dur: 0.045, gain: 0.09, hp: 1800 });
  }

  kill() {
    this._tone({ type: "triangle", f0: 340, f1: 90, dur: 0.16, gain: 0.2 });
    this._noiseBurst({ dur: 0.16, gain: 0.16, hp: 500, lp: 5200 });
  }

  pickup(pitch = 0) {
    const base = 660 * Math.pow(1.06, pitch % 8);
    this._tone({ type: "sine", f0: base, f1: base * 1.6, dur: 0.09, gain: 0.12 });
  }

  levelUp() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => this._tone({ type: "triangle", f0: f, dur: 0.22, gain: 0.16, delay: i * 0.07 }));
  }

  hurt() {
    this._tone({ type: "sawtooth", f0: 220, f1: 55, dur: 0.34, gain: 0.26 });
    this._noiseBurst({ dur: 0.22, gain: 0.2, hp: 200 });
  }

  dash() {
    this._noiseBurst({ dur: 0.24, gain: 0.16, hp: 900, lp: 6000 });
    this._tone({ type: "sine", f0: 240, f1: 900, dur: 0.2, gain: 0.1 });
  }

  boss() {
    this._tone({ type: "sawtooth", f0: 110, f1: 42, dur: 1.1, gain: 0.22, curve: "lin" });
    this._tone({ type: "square", f0: 55, dur: 1.2, gain: 0.1 });
  }

  ui() {
    this._tone({ type: "sine", f0: 720, f1: 980, dur: 0.05, gain: 0.08 });
  }

  over() {
    [392, 329.6, 261.6, 196].forEach((f, i) => this._tone({ type: "triangle", f0: f, dur: 0.5, gain: 0.2, delay: i * 0.14 }));
  }

  win() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
      this._tone({ type: "triangle", f0: f, dur: 0.6, gain: 0.18, delay: i * 0.1 })
    );
  }

  // --- music: a 16-step loop, bass + kick + hat + arp; intensity adds layers ---
  startMusic() {
    if (!this.ctx) return;
    if (this.musicOn) return;
    this.musicOn = true;
    this._step = 0;
    this._nextTime = this.ctx.currentTime + 0.08;
    const t = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(t);
    this.musicGain.gain.setTargetAtTime(0.34, t, 0.4);
    this._timer = setInterval(() => this._schedule(), 60);
  }

  stopMusic(fade = 0.4) {
    if (!this.ctx) return;
    this.musicOn = false;
    const t = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(t);
    this.musicGain.gain.setTargetAtTime(0.0, t, fade / 3);
    clearInterval(this._timer);
    this._timer = null;
  }

  setIntensity(v) {
    this._intensity = Math.max(0, Math.min(2, v));
  }

  _schedule() {
    if (!this.ctx || !this.musicOn) return;
    const spb = 60 / this._bpm;
    const stepDur = spb / 4;
    while (this._nextTime < this.ctx.currentTime + 0.2) {
      this._playStep(this._step, this._nextTime);
      this._nextTime += stepDur;
      this._step = (this._step + 1) % 32;
    }
  }

  _env(node, t, dur, gain) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0003, gain), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    node.connect(g).connect(this.musicGain);
    return g;
  }

  _playStep(step, t) {
    if (!this.ctx) return;
    const s16 = step % 16;
    const barIdx = Math.floor(step / 16);
    const i = this._intensity;
    const roots = [55, 55, 65.41, 49]; // A1 A1 C2 G1
    const root = roots[barIdx % 4];

    // kick
    if (s16 % 4 === 0 || (i >= 1 && s16 === 14)) {
      const o = this.ctx.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(46, t + 0.13);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.5, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(this.musicGain);
      o.start(t);
      o.stop(t + 0.2);
    }

    // hat (every 8th, 16ths at high intensity)
    if (s16 % 2 === 0 || i >= 1.5) {
      const src = this.ctx.createBufferSource();
      src.buffer = this._noise;
      const f = this.ctx.createBiquadFilter();
      f.type = "highpass";
      f.frequency.value = 8200;
      const g = this.ctx.createGain();
      const acc = s16 % 4 === 2 ? 0.1 : 0.055;
      g.gain.setValueAtTime(acc, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      src.connect(f).connect(g).connect(this.musicGain);
      src.start(t);
      src.stop(t + 0.07);
    }

    // bass on 8ths
    if (s16 % 2 === 0) {
      const o = this.ctx.createOscillator();
      o.type = "sawtooth";
      const oct = s16 === 6 || s16 === 14 ? 2 : 1;
      o.frequency.value = root * oct;
      const f = this.ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 420 + (s16 % 4 === 0 ? 500 : 0);
      o.connect(f);
      this._env(f, t, 0.16, 0.16);
      o.start(t);
      o.stop(t + 0.2);
      o.onended = null;
    }

    // arp (from bar 2 / after 12s)
    if (barIdx >= 1) {
      const scale = [0, 7, 12, 15, 19, 15, 12, 7];
      const semi = scale[s16 % scale.length];
      const o = this.ctx.createOscillator();
      o.type = i >= 1 ? "square" : "triangle";
      o.frequency.value = root * 4 * Math.pow(2, semi / 12);
      this._env(o, t, 0.11, i >= 1 ? 0.055 : 0.08);
      o.start(t);
      o.stop(t + 0.14);
    }
  }
}
