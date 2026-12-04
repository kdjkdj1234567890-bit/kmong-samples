// 렌더 파이프라인: 버스 → 덕킹 → 리버브/딜레이 → 마스터 → JS 포스트(라우드니스·리미터)

import { Synth, makeIR, makeNoiseBuffer, driveCurve, setShape } from './synth.js';
import { buildBank, DRUM_VARIANTS } from './bank.js';
import { integratedLufs, truePeakDb, samplePeakDb, fullReport } from './analysis.js';
import { mulberry32, hashSeed } from '../core/rng.js';

function shaper(ctx, amount) {
  const s = ctx.createWaveShaper();
  s.curve = driveCurve(amount);
  s.oversample = '4x';
  return s;
}

function comp(ctx, o) {
  const c = ctx.createDynamicsCompressor();
  c.threshold.value = o.threshold;
  c.ratio.value = o.ratio;
  c.attack.value = o.attack;
  c.release.value = o.release;
  c.knee.value = o.knee ?? 6;
  return c;
}

export function buildGraph(ctx, song, opts = {}) {
  const preset = song.preset;
  const master = ctx.createGain();
  master.gain.value = 1;
  master.connect(ctx.destination);

  const glue = comp(ctx, { threshold: -18, ratio: 2.0, attack: 0.02, release: 0.26, knee: 9 });
  const mud = ctx.createBiquadFilter();
  mud.type = 'peaking'; mud.frequency.value = 330; mud.Q.value = 1.0; mud.gain.value = preset.tone.mud;
  const air = ctx.createBiquadFilter();
  air.type = 'highshelf'; air.frequency.value = 7200; air.gain.value = preset.tone.air;
  const lowShelf = ctx.createBiquadFilter();
  lowShelf.type = 'lowshelf'; lowShelf.frequency.value = 95; lowShelf.gain.value = preset.id === 'talk' ? 0.5 : 1.2;

  const masterIn = ctx.createGain();
  masterIn.connect(lowShelf).connect(mud).connect(air).connect(glue).connect(master);

  // 리버브
  const reverb = ctx.createGain();
  const pre = ctx.createDelay(0.2);
  pre.delayTime.value = preset.id === 'talk' ? 0.035 : 0.018;
  const conv = ctx.createConvolver();
  const irSec = opts.irSec || preset.tone.reverb;
  if (!opts.noReverb) conv.buffer = makeIR(ctx, irSec, preset.id === 'talk' ? 2.0 : 2.7, preset.id === 'hip' ? 0.8 : 0.62);
  const revReturn = ctx.createGain();
  revReturn.gain.value = preset.id === 'talk' ? 0.5 : 0.62;
  const revHP = ctx.createBiquadFilter();
  revHP.type = 'highpass'; revHP.frequency.value = 220;
  const revLP = ctx.createBiquadFilter();
  revLP.type = 'lowpass'; revLP.frequency.value = preset.id === 'talk' ? 3200 : 6200;
  reverb.connect(pre);
  if (!opts.noReverb) pre.connect(conv).connect(revHP).connect(revLP).connect(revReturn).connect(masterIn);

  // 딜레이(점8분)
  const delay = ctx.createGain();
  const dline = ctx.createDelay(1.2);
  dline.delayTime.value = (240 / song.bpm) * 0.75;
  const fb = ctx.createGain();
  fb.gain.value = preset.id === 'talk' ? 0.22 : 0.3;
  const dLP = ctx.createBiquadFilter();
  dLP.type = 'lowpass'; dLP.frequency.value = 3400;
  const dReturn = ctx.createGain();
  dReturn.gain.value = 0.4;
  delay.connect(dline).connect(dLP).connect(dReturn).connect(masterIn);
  dLP.connect(fb).connect(dline);

  // 드럼 버스
  const drums = ctx.createGain();
  const drumComp = comp(ctx, { threshold: -15, ratio: 3.0, attack: 0.006, release: 0.12 });
  const drumSat = shaper(ctx, 1.25);
  const drumTone = ctx.createBiquadFilter();
  drumTone.type = 'highshelf'; drumTone.frequency.value = 8600; drumTone.gain.value = 1.2;
  drums.connect(drumComp).connect(drumSat).connect(drumTone).connect(masterIn);

  // 베이스 버스
  const bass = ctx.createGain();
  const bassDuck = ctx.createGain();
  bassDuck.gain.value = 1;
  const bassHP = ctx.createBiquadFilter();
  bassHP.type = 'highpass'; bassHP.frequency.value = 26;
  const bassSat = shaper(ctx, 1.35);
  const bassTone = ctx.createBiquadFilter();
  bassTone.type = 'lowpass'; bassTone.frequency.value = preset.id === 'talk' ? 900 : 2600;
  bass.connect(bassDuck).connect(bassHP).connect(bassSat).connect(bassTone).connect(masterIn);

  // 음악 버스
  const music = ctx.createGain();
  const musicDuck = ctx.createGain();
  musicDuck.gain.value = 1;
  const musicHP = ctx.createBiquadFilter();
  musicHP.type = 'highpass'; musicHP.frequency.value = 120; musicHP.Q.value = 0.7;
  const musicComp = comp(ctx, { threshold: -20, ratio: 2.2, attack: 0.012, release: 0.18 });
  const musicEQ = ctx.createBiquadFilter();
  musicEQ.type = 'peaking'; musicEQ.frequency.value = 2400; musicEQ.Q.value = 0.9; musicEQ.gain.value = 0.8;
  const musicVocalDuck = ctx.createGain();
  musicVocalDuck.gain.value = 1;
  music.connect(musicDuck).connect(musicHP).connect(musicComp).connect(musicEQ).connect(musicVocalDuck).connect(masterIn);

  // FX
  const fx = ctx.createGain();
  fx.connect(masterIn);

  // 보컬
  const vocal = ctx.createGain();
  const vHP = ctx.createBiquadFilter(); vHP.type = 'highpass'; vHP.frequency.value = 90;
  const vPres = ctx.createBiquadFilter(); vPres.type = 'peaking'; vPres.frequency.value = 2800; vPres.Q.value = 1.1; vPres.gain.value = 2.4;
  const vDeEss = ctx.createBiquadFilter(); vDeEss.type = 'peaking'; vDeEss.frequency.value = 6600; vDeEss.Q.value = 2.2; vDeEss.gain.value = -2.2;
  const vComp = comp(ctx, { threshold: -24, ratio: 3.4, attack: 0.004, release: 0.16, knee: 8 });
  const vGain = ctx.createGain();
  vocal.connect(vHP).connect(vPres).connect(vDeEss).connect(vComp).connect(vGain).connect(masterIn);

  const buses = {
    drums, bass, music, fx, vocal, reverb, delay, masterIn, master,
    nodes: { bassDuck, musicDuck, musicVocalDuck, musicHP, vocal: vGain, drumComp, glue },
  };
  return buses;
}

