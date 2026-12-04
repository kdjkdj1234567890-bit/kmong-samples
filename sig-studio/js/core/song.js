// 편곡 엔진 — 모티프 생성 + 구간 배치 + 악기별 패턴.
// 결과물은 이벤트 목록(초 단위)이다. 사운드는 render.js가 만든다.

import { rngFor, pick, chance } from './rng.js';
import { SCALES } from './theory.js';
import { SECTION_LEVEL } from './presets.js';

// 계측 지터 상한(ms). 드러머가 실제로 흔들리는 폭을 악기별로 다르게 준다.
const JITTER = {
  kick: 10, clap: 18, snare: 17, hat: 26, open: 22, tom: 18,
  bass: 14, stab: 18, lead: 13, pad: 0, bell: 14, rhodes: 17,
  crash: 0, riser: 0, impact: 0, revcym: 0, subdrop: 0, horn: 0, siren: 0, vinyl: 0, gtr: 12,
};

function degToMidi(scale, rootPc, deg, base) {
  const n = scale.length;
  const oct = Math.floor(deg / n);
  const idx = ((deg % n) + n) % n;
  return base + 12 * oct + scale[idx] + ((rootPc + 12) % 12) - ((rootPc + 12) % 12) + rootPc % 12 * 0;
}

// 위 함수는 rootPc를 base에 이미 반영한 형태로 쓴다. base = rootPc 기준 시작 음.
function degreeMidi(preset, deg, baseMidi) {
  const scale = SCALES[preset.scale];
  const n = scale.length;
  const oct = Math.floor(deg / n);
  const idx = ((deg % n) + n) % n;
  return baseMidi + 12 * oct + scale[idx];
}

function makePhrase(preset, rnd) {
  const m = preset.motif;
  const base = m.oct;
  const cellA = pick(rnd, m.cells);
  // 윤곽: 한 번 크게 뛰고 나머지는 계단. 4음 이내로 유지해야 기억된다.
  const steps = [0];
  for (let i = 1; i < cellA.length; i++) {
    const dir = rnd() < 0.56 ? 1 : -1;
    const mag = rnd() < 0.78 ? 1 : 2;
    steps.push(steps[i - 1] + dir * mag);
  }
  const min = Math.min(...steps);
  const norm = steps.map((s) => s - min);
  // 마지막 음은 으뜸·3도·5도 근처로 당겨 끝맺음
  const strong = [0, 2, 4];
  let last = norm[norm.length - 1] % 7;
  let bend = 0, best = 9;
  for (const s of strong) {
    for (const d of [-2, -1, 0, 1, 2]) {
      const cand = Math.abs(s - last + d * 0);
      if (Math.abs(s - last) + Math.abs(d) < best && norm[norm.length - 1] + d >= 0) {
        best = Math.abs(s - last) + Math.abs(d);
        bend = d;
      }
    }
  }
  norm[norm.length - 1] += bend;

  const dur = { pluck: 0.24, bell: 0.42, saw: 0.2, rhodes: 0.7 }[m.style] || 0.25;
  const A = cellA.map((b, i) => ({ beat: b, midi: degreeMidi(preset, norm[i], base), dur, accent: i === 0 ? 1 : 0.86 }));
  // B = 같은 리듬, 끝을 한 옥타브 위로 올려 응답
  const B = cellA.map((b, i) => ({
    beat: b + 4,
    midi: degreeMidi(preset, norm[i], base) + (i === cellA.length - 1 ? 12 : 0),
    dur, accent: i === 0 ? 0.95 : 0.82,
  }));
  return A.concat(B);
}

function velFor(ch, step, kind) {
  if (ch === '.') return 0;
  let v = ch === 'x' ? 0.95 : ch === 'o' ? 0.62 : 0.26;
  const pos = step % 4;
  if (kind === 'hat') {
    // 클럽 하우스 hats: 오프비트가 세고 다운비트는 살짝 눌린다
    v *= pos === 2 ? 1.0 : pos === 0 ? 0.72 : 0.82;
  } else if (kind === 'kick') {
    v *= pos === 0 ? 1.0 : 0.93;
  } else {
    v *= pos === 0 ? 1.0 : pos === 2 ? 0.94 : 0.88;
  }
  return v;
}

const STEP = 16;

