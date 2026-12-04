// 오디오 — BGM 3종을 Web Audio로 직접 합성하고, 영상 원음·사용자 음원을 섞는다.
// 컷 경계에서 소리가 뚝 끊기지 않도록 컷마다 0.22~0.3초 페이드 인/아웃을 건다.

const BPM = 92;

function makeNoise(ctx, dur = 1) {
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function tone(ctx, out, opts) {
  const { at, dur, freq, type = 'sine', gain = 0.1, attack = 0.008, glide = 0 } = opts;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(20, glide), at + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(gain, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  let last = o;
  if (opts.filter) {
    const f = ctx.createBiquadFilter();
    f.type = opts.filter.type || 'lowpass';
    f.frequency.value = opts.filter.freq || 800;
    f.Q.value = opts.filter.q || 0.7;
    o.connect(f);
    last = f;
  }
  last.connect(g);
  g.connect(out);
  o.start(at);
  o.stop(at + dur + 0.05);
  return { osc: o, gain: g };
}

function kick(ctx, out, at, vol) {
  tone(ctx, out, { at, dur: 0.34, freq: 62, glide: 38, type: 'sine', gain: vol * 0.55, attack: 0.004 });
}

function hat(ctx, out, at, vol) {
  const src = ctx.createBufferSource();
  src.buffer = makeNoise(ctx, 0.08);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 7000;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol * 0.5, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
  src.connect(hp).connect(g).connect(out);
  src.start(at);
  src.stop(at + 0.09);
}

function pluck(ctx, out, at, freq, vol, dur = 0.9) {
  const main = tone(ctx, out, { at, dur, freq, type: 'sine', gain: vol, attack: 0.006 });
  tone(ctx, out, { at, dur: dur * 0.5, freq: freq * 2, type: 'triangle', gain: vol * 0.28, attack: 0.004 });
  return main;
}

// ── BGM 3종 ───────────────────────────────────────────────
function schedulePulse(ctx, out, at, dur, vol) {
  const beat = 60 / BPM;
  const bar = beat * 4;
  const roots = [55, 43.65, 65.41, 49];
  const scale = [220, 261.63, 293.66, 329.63, 392];
  for (let t = 0; t < dur; t += bar) {
    const b = Math.round(t / bar);
    const root = roots[b % roots.length];
    if (t + bar * 0.6 < dur) {
      kick(ctx, out, at + t, vol);
      kick(ctx, out, at + t + beat * 2, vol * 0.9);
    }
    for (let i = 0; i < 4; i++) {
      const ht = t + (i + 0.5) * beat;
      if (ht < dur) hat(ctx, out, at + ht, vol * 0.32);
    }
    tone(ctx, out, {
      at: at + t,
      dur: Math.min(bar * 0.9, dur - t),
      freq: root,
      type: 'triangle',
      gain: vol * 0.16,
      attack: 0.03,
      filter: { type: 'lowpass', freq: 380 },
    });
    if (b % 2 === 1) {
      const motif = [0, 2, 4, 2, 3, 1];
      motif.forEach((mi, i) => {
        const nt = t + beat * (i * 0.75 + 0.5);
        if (nt < dur - 0.4) pluck(ctx, out, at + nt, scale[(mi + b) % scale.length], vol * 0.07, 0.7);
      });
    }
  }
}

function scheduleAmbient(ctx, out, at, dur, vol) {
  const chords = [
    [110, 164.81, 220, 261.63],
    [87.31, 130.81, 174.61, 220],
    [130.81, 196, 261.63, 329.63],
    [98, 146.83, 196, 246.94],
  ];
  const seg = Math.max(6, dur / Math.max(1, Math.round(dur / 8)));
  for (let t = 0, i = 0; t < dur; t += seg, i++) {
    const chord = chords[i % chords.length];
    const len = Math.min(seg * 1.25, dur - t);
    chord.forEach((f, j) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = (j % 2 === 0 ? 1 : -1) * 4;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 640;
      lp.Q.value = 0.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at + t);
      g.gain.linearRampToValueAtTime(vol * 0.045, at + t + 2.2);
      g.gain.setValueAtTime(vol * 0.045, at + t + len - 1.6);
      g.gain.linearRampToValueAtTime(0.0001, at + t + len);
      o.connect(lp).connect(g).connect(out);
      o.start(at + t);
      o.stop(at + t + len + 0.1);
    });
    tone(ctx, out, { at: at + t, dur: len, freq: chord[0] / 2, type: 'sine', gain: vol * 0.05, attack: 1.4 });
  }
}

