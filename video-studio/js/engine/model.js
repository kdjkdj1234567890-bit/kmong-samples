// 타임라인 모델 — 프로젝트/클립 생성, 길이 계산, 자르기·나누기·순서 변경.
// 모든 시간 단위는 초(second), 소수 첫째 자리까지 다룬다.

import { ASPECTS } from '../data/style.js?v=1796395769';

let seq = 0;
export const newId = (p = 'c') => `${p}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export const round1 = (n) => Math.round(n * 10) / 10;
export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

export function makeClip(type, opts = {}) {
  const base = {
    id: newId(type === 'video' ? 'v' : type === 'card' ? 't' : 'i'),
    type,
    src: '',
    name: '',
    kicker: '',
    title: '',
    caption: '',
    voice: '',
    list: [],
    dur: type === 'video' ? 3 : 2.6,
    trimStart: 0,
    trimEnd: 0,
    speed: 1,
    volume: 0.9,
    motion: type === 'video' ? 'none' : 'zoom-in',
    transition: type === 'card' ? 'cut' : 'fade',
    transDur: 0.5,
    fit: 'cover',
    loc: '',
    area: '',
    alt: '',
  };
  return Object.assign(base, opts, { id: opts.id || base.id });
}

export function createProject(preset) {
  const clips = (preset.clips || []).map((c) =>
    makeClip(c.type || (c.src ? 'image' : 'card'), {
      src: c.src || '',
      name: c.name || '',
      kicker: c.kicker || '',
      title: c.title || '',
      caption: c.caption || '',
      voice: c.voice || '',
      list: c.list || [],
      loc: c.loc || '',
      area: c.area || '',
      alt: c.alt || '',
      dur: c.dur || 2.6,
      motion: c.motion || 'none',
      transition: c.transition || 'fade',
      fit: c.fit || 'cover',
    })
  );
  return {
    id: newId('p'),
    name: preset.name,
    presetId: preset.id,
    aspect: preset.aspect || '9:16',
    theme: preset.theme || 'editorial',
    look: preset.look || 'film',
    subtitle: preset.subtitle || 'bar',
    bgm: preset.bgm || 'pulse',
    sfx: preset.sfx || 'none',
    bgmVolume: 0.5,
    grade: { brightness: 1, contrast: 1, saturation: 1, sharpness: 0 },
    watermark: true,
    handle: '',
    mode: preset.mode || 'standard',
    letterbox: !!preset.letterbox,
    clips,
  };
}

export function clipDuration(clip) {
  if (!clip) return 0;
  if (clip.type === 'video') {
    const span = Math.max(0, (clip.trimEnd || 0) - (clip.trimStart || 0));
    return Math.max(0.3, span / Math.max(0.25, clip.speed || 1));
  }
  return Math.max(0.4, clip.dur || 2.6);
}

export function timeline(proj) {
  let t = 0;
  return proj.clips.map((clip) => {
    const dur = clipDuration(clip);
    const entry = { clip, start: t, dur, end: t + dur };
    t += dur;
    return entry;
  });
}

export function totalDuration(proj) {
  return proj.clips.reduce((sum, c) => sum + clipDuration(c), 0);
}

// t 시점의 컷과 컷 안에서의 위치
export function locate(proj, t) {
  const loc = timeline(proj);
  if (!loc.length) return null;
  const tt = clamp(t, 0, Math.max(0, loc[loc.length - 1].end - 0.0001));
  for (let i = 0; i < loc.length; i++) {
    if (tt < loc[i].end || i === loc.length - 1) {
      return { ...loc[i], index: i, local: clamp(tt - loc[i].start, 0, loc[i].dur), all: loc };
    }
  }
  return null;
}

export function frameSize(proj) {
  return ASPECTS[proj.aspect] || ASPECTS['9:16'];
}

export function addClip(proj, type, opts = {}) {
  const clip = makeClip(type, opts);
  proj.clips.push(clip);
  return clip;
}

export function removeClip(proj, id) {
  if (proj.clips.length <= 1) return false;
  const i = proj.clips.findIndex((c) => c.id === id);
  if (i < 0) return false;
  proj.clips.splice(i, 1);
  return true;
}

export function duplicateClip(proj, id) {
  const i = proj.clips.findIndex((c) => c.id === id);
  if (i < 0) return false;
  const copy = { ...proj.clips[i], id: newId('d'), list: [...(proj.clips[i].list || [])] };
  proj.clips.splice(i + 1, 0, copy);
  return copy;
}

export function moveClip(proj, from, to) {
  if (from === to || from < 0 || from >= proj.clips.length) return false;
  const to2 = clamp(to, 0, proj.clips.length - 1);
  const [c] = proj.clips.splice(from, 1);
  proj.clips.splice(to2, 0, c);
  return true;
}

// 재생 위치에서 컷 나누기. 영상은 트림 구간을, 이미지는 길이를 나눈다.
export function splitClip(proj, id, localTime) {
  const i = proj.clips.findIndex((c) => c.id === id);
  if (i < 0) return null;
  const clip = proj.clips[i];
  const dur = clipDuration(clip);
  if (localTime < 0.2 || localTime > dur - 0.2) return null;

  if (clip.type === 'video') {
    const cut = round1((clip.trimStart || 0) + localTime * (clip.speed || 1));
    if (cut <= (clip.trimStart || 0) + 0.1 || cut >= (clip.trimEnd || 0) - 0.1) return null;
    const right = {
      ...clip,
      id: newId('v'),
      trimStart: cut,
      trimEnd: clip.trimEnd,
      kicker: '',
      title: '',
      caption: '',
      voice: '',
      transition: 'cut',
      list: [],
    };
    clip.trimEnd = cut;
    proj.clips.splice(i + 1, 0, right);
    return { left: clip, right };
  }

  const right = {
    ...clip,
    id: newId('i'),
    dur: round1(dur - localTime),
    kicker: '',
    title: '',
    caption: '',
    voice: '',
    list: [],
    transition: 'cut',
    motion: clip.motion === 'zoom-in' ? 'zoom-out' : 'zoom-in',
  };
  clip.dur = round1(localTime);
  proj.clips.splice(i + 1, 0, right);
  return { left: clip, right };
}

// 정지 컷을 모션으로 채운다 (줌인/아웃 교차).
export function fillMotions(proj) {
  let changed = 0;
  proj.clips.forEach((c, i) => {
    if (c.type === 'video') return;
    if (!c.motion || c.motion === 'still' || c.motion === 'none') {
      c.motion = i % 2 === 0 ? 'zoom-in' : 'zoom-out';
      changed++;
    }
  });
  return changed;
}

// 컷 호흡 — 자막 분량에 맞춰 길이를 다시 잡는다. 전부 같은 초수로 잘리지 않게 컷마다 편차를 준다.
export function autoPace(proj, { keepVideo = true } = {}) {
  const variations = [1.0, 0.93, 1.05, 0.97, 1.02, 0.95];
  proj.clips.forEach((c, i) => {
    if (c.type === 'video' && keepVideo) return;
    const text = `${c.kicker || ''}${c.title || ''}${c.caption || ''}${(c.list || []).join('')}`;
    const chars = text.replace(/\s/g, '').length;
    let base = 0.85 + chars * 0.068;
    if (c.type === 'card') base += 0.6; // 텍스트 카드는 읽을 시간이 더 필요하다
    if (i === 0) base -= 0.2; // 첫 컷은 짧게 물고 들어간다
    if (i === proj.clips.length - 1) base += 0.35; // 마지막 컷은 여운
    const varied = base * variations[i % variations.length];
    c.dur = round1(clamp(varied, 1.7, 5.2));
  });
  return proj;
}

export function formatTime(t) {
  if (!isFinite(t)) t = 0;
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

export function srtTime(t) {
  const ms = Math.round(t * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`;
}

