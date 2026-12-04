// SIG STUDIO UI — 스튜디오 화면 + 클라이언트 시안 화면
import { PRESETS, getPreset } from '../core/presets.js';
import { buildSong } from '../core/song.js';
import { applyHumanize } from '../core/humanize.js';
import { renderMix, toAudioBuffer } from '../audio/render.js';
import { wavBlob } from '../audio/wav.js';
import { noteName } from '../core/theory.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmtTime = (s) => {
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1);
};
const db = (v, d = 1) => (v == null || !isFinite(v) ? '—' : v.toFixed(d));

const STORE_KEY = 'sigstudio.v2';
const isClient = new URLSearchParams(location.search).get('mode') === 'client';

const state = {
  presetId: 'cam',
  mode: 'broadcast',
  timing: 0.72,
  vel: 0.66,
  swing: 0.70,
  lufs: -10,
  format: '44100-24',
  vocalPlace: 'drop',
  vocalVol: 0.7,
  vocal: null,          // { buffer, name, norm, duration }
  project: '새 시그',
  seed: 'sig',
  variant: 1,
  ab: false,
};

let audio = null;
let playback = null;   // { src, startedAt, offset }
let cache = new Map();
const banks = new Map();
let current = null;    // { song, events, channels, sampleRate, stats, buffer, key }
let busyTimer = null;

// ── 저장/복원 ───────────────────────────────
function save() {
  const { timing, vel, swing, lufs, format, presetId, mode, project, variant, vocalPlace, vocalVol, seed } = state;
  localStorage.setItem(STORE_KEY, JSON.stringify({ timing, vel, swing, lufs, format, presetId, mode, project, variant, vocalPlace, vocalVol, seed }));
  $('saveState').textContent = '저장됨';
}
function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) Object.assign(state, JSON.parse(raw));
  } catch (e) { /* 무시 */ }
}

// ── 공통 ────────────────────────────────────
function preset() { return getPreset(state.presetId); }

function songOpts() {
  return { mode: state.mode, seed: state.seed, variant: state.variant, bpm: preset().bpm };
}

function humanCfg() {
  return state.ab ? { timing: 0, vel: 0, swing: 0 } : { timing: state.timing, vel: state.vel, swing: state.swing };
}

function cacheKey() {
  const [sr, bits] = state.format.split('-');
  return JSON.stringify([state.presetId, state.mode, state.seed, state.variant, state.timing, state.vel, state.swing,
    state.ab, state.lufs, sr, bits, state.vocal ? [state.vocal.name, state.vocal.duration, state.vocalPlace, state.vocalVol] : null]);
}

function busy(on, text = '렌더 중') {
  const el = $('busy');
  if (!el) return;
  el.classList.toggle('on', on);
  if (on) {
    $('busyText').textContent = text;
    let p = 4;
    $('busyBar').style.width = '4%';
    clearInterval(busyTimer);
    busyTimer = setInterval(() => {
      p = Math.min(88, p + (88 - p) * 0.06 + 0.4);
      $('busyBar').style.width = p + '%';
    }, 120);
  } else {
    clearInterval(busyTimer);
    $('busyBar').style.width = '100%';
  }
}

// ── 렌더 ────────────────────────────────────
async function ensureAudio() {
  if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state === 'suspended') await audio.resume();
  return audio;
}

async function render(force = false) {
  const key = cacheKey();
  if (!force && cache.has(key)) {
    current = cache.get(key);
    paintAll();
    return current;
  }
  busy(true, '마디 배치 · 믹스 · 마스터');
  $('rState').textContent = '렌더 중…';
  $('rState').classList.add('on');
  await new Promise((r) => setTimeout(r, 40));

  const p = preset();
  const song = buildSong(p, songOpts());
  const events = applyHumanize(song, humanCfg(), state.seed + ':' + state.variant);
  const [sr, bits] = state.format.split('-').map(Number);

  let result;
  try {
    const bankKey = [state.presetId, state.variant, sr, state.mode].join(':');
    let bank = banks.get(bankKey);
    if (!bank) {
      const { buildBank } = await import('../audio/bank.js');
      bank = await buildBank(p, song, sr);
      banks.set(bankKey, bank);
      if (banks.size > 2) banks.delete(banks.keys().next().value);
    }
    result = await renderMix(song, events, {
      sampleRate: sr,
      targetLufs: state.lufs,
      ceilingDb: -1.0,
      seed: state.seed + ':' + state.variant,
      debug: false,
      bank,
      vocal: state.vocal ? { buffer: state.vocal.buffer, gain: state.vocal.norm * state.vocalVol, place: state.vocalPlace } : null,
    });
  } catch (err) {
    console.error(err);
    busy(false);
    $('rState').textContent = '렌더 실패';
    $('renderNote').textContent = String(err.message || err);
    return null;
  }

  await ensureAudio();
  const buffer = toAudioBuffer(audio, result.channels, result.sampleRate);
  const entry = {
    key, song, events, channels: [buffer.getChannelData(0), buffer.getChannelData(1)], sampleRate: result.sampleRate,
    stats: result.stats, master: result.master, duration: result.duration, buffer, vocalSpan: result.vocalSpan,
  };
  cache.set(key, entry);
  if (cache.size > 2) cache.delete(cache.keys().next().value);
  current = entry;
  busy(false);
  $('rState').textContent = '렌더 완료';
  $('rState').classList.remove('on');
  $('renderNote').textContent = (result.duration).toFixed(1) + 's · ' + sr / 1000 + 'kHz';
  paintAll();
  return entry;
}