const BUS_OF = {
  kick: 'drums', clap: 'drums', snare: 'drums', hat: 'drums', open: 'drums', ghost: 'drums',
  tom: 'drums', crash: 'drums', bass: 'bass', stab: 'music', lead: 'music', pad: 'music',
  riser: 'fx', impact: 'fx', revcym: 'fx', horn: 'fx', siren: 'fx', subdrop: 'fx', vinyl: 'fx',
};

// 뱅크에서 타격 하나를 꺼내 재생한다. 노드는 BufferSource + Gain 둘뿐.
class Sampler {
  constructor(ctx, bank, buses, rnd) {
    this.ctx = ctx; this.bank = bank; this.buses = buses; this.rnd = rnd;
    this.keys = [...bank.keys()];
  }

  nearest(prefix, midi) {
    let best = null, bestD = 1e9;
    for (const k of this.keys) {
      if (!k.startsWith(prefix)) continue;
      const m = Number(k.slice(prefix.length));
      const d = Math.abs(m - midi);
      if (d < bestD) { bestD = d; best = { k, m }; }
    }
    return best;
  }

  resolve(ev) {
    const r = this.rnd();
    if (DRUM_VARIANTS[ev.inst]) {
      const n = DRUM_VARIANTS[ev.inst];
      const it = this.bank.get(ev.inst + '.' + (Math.floor(r * n) % n));
      return it ? { item: it, rate: 1 + (r - 0.5) * 0.016 } : null;
    }
    if (ev.inst === 'crash') return { item: this.bank.get('crash.0'), rate: 1 };
    if (ev.inst === 'tom') {
      const direct = this.bank.get('tom:' + ev.midi);
      if (direct) return { item: direct, rate: 1 };
      const nb = this.nearest('tom:', ev.midi);
      return nb ? { item: this.bank.get(nb.k), rate: Math.pow(2, (ev.midi - nb.m) / 12) } : null;
    }
    if (ev.inst === 'bass') {
      const direct = this.bank.get('bass:' + ev.midi);
      if (direct) return { item: direct, rate: 1 };
      const nb = this.nearest('bass:', ev.midi);
      return nb ? { item: this.bank.get(nb.k), rate: Math.pow(2, (ev.midi - nb.m) / 12) } : null;
    }
    if (ev.inst === 'lead') {
      const direct = this.bank.get('lead:' + ev.midi);
      if (direct) return { item: direct, rate: 1 };
      const nb = this.nearest('lead:', ev.midi);
      return nb ? { item: this.bank.get(nb.k), rate: Math.pow(2, (ev.midi - nb.m) / 12) } : null;
    }
    if (ev.inst === 'stab' || ev.inst === 'pad') {
      const k = ev.inst + ':' + (ev.notes || []).join(',');
      const it = this.bank.get(k);
      if (it) return { item: it, rate: 1 };
      // 코드 구성이 달라졌으면 같은 수의 다른 코드로 대체
      const alt = this.keys.find((x) => x.startsWith(ev.inst + ':'));
      return alt ? { item: this.bank.get(alt), rate: 1 } : null;
    }
    if (ev.inst === 'riser') {
      const k = 'riser:' + Number(ev.dur || 0).toFixed(2);
      const it = this.bank.get(k);
      if (it) return { item: it, rate: 1 };
      const alt = this.keys.find((x) => x.startsWith('riser:'));
      return alt ? { item: this.bank.get(alt), rate: 1 } : null;
    }
    const it = this.bank.get(ev.inst + ':0');
    return it ? { item: it, rate: 1 } : null;
  }

