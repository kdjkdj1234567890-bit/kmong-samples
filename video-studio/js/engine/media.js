// 이미지·영상·오디오 파일을 한 곳에서 관리한다. 업로드 파일은 blob URL로만 다룬다(서버 전송 없음).

export class MediaRegistry {
  constructor() {
    this.items = new Map(); // key -> { kind, el, w, h, duration, name, url }
    this.createdUrls = new Set();
  }

  get(key) {
    return key ? this.items.get(key) : null;
  }

  has(key) {
    return this.items.has(key);
  }

  async addImage(src, name = '') {
    if (this.items.has(src)) return this.items.get(src);
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    await new Promise((res, rej) => {
      if (img.complete && img.naturalWidth) return res();
      img.onload = () => res();
      img.onerror = () => rej(new Error(`이미지를 열 수 없습니다: ${name || src}`));
    });
    const rec = { kind: 'image', el: img, w: img.naturalWidth, h: img.naturalHeight, name: name || src.split('/').pop(), url: src };
    this.items.set(src, rec);
    return rec;
  }

  async addImageFile(file) {
    const url = URL.createObjectURL(file);
    this.createdUrls.add(url);
    return this.addImage(url, file.name);
  }

  async addVideoUrl(url, name = '') {
    if (this.items.has(url)) return this.items.get(url);
    const el = document.createElement('video');
    el.src = url;
    el.preload = 'auto';
    el.playsInline = true;
    el.crossOrigin = 'anonymous';
    el.muted = false;
    el.volume = 1;
    await new Promise((res, rej) => {
      const ok = () => res();
      el.addEventListener('loadedmetadata', ok, { once: true });
      el.addEventListener('error', () => rej(new Error(`영상을 열 수 없습니다: ${name}`)), { once: true });
      setTimeout(() => res(), 8000);
    });
    if (!el.videoWidth) {
      await new Promise((res) => {
        el.addEventListener('loadeddata', res, { once: true });
        setTimeout(res, 3000);
      });
    }
    const rec = {
      kind: 'video',
      el,
      w: el.videoWidth || 1080,
      h: el.videoHeight || 1920,
      duration: isFinite(el.duration) ? el.duration : 0,
      name: name || '영상',
      url,
      seekable: true,
    };
    // 구간 이동이 되는 파일인지 한 번 확인한다 (브라우저 녹화물은 인덱스가 없어 안 될 수 있다)
    try {
      const target = Math.max(0.5, (rec.duration || 2) * 0.65);
      const moved = await new Promise((res) => {
        el.addEventListener('seeked', () => res(true), { once: true });
        setTimeout(() => res(false), 1500);
        try { el.currentTime = target; } catch { res(false); }
      });
      rec.seekable = moved && Math.abs(el.currentTime - target) < 0.4;
      try { el.currentTime = 0; } catch { /* noop */ }
    } catch { rec.seekable = false; }
    this.items.set(url, rec);
    return rec;
  }

  async addVideoFile(file) {
    const url = URL.createObjectURL(file);
    this.createdUrls.add(url);
    return this.addVideoUrl(url, file.name);
  }

  remove(key) {
    const rec = this.items.get(key);
    if (!rec) return;
    if (rec.kind === 'video') {
      try { rec.el.pause(); } catch { /* noop */ }
      rec.el.removeAttribute('src');
      rec.el.load();
    }
    this.items.delete(key);
    if (this.createdUrls.has(key)) {
      URL.revokeObjectURL(key);
      this.createdUrls.delete(key);
    }
  }

  // 썸네일용 별도 엘리먼트(메인 재생을 방해하지 않는다)
  async frameAt(key, time) {
    const rec = this.items.get(key);
    if (!rec) return null;
    if (rec.kind === 'image') return rec.el;
    const v = document.createElement('video');
    v.src = rec.url;
    v.muted = true;
    v.playsInline = true;
    await new Promise((res) => {
      v.addEventListener('loadeddata', res, { once: true });
      v.addEventListener('error', res, { once: true });
      setTimeout(res, 4000);
    });
    await new Promise((res) => {
      const done = () => res();
      v.addEventListener('seeked', done, { once: true });
      setTimeout(res, 2500);
      try { v.currentTime = Math.min(Math.max(0.05, time), Math.max(0.06, (v.duration || 1) - 0.05)); } catch { res(); }
    });
    return v;
  }

  clearUploads() {
    for (const key of [...this.createdUrls]) this.remove(key);
  }
}