// ── 그리기 ──────────────────────────────────
const SECTION_KO = { intro: 'INTRO', hook: 'HOOK', build: 'BUILD', drop: 'DROP', break: 'BREAK', drop2: 'DROP 2', outro: 'OUTRO' };

function drawSections() {
  const song = current ? current.song : buildSong(preset(), songOpts());
  const total = song.bars;
  const wrap = $('sections');
  wrap.innerHTML = '';
  song.sections.forEach((s) => {
    const d = document.createElement('div');
    d.className = 'section' + (s.id === 'build' ? ' b' : s.id === 'drop' || s.id === 'drop2' ? ' d' : '');
    d.style.width = (s.bars / total) * 100 + '%';
    d.innerHTML = '<span>' + SECTION_KO[s.id] + '</span><i style="height:' + Math.round(20 * (s.id === 'drop2' ? 1 : s.id === 'drop' ? 0.95 : s.id === 'build' ? 0.4 : 0.7)) + '%"></i>';
    d.title = SECTION_KO[s.id] + ' · ' + s.bars + '마디 · ' + s.startSec.toFixed(1) + 's';
    wrap.appendChild(d);
  });
}

function peaks(ch, w) {
  const n = ch.length;
  const step = n / w;
  const min = new Float32Array(w), max = new Float32Array(w), rms = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const a = Math.floor(x * step), b = Math.min(n, Math.floor((x + 1) * step));
    let mn = 1, mx = -1, sum = 0;
    for (let i = a; i < b; i++) {
      const v = ch[i];
      if (v < mn) mn = v;
      if (v > mx) mx = v;
      sum += v * v;
    }
    min[x] = mn; max[x] = mx; rms[x] = Math.sqrt(sum / Math.max(1, b - a));
  }
  return { min, max, rms };
}