  play(ev) {
    const t = Math.max(0, ev.t);
    const res = this.resolve(ev);
    if (!res || !res.item) return;
    const { item, rate } = res;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = item.buffer;
    if (rate !== 1) src.playbackRate.value = rate;
    src.loop = ev.inst === 'vinyl';
    const g = ctx.createGain();
    const gv = Math.max(0, Math.min(1.6, ev.vel / (item.ref || 0.9)));
    g.gain.value = gv;
    const life = item.dur / rate;
    if (ev.dur && ev.dur < life - 0.03) {
      const fade = Math.min(0.07, ev.dur * 0.35);
      g.gain.setValueAtTime(gv, t + Math.max(0, ev.dur - fade));
      g.gain.linearRampToValueAtTime(0.0001, t + ev.dur);
      src.start(t);
      src.stop(t + ev.dur + 0.02);
    } else {
      src.start(t);
    }
    src.connect(g).connect(this.buses[BUS_OF[ev.inst] || 'music']);
  }
}

function automateSong(ctx, buses, song, opts) {
  const { events, sections, breaths } = song;
  const preset = song.preset;
  const depth = { cam: 0.52, hip: 0.30, game: 0.22, talk: 0.16 }[preset.id] ?? 0.3;

  // 사이드체인: 킥마다 베이스·음악을 눌렀다 천천히 돌아온다.
  const kicks = events.filter((e) => e.inst === 'kick').map((e) => e.t).sort((a, b) => a - b);
  const bd = buses.nodes.bassDuck.gain, md = buses.nodes.musicDuck.gain;
  for (const t of kicks) {
    if (t < 0.05) continue;
    bd.setValueAtTime(1, t - 0.0012);
    bd.linearRampToValueAtTime(1 - depth, t + 0.011);
    bd.setTargetAtTime(1, t + 0.03, 0.062);
    md.setValueAtTime(1, t - 0.0012);
    md.linearRampToValueAtTime(1 - depth * 0.45, t + 0.012);
    md.setTargetAtTime(1, t + 0.032, 0.075);
  }

  // 구간별 필터: 빌드는 하이패스로 깎아 올려 드롭에서 확 열린다.
  const hp = buses.nodes.musicHP.frequency;
  sections.forEach((s, i) => {
    const base = preset.tone.hp;
    if (s.id === 'build') {
      hp.setValueAtTime(180, s.startSec);
      hp.exponentialRampToValueAtTime(2400, s.endSec - 0.02);
    } else if (s.id === 'break') {
      hp.setValueAtTime(480, s.startSec);
    } else if (s.id === 'intro') {
      hp.setValueAtTime(320, s.startSec);
      hp.exponentialRampToValueAtTime(base, s.endSec - 0.05);
    } else {
      hp.setValueAtTime(base, s.startSec);
    }
    if (i === sections.length - 1) hp.setValueAtTime(base, s.startSec);
  });

  // 드롭 직전 1/8박 무음
  const master = buses.master.gain;
  master.setValueAtTime(1, 0);
  for (const [a, b] of breaths) {
    master.setValueAtTime(1, Math.max(0, a - 0.004));
    master.linearRampToValueAtTime(0.0001, a);
    master.setValueAtTime(0.0001, Math.max(a, b - 0.004));
    master.linearRampToValueAtTime(1, b);
  }

  // 보컬이 있으면 그 구간만 반주를 -3dB (보컬 우선)
  if (opts.vocalSpan) {
    const [v0, v1] = opts.vocalSpan;
    const vd = buses.nodes.musicVocalDuck.gain;
    vd.setValueAtTime(1, Math.max(0, v0 - 0.02));
    vd.linearRampToValueAtTime(0.7, v0 + 0.02);
    vd.setValueAtTime(0.7, Math.max(v0 + 0.02, v1 - 0.05));
    vd.linearRampToValueAtTime(1, v1);
  }
}

