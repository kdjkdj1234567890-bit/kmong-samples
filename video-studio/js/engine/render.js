// 캔버스 렌더러 — 미리보기와 내보내기가 같은 함수를 쓴다.
// 톤(색감)은 프로젝트 단위로 한 번만, 자막은 컷 위에 한 번만 얹는다.

import { THEMES, LOOKS, SAFE_MARGIN } from '../data/style.js?v=1796393024';
import { frameSize, locate, clamp, letterboxBars } from './model.js?v=1796393024';

const TYPE = {
  '9:16': { title: 74, caption: 31, kicker: 21, list: 30, margin: 84, bottom: 208, maxTitle: 3 },
  '16:9': { title: 92, caption: 36, kicker: 22, list: 33, margin: 104, bottom: 104, maxTitle: 2 },
  '1:1': { title: 70, caption: 30, kicker: 20, list: 30, margin: 80, bottom: 126, maxTitle: 3 },
};

const MONO = '"IBM Plex Mono", ui-monospace, monospace';

export const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
export const easeInOut = (x) => {
  const t = clamp(x, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};

export function setFont(ctx, { size, weight = 400, family, tracking = 0 }) {
  ctx.font = `${weight} ${size}px ${family}`;
  try { ctx.letterSpacing = `${(tracking * size).toFixed(2)}px`; } catch { /* 미지원 브라우저 */ }
}

function resetFont(ctx) {
  try { ctx.letterSpacing = '0px'; } catch { /* noop */ }
}

function wrap(ctx, text, maxWidth) {
  const out = [];
  for (const para of String(text || '').split('\n')) {
    if (!para.trim()) { out.push(''); continue; }
    const words = para.split(' ');
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (ctx.measureText(next).width <= maxWidth) line = next;
      else {
        if (line) out.push(line);
        if (ctx.measureText(w).width > maxWidth) {
          // 띄어쓰기 없이 긴 국문은 글자 단위로 끊는다
          let buf = '';
          for (const ch of w) {
            if (ctx.measureText(buf + ch).width > maxWidth) { out.push(buf); buf = ch; }
            else buf += ch;
          }
          line = buf;
        } else line = w;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

function fitTitle(ctx, style, text, maxWidth, maxLines) {
  const start = style.size;
  let best = null;
  for (let s = start; s >= Math.round(start * 0.6); s -= 2) {
    setFont(ctx, { ...style, size: s });
    const lines = wrap(ctx, text, maxWidth);
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 0);
    best = { lines, size: s, widest };
    if (lines.length <= maxLines && widest <= maxWidth) break;
  }
  return best;
}

function drawCover(ctx, el, W, H, scale, dx, dy) {
  const rw = el.videoWidth || el.naturalWidth || el.width || W;
  const rh = el.videoHeight || el.naturalHeight || el.height || H;
  const base = Math.max(W / rw, H / rh) * scale;
  const w = rw * base;
  const h = rh * base;
  ctx.drawImage(el, (W - w) / 2 + dx, (H - h) / 2 + dy, w, h);
}

function motionOf(clip, p) {
  const m = clip.motion || 'zoom-in';
  switch (m) {
    case 'zoom-in': return { s: 1.02 + 0.075 * p, dx: 0, dy: 0 };
    case 'zoom-out': return { s: 1.095 - 0.075 * p, dx: 0, dy: 0 };
    case 'pan-left': return { s: 1.08, dx: (0.5 - p) * 0.055, dy: 0 };
    case 'pan-right': return { s: 1.08, dx: (p - 0.5) * 0.055, dy: 0 };
    case 'drift': return { s: 1.06, dx: (p - 0.5) * 0.035, dy: (p - 0.5) * 0.02 };
    default: return { s: 1.015, dx: 0, dy: 0 };
  }
}

// ── 그레인 · 비네트 (필름 톤) ─────────────────────────────
let noiseTile = null;
function grain(ctx, W, H, amount, t) {
  if (!amount) return;
  if (!noiseTile) {
    noiseTile = document.createElement('canvas');
    noiseTile.width = 180;
    noiseTile.height = 180;
    const nctx = noiseTile.getContext('2d');
    const img = nctx.createImageData(180, 180);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 128 + (Math.random() - 0.5) * 255;
      img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    nctx.putImageData(img, 0, 0);
  }
  ctx.save();
  ctx.globalAlpha = amount * 0.55;
  ctx.globalCompositeOperation = 'overlay';
  const off = (t * 90) % 180;
  ctx.fillStyle = '#808080';
  for (let x = -180; x < W + 180; x += 180) {
    for (let y = -180; y < H + 180; y += 180) ctx.drawImage(noiseTile, x + off, y - off);
  }
  ctx.restore();
}

function vignette(ctx, W, H, amount) {
  if (!amount) return;
  const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.32, W / 2, H / 2, Math.max(W, H) * 0.78);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${amount})`);
  ctx.save();
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function gradeString(proj) {
  const look = LOOKS[proj.look] || LOOKS.none;
  const g = proj.grade || { brightness: 1, contrast: 1, saturation: 1 };
  const parts = [];
  if (look.filter && look.filter !== 'none') parts.push(look.filter);
  if (g.brightness !== 1) parts.push(`brightness(${g.brightness})`);
  if (g.contrast !== 1) parts.push(`contrast(${g.contrast})`);
  if (g.saturation !== 1) parts.push(`saturate(${g.saturation})`);
  // 선명도 — 과한 샤프닝 대신 대비·채도를 미세하게 올려 디테일을 살린다
  const sh = g.sharpness || 0;
  if (sh) {
    parts.push(`contrast(${(1 + 0.16 * sh).toFixed(3)})`);
    parts.push(`saturate(${(1 + 0.07 * sh).toFixed(3)})`);
  }
  return parts.length ? parts.join(' ') : 'none';
}

// ── 텍스트 카드 ───────────────────────────────────────────
function drawCard(ctx, proj, clip, entry, W, H) {
  const theme = THEMES[proj.theme] || THEMES.editorial;
  const type = TYPE[proj.aspect] || TYPE['9:16'];
  const m = Math.round(W * SAFE_MARGIN);

  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);

  // 종이 결: 아주 옅은 세로 괘선
  ctx.strokeStyle = theme.ink;
  ctx.globalAlpha = 0.06;
  ctx.lineWidth = 1;
  for (let i = 1; i < 5; i++) {
    const x = Math.round((W / 5) * i);
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, H);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // 머리말
  if (clip.kicker) {
    setFont(ctx, { size: type.kicker, weight: 500, family: MONO, tracking: 0.16 });
    ctx.fillStyle = theme.accent;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillText(clip.kicker, m, Math.round(H * 0.115));
    const kw = ctx.measureText(clip.kicker).width;
    ctx.globalAlpha = 0.5;
    ctx.fillRect(m, Math.round(H * 0.115) + Math.round(type.kicker * 0.75), Math.min(kw, W * 0.3), 1);
    ctx.globalAlpha = 1;
  }

  // 코너 번호 — 사람이 붙인 편집 표시
  setFont(ctx, { size: Math.round(type.kicker * 0.78), weight: 400, family: MONO, tracking: 0.12 });
  ctx.fillStyle = theme.sub;
  ctx.globalAlpha = 0.75;
  ctx.textAlign = 'right';
  ctx.fillText(`${String((entry.index ?? 0) + 1).padStart(2, '0')} / ${String(proj.clips.length).padStart(2, '0')}`, W - m, Math.round(H * 0.115));
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';

  // 제목
  const cardBoost = proj.theme === 'dark' ? 1.1 : proj.theme === 'modern' ? 1.04 : 1;
  const style = {
    size: Math.round(type.title * (theme.titleScale || 1) * cardBoost),
    weight: theme.titleWeight || 500,
    family: theme.titleFont,
    tracking: theme.tracking || 0,
  };
  const fit = fitTitle(ctx, style, clip.title || '', W - m * 2, type.maxTitle);
  setFont(ctx, { ...style, size: fit.size });
  ctx.fillStyle = theme.ink;
  ctx.textAlign = 'left';
  const lineH = Math.round(fit.size * 1.24);
  const blockH = fit.lines.length * lineH;
  let y = Math.round(H * (clip.list && clip.list.length ? 0.36 : 0.44) - blockH / 2 + fit.size * 0.8);
  for (const line of fit.lines) {
    ctx.fillText(line, m, y);
    y += lineH;
  }

  // 목록
  if ((clip.list || []).length) {
    y += Math.round(type.list * 0.9);
    ctx.strokeStyle = theme.ink;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 1;
    (clip.list || []).slice(0, 4).forEach((item, i) => {
      ctx.beginPath();
      ctx.moveTo(m, y);
      ctx.lineTo(W - m, y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      setFont(ctx, { size: Math.round(type.list * 0.8), weight: 500, family: MONO, tracking: 0.06 });
      ctx.fillStyle = theme.sub;
      ctx.fillText(String(i + 1).padStart(2, '0'), m, y + Math.round(type.list * 1.6));
      setFont(ctx, { size: type.list, weight: 400, family: theme.bodyFont });
      ctx.fillStyle = theme.ink;
      ctx.fillText(item, m + Math.round(type.list * 2.2), y + Math.round(type.list * 1.6));
      y += Math.round(type.list * 2.2);
      ctx.globalAlpha = 0.22;
    });
    ctx.globalAlpha = 1;
  }

  // 자막
  if (clip.caption) {
    setFont(ctx, { size: Math.round(type.caption * 0.92), weight: 400, family: theme.bodyFont, tracking: 0.01 });
    ctx.fillStyle = theme.sub;
    ctx.textAlign = 'left';
    const bar = letterboxBars(proj);
    const capY = H - Math.max(Math.round(H * 0.085), bar + Math.round(H * 0.06));
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = theme.accent;
    ctx.fillRect(m, capY - Math.round(type.caption * 1.5), Math.round(W * 0.05), 1);
    ctx.globalAlpha = 1;
    ctx.fillStyle = theme.sub;
    const lines = wrap(ctx, clip.caption, W - m * 2);
    lines.slice(0, 2).forEach((line, i) => ctx.fillText(line, m, capY + i * Math.round(type.caption * 1.3)));
  }

  // 모서리 표기 (사람이 만든 편집물처럼 보이는 최소 장치)
  if (proj.watermark && proj.handle) {
    setFont(ctx, { size: Math.round(type.kicker * 0.8), weight: 400, family: MONO, tracking: 0.1 });
    ctx.fillStyle = theme.sub;
    ctx.globalAlpha = 0.65;
    ctx.textAlign = 'right';
    ctx.fillText(proj.handle, W - m, Math.round(H * 0.115));
    ctx.globalAlpha = 1;
  }
  resetFont(ctx);
}

// ── 사진 · 영상 ───────────────────────────────────────────
function drawMedia(ctx, proj, clip, entry, localTime, env, W, H) {
  const theme = THEMES[proj.theme] || THEMES.editorial;
  const p = clamp(localTime / Math.max(0.01, entry.dur), 0, 1);
  const mv = motionOf(clip, p);
  const rec = env.media ? env.media.get(clip.src) : null;

  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);

  if (!rec) {
    ctx.fillStyle = '#1A1815';
    ctx.fillRect(0, 0, W, H);
    setFont(ctx, { size: Math.round(W * 0.026), weight: 400, family: 'Pretendard, sans-serif' });
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.textAlign = 'center';
    ctx.fillText(clip.name || '미디어를 불러오지 못했습니다', W / 2, H / 2);
    ctx.textAlign = 'left';
    resetFont(ctx);
    return;
  }

  ctx.save();
  ctx.filter = gradeString(proj);
  drawCover(ctx, rec.el, W, H, mv.s, mv.dx * W, mv.dy * H);
  ctx.restore();

  const look = LOOKS[proj.look] || LOOKS.none;
  grain(ctx, W, H, look.grain, localTime);
  vignette(ctx, W, H, look.vignette);
}

function scrim(ctx, proj, W, H) {
  const theme = THEMES[proj.theme] || THEMES.editorial;
  const strength = proj.theme === 'minimal' ? 0.42 : 0.66;
  const g = ctx.createLinearGradient(0, H * 0.38, 0, H);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.55, `rgba(0,0,0,${(strength * 0.5).toFixed(3)})`);
  g.addColorStop(1, `rgba(0,0,0,${strength.toFixed(3)})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, H * 0.38, W, H * 0.62);
}