function drawWave() {
  const cv = $('wave');
  const box = cv.parentElement.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(120, box.width), h = Math.max(80, box.height);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = w * dpr; cv.height = h * dpr;
  }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);

  const mid = h / 2;
  // 격자
  g.strokeStyle = 'rgba(255,255,255,.045)';
  g.lineWidth = 1;
  [0.25, 0.75].forEach((f) => { g.beginPath(); g.moveTo(0, h * f); g.lineTo(w, h * f); g.stroke(); });
  g.strokeStyle = 'rgba(255,255,255,.10)';
  g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.stroke();

  if (!current) {
    $('waveHint').textContent = '렌더하면 파형이 여기 그려집니다';
    return;
  }
  $('waveHint').textContent = '';

  const song = current.song;
  const dur = current.duration;
  // 마디선
  const px = w / dur;
  g.strokeStyle = 'rgba(216,162,74,.10)';
  for (let b = 1; b * song.barSec < dur; b++) {
    const x = Math.round(b * song.barSec * px) + 0.5;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
  }

  const L = current.channels[0], R = current.channels[1] || current.channels[0];
  const wCalc = Math.max(60, Math.floor(w));
  if (!current.peaks || current.peaksW !== wCalc || current.peaksKey !== current.key) {
    const a = peaks(L, wCalc), b = peaks(R, wCalc);
    for (let i = 0; i < wCalc; i++) {
      a.max[i] = Math.max(a.max[i], b.max[i]);
      a.min[i] = Math.min(a.min[i], b.min[i]);
      a.rms[i] = (a.rms[i] + b.rms[i]) * 0.5;
    }
    current.peaks = a;
    current.peaksW = wCalc;
    current.peaksKey = current.key;
  }
  const pL = current.peaks;
  const scaleX = w / wCalc;

  // 구간 음영 — 드롭은 살짝 밝게
  g.save();
  song.sections.forEach((sec) => {
    if (sec.id === 'drop' || sec.id === 'drop2') {
      g.fillStyle = 'rgba(216,162,74,.045)';
      g.fillRect(sec.startSec * px, 0, (sec.endSec - sec.startSec) * px, h);
    }
  });
  g.restore();

  // RMS 바탕 (살짝)
  g.fillStyle = 'rgba(216,162,74,.13)';
  for (let x = 0; x < wCalc; x++) {
    const v = Math.min(1, pL.rms[x] * 1.5);
    g.fillRect(x * scaleX, mid - v * mid, Math.max(1, scaleX), v * h);
  }
  // 파형 본체
  g.fillStyle = 'rgba(237,234,224,.22)';
  for (let x = 0; x < wCalc; x++) {
    const top = mid - pL.max[x] * mid * 0.98;
    const bot = mid - pL.min[x] * mid * 0.98;
    g.fillRect(x * scaleX, top, Math.max(1, scaleX), Math.max(1, bot - top));
  }
  // 윤곽선 — 파형의 능선을 세워야 구간이 눈에 보인다
  g.strokeStyle = 'rgba(216,162,74,.55)';
  g.lineWidth = 1;
  g.beginPath();
  for (let x = 0; x < wCalc; x++) {
    const y = mid - pL.max[x] * mid * 0.98;
    if (x === 0) g.moveTo(x * scaleX, y); else g.lineTo(x * scaleX, y);
  }
  g.stroke();
  g.strokeStyle = 'rgba(216,162,74,.35)';
  g.beginPath();
  for (let x = 0; x < wCalc; x++) {
    const y = mid - pL.min[x] * mid * 0.98;
    if (x === 0) g.moveTo(x * scaleX, y); else g.lineTo(x * scaleX, y);
  }
  g.stroke();

  // 재생 헤드
  const pos = playbackPos();
  if (pos != null) {
    const x = clamp(pos / dur, 0, 1) * w;
    g.strokeStyle = '#D8A24A';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); g.stroke();
    g.fillStyle = '#D8A24A';
    g.beginPath(); g.moveTo(x - 4, 0); g.lineTo(x + 4, 0); g.lineTo(x, 8); g.closePath(); g.fill();
  }
}

function drawMotif() {
  const cv = $('motif');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = cv.clientWidth || 190, h = cv.clientHeight || 64;
  cv.width = w * dpr; cv.height = h * dpr;
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  if (!current) return;
  const ph = current.song.phrase;
  const notes = ph.map((n) => n.midi);
  const lo = Math.min(...notes) - 2, hi = Math.max(...notes) + 2;
  const beats = 8;
  g.strokeStyle = 'rgba(255,255,255,.06)';
  for (let b = 0; b <= 4; b++) {
    const x = (b / 4) * (w - 8) + 4;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
  }
  g.strokeStyle = 'rgba(216,162,74,.45)';
  g.lineWidth = 1;
  g.beginPath();
  ph.forEach((n, i) => {
    const x = 4 + (n.beat / beats) * (w - 8);
    const y = h - 8 - ((n.midi - lo) / (hi - lo)) * (h - 16);
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  });
  g.stroke();
  ph.forEach((n) => {
    const x = 4 + (n.beat / beats) * (w - 8);
    const y = h - 8 - ((n.midi - lo) / (hi - lo)) * (h - 16);
    g.fillStyle = n.beat >= 4 ? 'rgba(216,162,74,.95)' : 'rgba(237,234,224,.8)';
    g.beginPath(); g.arc(x, y, 2.4, 0, Math.PI * 2); g.fill();
  });
}

function paintAll() {
  const p = preset();
  $('pTitle').textContent = p.id === 'cam' ? 'CAM' : p.id === 'hip' ? 'HIP' : p.id === 'game' ? 'GAME' : 'TALK';
  $('pSub').textContent = p.label;
  $('mBpm').textContent = p.bpm;
  $('mKey').textContent = p.keyName;
  $('mBars').textContent = current ? current.song.bars : '—';
  $('mLen').textContent = current ? current.duration.toFixed(1) + 's' : '—';
  $('mEv').textContent = current ? current.events.length : '—';
  $('tTotal').textContent = current ? fmtTime(current.duration) : '0:00.0';
  $('lenVal').textContent = current ? current.duration.toFixed(1) + 's' : '—';
  $('presetHint').textContent = p.desc;
  drawSections();
  drawWave();
  drawMotif();
  paintGauges();
  paintReport();
  paintName();
  $('renderNote').textContent = current ? current.duration.toFixed(1) + 's · ' + (current.sampleRate / 1000) + 'kHz' : '';
}