function addVocal(ctx, buses, vocal, startSec, gainValue) {
  const { buffer } = vocal;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const g = ctx.createGain();
  const len = buffer.duration;
  g.gain.setValueAtTime(0.0001, startSec);
  g.gain.linearRampToValueAtTime(gainValue, startSec + (vocal.fade ?? 0.012));
  g.gain.setValueAtTime(gainValue, startSec + Math.max(0.02, len - 0.05));
  g.gain.linearRampToValueAtTime(0.0001, startSec + len);
  src.connect(g).connect(buses.vocal);
  src.start(startSec);
  return { node: g, end: startSec + len };
}

// ── JS 마스터 포스트: 게인 → 룩어헤드 리미터 ─────────────
function applyGain(chs, db) {
  const g = Math.pow(10, db / 20);
  for (const c of chs) for (let i = 0; i < c.length; i++) c[i] *= g;
}

function limiter(chs, sr, ceilingDb) {
  const ceil = Math.pow(10, ceilingDb / 20);
  const n = chs[0].length;
  const L = chs[0], R = chs[1] || chs[0];
  const look = Math.max(1, Math.floor(sr * 0.004));
  const rel = Math.exp(-1 / (0.075 * sr));
  const gain = new Float32Array(n);
  let env = 1;
  for (let i = 0; i < n; i++) {
    const p = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    const req = p > ceil ? ceil / p : 1;
    env = req < env ? req : env * rel + (1 - rel);
    if (env > 1) env = 1;
    gain[i] = env;
  }
  // 룩어헤드: 슬라이딩 최소값
  const out = new Float32Array(n);
  const deque = new Int32Array(n + 1);
  let head = 0, tail = 0;
  for (let i = n - 1; i >= 0; i--) {
    while (tail > head && gain[deque[tail - 1]] >= gain[i]) tail--;
    deque[tail++] = i;
    while (deque[head] > i + look) head++;
    out[i] = gain[deque[head]];
  }
  // 게인 곡선 평탄화: 공격은 즉시, 복귀만 천천히 (여기서 늦추면 피크가 새어 나간다)
  const sm = new Float32Array(n);
  let acc = 1;
  for (let i = 0; i < n; i++) {
    if (out[i] < acc) acc = out[i];
    else acc += (out[i] - acc) * 0.0018;
    sm[i] = acc;
  }
  for (let i = 0; i < n; i++) {
    L[i] *= sm[i];
    if (chs[1]) R[i] *= sm[i];
  }
  // 최종 안전 클립
  for (const c of chs) {
    for (let i = 0; i < c.length; i++) {
      if (c[i] > 1) c[i] = 1;
      else if (c[i] < -1) c[i] = -1;
    }
  }
}

