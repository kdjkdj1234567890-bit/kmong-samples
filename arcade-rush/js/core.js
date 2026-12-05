// ARCADE RUSH — pure game rules. No DOM, no canvas: importable from Node for unit tests.

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;

export const ROUND_SECONDS = 60;
export const BOSS_AT = 45;

export const ENEMIES = {
  grunt:   { hp: 6,  speed: 62,  radius: 15, score: 100, color: "#FF4D8D", shape: "triangle" },
  dasher:  { hp: 4,  speed: 150, radius: 12, score: 150, color: "#FFB347", shape: "chevron"  },
  tank:    { hp: 22, speed: 38,  radius: 26, score: 300, color: "#B06BFF", shape: "hex"      },
  spitter: { hp: 9,  speed: 46,  radius: 17, score: 220, color: "#7CFFB2", shape: "diamond"  },
  boss:    { hp: 280, speed: 30, radius: 62, score: 2500, color: "#FF3B5C", shape: "boss"    },
};

// Which enemies can appear at elapsed second t, and how likely.
export function spawnTable(t) {
  const table = [{ type: "grunt", w: 70 }];
  if (t >= 10) table.push({ type: "dasher", w: 34 });
  if (t >= 20) table.push({ type: "tank", w: 16 });
  if (t >= 33) table.push({ type: "spitter", w: 22 });
  if (t >= 33) table[0].w = 55;
  return table;
}

export function spawnInterval(t) {
  // 1.15s at the start, 0.42s by the last stretch.
  return Math.max(0.42, 1.15 - t * 0.0125);
}

export function pickWeighted(table, rnd = Math.random) {
  const total = table.reduce((s, e) => s + e.w, 0);
  let r = rnd() * total;
  for (const e of table) {
    r -= e.w;
    if (r <= 0) return e.type;
  }
  return table[table.length - 1].type;
}

export function comboMultiplier(chain) {
  if (chain <= 0) return 1;
  return Math.min(5, 1 + Math.floor(chain / 4) * 0.5);
}

export function scoreFor(base, mult) {
  return Math.round(base * mult);
}

export function xpToNext(level) {
  return 4 + level * 2;
}

export const MAX_UPGRADES = 10;

export const UPGRADES = [
  {
    id: "dmg", max: 5, icon: "✦",
    name: { ko: "예리한 칼날", en: "Honed Edge" },
    desc: { ko: "공격력 +1", en: "+1 damage" },
    apply: (s) => { s.damage += 1; },
  },
  {
    id: "rate", max: 5, icon: "≫",
    name: { ko: "연사 장치", en: "Overclock" },
    desc: { ko: "공격 속도 +14%", en: "+14% fire rate" },
    apply: (s) => { s.fireInterval = Math.max(0.1, s.fireInterval * 0.86); },
  },
  {
    id: "multi", max: 4, icon: "⋔",
    name: { ko: "분열 사격", en: "Split Shot" },
    desc: { ko: "발사체 +1", en: "+1 projectile" },
    apply: (s) => { s.projectiles += 1; },
  },
  {
    id: "pierce", max: 3, icon: "→",
    name: { ko: "관통", en: "Piercing" },
    desc: { ko: "적 1체 더 관통", en: "Pierce +1" },
    apply: (s) => { s.pierce += 1; },
  },
  {
    id: "speed", max: 4, icon: "⇢",
    name: { ko: "추진기", en: "Thruster" },
    desc: { ko: "이동 속도 +12%", en: "+12% move speed" },
    apply: (s) => { s.speed *= 1.12; },
  },
  {
    id: "maxhp", max: 4, icon: "♥",
    name: { ko: "장갑판", en: "Plating" },
    desc: { ko: "최대 체력 +1, 회복 +1", en: "+1 max HP, heal 1" },
    apply: (s) => { s.maxHp += 1; s.hp = Math.min(s.maxHp, s.hp + 1); },
  },
  {
    id: "magnet", max: 3, icon: "◎",
    name: { ko: "자력장", en: "Magnet Field" },
    desc: { ko: "획득 범위 +45%", en: "+45% pickup range" },
    apply: (s) => { s.magnet *= 1.45; },
  },
  {
    id: "crit", max: 4, icon: "✹",
    name: { ko: "급소", en: "Weak Point" },
    desc: { ko: "치명타 +12% (2.5배)", en: "+12% crit (2.5x)" },
    apply: (s) => { s.crit = Math.min(0.9, s.crit + 0.12); },
  },
  {
    id: "dash", max: 3, icon: "⚡",
    name: { ko: "과충전 대시", en: "Overcharged Dash" },
    desc: { ko: "대시 쿨 −18%, 대시 피해 +2", en: "−18% dash cooldown, +2 dash damage" },
    apply: (s) => { s.dashCd = Math.max(0.5, s.dashCd * 0.82); s.dashDamage += 2; },
  },
  {
    id: "orb", max: 3, icon: "◇",
    name: { ko: "에너지 흡수", en: "Energy Siphon" },
    desc: { ko: "경험치 획득 +50%", en: "+50% XP gained" },
    apply: (s) => { s.orbValue *= 1.5; },
  },
];