export function buildSong(preset, opts = {}) {
  const mode = opts.mode === 'full' ? 'full' : 'broadcast';
  const seed = opts.seed || 'sig';
  const variant = opts.variant ?? 1;
  const bpm = opts.bpm || preset.bpm;
  const barSec = 240 / bpm;
  const stepSec = barSec / STEP;
  const rnd = rngFor(seed, 'song:' + variant);
  const phrase = makePhrase(preset, rnd);

  const events = [];
  const sections = [];
  const breaths = [];
  const arr = preset.arr[mode];
  let bar0 = 0;

  arr.forEach(([id, bars], si) => {
    const startSec = bar0 * barSec;
    const endSec = (bar0 + bars) * barSec;
    const next = arr[si + 1] ? arr[si + 1][0] : null;
    sections.push({ id, bars, startBar: bar0, startSec, endSec, index: si, next });
    arrange({ preset, id, bars, bar0, events, barSec, stepSec, phrase, rnd, si, next, breaths, sections });
    bar0 += bars;
  });

  return {
    preset, mode, bpm, barSec, stepSec, sections, events, phrase, breaths,
    bars: bar0,
    duration: bar0 * barSec + 1.25,
  };
}

function arrange(ctx) {
  const { preset, id, bars, bar0, events, barSec, stepSec, phrase, rnd, next, breaths } = ctx;
  const level = SECTION_LEVEL[id];
  const [intro, hook, build, drop, brk, drop2, outro] = [id === 'intro', id === 'hook', id === 'build', id === 'drop', id === 'break', id === 'drop2', id === 'outro'];
  const strong = hook || drop || drop2;
  const drums = preset.drums;

  const put = (inst, bar, step, vel, extra = {}) => {
    if (vel <= 0) return;
    events.push({
      inst,
      t: (bar * STEP + step) * stepSec,
      vel: vel * level,
      bar, step,
      jm: (JITTER[inst] ?? 6) * (extra.jmScale ?? 1),
      ...extra,
    });
  };

  for (let b = 0; b < bars; b++) {
    const bar = bar0 + b;
    const t0 = bar * barSec;
    const chord = preset.chords[bar % preset.chords.length];
    const inSection = b;
    const lastBar = b === bars - 1;

    // ── 인트로 ────────────────────────────────
    if (intro) {
      if (b === 0) {
        put('impact', bar, 0, 0.9);
        put('crash', bar, 0, 0.42);
        put('pad', bar, 0, 0.9, { notes: chordNotesOf(preset, chord), dur: bars * barSec * 0.9 });
        put('stab', bar, 0, 0.55, { notes: chordNotesOf(preset, chord), dur: 0.5 });
      }
      if (preset.bass.style === '808' && b === 0) put('bass', bar, 0, 0.7, { midi: preset.bassRoot, dur: barSec * 1.6 });
      // 2마디 이상이면 후반에 라이저
      if (bars >= 2 && b === bars - 2) {
        put('riser', bar, 0, 0.42, { dur: 2 * barSec, jm: 0 });
      }
      // hats만 살짝
      for (let s = 0; s < STEP; s++) {
        const ch = drums.hat[s];
        if (ch !== '.') put('hat', bar, s, 0.30 * velFor('o', s, 'hat') + (s % 4 === 0 ? 0.05 : 0), { pan: -0.15 });
      }
      if (b === bars - 1) {
        put('revcym', bar, 0, 0.4, { dur: 0.9, atEnd: (bar + 1) * barSec });
        snareRoll(ctx, bar, 12, 0.5, 16);
      }
      continue;
    }

    // ── 브레이크 ──────────────────────────────
    if (brk) {
      if (b === 0) {
        put('pad', bar, 0, 0.85, { notes: chordNotesOf(preset, chord), dur: bars * barSec * 0.95 });
        put('crash', bar, 0, 0.2);
      }
      if (b % 2 === 0) put('kick', bar, 0, 0.5);
      if (b === bars - 1) {
        put('riser', bar, 0, 0.4, { dur: barSec, jm: 0 });
        snareRoll(ctx, bar, 8, 0.34, 16);
        put('revcym', bar, 0, 0.26, { dur: 0.8, atEnd: (bar + 1) * barSec });
      }
      for (let s = 0; s < STEP; s += 2) put('hat', bar, s, 0.16, { pan: 0.1 });
      if (preset.id === 'talk') put('vinyl', bar, 0, 0.5, { dur: barSec });
      continue;
    }

    // ── 아웃트로 ──────────────────────────────
    if (outro) {
      if (b === 0) {
        put('kick', bar, 0, 0.85);
        put('impact', bar, 0, 0.8);
        put('crash', bar, 0, 0.5);
        put('stab', bar, 0, 0.9, { notes: chordNotesOf(preset, chord), dur: 1.4, big: true });
        put('bass', bar, 0, 0.8, { midi: preset.bassRoot, dur: barSec * 0.9 });
        phrase.slice(0, 3).forEach((n) => put('lead', bar, Math.round(n.beat * 4), 0.7, { midi: n.midi, dur: 0.5 }));
      }
      continue;
    }

    // ── 빌드 ──────────────────────────────────
    if (build) {
      if (preset.id !== 'talk') {
        const every = preset.id === 'game' ? 4 : 1; // 게임은 4분음표로 깎아 낙차를 만든다
        for (let s = 0; s < STEP; s++) {
          if (drums.kick[s] !== '.' && s % every === 0) put('kick', bar, s, 0.72 * level + 0.18);
        }
      }
      for (let s = 0; s < STEP; s++) {
        if (drums.hat[s] === '.') continue;
        if (preset.id === 'game' && s % 2 === 1) continue;
        put('hat', bar, s, 0.5 * velFor('o', s, 'hat'));
      }
      if (b === 0) put('riser', bar, 0, 0.42, { dur: bars * barSec, jm: 0 });
      // 스네어롤: 구간 후반으로 갈수록 촘촘하게
      if (b >= bars - 2) {
        const steps = b === bars - 1 ? 32 : 16;
        snareRoll(ctx, bar, 0, 0.28 + 0.1 * (b - (bars - 2)), steps);
      }
      if (lastBar) {
        put('revcym', bar, 0, 0.3, { dur: 0.75, atEnd: (bar + 1) * barSec });
        // 1/8박 무음 — 드롭 직전 정적
        const end = (bar + 1) * barSec;
        breaths.push([end - stepSec * 2, end]);
      }
      if (preset.id === 'talk' && b === 0) put('vinyl', bar, 0, 0.35, { dur: barSec });
      continue;
    }

    // ── 훅 / 드롭 / 드롭2 ─────────────────────
    const full = drop || drop2;
    const density = full ? 1 : 0.92;
    const isDropStart = full && b === 0;

    if (isDropStart) {
      put('impact', bar, 0, full ? 0.95 : 0.8);
      put('crash', bar, 0, 0.55);
      tagFx(preset, ctx, bar, 0);
    }

    // 드럼
    for (let s = 0; s < STEP; s++) {
      if (drums.kick[s] !== '.' && (s % 2 === 0 || full || rnd() > 0.25)) {
        put('kick', bar, s, velFor(drums.kick[s], s, 'kick') * density);
      }
      if (drums.clap[s] !== '.') {
        put('clap', bar, s, velFor(drums.clap[s], s, 'clap') * (full ? 1 : 0.9));
      }
      if (drums.hat[s] !== '.') {
        // 변주: 4마디마다 hats를 한 칸 비워 숨을 만든다
        if (b % 4 === 3 && s === 14 && !full) continue;
        put('hat', bar, s, velFor(drums.hat[s], s, 'hat') * (full ? 1.05 : 0.95), { pan: -0.12 });
      }
      if (drums.open[s] !== '.' && (full || b % 2 === 1)) {
        put('open', bar, s, velFor(drums.open[s], s, 'hat') * 0.95, { pan: 0.1 });
      }
      if (full && drums.ghost[s] !== '.') {
        put('ghost', bar, s, 0.12, { pan: 0.22 });
      }
      // 드롭에서는 16분 햇 추가로 밀도
      if (full && drums.hat[s] === '.' && s % 2 === 1) put('hat', bar, s, 0.17, { pan: 0.16 });
    }

    // 베이스
    const bp = drums.kick;
    if (preset.bass.style === '808') {
      let s = 0;
      for (let k = 0; k < STEP; k++) {
        if (drums.kick[k] === '.') continue;
        const nextKick = findNext(drums.kick, k + 1) ?? STEP + 4;
        const dur = (nextKick - k) * stepSec * 0.92;
        const midi = bassNote(preset, chord, k, rnd);
        put('bass', bar, k, 0.86 * density, { midi, dur: Math.max(dur, 0.28), glide: preset.bass.glide });
        s++;
        if (s > 6) break;
      }
    } else {
      for (let k = 0; k < STEP; k++) {
        if (preset.bass.pattern[k] === '.') continue;
        const midi = bassNote(preset, chord, k, rnd);
        put('bass', bar, k, velFor(preset.bass.pattern[k], k, 'bass') * density, {
          midi, dur: stepSec * (preset.bass.style === 'pluck' ? 1.5 : 2.4),
        });
      }
    }

    // 코드
    if (b % 2 === 0 || full) {
      for (let s = 0; s < STEP; s++) {
        if (preset.stab[s] === '.') continue;
        if (!full && b % 4 === 2 && s % 8 === 0) continue; // 훅에서는 조금 덜어낸다
        put('stab', bar, s, velFor(preset.stab[s], s, 'stab') * 0.95, {
          notes: chordNotesOf(preset, chord),
          dur: full ? 0.34 : 0.28,
        });
      }
    }

    // 패드 — 2마디 단위로 코드를 따라간다(한 코드로 8마디 버티면 납작해진다)
    if (b % 2 === 0) {
      put('pad', bar, 0, brk ? 0.42 : 0.5, {
        notes: chordNotesOf(preset, chord),
        dur: Math.min(2, bars - b) * barSec * 0.99,
      });
    }

    // 모티프
    const motifBars = hook ? [0, 4] : [0, 2, 4, 6];
    if (motifBars.includes(b) || (hook && bars < 6 && b === 2)) {
      phrase.forEach((n) => {
        const absBar = b + Math.floor(n.beat / 4);
        if (absBar > bars - 1) return;
        const s = Math.round((n.beat % 4) * 4);
        const oct = full ? 12 : 0;
        put('lead', bar, s, n.accent * (full ? 0.9 : 0.78), { midi: n.midi + oct, dur: n.dur });
        if (drop2) put('lead', bar, s, n.accent * 0.4, { midi: n.midi + 12, dur: n.dur });
      });
    }

    // 필인 / 마무리
    if (lastBar) {
      if (next === 'drop' || next === 'drop2') {
        snareRoll(ctx, bar, 8, 0.5, 16);
      } else if (next === 'build') {
        tomFill(ctx, bar, 8);
      } else if (!next) {
        snareRoll(ctx, bar, 12, 0.4, 8);
      }
    }
  }
}

