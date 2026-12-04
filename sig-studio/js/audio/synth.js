// 사운드 엔진 — 악기별 보이스. 전부 합성이고 샘플은 쓰지 않는다.
// 목표는 "깡통 미디"가 아니라 실제 방송 시그의 질감: 서브, 어택, 공간, 새츄레이션.

import { midiToFreq } from '../core/theory.js';

// 4차 버터워스 로우패스(노이즈 대역 제한). 22k까지 뻗은 노이즈는 심벌이 "디지털"하게 들리고
// 인터샘플 피크를 키운다. 실제 드럼 샘플처럼 16k 위를 떨어뜨린다.
function lowpass4(data, sr, fc, passes = 1) {
  const w0 = 2 * Math.PI * fc / sr, c = Math.cos(w0), alpha = Math.sin(w0) / (2 * 0.7071);
  const b0 = (1 - c) / 2, b1 = 1 - c, b2 = (1 - c) / 2;
  const a0 = 1 + alpha, a1 = -2 * c, a2 = 1 - alpha;
  for (let p = 0; p < passes; p++) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < data.length; i++) {
      const x = data[i];
      const y = (b0 / a0) * x + (b1 / a0) * x1 + (b2 / a0) * x2 - (a1 / a0) * y1 - (a2 / a0) * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y; data[i] = y;
    }
  }
}

export function makeNoiseBuffer(ctx, seconds = 4) {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let b0 = 0, b1 = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.98 * b0 + 0.02 * w;
      b1 = 0.9 * b1 + 0.1 * w;
      d[i] = w * 0.7 + b0 * 1.5 + b1 * 0.5;
    }
    lowpass4(d, ctx.sampleRate, 15500, 2);
  }
  return buf;
}

export function makeIR(ctx, seconds = 2.2, decay = 2.6, damp = 0.6) {
  const sr = ctx.sampleRate;
  const n = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const env = Math.pow(1 - t, decay);
      const w = Math.random() * 2 - 1;
      lp += (w - lp) * (0.12 + damp * 0.5 * (1 - t));
      d[i] = lp * env;
    }
    for (let k = 0; k < 6; k++) {
      const pos = Math.floor((0.008 + k * 0.017 + Math.random() * 0.01) * sr);
      if (pos < n) d[pos] += (Math.random() * 2 - 1) * 0.5 * (1 - k / 7);
    }
  }
  return buf;
}

const curveCache = new Map();
export function driveCurve(amount = 2) {
  const key = amount.toFixed(2);
  if (curveCache.has(key)) return curveCache.get(key);
  const n = 2048;
  const c = new Float32Array(n);
  const norm = Math.tanh(amount);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(x * amount) / norm;
  }
  curveCache.set(key, c);
  return c;
}

function shaper(ctx, amount) {
  if (!SHAPE_ON) return ctx.createGain();
  const s = ctx.createWaveShaper();
  s.curve = driveCurve(amount);
  s.oversample = '4x';
  return s;
}

let SHAPE_ON = true;
export function setShape(on) { SHAPE_ON = !!on; }

export class Synth {
  constructor(ctx, buses, opts = {}) {
    this.ctx = ctx;
    this.buses = buses;
    this.rnd = opts.rnd || Math.random;
    this.noise = opts.noise || makeNoiseBuffer(ctx);
  }

  route(dest, pan = 0) {
    if (!pan) return dest;
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(dest);
    return p;
  }

