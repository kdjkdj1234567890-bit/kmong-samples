// 시안 보드 — 업종 샘플을 고객에게 보여줄 때 쓰는 한 장짜리 스토리보드(PNG).
// 각 컷의 중간 프레임 + 시간 + 자막을 종이 위에 붙인 것처럼 만든다.

import { frameSize, timeline, totalDuration, formatTime } from './model.js?v=1796393245';
import { drawFrame } from './render.js?v=1796393245';
import { THEMES, ASPECTS } from '../data/style.js?v=1796393245';

function roundRect(ctx, x, y, w, h) {
  ctx.beginPath();
  ctx.rect(x, y, w, h);
}

export async function buildStoryboard(proj, media) {
  const size = frameSize(proj);
  const vertical = size.h > size.w;
  const cols = vertical ? 3 : 2;
  const cellW = vertical ? 420 : 720;
  const cellH = Math.round((cellW / size.w) * size.h);
  const gap = 30;
  const pad = 56;
  const headerH = 150;
  const capH = 92;
  const loc = timeline(proj);
  const rows = Math.max(1, Math.ceil(loc.length / cols));
  const W = pad * 2 + cols * cellW + (cols - 1) * gap;
  const H = headerH + rows * (cellH + capH) + (rows - 1) * gap + pad - 20;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // 종이 바탕
  ctx.fillStyle = '#F3EEE4';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(25,23,18,.10)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo((W / 6) * i, 0);
    ctx.lineTo((W / 6) * i, H);
    ctx.stroke();
  }

  // 머리말
  ctx.fillStyle = '#191712';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '500 20px "IBM Plex Mono", monospace';
  ctx.fillText('CUTROOM — STORYBOARD', pad, 62);
  ctx.font = '400 46px "Noto Serif KR", serif';
  ctx.fillText(proj.name, pad, 112);
  ctx.textAlign = 'right';
  ctx.font = '400 17px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#6B6656';
  ctx.fillText(`${ASPECTS[proj.aspect].label} · ${formatTime(totalDuration(proj))} · 컷 ${proj.clips.length}`, W - pad, 62);
  ctx.fillText(`테마 ${THEMES[proj.theme].name} · 자막 ${proj.subtitle === 'none' ? '없음' : proj.subtitle}`, W - pad, 92);
  ctx.strokeStyle = 'rgba(25,23,18,.28)';
  ctx.beginPath();
  ctx.moveTo(pad, 128);
  ctx.lineTo(W - pad, 128);
  ctx.stroke();

  // 프레임 + 캡션
  for (let i = 0; i < loc.length; i++) {
    const e = loc[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = pad + col * (cellW + gap);
    const y = headerH + row * (cellH + capH + gap);

    const tmp = document.createElement('canvas');
    tmp.width = cellW;
    tmp.height = cellH;
    const tctx = tmp.getContext('2d');
    drawFrame(tctx, proj, e.start + e.dur * 0.5, { media, W: cellW, H: cellH });

    ctx.drawImage(tmp, x, y, cellW, cellH);
    ctx.strokeStyle = 'rgba(25,23,18,.22)';
    ctx.lineWidth = 1;
    roundRect(ctx, x + 0.5, y + 0.5, cellW - 1, cellH - 1);
    ctx.stroke();

    // 번호 · 시간
    ctx.fillStyle = '#191712';
    ctx.textAlign = 'left';
    ctx.font = '500 15px "IBM Plex Mono", monospace';
    ctx.fillText(`${String(i + 1).padStart(2, '0')}   ${formatTime(e.start)} – ${formatTime(e.end)}   ${e.dur.toFixed(1)}초`, x, y + cellH + 30);

    // 자막
    const text = (e.clip.title || e.clip.caption || e.clip.kicker || '').replace(/\n/g, ' / ');
    ctx.fillStyle = '#2C2A22';
    ctx.font = '400 19px Pretendard, sans-serif';
    const maxW = cellW;
    let line = '';
    const lines = [];
    for (const word of text.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width > maxW && line) { lines.push(line); line = word; }
      else line = next;
    }
    if (line) lines.push(line);
    lines.slice(0, 2).forEach((l, k) => ctx.fillText(l, x, y + cellH + 58 + k * 26));
  }

  // 꼬리말
  ctx.fillStyle = '#6B6656';
  ctx.font = '400 15px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  const today = new Date();
  ctx.fillText(`시안 · ${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')} · CUTROOM`, pad, H - 24);

  return canvas;
}

export function storyboardBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}
