// 재생 엔진 — 미리보기와 내보내기가 같은 시계·같은 렌더러를 쓴다.

import { locate, totalDuration, clamp } from './model.js?v=1796392299';
import { drawFrame } from './render.js?v=1796392299';
import { frameSize } from './model.js?v=1796392299';

export class Player {
  constructor({ getProject, media, mixer, canvas, size, onTick, onEnd }) {
    this.getProject = getProject;
    this.media = media;
    this.mixer = mixer;
    this.canvas = canvas;
    this.size = size || null;
    this.onTick = onTick;
    this.onEnd = onEnd;
    this.time = 0;
    this.playing = false;
    this.t0 = 0;
    this.startAt = 0;
    this.raf = 0;
  }

  get ctx() {
    return this.canvas.getContext('2d', { alpha: false });
  }

  render() {
    const proj = this.getProject();
    if (!proj) return;
    const size = this.size || frameSize(proj);
    if (this.canvas.width !== size.w) this.canvas.width = size.w;
    if (this.canvas.height !== size.h) this.canvas.height = size.h;
    drawFrame(this.ctx, proj, this.time, { media: this.media, W: size.w, H: size.h });
  }

  syncVideos(t, playing) {
    const proj = this.getProject();
    if (!proj) return;
    const pos = locate(proj, t);
    const activeSrc = pos && pos.clip.type === 'video' ? pos.clip.src : null;

    for (const rec of this.media.items.values()) {
      if (rec.kind !== 'video') continue;
      if (rec.url !== activeSrc && !rec.el.paused) rec.el.pause();
    }
    if (!activeSrc) return;
    const rec = this.media.get(activeSrc);
    if (!rec) return;
    const clip = pos.clip;
    const speed = clip.speed || 1;
    const el = rec.el;
    el.playbackRate = speed;
    const desired = clamp((clip.trimStart || 0) + pos.local * speed, 0, Math.max(0.1, (rec.duration || 999) - 0.05));

    if (playing) {
      if (el.paused) {
        try { el.currentTime = desired; } catch { /* noop */ }
        const pr = el.play();
        if (pr && pr.catch) pr.catch(() => { /* 자동재생 차단 */ });
      } else if (Math.abs(el.currentTime - desired) > 0.28) {
        try { el.currentTime = desired; } catch { /* noop */ }
      }
    } else {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - desired) > 0.04) {
        try { el.currentTime = desired; } catch { /* noop */ }
      }
    }
  }

  tick = () => {
    if (!this.playing) return;
    const total = totalDuration(this.getProject());
    const t = this.startAt + (performance.now() - this.t0) / 1000;
    this.time = Math.min(t, total);
    this.syncVideos(this.time, true);
    this.render();
    this.onTick && this.onTick(this.time);
    if (this.time >= total - 0.002) {
      this.playing = false;
      cancelAnimationFrame(this.raf);
      this.syncVideos(this.time, false);
      this.mixer && this.mixer.stop();
      this.onEnd && this.onEnd();
      return;
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  async play(from) {
    const proj = this.getProject();
    if (!proj) return;
    const total = totalDuration(proj);
    if (this.playing) return;
    if (this.mixer) await this.mixer.resume();
    this.startAt = clamp(from ?? this.time, 0, Math.max(0, total - 0.05));
    this.time = this.startAt;
    this.t0 = performance.now();
    this.playing = true;
    if (this.mixer) this.mixer.schedule(proj, this.startAt, this.media);
    this.syncVideos(this.startAt, true);
    this.raf = requestAnimationFrame(this.tick);
  }

  pause() {
    if (!this.playing) {
      this.syncVideos(this.time, false);
      this.render();
      return;
    }
    this.playing = false;
    cancelAnimationFrame(this.raf);
    if (this.mixer) this.mixer.stop();
    this.syncVideos(this.time, false);
    this.render();
    this.onTick && this.onTick(this.time);
  }

  seek(t) {
    const proj = this.getProject();
    const total = proj ? totalDuration(proj) : 0;
    this.time = clamp(t, 0, total);
    if (this.playing) {
      this.startAt = this.time;
      this.t0 = performance.now();
      if (this.mixer) { this.mixer.stop(); this.mixer.schedule(proj, this.time, this.media); }
    }
    this.syncVideos(this.time, this.playing);
    this.render();
    this.onTick && this.onTick(this.time);
    if (!this.playing) {
      // 영상 프레임이 늦게 도착하는 경우 한 번 더 그린다
      setTimeout(() => { if (!this.playing) this.render(); }, 90);
    }
  }

  stopAll() {
    this.pause();
    this.time = 0;
  }
}