function scheduleKeys(ctx, out, at, dur, vol) {
  const beat = 60 / 84;
  const scale = [174.61, 220, 261.63, 293.66, 349.23, 392];
  const delay = ctx.createDelay(1.0);
  delay.delayTime.value = 0.34;
  const fb = ctx.createGain();
  fb.gain.value = 0.24;
  const wet = ctx.createGain();
  wet.gain.value = 0.35;
  delay.connect(fb).connect(delay);
  delay.connect(wet).connect(out);
  for (let t = 0, i = 0; t < dur; t += beat * 1.5, i++) {
    const f = scale[(i * 3 + (i % 2)) % scale.length];
    if (t < dur - 0.6) {
      const p = pluck(ctx, out, at + t, f, vol * 0.09, 1.4);
      p.gain.connect(delay);
    }
    if (i % 4 === 0 && t < dur - 2) {
      tone(ctx, out, { at: at + t, dur: 3.4, freq: scale[0] / 2, type: 'sine', gain: vol * 0.055, attack: 0.6 });
    }
  }
}

function scheduleBgm(ctx, out, kind, at, dur, vol) {
  if (!dur || dur <= 0.2 || kind === 'none') return;
  const fadeIn = Math.min(0.9, dur * 0.15);
  const fadeOut = Math.min(1.2, dur * 0.2);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(vol, at + fadeIn);
  g.gain.setValueAtTime(vol, at + Math.max(fadeIn, dur - fadeOut));
  g.gain.linearRampToValueAtTime(0.0001, at + dur);
  g.connect(out);

  if (kind === 'pulse') schedulePulse(ctx, g, at, dur, 1);
  else if (kind === 'ambient') scheduleAmbient(ctx, g, at, dur, 1);
  else if (kind === 'keys') scheduleKeys(ctx, g, at, dur, 1);}

// ── 효과음 ────────────────────────────────────────────────
function whoosh(ctx, out, at, vol = 0.08) {
  const src = ctx.createBufferSource();
  src.buffer = makeNoise(ctx, 0.5);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 0.9;
  bp.frequency.setValueAtTime(420, at);
  bp.frequency.exponentialRampToValueAtTime(2600, at + 0.35);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.07);
  g.gain.linearRampToValueAtTime(0.0001, at + 0.42);
  src.connect(bp).connect(g).connect(out);
  src.start(at);
  src.stop(at + 0.5);
}

function pop(ctx, out, at, vol = 0.06) {
  tone(ctx, out, { at, dur: 0.12, freq: 640, glide: 380, type: 'sine', gain: vol, attack: 0.004 });
}

// ── 믹서 ─────────────────────────────────────────────────
export class Mixer {
  constructor() {
    this.ctx = null;
    this.out = null;
    this.streamDest = null;
    this.sources = new WeakMap();
    this.active = [];
    this.userBuffer = null;
    this.userName = '';
  }