export function finalizeMaster(chs, sr, opts = {}) {
  const target = opts.targetLufs ?? -10;
  const ceiling = opts.ceilingDb ?? -1.0;
  // 샘플 피크를 트루피크 상한보다 1dB 아래로 잡는다(인터샘플 오버가 0.5~0.9dB 뜨기 때문)
  const limitSample = ceiling - 1.9;
  const log = opts.debug ? (...a) => console.log('[master]', ...a) : () => {};
  fadeTail(chs, sr, 0.42);
  const dry = chs.map((c) => Float32Array.from(c));
  let gainDb = Math.max(-30, Math.min(18, target - integratedLufs(dry, sr)));
  for (let pass = 0; pass < 5; pass++) {
    for (let c = 0; c < chs.length; c++) chs[c].set(dry[c]);
    applyGain(chs, gainDb);
    softClip(chs, 1.14);
    limiter(chs, sr, limitSample);
    const m = integratedLufs(chs, sr);
    log('pass', pass, 'gain', gainDb.toFixed(2), 'lufs', m.toFixed(2), 'tp', truePeakDb(chs).toFixed(2));
    if (Math.abs(target - m) < 0.22) break;
    gainDb += Math.max(-2.5, Math.min(2.5, target - m));
  }
  const tp = truePeakDb(chs);
  log('before guard tp', tp.toFixed(2), 'sample', samplePeakDb(chs).toFixed(2));
  if (tp > ceiling + 0.02) {
    // 마지막 안전장치: 전체를 살짝 낮추고 다시 리미팅
    for (let c = 0; c < chs.length; c++) chs[c].set(dry[c]);
    applyGain(chs, gainDb + (ceiling - tp - 0.3));
    softClip(chs, 1.12);
    limiter(chs, sr, limitSample - 0.2);
  }
  return { lufs: integratedLufs(chs, sr), truePeak: truePeakDb(chs) };
}

function fadeTail(chs, sr, seconds) {
  const n = chs[0].length;
  const f = Math.min(n, Math.floor(seconds * sr));
  for (let i = 0; i < f; i++) {
    const k = 0.5 + 0.5 * Math.cos((Math.PI * i) / f);
    const idx = n - 1 - i;
    for (const c of chs) c[idx] *= k;
  }
}

function softClip(chs, knee = 1.14) {
  for (const c of chs) {
    for (let i = 0; i < c.length; i++) {
      const x = c[i], a = Math.abs(x);
      if (a > knee) {
        const y = knee + (1 - Math.exp(-(a - knee) * 2.2)) * (1.05 - knee);
        c[i] = x < 0 ? -y : y;
      }
    }
  }
}

export async function renderMix(song, events, opts = {}) {
  const t0 = performance.now();
  const sr = opts.sampleRate || 44100;
  const vocal = opts.vocal || null;
  const dropSec = (song.sections.find((s) => s.id === 'drop') || song.sections[0]).startSec;
  const vocalStart = vocal ? (vocal.place === 'intro' ? 0.15 : dropSec) : 0;
  const need = Math.max(song.duration, vocal ? vocalStart + vocal.buffer.duration + 0.6 : 0, opts.minDuration || 0);

  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new OAC(2, Math.ceil(need * sr), sr);
  setShape(true);
  const buses = buildGraph(ctx, song, opts);
  const bank = opts.bank || await buildBank(song.preset, song, sr);
  const sampler = new Sampler(ctx, bank, buses, mulberry32(hashSeed(opts.seed || 'sig') + 7));

  const cutoff = opts.maxSec ? opts.maxSec : Infinity;
  for (const ev of events) {
    if (ev.t > cutoff) continue;
    sampler.play(ev);
  }

  let vocalSpan = null;
  if (vocal) {
    const gain = vocal.gain ?? 1;
    const v = addVocal(ctx, buses, vocal, vocalStart, gain);
    vocalSpan = [vocalStart, Math.min(need, v.end)];
    const send = ctx.createGain();
    send.gain.value = 0.2;
    v.node.connect(send).connect(buses.reverb);
  }

  automateSong(ctx, buses, song, { vocalSpan });
  const tRender = performance.now();
  const rendered = await ctx.startRendering();
  const tPost = performance.now();

  const chs = [new Float32Array(rendered.getChannelData(0)), new Float32Array(rendered.getChannelData(1))];
  const master = finalizeMaster(chs, sr, { targetLufs: opts.targetLufs ?? -10, ceilingDb: opts.ceilingDb ?? -1.0, debug: opts.debug });
  const tFinal = performance.now();
  const stats = fullReport(chs, sr, song.sections);
  const tEnd = performance.now();
  if (opts.debug) {
    console.log('[sig] render', Math.round(tRender - t0), 'ms · offline', Math.round(tPost - tRender),
      'ms · master', Math.round(tFinal - tPost), 'ms · report', Math.round(tEnd - tFinal), 'ms');
    console.log('[sections]', stats.sectionLevels.map((x) => x.id + ':' + x.db).join(' '));
  }
  return { channels: chs, sampleRate: sr, stats, master, duration: chs[0].length / sr, vocalSpan, vocalStart, bank };
}

export function toAudioBuffer(ctx, chs, sr) {
  const buf = ctx.createBuffer(2, chs[0].length, sr);
  buf.copyToChannel(chs[0], 0);
  buf.copyToChannel(chs[1], 1);
  return buf;
}
