// 결정론적 난수 — 같은 시드·같은 설정이면 같은 결과가 나와야 A/B 비교가 성립한다.

export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function mulberry32(a) {
  let x = a >>> 0;
  return function () {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = x;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rngFor(seed, salt = '') {
  return mulberry32(hashSeed(String(seed) + ':' + salt));
}

// 정규분포(Box–Muller). 드러머 타격 오차는 균등분포보다 정규분포가 자연스럽다.
export function gauss(rnd) {
  let u = 0, v = 0;
  while (u === 0) u = rnd();
  while (v === 0) v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// ±1 사이로 눌러 주는 가우시안(3시그마 클램프)
export function gaussClamped(rnd) {
  const g = gauss(rnd) / 3;
  return Math.max(-1, Math.min(1, g));
}

export function pick(rnd, arr) {
  return arr[Math.floor(rnd() * arr.length) % arr.length];
}

export function chance(rnd, p) {
  return rnd() < p;
}