  noiseSrc(t, dur) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const max = Math.max(0, this.noise.duration - dur - 0.05);
    s.start(t, this.rnd() * max, dur);
    return s;
  }

  send(node, amount) {
    if (!amount || !this.buses.reverb) return;
    const g = this.ctx.createGain();
    g.gain.value = amount;
    node.connect(g).connect(this.buses.reverb);
  }

  sendDelay(node, amount) {
    if (!amount || !this.buses.delay) return;
    const g = this.ctx.createGain();
    g.gain.value = amount;
    node.connect(g).connect(this.buses.delay);
  }

  play(ev, preset) {
    const fn = this[ev.inst];
    if (fn) fn.call(this, Math.max(0, ev.t), ev.vel, ev, preset);
  }

  // ── 드럼 ────────────────────────────────────
  kick(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.drums, 0);
    const tone = preset.tone.kickPitch || 1;
    const len = preset.tone.kickLen || 0.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.92 * v, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.33 * v, t + 0.09);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.connect(out);

    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(168 * tone, t);
    o.frequency.exponentialRampToValueAtTime(57 * tone, t + 0.055);
    o.frequency.exponentialRampToValueAtTime(43 * tone, t + len * 0.85);
    o.connect(g);
    o.start(t); o.stop(t + len + 0.02);

    const n = this.noiseSrc(t, 0.035);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2900;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.30 * v, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);
    n.connect(hp).connect(ng).connect(out);

    const n2 = this.noiseSrc(t, 0.05);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 1.1;
    const ng2 = ctx.createGain();
    ng2.gain.setValueAtTime(0.12 * v, t);
    ng2.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    n2.connect(bp).connect(ng2).connect(out);
  }

  clap(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.drums, 0.03);
    const base = 0.30 * v;
    [0, 0.009, 0.019, 0.03].forEach((d, i) => {
      const n = this.noiseSrc(t + d, 0.08);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1250 + i * 180; bp.Q.value = 1.3;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 550;
      const g = ctx.createGain();
      g.gain.setValueAtTime(base * (1 - i * 0.16), t + d);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + (i === 3 ? 0.19 : 0.035));
      n.connect(bp).connect(hp).connect(g).connect(out);
    });
    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(196, t); o.frequency.exponentialRampToValueAtTime(150, t + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.10 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.11);
    this.send(g, preset.tone.reverbMix * 0.5);
  }

  snare(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.drums, -0.05);
    const n = this.noiseSrc(t, 0.2);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2100; bp.Q.value = 0.9;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.34 * v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
    n.connect(bp).connect(hp).connect(g).connect(out);

    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(196, t); o.frequency.exponentialRampToValueAtTime(158, t + 0.08);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.13 * v, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(og).connect(out); o.start(t); o.stop(t + 0.1);
  }

  hat(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.drums, ev.pan ?? -0.12);
    const n = this.noiseSrc(t, 0.07);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7200;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 10500; bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.105 * v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    n.connect(hp).connect(bp).connect(g).connect(out);
  }

  open(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.drums, ev.pan ?? 0.12);
    const n = this.noiseSrc(t, 0.32);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6500;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 9800; bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.085 * v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    n.connect(hp).connect(bp).connect(g).connect(out);
  }

  ghost(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.drums, ev.pan ?? 0.2);
    const n = this.noiseSrc(t, 0.04);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.05 * v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
    n.connect(hp).connect(g).connect(out);
  }

  tom(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.drums, (ev.midi || 45) > 45 ? 0.25 : -0.25);
    const f = midiToFreq(ev.midi || 45);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f * 1.7, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.07);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5 * v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.34);
    const n = this.noiseSrc(t, 0.03);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1400;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.10 * v, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    n.connect(hp).connect(ng).connect(out);
  }

  crash(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.drums, 0.18);
    const n = this.noiseSrc(t, 1.4);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3200;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 7800; bp.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.19 * v, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    n.connect(hp).connect(bp).connect(g).connect(out);
    this.send(g, 0.35);
  }

  // ── 화성 ────────────────────────────────────
  stab(t, v, ev, preset) {
    const ctx = this.ctx;
    const notes = ev.notes || [];
    if (!notes.length) return;
    const out = this.route(this.buses.music, 0);
    const game = preset.id === 'game';
    const lofi = preset.id === 'talk';
    const bright = preset.id === 'cam';

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = game ? 1.2 : 2.2;
    lp.frequency.setValueAtTime(game ? 900 : lofi ? 700 : 520, t);
    lp.frequency.exponentialRampToValueAtTime(game ? 2600 : lofi ? 1800 : bright ? 4200 : 3000, t + 0.025);
    lp.frequency.exponentialRampToValueAtTime(game ? 900 : lofi ? 550 : 1100, t + (ev.dur || 0.3) * 1.6);

    const g = ctx.createGain();
    const peak = (ev.big ? 0.60 : 0.52) * v;
    const dur = ev.dur || 0.3;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(peak * 0.42, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.9);
    lp.connect(g).connect(out);
    if (game) g.connect(shaper(ctx, 5.5)).connect(out);

    notes.forEach((m, i) => {
      const f = midiToFreq(m);
      const pan = (i - (notes.length - 1) / 2) * 0.16;
      const tg = this.route(lp, pan);
      const a = ctx.createOscillator(); a.type = 'sawtooth'; a.frequency.value = f; a.detune.value = bright ? 7 : -5;
      const b = ctx.createOscillator(); b.type = lofi ? 'sine' : 'square'; b.frequency.value = f; b.detune.value = -7;
      const ag = ctx.createGain(); ag.gain.value = lofi ? 0.10 : 0.085;
      const bg = ctx.createGain(); bg.gain.value = lofi ? 0.13 : 0.045;
      a.connect(ag).connect(tg); b.connect(bg).connect(tg);
      a.start(t); a.stop(t + dur * 2 + 0.1);
      b.start(t); b.stop(t + dur * 2 + 0.1);
    });
    // 저역 보강(코드 루트 -1옥타브)
    const sub = ctx.createOscillator(); sub.type = 'sine';
    sub.frequency.value = midiToFreq(notes[0] - 12);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, t);
    sg.gain.exponentialRampToValueAtTime(0.10 * v, t + 0.01);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.5);
    sub.connect(sg).connect(out); sub.start(t); sub.stop(t + dur * 1.6);

    this.send(g, preset.tone.reverbMix);
    if (bright) this.sendDelay(g, preset.tone.delay * 0.5);
  }

  pad(t, v, ev, preset) {
    const ctx = this.ctx;
    const notes = ev.notes || [];
    const dur = ev.dur || 2;
    const out = this.route(this.buses.music, 0);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = preset.id === 'talk' ? 900 : 1400; lp.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.5 * v, t + Math.min(0.9, dur * 0.3));
    g.gain.setValueAtTime(0.5 * v, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.8);
    lp.connect(g).connect(out);
    notes.forEach((m, i) => {
      const f = midiToFreq(m);
      const p = this.route(lp, (i - (notes.length - 1) / 2) * 0.3);
      [-8, 7].forEach((d) => {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d;
        const og = ctx.createGain(); og.gain.value = 0.055;
        o.connect(og).connect(p); o.start(t); o.stop(t + dur + 0.9);
      });
    });
    this.send(g, 0.28);
  }

  // ── 베이스 ──────────────────────────────────
  bass(t, v, ev, preset) {
    const style = preset.bass.style;
    if (style === '808') return this.bass808(t, v, ev, preset);
    const ctx = this.ctx, out = this.route(this.buses.bass, 0);
    const f = midiToFreq(ev.midi);
    const dur = ev.dur || 0.2;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = style === 'pluck' ? 7 : 1.2;
    const g = ctx.createGain();
    const peak = style === 'drive' ? 0.30 : 0.40;

    if (style === 'pluck') {
      lp.frequency.setValueAtTime(2400, t);
      lp.frequency.exponentialRampToValueAtTime(280, t + 0.09);
    } else {
      lp.frequency.setValueAtTime(style === 'warm' ? 420 : 1100, t);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak * v, t + 0.006);
    g.gain.exponentialRampToValueAtTime(peak * v * 0.55, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.35);

    const pre = style === 'drive' ? shaper(ctx, preset.tone.bassDrive) : null;
    if (pre) pre.connect(lp); else { /* direct */ }
    lp.connect(g).connect(out);

    const saw = ctx.createOscillator();
    saw.type = style === 'warm' ? 'triangle' : 'sawtooth';
    saw.frequency.value = f;
    const sg = ctx.createGain(); sg.gain.value = 0.55;
    saw.connect(sg);
    sg.connect(pre || lp);

    const sub = ctx.createOscillator(); sub.type = 'sine'; sub.frequency.value = f;
    const subg = ctx.createGain(); subg.gain.value = 0.85;
    sub.connect(subg).connect(g);

    saw.start(t); saw.stop(t + dur * 1.5 + 0.05);
    sub.start(t); sub.stop(t + dur * 1.5 + 0.05);
  }

  bass808(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.bass, 0);
    const f = midiToFreq(ev.midi);
    const dur = Math.max(0.3, ev.dur || 0.6);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f * 1.45, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f * 2;
    const o2g = ctx.createGain(); o2g.gain.value = 0.16;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.72 * v, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.52 * v, t + 0.22);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.9;
    const sat = shaper(ctx, preset.tone.bassDrive);
    o.connect(g); o2.connect(o2g).connect(g);
    g.connect(sat).connect(lp).connect(out);
    o.start(t); o.stop(t + dur + 0.02);
    o2.start(t); o2.stop(t + dur + 0.02);
  }

  // ── 리드 ────────────────────────────────────
  lead(t, v, ev, preset) {
    const style = preset.motif.style;
    if (style === 'bell') return this.bell(t, v, ev, preset);
    if (style === 'rhodes') return this.rhodes(t, v, ev, preset);
    if (style === 'saw') return this.leadSaw(t, v, ev, preset);
    return this.leadPluck(t, v, ev, preset);
  }

  leadPluck(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.music, 0.04);
    const f = midiToFreq(ev.midi);
    const dur = ev.dur || 0.24;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.30 * v, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.7);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
    lp.connect(g).connect(out);
    const a = ctx.createOscillator(); a.type = 'triangle'; a.frequency.value = f;
    const b = ctx.createOscillator(); b.type = 'sine'; b.frequency.value = f * 2;
    const ag = ctx.createGain(); ag.gain.value = 0.9;
    const bg = ctx.createGain(); bg.gain.value = 0.30;
    a.connect(ag).connect(lp); b.connect(bg).connect(lp);
    a.start(t); a.stop(t + dur * 1.8 + 0.02);
    b.start(t); b.stop(t + dur * 1.8 + 0.02);
    this.sendDelay(g, preset.tone.delay * 0.7);
    this.send(g, preset.tone.reverbMix * 0.8);
  }

  bell(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.music, 0);
    const f = midiToFreq(ev.midi);
    const dur = ev.dur || 0.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.26 * v, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 2.6);
    g.connect(out);
    [[1, 1], [2.76, 0.30], [5.4, 0.10]].forEach(([mul, amp]) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * mul;
      const og = ctx.createGain(); og.gain.value = amp;
      o.connect(og).connect(g);
      o.start(t); o.stop(t + dur * 2.7 + 0.02);
    });
    this.send(g, 0.45);
    this.sendDelay(g, preset.tone.delay * 0.5);
  }

  leadSaw(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.music, -0.05);
    const f = midiToFreq(ev.midi);
    const dur = ev.dur || 0.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22 * v, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.9);
    const dist = shaper(ctx, 3.2);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; lp.Q.value = 1.4;
    g.connect(dist).connect(lp).connect(out);
    const a = ctx.createOscillator(); a.type = 'sawtooth'; a.frequency.value = f; a.detune.value = 6;
    const b = ctx.createOscillator(); b.type = 'square'; b.frequency.value = f; b.detune.value = -8;
    const bg = ctx.createGain(); bg.gain.value = 0.45;
    a.connect(g); b.connect(bg).connect(g);
    a.start(t); a.stop(t + dur * 2 + 0.02);
    b.start(t); b.stop(t + dur * 2 + 0.02);
    this.send(g, preset.tone.reverbMix * 0.6);
  }

  rhodes(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.music, 0.02);
    const f = midiToFreq(ev.midi);
    const dur = ev.dur || 0.7;
    const carrier = ctx.createOscillator(); carrier.type = 'sine'; carrier.frequency.value = f;
    const mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.value = f;
    const modg = ctx.createGain();
    modg.gain.setValueAtTime(f * 1.6, t);
    modg.gain.exponentialRampToValueAtTime(f * 0.08, t + dur * 0.9);
    mod.connect(modg).connect(carrier.frequency);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.24 * v, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.8);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    carrier.connect(lp).connect(g).connect(out);
    carrier.start(t); carrier.stop(t + dur * 1.9);
    mod.start(t); mod.stop(t + dur * 1.9);

    // 테이프 워블
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.7 + this.rnd() * 0.5;
    const lg = ctx.createGain(); lg.gain.value = 4;
    lfo.connect(lg).connect(carrier.detune);
    lfo.start(t); lfo.stop(t + dur * 1.9);

    this.send(g, 0.35);
    this.sendDelay(g, preset.tone.delay * 0.4);
  }

  // ── 시그 태그 / FX ──────────────────────────
  horn(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.fx, 0);
    const root = midiToFreq(preset.chords[0].r + 12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16 * v, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.10 * v, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.1;
    lp.frequency.setValueAtTime(700, t);
    lp.frequency.exponentialRampToValueAtTime(2600, t + 0.12);
    lp.frequency.exponentialRampToValueAtTime(1200, t + 0.8);
    lp.connect(g).connect(out);
    [1, 1.5, 2].forEach((mul, i) => {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(root * mul * 0.94, t);
      o.frequency.exponentialRampToValueAtTime(root * mul, t + 0.09);
      o.detune.value = i * 6;
      const og = ctx.createGain(); og.gain.value = 0.4 / (i + 1);
      o.connect(og).connect(lp);
      o.start(t); o.stop(t + 0.9);
    });
    this.send(g, 0.5);
  }

  siren(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.fx, -0.1);
    const dur = ev.dur || 0.9;
    const base = midiToFreq(preset.chords[0].r + 24);
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(base, t);
    o.frequency.exponentialRampToValueAtTime(base * 1.5, t + dur * 0.55);
    o.frequency.exponentialRampToValueAtTime(base * 0.98, t + dur);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 3.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.13 * v, t + 0.06);
    g.gain.setValueAtTime(0.13 * v, t + dur * 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(bp).connect(g).connect(out);
    o.start(t); o.stop(t + dur + 0.05);
    this.send(g, 0.45);
  }

  riser(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.fx, 0);
    const dur = Math.max(0.4, ev.dur || 2);
    const n = this.noiseSrc(t, dur);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.Q.value = 1.6;
    hp.frequency.setValueAtTime(240, t);
    hp.frequency.exponentialRampToValueAtTime(7200, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.30 * v, t + dur * 0.96);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    n.connect(hp).connect(g).connect(out);

    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(1400, t + dur);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.05 * v, t + dur * 0.9);
    og.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(og).connect(out);
    o.start(t); o.stop(t + dur + 0.05);
    this.send(g, 0.3);
  }

  impact(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.fx, 0);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(30, t + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.55 * v, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + 1.55);
    const n = this.noiseSrc(t, 0.5);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.22 * v, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    n.connect(lp).connect(ng).connect(out);
    this.send(g, 0.35);
    this.send(ng, 0.4);
  }

  revcym(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.fx, 0.12);
    const dur = ev.dur || 0.9;
    const end = ev.atEnd || t + dur;
    const start = end - dur;
    const n = this.noiseSrc(start, dur);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(0.26 * v, end - 0.005);
    g.gain.linearRampToValueAtTime(0.0001, end + 0.01);
    n.connect(hp).connect(g).connect(out);
    this.send(g, 0.3);
  }

  subdrop(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.fx, 0);
    const dur = ev.dur || 1.6;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(26, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.42 * v, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.9);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + dur);
  }

  vinyl(t, v, ev, preset) {
    const ctx = this.ctx, out = this.route(this.buses.fx, 0);
    const dur = ev.dur || 2;
    const n = this.noiseSrc(t, dur);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 240;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.014 * v, t + 0.25);
    g.gain.setValueAtTime(0.014 * v, t + dur - 0.25);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    n.connect(hp).connect(lp).connect(g).connect(out);
    // 크랙클
    for (let i = 0; i < 14; i++) {
      const ct = t + this.rnd() * dur;
      const cn = this.noiseSrc(ct, 0.006);
      const chp = ctx.createBiquadFilter(); chp.type = 'highpass'; chp.frequency.value = 2200;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.03 * v * this.rnd(), ct);
      cg.gain.exponentialRampToValueAtTime(0.0001, ct + 0.006);
      cn.connect(chp).connect(cg).connect(out);
    }
  }
}
