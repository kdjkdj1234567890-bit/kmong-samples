// 실제 영상 파일로 녹화한다 — 캔버스 프레임 + Web Audio 출력.
// 서버·ffmpeg 없이 브라우저 안에서만 처리한다(실시간 1:1 녹화).

import { frameSize, totalDuration } from './model.js?v=1796393245';
import { Player } from './player.js?v=1796393245';
import { FORMATS } from '../data/style.js?v=1796393245';

export function supportedFormats() {
  if (typeof MediaRecorder === 'undefined') return [];
  return Object.keys(FORMATS).filter((m) => {
    try { return MediaRecorder.isTypeSupported(m); } catch { return false; }
  });
}

export function pickFormat(preferred) {
  const list = supportedFormats();
  if (!list.length) return null;
  if (preferred && list.includes(preferred)) return preferred;
  const mp4 = list.find((m) => m.startsWith('video/mp4'));
  return mp4 || list[0];
}

export async function recordProject({
  proj, media, mixer, format, scale = 1, fps = 30, onProgress, signal, onStart,
}) {
  const size = frameSize(proj);
  const W = Math.round((size.w * scale) / 2) * 2;
  const H = Math.round((size.h * scale) / 2) * 2;
  if (typeof MediaRecorder === 'undefined') throw new Error('이 브라우저는 MediaRecorder를 지원하지 않습니다.');

  const mime = pickFormat(format);
  if (!mime) throw new Error('이 브라우저에서 쓸 수 있는 영상 포맷이 없습니다. Chrome 최신 버전을 권합니다.');

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const player = new Player({
    getProject: () => proj,
    media,
    mixer,
    canvas,
    size: { w: W, h: H },
    onEnd: () => {},
  });

  const total = totalDuration(proj);
  player.render();

  await mixer.resume();
  const stream = canvas.captureStream(fps);
  const audioTracks = mixer.streamDest.stream.getAudioTracks();
  audioTracks.forEach((t) => stream.addTrack(t));

  const bits = Math.min(14_000_000, Math.max(2_500_000, Math.round(W * H * fps * 0.11)));
  const rec = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: bits,
    audioBitsPerSecond: 128_000,
  });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise((res) => { rec.onstop = () => res(); });

  onStart && onStart({ W, H, total, mime });
  rec.start(250);
  await player.play(0);

  await new Promise((resolve) => {
    const check = () => {
      if (signal && signal.cancelled) { resolve(); return; }
      onProgress && onProgress(player.time, total);
      if (!player.playing) { resolve(); return; }
      setTimeout(check, 120);
    };
    check();
  });

  player.pause();
  await new Promise((r) => setTimeout(r, 220));
  if (rec.state !== 'inactive') rec.stop();
  await stopped;
  audioTracks.forEach((t) => { try { stream.removeTrack(t); } catch { /* noop */ } });
  // 녹화 후 원본 엘리먼트 정리
  for (const r of media.items.values()) if (r.kind === 'video') { try { r.el.pause(); } catch { /* noop */ } }

  const blob = new Blob(chunks, { type: mime.split(';')[0] });
  return {
    blob,
    mime,
    total: Math.min(total, player.time || total),
    width: W,
    height: H,
    ext: (FORMATS[mime] && FORMATS[mime].ext) || 'webm',
    bytes: blob.size,
    cancelled: !!(signal && signal.cancelled),
  };
}