function paintGauges() {
  if (!current) {
    [['gLufs', '—'], ['gTp', '—'], ['gLra', '—'], ['gCrest', '—'], ['gDrop', '—'], ['gHum', '—']].forEach(([id, v]) => {
      $(id).querySelector('b').textContent = v;
      $(id).className = 'gauge';
    });
    return;
  }
  const s = current.stats;
  const st = current.events.stats;

  const lufs = s.lufs;
  setGauge('gLufs', lufs.toFixed(1), Math.abs(lufs - state.lufs) <= 0.6 ? 'good' : 'warn', '목표 ' + state.lufs);
  setGauge('gTp', s.truePeak.toFixed(2), s.truePeak <= -1.0 ? 'good' : 'bad', '상한 −1.0');
  setGauge('gLra', s.lra.toFixed(1), s.lra >= 3 ? 'good' : 'warn', '다이내믹 폭');
  setGauge('gCrest', s.crest.toFixed(1), s.crest >= 9 ? 'good' : 'warn', '피크/평균');
  const drop = s.contrast;
  setGauge('gDrop', drop == null ? '—' : (drop > 0 ? '+' : '') + drop.toFixed(1), drop != null && drop >= 6 ? 'good' : 'warn', '낙차 ≥ 6');
  const score = humanScore(st, s);
  setGauge('gHum', Math.round(score), score >= 80 ? 'good' : score >= 55 ? 'warn' : 'bad', '자체 계측');
  $('scoreTop').textContent = Math.round(score) + ' / 100';
}

function setGauge(id, v, cls, d) {
  const el = $(id);
  el.querySelector('b').textContent = v;
  el.querySelector('.d').textContent = d;
  el.className = 'gauge ' + (cls || '');
}

function humanScore(st, s) {
  if (!st) return 0;
  const t = clamp(st.timingSigmaMs / 4.0, 0, 1);
  const v = clamp(st.velSigmaPct / 10, 0, 1);
  const o = clamp(st.offGridRatio / 0.65, 0, 1);
  const c = clamp(((s.contrast ?? 0) - 2) / 6, 0, 1);
  const l = clamp((s.lra ?? 0) / 4.5, 0, 1);
  return 100 * (0.28 * t + 0.18 * v + 0.14 * o + 0.22 * c + 0.18 * l);
}

function paintReport() {
  const wrap = $('reportRows');
  if (!current) { wrap.innerHTML = ''; return; }
  const s = current.stats, st = current.events.stats, song = current.song;
  const rows = [
    ['타이밍 편차 σ', st.timingSigmaMs.toFixed(1) + ' ms', st.timingSigmaMs >= 3 && st.timingSigmaMs <= 15],
    ['세기 편차 σ', st.velSigmaPct.toFixed(0) + ' %', st.velSigmaPct >= 8],
    ['정박 비율', (100 - st.offGridRatio * 100).toFixed(0) + ' %', st.offGridRatio > 0.25],
    ['빌드→드롭 낙차', (s.contrast ?? 0).toFixed(1) + ' dB', (s.contrast ?? 0) >= 6],
    ['클리핑 샘플', String(countClipped(current.channels)), countClipped(current.channels) === 0],
    ['보컬', state.vocal ? '믹싱됨' : '없음(반주만)', true],
    ['마디 / 길이', song.bars + '마디 · ' + current.duration.toFixed(1) + 's', true],
    ['포맷', (current.sampleRate / 1000) + 'kHz · ' + state.format.split('-')[1] + 'bit', true],
  ];
  wrap.innerHTML = rows.map(([k, v, ok]) =>
    '<div class="r"><span class="k">' + k + '</span><span class="v ' + (ok ? 'ok' : 'no') + '">' + v + '</span></div>'
  ).join('');
}

function countClipped(chs) {
  let n = 0;
  for (const c of chs) for (let i = 0; i < c.length; i++) if (Math.abs(c[i]) >= 0.999) n++;
  return n;
}