// ── 항공 컷 배지 (위치 · 면적 · 고도) ──────────────────
function drawBadge(ctx, proj, clip, W, H) {
  const place = (clip.loc || '').trim();
  const area = (clip.area || '').trim();
  const alt = (clip.alt || '').trim();
  if (!place && !area && !alt) return;

  const m = Math.round(W * SAFE_MARGIN);
  const size = Math.max(13, Math.round(W * 0.0175));
  const lines = [];
  if (place) lines.push(place);
  const nums = [];
  if (area) nums.push(`면적 ${area}㎡`);
  if (alt) nums.push(`고도 ${alt}m`);
  if (nums.length) lines.push(nums.join(' · '));

  const bar = letterboxBars(proj);
  const y = Math.max(bar, 0) + Math.round(H * 0.052);
  ctx.save();
  // 밝은 하늘·물 위에서도 읽히도록 모서리에 얇은 그늘
  const g = ctx.createLinearGradient(0, bar, W * 0.5, bar + H * 0.3);
  g.addColorStop(0, 'rgba(0,0,0,.42)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, bar, W * 0.5, H * 0.3);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  setFont(ctx, { size, weight: 500, family: MONO, tracking: 0.12 });
  ctx.shadowColor = 'rgba(0,0,0,.45)';
  ctx.shadowBlur = Math.round(W * 0.008);
  ctx.fillStyle = 'rgba(255,255,255,.78)';
  ctx.fillRect(m, y - Math.round(size * 1.85), Math.round(W * 0.042), 1);
  lines.forEach((line, i) => ctx.fillText(line, m, y + i * Math.round(size * 1.6)));
  ctx.restore();
  resetFont(ctx);
}

// ── 자막 오버레이 ─────────────────────────────────────────
function drawOverlayText(ctx, proj, entry, env, W, H) {
  const clip = entry.clip;
  const theme = THEMES[proj.theme] || THEMES.editorial;
  const type = TYPE[proj.aspect] || TYPE['9:16'];
  const m = Math.round(W * SAFE_MARGIN);
  const align = proj.theme === 'minimal' ? 'center' : 'left';
  const x = align === 'center' ? W / 2 : m;
  const maxW = W - m * 2;

  const local = entry.local;
  let alpha = 1;
  const tin = 0.42;
  if (entry.index > 0 && local < tin) alpha = easeOutCubic(local / tin);
  if (entry.index === entry.all.length - 1) {
    const remain = entry.dur - local;
    if (remain < 0.5) alpha = Math.min(alpha, Math.max(0, remain / 0.5));
  }
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0,0,0,.38)';
  ctx.shadowBlur = Math.round(W * 0.012);
  ctx.shadowOffsetY = Math.round(W * 0.002);

  let bottom = H - Math.max(Math.round(type.bottom), letterboxBars(proj) + Math.round(H * 0.035));

  // 자막 (캡션) — 사람이 쓰는 자막 프리셋
  if (clip.caption && proj.subtitle !== 'none') {
    const capStyle = { size: Math.round(type.caption * 0.95), weight: 400, family: theme.bodyFont, tracking: 0.005 };
    setFont(ctx, capStyle);
    const lines = wrap(ctx, clip.caption, maxW);
    const lineH = Math.round(capStyle.size * 1.42);
    const blockH = lines.length * lineH;
    const capY = bottom;

    if (proj.subtitle === 'bar') {
      const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const padX = Math.round(type.caption * 0.62);
      const padY = Math.round(type.caption * 0.34);
      const bx = align === 'center' ? W / 2 - widest / 2 - padX : m - padX;
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(9,8,6,.62)';
      ctx.fillRect(bx, capY - blockH + lineH * 0.78 - padY, widest + padX * 2, blockH + padY * 2 - lineH * 0.22);
      ctx.restore();
    }
    if (proj.subtitle === 'rule') {
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = theme.accent;
      ctx.globalAlpha = alpha * 0.9;
      const rx = align === 'center' ? W / 2 - 26 : m;
      ctx.fillRect(rx, capY - blockH + lineH * 0.62 - Math.round(type.caption * 0.9), 52, 2);
      ctx.restore();
    }
    ctx.fillStyle = '#FFFFFF';
    lines.slice(0, 3).forEach((line, i) => ctx.fillText(line, x, capY + i * lineH));
    bottom = capY - blockH - Math.round(type.caption * 0.7);
  } else {
    bottom -= Math.round(type.caption * 0.4);
  }

  // 제목
  if (clip.title) {
    const style = {
      size: Math.round(type.title * (theme.titleScale || 1)),
      weight: theme.titleWeight || 500,
      family: theme.titleFont,
      tracking: theme.tracking || 0,
    };
    const fit = fitTitle(ctx, style, clip.title, maxW, type.maxTitle);
    setFont(ctx, { ...style, size: fit.size });
    ctx.fillStyle = '#FFFFFF';
    const lineH = Math.round(fit.size * 1.26);
    let y = bottom - (fit.lines.length - 1) * lineH;
    for (const line of fit.lines) {
      ctx.fillText(line, x, y);
      y += lineH;
    }
    bottom = bottom - (fit.lines.length - 1) * lineH - Math.round(fit.size * 1.5);
  }

  // 머리말 + 괘선
  if (clip.kicker) {
    setFont(ctx, { size: type.kicker, weight: 500, family: MONO, tracking: 0.18 });
    ctx.fillStyle = proj.theme === 'editorial' || proj.theme === 'minimal' ? '#F4EFE4' : theme.accent;
    ctx.globalAlpha = alpha * 0.92;
    const ky = bottom + Math.round(type.kicker * 0.2);
    if (align === 'left') {
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(255,255,255,.65)';
      ctx.fillRect(m, ky - Math.round(type.kicker * 1.15), 34, 1);
      ctx.restore();
      ctx.fillStyle = proj.theme === 'editorial' || proj.theme === 'minimal' ? '#F4EFE4' : theme.accent;
    }
    ctx.fillText(clip.kicker, x, ky);
    ctx.globalAlpha = alpha;
  }

  resetFont(ctx);
  ctx.restore();
}

