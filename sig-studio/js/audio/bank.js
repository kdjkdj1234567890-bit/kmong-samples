// 사운드 뱅크 — 한 곡에 쓰이는 타격을 미리 한 번씩 렌더해 두고, 본 렌더에서는 재생만 한다.
// (Web Audio는 노드 수에 민감해서, 실시간 신디로 400타를 치면 렌더가 10초를 넘는다)

import { Synth, makeNoiseBuffer, makeIR } from './synth.js';

export const DRUM_VARIANTS = { kick: 3, clap: 3, snare: 3, hat: 4, open: 2, ghost: 2 };

const SLOT = {
  kick: 0.40, clap: 0.30, snare: 0.30, hat: 0.08, open: 0.28, ghost: 0.08, tom: 0.42, crash: 1.15,
  bass808: 1.75, bassPluck: 0.36, bassDrive: 0.26, bassWarm: 0.8,
  stab: 0.9, leadPluck: 0.5, leadBell: 1.25, leadSaw: 0.45, leadRhodes: 1.35,
};

const BASS_SLOT = { '808': SLOT.bass808, pluck: SLOT.bassPluck, drive: SLOT.bassDrive, warm: SLOT.bassWarm };
const LEAD_SLOT = { pluck: SLOT.leadPluck, bell: SLOT.leadBell, saw: SLOT.leadSaw, rhodes: SLOT.leadRhodes };

const key = (inst, v) => `${inst}.${v}`;

function collect(song) {
  const p = song.preset;
  const items = [];
  const seen = new Set();
  const add = (k, inst, extra, slot) => {
    if (seen.has(k)) return;
    seen.add(k);
    items.push({ key: k, inst, slot, ...extra });
  };

  for (const [inst, n] of Object.entries(DRUM_VARIANTS)) {
    for (let v = 0; v < n; v++) add(key(inst, v), inst, { vel: 0.9 }, SLOT[inst]);
  }
  add('crash.0', 'crash', { vel: 0.9 }, SLOT.crash);

  const midis = (inst) => [...new Set(song.events.filter((e) => e.inst === inst && e.midi).map((e) => e.midi))].sort((a, b) => a - b);
  midis('tom').forEach((m) => add(`tom:${m}`, 'tom', { midi: m, vel: 0.9 }, SLOT.tom));

  const bslot = BASS_SLOT[p.bass.style] || SLOT.bassPluck;
  midis('bass').forEach((m) => add(`bass:${m}`, 'bass', { midi: m, vel: 0.9, dur: bslot * 0.92 }, bslot));

  const chordSet = new Map();
  song.events.filter((e) => e.inst === 'stab' || e.inst === 'pad').forEach((e) => {
    if (!e.notes) return;
    chordSet.set(e.inst + ':' + e.notes.join(','), { inst: e.inst, notes: e.notes });
  });
  for (const [k, v] of chordSet) {
    if (v.inst === 'stab') add(k, 'stab', { notes: v.notes, vel: 0.9, dur: 0.38 }, SLOT.stab);
    else add(k, 'pad', { notes: v.notes, vel: 0.9, dur: Math.max(2.5, song.barSec * 2) }, Math.max(2.9, song.barSec * 2 + 0.4));
  }

  const lslot = LEAD_SLOT[p.motif.style] || SLOT.leadPluck;
  midis('lead').forEach((m) => add(`lead:${m}`, 'lead', { midi: m, vel: 0.9, dur: Math.min(0.5, lslot * 0.6) }, lslot));

  // FX: 길이가 다른 것만 별도 슬롯
  const durs = new Set();
  song.events.filter((e) => e.inst === 'riser').forEach((e) => durs.add(e.dur.toFixed(2)));
  [...durs].forEach((d) => add(`riser:${d}`, 'riser', { dur: Number(d), vel: 0.85 }, Number(d) + 0.15));
  ['impact', 'horn', 'siren', 'subdrop', 'vinyl'].forEach((inst) => {
    const d = inst === 'impact' ? 1.7 : inst === 'subdrop' ? 1.8 : inst === 'vinyl' ? 2.2 : 1.1;
    add(`${inst}:0`, inst, { vel: 0.85, dur: inst === 'vinyl' ? 2 : d - 0.1 }, d);
  });
  const rev = song.events.find((e) => e.inst === 'revcym');
  add('revcym:0', 'revcym', { vel: 0.85, dur: 1.0, atEnd: 1.0 }, 1.1);
  return items;
}

function dryBuses(ctx) {
  const d = ctx.createGain();
  d.connect(ctx.destination);
  return { drums: d, bass: d, music: d, fx: d, vocal: d, reverb: null, delay: null };
}

export async function buildBank(preset, song, sr) {
  const items = collect(song);
  const map = new Map();
  const GROUP_SEC = 18;
  let i = 0;
  while (i < items.length) {
    // 그룹 묶기 (메모리 절약)
    const group = [];
    let len = 0.1;
    while (i < items.length && len + items[i].slot < GROUP_SEC) {
      group.push(items[i]);
      len += items[i].slot + 0.05;
      i++;
    }
    const ctx = new OfflineAudioContext(2, Math.ceil(len * sr), sr);
    const buses = dryBuses(ctx);
    const synth = new Synth(ctx, buses, { noise: makeNoiseBuffer(ctx) });
    let cursor = 0.05;
    for (const it of group) {
      it.at = cursor;
      const ev = { inst: it.inst, t: cursor, vel: it.vel, midi: it.midi, notes: it.notes, dur: it.dur, atEnd: it.atEnd ? cursor + it.dur : undefined };
      if (it.inst === 'revcym') ev.atEnd = cursor + 1.0;
      synth.play(ev, preset);
      cursor += it.slot + 0.05;
    }
    const rendered = await ctx.startRendering();
    for (const it of group) {
      const a = Math.floor(it.at * sr);
      const len2 = Math.min(Math.floor(it.slot * sr), rendered.length - a);
      const buf = ctx.createBuffer(2, len2, sr);
      for (let c = 0; c < 2; c++) {
        buf.copyToChannel(rendered.getChannelData(c).subarray(a, a + len2), c);
      }
      map.set(it.key, { buffer: buf, ref: it.vel, dur: len2 / sr });
    }
  }
  return map;
}