function paintName() {
  const p = preset();
  const [sr, bits] = state.format.split('-');
  const name = [state.project || '시그', p.label.replace(/\s·\s/g, '_').replace(/\s/g, ''), state.mode === 'broadcast' ? '방송컷' : '풀버전',
    p.bpm + 'bpm', (Number(sr) / 1000) + 'k' + bits + 'bit'].join('_');
  $('fname').textContent = name.replace(/[\\/:*?"<>|]/g, '') + '.wav';
  return name.replace(/[\\/:*?"<>|]/g, '') + '.wav';
}

// ── 재생 ────────────────────────────────────
function playbackPos() {
  if (!playback || !audio || !current) return null;
  const t = playback.offset + (audio.currentTime - playback.startedAt);
  return playback.loop ? t % current.duration : Math.min(t, current.duration);
}

async function play() {
  if (!current) { await render(); if (!current) return; }
  await ensureAudio();
  stop();
  const src = audio.createBufferSource();
  src.buffer = current.buffer;
  src.loop = playback?.loop ?? loopOn;
  src.connect(audio.destination);
  const offset = seekAt != null ? seekAt : 0;
  src.start(0, Math.min(offset, current.duration - 0.05));
  playback = { src, startedAt: audio.currentTime, offset, loop: loopOn };
  seekAt = null;
  src.onended = () => { if (playback && playback.src === src && !loopOn) { playback = null; paintPlay(); } };
  paintPlay();
  tick();
}

function stop() {
  if (playback) { try { playback.src.stop(); } catch (e) { /* 이미 끝 */ } playback = null; }
  paintPlay();
}

function paintPlay() {
  const on = !!playback;
  $('play').classList.toggle('on', on);
  $('playIcon').innerHTML = on ? '<rect x="3" y="2" width="3.6" height="12"/><rect x="9.4" y="2" width="3.6" height="12"/>' : '<path d="M3 1.5v13l11-6.5z"/>';
}

let rafId = null;
function tick() {
  cancelAnimationFrame(rafId);
  const step = () => {
    const pos = playbackPos();
    if (pos != null) {
      $('tNow').textContent = fmtTime(pos);
      drawWave();
      rafId = requestAnimationFrame(step);
    } else {
      $('tNow').textContent = '0:00.0';
      paintPlay();
      drawWave();
    }
  };
  step();
}

let loopOn = false;
let seekAt = null;

// ── 내보내기 ─────────────────────────────────
function download(blob, name) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
}

async function exportWav() {
  if (!current) { await render(); if (!current) return; }
  const [sr, bits] = state.format.split('-').map(Number);
  if (current.sampleRate !== sr) { await render(true); }
  const blob = wavBlob(current.channels, current.sampleRate, bits);
  download(blob, paintName());
  $('rState').textContent = 'WAV 저장';
}

function exportReport() {
  if (!current) return;
  const s = current.stats, st = current.events.stats, song = current.song, p = preset();
  const lines = [
    'SIG STUDIO 계측 리포트',
    '생성 ' + new Date().toLocaleString('ko-KR'),
    '',
    '프로젝트      ' + state.project,
    '프리셋        ' + p.label + ' (' + p.sub + ')',
    '길이          ' + state.mode + ' · ' + current.duration.toFixed(2) + 's',
    'BPM / KEY     ' + song.bpm + ' / ' + p.keyName,
    '마디          ' + song.bars,
    '',
    '[렌더 실측]',
    'LUFS          ' + s.lufs.toFixed(2) + ' (목표 ' + state.lufs + ')',
    'True Peak     ' + s.truePeak.toFixed(2) + ' dBTP',
    'Sample Peak   ' + s.samplePeak.toFixed(2) + ' dBFS',
    'LRA           ' + s.lra.toFixed(2) + ' LU',
    'Crest         ' + s.crest.toFixed(2) + ' dB',
    '빌드→드롭     ' + (s.contrast != null ? (s.contrast > 0 ? '+' : '') + s.contrast.toFixed(2) + ' dB' : '—'),
    '클리핑 샘플   ' + countClipped(current.channels),
    '',
    '[휴머나이즈]',
    '타이밍 σ      ' + st.timingSigmaMs.toFixed(2) + ' ms (최대 ' + st.timingMaxMs.toFixed(1) + ' ms)',
    '세기 σ        ' + st.velSigmaPct.toFixed(1) + ' %',
    '정박 비율     ' + (100 - st.offGridRatio * 100).toFixed(1) + ' %',
    '이벤트        ' + st.events,
    '',
    '[스펙트럼 dB]',
    Object.entries(s.bands).map(([k, v]) => k.padEnd(8) + v.toFixed(1)).join('\n'),
    '',
    '[납품]',
    '포맷          ' + (current.sampleRate / 1000) + 'kHz · ' + state.format.split('-')[1] + 'bit',
    '파일명        ' + paintName(),
  ];
  download(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }), paintName().replace('.wav', '_report.txt'));
}

// ── 보컬 ────────────────────────────────────
async function loadVocal(file) {
  await ensureAudio();
  const raw = await file.arrayBuffer();
  let buf;
  try {
    buf = await audio.decodeAudioData(raw.slice(0));
  } catch (e) {
    $('vocalVal').textContent = '읽기 실패';
    return;
  }
  // 모노 합으로 앞뒤 여백 정리
  const ch0 = buf.getChannelData(0);
  const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : ch0;
  const sr = buf.sampleRate;
  let first = -1, last = -1;
  const thr = 0.012;
  for (let i = 0; i < buf.length; i++) {
    if (Math.abs(ch0[i]) > thr || Math.abs(ch1[i]) > thr) { first = i; break; }
  }
  for (let i = buf.length - 1; i >= 0; i--) {
    if (Math.abs(ch0[i]) > thr || Math.abs(ch1[i]) > thr) { last = i; break; }
  }
  if (first < 0) { $('vocalVal').textContent = '무음 파일'; return; }
  const pad = Math.floor(0.03 * sr);
  const a = Math.max(0, first - pad);
  const b = Math.min(buf.length, last + pad);
  const len = Math.min(b - a, Math.floor(sr * 14));
  const out = audio.createBuffer(2, len, sr);
  let peak = 0;
  for (let c = 0; c < 2; c++) {
    const src = buf.getChannelData(Math.min(c, buf.numberOfChannels - 1));
    const dst = out.getChannelData(c);
    for (let i = 0; i < len; i++) {
      const v = src[a + i] || 0;
      dst[i] = v;
      if (Math.abs(v) > peak) peak = Math.abs(v);
    }
    const fade = Math.floor(0.008 * sr);
    for (let i = 0; i < fade; i++) {
      const k = i / fade;
      dst[i] *= k;
      dst[len - 1 - i] *= k;
    }
  }
  const norm = Math.min(6, 0.30 / Math.max(0.01, peak));
  state.vocal = { buffer: out, name: file.name, norm, duration: len / sr };
  $('vocalVal').textContent = state.vocal.duration.toFixed(1) + 's';
  $('fileName').textContent = file.name + ' · ' + state.vocal.duration.toFixed(1) + 's · ' + Math.round(sr / 1000) + 'kHz';
  $('fileRow').hidden = false;
  $('drop').classList.add('has');
  $('drop').querySelector('.t').textContent = '보컬 준비됨';
  save();
  await render(true);
}

function clearVocal() {
  state.vocal = null;
  $('fileRow').hidden = true;
  $('vocalVal').textContent = '없음';
  $('drop').classList.remove('has');
  $('drop').querySelector('.t').textContent = '목소리 파일 올리기';
  save();
  render(true);
}

// ── 하이드레이션 ────────────────────────────
function hydrateStudio() {
  // 프리셋
  const box = $('presets');
  box.innerHTML = PRESETS.map((p, i) =>
    '<button class="preset' + (p.id === state.presetId ? ' on' : '') + '" type="button" role="radio" aria-checked="' + (p.id === state.presetId) + '" data-id="' + p.id + '">' +
    '<span><span class="nm">' + p.label + '</span><span class="mt">' + p.sub + '</span></span>' +
    '<span class="bps">' + p.bpm + '<br>BPM</span></button>'
  ).join('');
  box.querySelectorAll('.preset').forEach((b) => {
    b.addEventListener('click', async () => {
      box.querySelectorAll('.preset').forEach((x) => { x.classList.remove('on'); x.setAttribute('aria-checked', 'false'); });
      b.classList.add('on'); b.setAttribute('aria-checked', 'true');
      state.presetId = b.dataset.id;
      save();
      current = null;
      paintAll();
      await render(true);
    });
  });

  // 슬라이더
  const bind = (id, key, out, fn) => {
    const el = $(id);
    el.value = Math.round((state[key] ?? 0.6) * 100);
    const show = () => {
      state[key] = el.value / 100;
      out.textContent = fn(state[key]);
      $('humVal').textContent = '강도 ' + Math.round(((state.timing + state.vel + state.swing) / 3) * 100) + '%';
    };
    el.addEventListener('input', () => { show(); save(); });
    el.addEventListener('change', () => { show(); save(); scheduleRender(); });
    show();
  };
  let renderTimer = null;
  const scheduleRender = () => {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => render(true), 120);
  };

  bind('sTiming', 'timing', $('vTiming'), (v) => '±' + Math.round(v * 13) + 'ms');
  bind('sVel', 'vel', $('vVel'), (v) => Math.round(v * 30) + '%');
  bind('sSwing', 'swing', $('vSwing'), (v) => Math.round(v * 50) + '%');

  $('humVal').textContent = '강도 ' + Math.round(((state.timing + state.vel + state.swing) / 3) * 100) + '%';

  // 길이
  $('modeSeg').querySelectorAll('button').forEach((b) => {
    b.classList.toggle('on', b.dataset.mode === state.mode);
    b.addEventListener('click', async () => {
      $('modeSeg').querySelectorAll('button').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      state.mode = b.dataset.mode;
      save();
      current = null;
      paintAll();
      await render(true);
    });
  });

  // LUFS
  $('lufsSeg').querySelectorAll('button').forEach((b) => {
    b.classList.toggle('on', Number(b.dataset.lufs) === state.lufs);
    b.addEventListener('click', async () => {
      $('lufsSeg').querySelectorAll('button').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      state.lufs = Number(b.dataset.lufs);
      save();
      await render(true);
    });
  });

  // 보컬 위치
  $('placeSeg').querySelectorAll('button').forEach((b) => {
    b.classList.toggle('on', b.dataset.place === state.vocalPlace);
    b.addEventListener('click', () => {
      $('placeSeg').querySelectorAll('button').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      state.vocalPlace = b.dataset.place;
      save();
      if (state.vocal) render(true);
    });
  });

  // 포맷
  $('fmt').value = state.format;
  $('fmt').addEventListener('change', async (e) => {
    state.format = e.target.value;
    save();
    paintName();
    await render(true);
  });

  // 프로젝트명
  const pn = $('projectName');
  pn.value = state.project;
  pn.addEventListener('input', () => {
    state.project = pn.value || '새 시그';
    paintName();
    save();
  });

  // 보컬
  $('drop').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) loadVocal(f);
  });
  $('clearVocal').addEventListener('click', clearVocal);
  const sv = $('sVocal');
  sv.value = Math.round(state.vocalVol * 100);
  const updV = () => {
    state.vocalVol = sv.value / 100;
    $('vVocal').textContent = (20 * Math.log10(Math.max(0.01, state.vocalVol))).toFixed(1) + 'dB';
    save();
  };
  sv.addEventListener('input', updV);
  sv.addEventListener('change', () => { updV(); if (state.vocal) render(true); });
  updV();

  // 재생/정지
  $('play').addEventListener('click', () => { playback ? stop() : play(); });
  $('loopBtn').addEventListener('click', () => {
    loopOn = !loopOn;
    $('loopBtn').classList.toggle('on', loopOn);
    if (playback) playback.loop = loopOn;
  });
  $('renderBtn').addEventListener('click', () => render(true));
  $('dl').addEventListener('click', exportWav);
  $('reportBtn').addEventListener('click', exportReport);
  $('copyLink').addEventListener('click', async () => {
    const url = location.origin + location.pathname + '?mode=client&p=' + encodeURIComponent(state.project) + '&v=' + state.variant;
    try { await navigator.clipboard.writeText(url); $('copyLink').textContent = '복사됨'; }
    catch (e) { prompt('이 링크를 보내세요', url); }
    setTimeout(() => { $('copyLink').textContent = '시안 링크 복사'; }, 1600);
  });

  // A/B
  $('abBtn').addEventListener('click', async () => {
    state.ab = !state.ab;
    $('abBtn').classList.toggle('on', state.ab);
    $('abBtn').textContent = state.ab ? 'A/B 복귀' : 'A/B 0%';
    stop();
    await render(true);
  });

  $('clientLink').href = '?mode=client&p=' + encodeURIComponent(state.project);

  // 파형 클릭 → 이동
  $('wavebox').addEventListener('click', (e) => {
    if (!current) return;
    const r = $('wavebox').getBoundingClientRect();
    const x = clamp((e.clientX - r.left) / r.width, 0, 0.999);
    seekAt = x * current.duration;
    if (playback) play(); else { $('tNow').textContent = fmtTime(seekAt); drawWave(); }
  });

  window.addEventListener('resize', () => { drawWave(); drawMotif(); });
}

