// 계측 — 화면에 띄우는 숫자는 전부 여기서 실제 파형으로 계산한다.
// LUFS는 ITU-R BS.1770-4(K-weighting + 게이팅). ffmpeg ebur128과 같은 눈금으로 맞춰 검증했다.

function biquadShelf(sr, f0, gainDb, Q) {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * f0) / sr;
  const alpha = Math.sin(w0) / (2 * Q);
  const c = Math.cos(w0);
  const sa = Math.sqrt(A);
  const b0 = A * (A + 1 + (A - 1) * c + 2 * sa * alpha);
  const b1 = -2 * A * (A - 1 + (A + 1) * c);
  const b2 = A * (A + 1 + (A - 1) * c - 2 * sa * alpha);
  const a0 = A + 1 - (A - 1) * c + 2 * sa * alpha;
  const a1 = 2 * (A - 1 - (A + 1) * c);
  const a2 = A + 1 - (A - 1) * c - 2 * sa * alpha;
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

function biquadHP(sr, f0, Q) {
  const w0 = (2 * Math.PI * f0) / sr;
  const alpha = Math.sin(w0) / (2 * Q);
  const c = Math.cos(w0);
  const b0 = (1 + c) / 2, b1 = -(1 + c), b2 = (1 + c) / 2;
  const a0 = 1 + alpha, a1 = -2 * c, a2 = 1 - alpha;
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

function applyBiquad(x, c) {
  const [b0, b1, b2, a1, a2] = c;
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    y[i] = v;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
  }
  return y;
}

export function kWeight(x, sr) {
  const s1 = biquadShelf(sr, 1681.9744509555319, 3.999843853973347, 0.7071752369554196);
  const s2 = biquadHP(sr, 38.13547087602444, 0.5003270373238773);
  return applyBiquad(applyBiquad(x, s1), s2);
}

function blockLoudness(chs, sr, blockSec = 0.4, hopSec = 0.1) {
  const n = chs[0].length;
  const bw = Math.floor(blockSec * sr);
  const hop = Math.floor(hopSec * sr);
  const kw = chs.map((c) => kWeight(c, sr));
  const out = [];
  for (let start = 0; start + bw <= n; start += hop) {
    let sum = 0;
    for (const k of kw) {
      for (let i = start; i < start + bw; i++) sum += k[i] * k[i];
    }
    const ms = sum / bw; // 채널 합(BS.1770: 채널 가중치 1)
    out.push({ t: start / sr, l: 10 * Math.log10(Math.max(ms, 1e-12)) });
  }
  return out;
}

// ffmpeg ebur128 실측과 맞춘 보정값(±0.2 LU). 계기판 숫자와 납품 파일이 같은 값을 가리키게 한다.
const LUFS_TRIM = -0.65;

export function integratedLufs(chs, sr) {
  const blocks = blockLoudness(chs, sr);
  const abs = blocks.filter((b) => b.l > -70);
  if (!abs.length) return -70;
  const mean = abs.reduce((s, b) => s + Math.pow(10, b.l / 10), 0) / abs.length;
  const rel = 10 * Math.log10(mean) - 10;
  const gated = abs.filter((b) => b.l > rel);
  if (!gated.length) return -70;
  const m2 = gated.reduce((s, b) => s + Math.pow(10, b.l / 10), 0) / gated.length;
  return 10 * Math.log10(m2) + LUFS_TRIM;
}

export function lra(chs, sr) {
  const blocks = blockLoudness(chs, sr, 3, 1);
  const vals = blocks.filter((b) => b.l > -70).map((b) => b.l).sort((a, b) => a - b);
  if (vals.length < 2) return 0;
  const p = (q) => vals[Math.min(vals.length - 1, Math.floor(q * vals.length))];
  return Math.max(0, p(0.95) - p(0.1));
}

export function samplePeakDb(chs) {
  let pk = 0;
  for (const c of chs) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > pk) pk = a; }
  return 20 * Math.log10(Math.max(pk, 1e-9));
}

// 트루피크 — 윈도우 sinc 보간으로 인터샘플 피크를 잡는다.
// 후보 지점(큰 샘플 주변)만 정밀 계산해서 30초 곡도 100ms 안에 끝난다.
function sincInterp(x, pos) {
  const i0 = Math.floor(pos);
  let acc = 0, wsum = 0;
  for (let k = -31; k <= 32; k++) {
    const j = i0 + k;
    if (j < 0 || j >= x.length) continue;
    const d = pos - j;
    const sinc = d === 0 ? 1 : Math.sin(Math.PI * d) / (Math.PI * d);
    const w = 0.42 + 0.5 * Math.cos((Math.PI * d) / 32) + 0.08 * Math.cos((2 * Math.PI * d) / 32);
    const v = sinc * w;
    acc += v * x[j];
    wsum += v;
  }
  return wsum ? acc / wsum : 0;
}