function chordNotesOf(preset, chord) {
  const table = { m: [0, 3, 7], maj: [0, 4, 7], '5': [0, 7, 12], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], '7': [0, 4, 7, 10] };
  const q = table[chord.q] || table.m;
  if (preset.id === 'talk') return q.map((i) => chord.r + i - 12);
  return q.map((i) => chord.r + i);
}

function bassNote(preset, chord, step, rnd) {
  const root = preset.bassRoot + (chord.r - preset.chords[0].r);
  // 808은 루트 중심, 가끔 5도/옥타브
  if (preset.bass.style === '808') {
    if (step === 10 && rnd() > 0.6) return root + 7;
    if (step === 14 && rnd() > 0.75) return root + 12;
    return root;
  }
  if (step === 14 && preset.bass.octaveJump && rnd() < preset.bass.octaveJump) return root + 12;
  if (step % 8 === 6 && rnd() > 0.7) return root + 7;
  return root;
}

function findNext(str, from) {
  for (let i = from; i < str.length; i++) if (str[i] !== '.') return i;
  return null;
}

function snareRoll(ctx, bar, fromStep, baseVel, stepsPerBar) {
  const { events, stepSec, preset } = ctx;
  const start = fromStep;
  const total = stepsPerBar;
  const inc = (STEP - start) / total;
  for (let i = 0; i < total; i++) {
    const s = start + i * inc;
    const v = baseVel * (0.45 + 0.55 * (i / Math.max(1, total - 1)));
    events.push({
      inst: 'snare',
      t: (bar * STEP + s) * stepSec,
      vel: v,
      bar, step: Math.round(s),
      jm: 4 + (i % 3),
      start: true,
    });
  }
}

function tomFill(ctx, bar, fromStep) {
  const { events, stepSec } = ctx;
  const notes = [50, 47, 43, 38];
  notes.forEach((m, i) => {
    events.push({
      inst: 'tom', t: (bar * STEP + fromStep + i * 2) * stepSec, vel: 0.55 + i * 0.08,
      bar, step: fromStep + i * 2, midi: m, jm: 7,
    });
  });
}

function tagFx(preset, ctx, bar, step) {
  const { events, stepSec, barSec } = ctx;
  const t = (bar * STEP + step) * stepSec;
  const v = 0.75;
  if (preset.tag === 'horn') events.push({ inst: 'horn', t, vel: v, bar, step, jm: 0 });
  if (preset.tag === 'siren') events.push({ inst: 'siren', t, vel: v, bar, step, jm: 0, dur: barSec * 0.9 });
  if (preset.tag === 'subdrop') events.push({ inst: 'subdrop', t, vel: v, bar, step, jm: 0, dur: 1.6 });
  if (preset.tag === 'vinyl') events.push({ inst: 'vinyl', t, vel: 0.5, bar, step, jm: 0, dur: barSec * 2 });
}