// ── 클라이언트 시안 화면 ────────────────────
const CLIENT_NOTE = {
  cam: '밝은 클럽 하우스. 여캠·뷰티·일상 방송에 무난하게 붙습니다.',
  hip: '묵직한 808. 힙합·랩·남캠에 맞춥니다.',
  game: '파워코드 일렉트로. 게임 하이라이트·킬로그에 씁니다.',
  talk: '낮은 텐션의 로파이. 말소리를 덮지 않습니다.',
};

async function makeClientBuf(id, cAudio, store) {
  if (store.has(id)) return store.get(id);
  const p = getPreset(id);
  const song = buildSong(p, { mode: 'broadcast', seed: 'sig', variant: 1 });
  const ev = applyHumanize(song, { timing: 0.72, vel: 0.66, swing: 0.7 }, 'sig:1');
  const res = await renderMix(song, ev, { sampleRate: 44100, targetLufs: -10, seed: 'sig:1' });
  const buf = toAudioBuffer(cAudio, res.channels, res.sampleRate);
  store.set(id, buf);
  return buf;
}

function hydrateClient() {
  document.getElementById('studio').hidden = true;
  document.body.classList.add('is-client');
  const root = document.getElementById('client');
  root.hidden = false;
  root.className = 'client';
  const params = new URLSearchParams(location.search);
  const project = params.get('p') || '시그 시안';
  root.innerHTML =
    '<div class="cbar"><span class="mark">SIG</span><span class="cs">시그 스튜디오 · 샘플 견본</span></div>' +
    '<div class="eyebrow">BJ SIGNATURE · 4 PRESETS</div>' +
    '<h1><em>' + project + '</em> 시그<br>4가지 시안입니다</h1>' +
    '<p class="lead">들어보시고 마음에 드는 걸 알려주세요. 고르시면 목소리 녹음 5초를 받아 비트에 붙여 완성본으로 납품합니다.</p>' +
    PRESETS.map((p) => (
      '<div class="ccard" data-id="' + p.id + '">' +
      '<div><div class="nm">' + p.label + '</div><div class="mt">' + p.sub + '</div><div class="cc">' + CLIENT_NOTE[p.id] + '</div></div>' +
      '<button class="playc" type="button" aria-label="' + p.label + ' 재생" data-id="' + p.id + '">' +
      '<svg viewBox="0 0 16 16" width="15" height="15" fill="currentColor"><path d="M3 1.5v13l11-6.5z"/></svg></button>' +
      '</div>'
    )).join('') +
    '<div class="foot">재생은 28초 방송컷 기준입니다. 전체 길이·키·BPM 조정은 무료입니다.<br><b>※ 포트폴리오 견본 페이지입니다.</b></div>';

  let cAudio = null;
  let cSrc = null;
  let cBufs = new Map();
  let busyEl = null;

  root.querySelectorAll('.playc').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const card = root.querySelector('.ccard[data-id="' + id + '"]');
      if (cSrc) { try { cSrc.stop(); } catch (e) {} cSrc = null; }
      root.querySelectorAll('.playc').forEach((b) => b.classList.remove('on'));
      if (!cAudio) cAudio = new (window.AudioContext || window.webkitAudioContext)();
      if (cAudio.state === 'suspended') await cAudio.resume();

      let buf = cBufs.get(id);
      if (!buf) {
        const cc = card.querySelector('.cc');
        const keep = cc.textContent;
        cc.textContent = '비트 만드는 중… (5초)';
        cc.style.color = '#D8A24A';
        btn.classList.add('on');
        btn.style.opacity = '.4';
        buf = await makeClientBuf(id, cAudio, cBufs);
        cc.textContent = keep;
        cc.style.color = '';
        btn.style.opacity = '';
      }
      const src = cAudio.createBufferSource();
      src.buffer = buf;
      src.connect(cAudio.destination);
      src.start();
      cSrc = src;
      btn.classList.add('on');
      card.classList.add('sel');
      src.onended = () => { btn.classList.remove('on'); };
    });
  });

  // 첫 카드는 미리 만들어 둔다 — 링크 받은 BJ가 누르면 바로 소리 나게
  setTimeout(async () => {
    if (!cAudio) cAudio = new (window.AudioContext || window.webkitAudioContext)();
    try { await makeClientBuf('cam', cAudio, cBufs); } catch (e) { /* ignore */ }
  }, 1200);
}

// ── 시작 ────────────────────────────────────
async function boot() {
  load();
  if (isClient) { hydrateClient(); return; }
  hydrateStudio();
  paintAll();
  // 첫 렌더는 살짝 늦춰서 화면부터 뜨게
  setTimeout(() => { render(); }, 260);
}

boot();