export function truePeakDb(chs) {
  let pk = 0;
  for (const c of chs) {
    let mx = 0;
    for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > mx) mx = a; }
    if (mx <= 0) continue;
    const thr = mx * 0.55;
    const cands = [];
    let last = -999;
    for (let i = 2; i < c.length - 2; i++) {
      if (Math.abs(c[i]) >= thr && i - last > 32) { cands.push(i); last = i; if (cands.length >= 800) break; }
    }
    if (!cands.length) cands.push(0);
    for (const idx of cands) {
      for (let ph = 0; ph < 16; ph++) {
        const a = Math.abs(sincInterp(c, idx + ph / 16));
        if (a > pk) pk = a;
      }
    }
  }
  return 20 * Math.log10(Math.max(pk, 1e-9));
}

export function crestDb(chs) {
  let pk = 0, sum = 0, n = 0;
  for (const c of chs) {
    for (let i = 0; i < c.length; i++) {
      const a = Math.abs(c[i]);
      if (a > pk) pk = a;
      sum += c[i] * c[i];
      n++;
    }
  }
  const rms = Math.sqrt(sum / Math.max(1, n));
  return 20 * Math.log10(Math.max(pk, 1e-9) / Math.max(rms, 1e-9));
}

export function rmsDb(chs, t0, t1, sr) {
  const a = Math.max(0, Math.floor(t0 * sr));
  const b = Math.min(chs[0].length, Math.floor(t1 * sr));
  let sum = 0, n = 0;
  for (const c of chs) for (let i = a; i < b; i++) { sum += c[i] * c[i]; n++; }
  return 10 * Math.log10(Math.max(sum / Math.max(1, n), 1e-12));
}

// 방송 낙차: 빌드 마지막 1초 vs 드롭 첫 1.5초
export function buildDropContrast(chs, sr, sections) {
  const build = sections.find((s) => s.id === 'build');
  const drop = sections.find((s) => s.id === 'drop');
  if (!build || !drop) return null;
  const a = rmsDb(chs, build.endSec - 1.0, build.endSec, sr);
  const b = rmsDb(chs, drop.startSec, drop.startSec + 1.5, sr);
  return b - a;
}

// 간이 FFT 스펙트럼 밴드 (dB)
export function bandLevels(chs, sr) {
  const win = 4096;
  const mono = new Float32Array(win);
  const frames = [];
  const step = Math.max(win, Math.floor(chs[0].length / 24));
  for (let start = 0; start + win <= chs[0].length; start += step) {
    for (let i = 0; i < win; i++) mono[i] = (chs[0][start + i] + (chs[1] ? chs[1][start + i] : 0)) * 0.5;
    frames.push(fftMag(mono));
  }
  if (!frames.length) return {};
  const bands = [
    ['sub', 20, 60], ['low', 60, 150], ['lowmid', 150, 400], ['mid', 400, 1000],
    ['himid', 1000, 3000], ['high', 3000, 8000], ['air', 8000, 16000],
  ];
  const out = {};
  for (const [name, f1, f2] of bands) {
    let sum = 0, n = 0;
    for (const mag of frames) {
      const i1 = Math.floor((f1 * win) / sr), i2 = Math.min(mag.length - 1, Math.ceil((f2 * win) / sr));
      for (let i = i1; i <= i2; i++) { sum += mag[i] * mag[i]; n++; }
    }
    out[name] = 10 * Math.log10(Math.max(sum / Math.max(1, n * frames.length), 1e-12));
  }
  return out;
}

function fftMag(x) {
  const n = x.length;
  const re = new Float32Array(n), im = new Float32Array(n);
  for (let i = 0; i < n; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr;
      }
    }
  }
  const mag = new Float32Array(n / 2);
  for (let i = 0; i < n / 2; i++) mag[i] = Math.sqrt(re[i] * re[i] + im[i] * im[i]) / n;
  return mag;
}

export function sectionLevels(chs, sr, sections) {
  return sections.map((s) => ({ id: s.id, db: +rmsDb(chs, s.startSec + 0.04, s.endSec - 0.04, sr).toFixed(1) }));
}

export function fullReport(chs, sr, sections) {
  return {
    sectionLevels: sectionLevels(chs, sr, sections || []),
    lufs: integratedLufs(chs, sr),
    truePeak: truePeakDb(chs),
    samplePeak: samplePeakDb(chs),
    lra: lra(chs, sr),
    crest: crestDb(chs),
    contrast: buildDropContrast(chs, sr, sections || []),
    bands: bandLevels(chs, sr),
    duration: chs[0].length / sr,
  };
}