// ── 프레임 ────────────────────────────────────────────────
export function drawFrame(ctx, proj, t, env) {
  const size = frameSize(proj);
  const W = env.W || size.w;
  const H = env.H || size.h;
  const scale = W / size.w;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.filter = 'none';
  ctx.fillStyle = '#0A0908';
  ctx.fillRect(0, 0, W, H);

  const pos = locate(proj, t);
  if (!pos) {
    ctx.restore();
    return;
  }

  // 스케일이 1이 아니면(썸네일) 좌표계를 줄여서 그린다
  if (scale !== 1) ctx.scale(scale, scale);
  const CW = size.w;
  const CH = size.h;

  const clip = pos.clip;
  const tr = clip.transition || 'cut';
  const td = Math.min(clip.transDur ?? 0.5, pos.dur * 0.6);
  const inTrans = pos.index > 0 && tr !== 'cut' && pos.local < td;
  const p = inTrans ? easeOutCubic(pos.local / td) : 1;
  const entry = { ...pos, index: pos.index, all: pos.all };

  const drawOne = (e, local, opts = {}) => {
    ctx.save();
    ctx.globalAlpha = opts.alpha ?? 1;
    if (opts.dx) ctx.translate(opts.dx, 0);
    if (e.clip.type === 'card') drawCard(ctx, proj, e.clip, e, CW, CH);
    else {
      drawMedia(ctx, proj, e.clip, e, local, { ...env, W: CW, H: CH }, CW, CH);
      scrim(ctx, proj, CW, CH);
    }
    ctx.restore();
  };

  if (inTrans) {
    const prev = pos.all[pos.index - 1];
    if (tr === 'fade') {
      drawOne(prev, prev.dur, { alpha: 1 });
      drawOne(entry, pos.local, { alpha: p });
    } else if (tr === 'slide') {
      drawOne(prev, prev.dur, { alpha: 1, dx: -CW * 0.09 * p });
      drawOne(entry, pos.local, { alpha: 1, dx: CW * (1 - p) });
    } else {
      drawOne(prev, prev.dur, { alpha: 1 });
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, Math.round(CW * p), CH);
      ctx.clip();
      drawOne(entry, pos.local, { alpha: 1 });
      ctx.restore();
    }
  } else {
    drawOne(entry, pos.local, { alpha: 1 });
  }

  if (clip.type !== 'card') drawOverlayText(ctx, proj, entry, env, CW, CH);

  // 시네마틱 레터박스 — 자막·배지 위에 덮어 화면비를 만든다
  const bar = letterboxBars(proj);
  if (bar) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, CW, bar);
    ctx.fillRect(0, CH - bar, CW, bar);
  }
  if (clip.type !== 'card') drawBadge(ctx, proj, clip, CW, CH);

  // 워터마크 (카드가 아닌 컷에도 동일하게)
  if (clip.type !== 'card' && proj.watermark && proj.handle) {
    ctx.save();
    ctx.globalAlpha = 0.62;
    setFont(ctx, { size: Math.round(CW * 0.0165), weight: 400, family: MONO, tracking: 0.12 });
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'right';
    ctx.fillText(proj.handle, CW - Math.round(CW * SAFE_MARGIN), CH - Math.max(Math.round(CH * 0.055), letterboxBars(proj) + Math.round(CH * 0.018)));
    resetFont(ctx);
    ctx.restore();
  }

  ctx.restore();
}

// 썸네일용 (UI 미리보기)
export function drawThumbnail(canvas, proj, t) {
  const ctx = canvas.getContext('2d');
  const size = frameSize(proj);
  const W = canvas.width;
  const H = Math.round((W / size.w) * size.h);
  canvas.height = H;
  drawFrame(ctx, proj, t, { media: proj.__media, W, H });
}
