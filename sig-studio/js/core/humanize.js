// 휴머나이즈 — 칼박자·일정한 세기를 지우는 단계.
// amount 0이면 완전 그리드(기계), 1이면 사람 손(조금 흔들림).

import { rngFor, gaussClamped, chance } from './rng.js';

export function applyHumanize(song, cfg, seed = 'sig') {
  // cfg: 0~1 숫자(간편) 또는 {timing, vel, swing}(정밀)
  const c = typeof cfg === 'number' ? { timing: cfg, vel: cfg, swing: cfg } : (cfg || { timing: 0.6, vel: 0.6, swing: 0.6 });
  const clamp01 = (x, max = 1) => Math.max(0, Math.min(max, Number(x) || 0));
  const tA = clamp01(c.timing, 1.5), vA = clamp01(c.vel, 1.5), sA = clamp01(c.swing, 1.5);
  const a = Math.max(tA, vA, sA);
  const rnd = rngFor(seed, 'human:' + song.mode);
  const out = [];
  const offs = [];
  const velDevs = [];
  let skipped = 0;
  const maxBars = Math.ceil(song.duration / song.barSec) + 2;

  // 마디 단위 느린 드리프트: 녹음실에서 사람이 연주하면 마디마다 몇 ms씩 밀린다.
  const drift = new Array(maxBars).fill(0);
  let walk = 0;
  for (let b = 0; b < maxBars; b++) {
    walk += gaussClamped(rnd) * 1.4;
    walk = Math.max(-3.4, Math.min(3.4, walk));
    drift[b] = walk * Math.min(1, tA); // ms
  }

  for (const ev of song.events) {
    const e = { ...ev };
    e.gt = ev.t;
    if (e.jm > 0) {
      // 타격 오차(정규분포) + 마디 드리프트
      const jit = gaussClamped(rnd) * e.jm * tA;
      const dr = drift[Math.min(maxBars - 1, Math.floor(e.bar))] || 0;
      let swing = 0;
      if (e.step % 2 === 1) swing = (song.preset.swing || 0) * sA * song.stepSec * 0.5;
      e.t = Math.max(0, ev.t + (jit + dr) / 1000 + swing);
      e.jit = jit;
      if (e.inst !== 'pad') {
        offs.push(jit);
        if (e.step % 2 === 0) offs.push(jit * 0.35); // 다운비트도 조금은 흔들린다
      }
      // 세기 변화
      const vmax = e.inst === 'hat' || e.inst === 'ghost' ? 0.5 : 0.38;
      const vmul = 1 + gaussClamped(rnd) * vmax * vA;
      e.vel = Math.max(0.02, Math.min(1.12, ev.vel * vmul));
      velDevs.push((vmul - 1) * 100);
      // 아주 가끔 한 타를 빼서 숨을 만든다(햇·고스트만)
      if ((e.inst === 'hat' || e.inst === 'ghost') && e.vel < 0.5 && chance(rnd, 0.035 * Math.min(1, tA))) {
        skipped++;
        continue;
      }
    }
    out.push(e);
  }

  const sigma = (arr) => {
    if (arr.length < 2) return 0;
    const m = arr.reduce((s, x) => s + x, 0) / arr.length;
    const v = arr.reduce((s, x) => s + (x - m) * (x - m), 0) / (arr.length - 1);
    return Math.sqrt(v);
  };

  const amountAvg = (tA + vA + sA) / 3;
  out.stats = {
    amount: amountAvg,
    timingAmt: tA, velAmt: vA, swingAmt: sA,
    timingSigmaMs: sigma(offs),
    timingMaxMs: offs.length ? Math.max(...offs.map(Math.abs)) : 0,
    velSigmaPct: sigma(velDevs),
    skipped,
    events: out.length,
    offGridRatio: offs.filter((x) => Math.abs(x) > 1.2).length / Math.max(1, offs.length),
  };
  return out;
}