  ensure() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC({ sampleRate: 48000, latencyHint: 'interactive' });
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 2.5;
    this.out = this.ctx.createGain();
    this.out.gain.value = 1;
    this.out.connect(comp);
    this.streamDest = this.ctx.createMediaStreamDestination();
    comp.connect(this.streamDest);
    comp.connect(this.ctx.destination);
    return this.ctx;
  }

  async resume() {
    const ctx = this.ensure();
    if (ctx.state !== 'running') {
      try { await ctx.resume(); } catch { /* 사용자 제스처 필요 */ }
    }
    return ctx;
  }

  attach(el) {
    const ctx = this.ensure();
    let rec = this.sources.get(el);
    if (!rec) {
      const src = ctx.createMediaElementSource(el);
      const gain = ctx.createGain();
      gain.gain.value = 1;
      src.connect(gain);
      gain.connect(this.out);
      rec = { src, gain };
      this.sources.set(el, rec);
    }
    return rec;
  }

  async loadAudio(file) {
    const ctx = this.ensure();
    const buf = await file.arrayBuffer();
    const audio = await ctx.decodeAudioData(buf.slice(0));
    this.userBuffer = audio;
    this.userName = file.name;
    return audio;
  }

  clearUserAudio() {
    this.userBuffer = null;
    this.userName = '';
  }

  // 재생 시작 시점에 맞춰 BGM·효과음·영상 원음 페이드를 예약한다.
  schedule(proj, from = 0, media = null) {
    const ctx = this.ensure();
    const at = ctx.currentTime + 0.08;
    const total = proj.clips.reduce((s, c) => s + (c.type === 'video'
      ? Math.max(0.3, ((c.trimEnd || 0) - (c.trimStart || 0)) / Math.max(0.25, c.speed || 1))
      : Math.max(0.4, c.dur || 2.6)), 0);
    const remain = Math.max(0.1, total - from);

    // BGM
    if (proj.userAudioName && this.userBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.userBuffer;
      const g = ctx.createGain();
      const vol = (proj.bgmVolume ?? 0.5) * 0.9;
      const offset = Math.min(from, Math.max(0, this.userBuffer.duration - 0.2));
      const dur = Math.min(this.userBuffer.duration - offset, remain);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(vol, at + Math.min(0.8, dur * 0.2));
      g.gain.setValueAtTime(vol, at + Math.max(0.9, dur - 1.0));
      g.gain.linearRampToValueAtTime(0.0001, at + dur);
      src.connect(g).connect(this.out);
      src.start(at, offset);
      src.stop(at + dur + 0.05);
      this.active.push({ stop: () => { try { src.stop(); } catch { /* noop */ } } });
    } else if (proj.bgm && proj.bgm !== 'none') {
      const bed = ctx.createGain();
      bed.gain.value = 1;
      bed.connect(this.out);
      try {
        scheduleBgm(ctx, bed, proj.bgm, at, remain, (proj.bgmVolume ?? 0.5) * 0.55);
      } catch (err) {
        console.warn('BGM 합성 실패', err);
      }
      this.active.push({ stop: () => { try { bed.disconnect(); } catch { /* noop */ } } });
    }

    // 컷별 효과음 + 영상 원음 페이드
    let t = 0;
    proj.clips.forEach((clip, i) => {
      const dur = clip.type === 'video'
        ? Math.max(0.3, ((clip.trimEnd || 0) - (clip.trimStart || 0)) / Math.max(0.25, clip.speed || 1))
        : Math.max(0.4, clip.dur || 2.6);
      const start = t;
      const end = t + dur;
      t = end;
      if (i > 0 && end > from) {
        const shouldWhoosh = clip.transition !== 'cut';
        const when = at + Math.max(0, start - from);
        if ((proj.sfx === 'whoosh' || proj.sfx === 'both') && shouldWhoosh) whoosh(ctx, this.out, when);
        if ((proj.sfx === 'pop' || proj.sfx === 'both') && !shouldWhoosh) pop(ctx, this.out, when);
      }
      if (clip.type === 'video' && media) {
        const rec = media.get(clip.src);
        if (rec && rec.el) {
          const { gain } = this.attach(rec.el);
          const vol = clip.volume ?? 0.9;
          const a = Math.max(at, at + (start - from));
          gain.gain.cancelScheduledValues(0);
          if (start - from <= 0) {
            gain.gain.setValueAtTime(vol, a);
          } else {
            gain.gain.setValueAtTime(0.0001, a);
            gain.gain.linearRampToValueAtTime(vol, a + 0.22); // 컷 인 페이드
          }
          const fadeStart = Math.max(a + 0.25, at + (end - from) - 0.3);
          gain.gain.setValueAtTime(vol, fadeStart);
          gain.gain.linearRampToValueAtTime(0.0001, at + (end - from)); // 컷 아웃 페이드
        }
      }
    });
  }

  stop() {
    for (const n of this.active) {
      try { n.stop(); } catch { /* noop */ }
    }
    this.active = [];
    if (this.ctx) {
      // 영상 원음 게인을 즉시 0으로 (팝 방지)
      const now = this.ctx.currentTime;
      for (const el of document.querySelectorAll('video')) {
        const rec = this.sources.get(el);
        if (rec) {
          try {
            rec.gain.gain.cancelScheduledValues(now);
            rec.gain.gain.setValueAtTime(rec.gain.gain.value, now);
            rec.gain.gain.linearRampToValueAtTime(0.0001, now + 0.05);
          } catch { /* noop */ }
        }
      }
    }
  }
}