export function baseStats() {
  return {
    damage: 2, fireInterval: 0.42, projectiles: 1, pierce: 0,
    speed: 300, maxHp: 3, hp: 3, magnet: 78, crit: 0.05, critMul: 2.5,
    dashCd: 1.4, dashDamage: 3, orbValue: 1,
    taken: {}, // upgrade id -> count
  };
}

export function applyUpgrade(stats, id) {
  const up = UPGRADES.find((u) => u.id === id);
  if (!up) return stats;
  const n = stats.taken[id] || 0;
  if (n >= up.max) return stats;
  up.apply(stats);
  stats.taken[id] = n + 1;
  return stats;
}

// Three distinct offers, never a maxed one. Deterministic when rnd is supplied.
export function rollOffers(stats, rnd = Math.random) {
  const pool = UPGRADES.filter((u) => (stats.taken[u.id] || 0) < u.max);
  const offers = [];
  while (offers.length < 3 && pool.length) {
    const i = Math.floor(rnd() * pool.length);
    offers.push(pool.splice(i, 1)[0]);
  }
  return offers;
}

export const SKINS = [
  { id: "arc",   ko: "아크",     en: "Arc",     unlockKills: 0,    body: "#39E6FF", trail: "#1E8CFF", core: "#FFFFFF" },
  { id: "ember", ko: "엠버",     en: "Ember",   unlockKills: 120,  body: "#FF8A3D", trail: "#FF3D6E", core: "#FFF1D6" },
  { id: "venom", ko: "베놈",     en: "Venom",   unlockKills: 400,  body: "#8DFF6B", trail: "#12B87A", core: "#F2FFE9" },
  { id: "violet",ko: "바이올렛", en: "Violet",  unlockKills: 900,  body: "#C084FF", trail: "#6C2BFF", core: "#F6ECFF" },
  { id: "gold",  ko: "골드",     en: "Gold",    unlockKills: 1800, body: "#FFD44D", trail: "#FF9B00", core: "#FFFBE6" },
  { id: "void",  ko: "보이드",   en: "Void",    unlockKills: 3200, body: "#B9C6FF", trail: "#2A1E6B", core: "#FFFFFF" },
];

export function unlockedSkins(totalKills) {
  return SKINS.filter((s) => totalKills >= s.unlockKills);
}

export function nextSkin(totalKills) {
  return SKINS.find((s) => totalKills < s.unlockKills) || null;
}

export function formatScore(n) {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function createRun(rnd = Math.random) {
  return {
    t: 0, score: 0, kills: 0, chain: 0, bestChain: 0, comboAt: -9,
    level: 1, xp: 0, xpNeed: xpToNext(1), pendingLevels: 0,
    bossSpawned: false, over: false, victory: false,
    rnd,
  };
}

// One kill: chain, multiplier, score. Returns {gain, mult}.
export function registerKill(run, type) {
  const def = ENEMIES[type] || ENEMIES.grunt;
  if (run.t - run.comboAt <= 2.5) run.chain += 1;
  else run.chain = 1;
  run.comboAt = run.t;
  run.bestChain = Math.max(run.bestChain, run.chain);
  const mult = comboMultiplier(run.chain);
  const gain = scoreFor(def.score, mult);
  run.score += gain;
  run.kills += 1;
  return { gain, mult };
}

export function addXp(run, amount) {
  run.xp += amount;
  while (run.xp >= run.xpNeed) {
    run.xp -= run.xpNeed;
    run.level += 1;
    run.xpNeed = xpToNext(run.level);
    run.pendingLevels += 1;
  }
}

export function timeBonus(secondsLeft) {
  return Math.round(Math.max(0, secondsLeft) * 20);
}

// --- Brand mini-game shared rules (used by the B2B studio and its export) ---

export function normalizeWeights(prizes) {
  const total = prizes.reduce((s, p) => s + Math.max(0, Number(p.weight) || 0), 0);
  if (total <= 0) return prizes.map(() => 0);
  return prizes.map((p) => Math.max(0, Number(p.weight) || 0) / total);
}

export function rollPrize(prizes, rnd = Math.random) {
  const w = normalizeWeights(prizes);
  let r = rnd();
  for (let i = 0; i < prizes.length; i++) {
    r -= w[i];
    if (r <= 0) return i;
  }
  return prizes.length - 1;
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