// 시네마틱 레터박스 — 위아래 검은 띠 두께(px). 2.39:1 화면비를 기준으로 계산하고
// 세로 영상에서는 최대 22%까지만 덮는다(그 이상은 화면이 사라진다).
export function letterboxBars(proj) {
  if (!proj.letterbox) return 0;
  const { w, h } = frameSize(proj);
  return Math.round(Math.min(h * 0.22, Math.max(0, (h - w / 2.39) / 2)));
}

// ── 시안 공유 링크 (사진이 내장된 프리셋 프로젝트만) ──────────
export function encodeShare(proj) {
  const lean = {
    v: 1,
    name: proj.name,
    aspect: proj.aspect,
    theme: proj.theme,
    look: proj.look,
    subtitle: proj.subtitle,
    bgm: proj.bgm,
    sfx: proj.sfx,
    bgmVolume: proj.bgmVolume,
    mode: proj.mode,
    letterbox: proj.letterbox,
    grade: proj.grade,
    watermark: proj.watermark,
    handle: proj.handle,
    clips: proj.clips.map((c) => ({
      type: c.type,
      src: String(c.src || '').startsWith('assets/') ? c.src : '',
      name: c.name,
      kicker: c.kicker,
      title: c.title,
      caption: c.caption,
      voice: c.voice,
      list: c.list,
      loc: c.loc,
      area: c.area,
      alt: c.alt,
      dur: c.dur,
      trimStart: c.trimStart,
      trimEnd: c.trimEnd,
      speed: c.speed,
      volume: c.volume,
      motion: c.motion,
      transition: c.transition,
      transDur: c.transDur,
    })),
  };
  const json = JSON.stringify(lean);
  return btoa(encodeURIComponent(json).replace(/%([0-9A-F]{2})/g, (_, h) => String.fromCharCode('0x' + h)));
}

export function decodeShare(code) {
  try {
    const json = decodeURIComponent([...atob(code)].map((c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join(''));
    const lean = JSON.parse(json);
    if (!lean || lean.v !== 1 || !Array.isArray(lean.clips)) return null;
    return {
      id: newId('p'),
      name: lean.name || '공유 시안',
      presetId: 'shared',
      aspect: lean.aspect || '9:16',
      theme: lean.theme || 'editorial',
      look: lean.look || 'film',
      subtitle: lean.subtitle || 'bar',
      bgm: lean.bgm || 'none',
      sfx: lean.sfx || 'none',
      bgmVolume: lean.bgmVolume ?? 0.5,
      grade: { brightness: 1, contrast: 1, saturation: 1, sharpness: 0, ...(lean.grade || {}) },
      watermark: lean.watermark !== false,
      handle: lean.handle || '',
      mode: lean.mode || 'standard',
      letterbox: !!lean.letterbox,
      clips: lean.clips.map((c) => makeClip(c.type || 'image', c)),
    };
  } catch {
    return null;
  }
}
