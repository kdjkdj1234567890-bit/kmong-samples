// Brand Mini-game Studio — rules shared by the studio UI, the game runtime and the tests.

export const GAME_TYPES = [
  {
    id: "roulette", name: "럭키 룰렛", en: "Lucky Roulette",
    line: "경품 확률을 그대로 지키는 룰렛", best: "카페·병원·뷰티·이벤트",
    icon: "◎",
  },
  {
    id: "catch", name: "타임어택 캐치", en: "Time Attack Catch",
    line: "20초 동안 브랜드 상품을 받아라", best: "쇼핑몰·마트·베이커리",
    icon: "▽",
  },
  {
    id: "runner", name: "브랜드 점프 러너", en: "Brand Jump Runner",
    line: "한 번의 점프로 쿠폰을 모은다", best: "앱·게임·젊은 브랜드",
    icon: "▲",
  },
];

export const PALETTES = [
  { name: "시그니처 블루", color: "#2563FF", color2: "#00D2FF", bg: "#070B1A" },
  { name: "코랄 핑크", color: "#FF4D7E", color2: "#FFB86B", bg: "#180A12" },
  { name: "포레스트", color: "#19A974", color2: "#B7F27A", bg: "#07130F" },
  { name: "골드 나이트", color: "#E3A72F", color2: "#FFE7A0", bg: "#12100A" },
  { name: "클린 화이트", color: "#1F6BFF", color2: "#38D6C4", bg: "#F5F7FC" },
];

export const DEFAULT_CONFIG = {
  game: "roulette",
  brand: "데일리 커피",
  slogan: "오늘도 한 잔, 운도 한 번",
  logo: "☕",
  logoImage: "",
  title: "오늘의 행운 뽑기",
  subtitle: "버튼을 눌러 룰렛을 돌려보세요",
  cta: "매장에서 코드 보여주기",
  ctaUrl: "",
  color: "#FF4D7E",
  color2: "#FFB86B",
  bg: "#180A12",
  duration: 20,
  oncePerDay: true,
  collectLeads: false,
  webhookUrl: "",
  watermark: true,
  footer: "이벤트 기간 내 1회 참여 가능 · 쿠폰은 매장에서 확인합니다",
  prizes: [
    { name: "아메리카노 1잔", code: "COFFEE-FREE", weight: 1 },
    { name: "10% 할인", code: "SAVE10", weight: 4 },
    { name: "아메리카노 1잔", code: "COFFEE-FREE", weight: 1 },
    { name: "20% 할인", code: "SAVE20", weight: 2 },
    { name: "디저트 1개", code: "DESSERT", weight: 1 },
    { name: "꽝, 다음 기회에", code: "", weight: 3 },
  ],
};

export function clampInt(v, min, max, fallback) {
  const n = Number.parseInt(v, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function safeColor(v, fallback = "#000000") {
  return typeof v === "string" && /^#[0-9a-f]{3,8}$/i.test(v.trim()) ? v.trim() : fallback;
}

export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function totalWeight(prizes) {
  return prizes.reduce((s, p) => s + Math.max(0, Number(p.weight) || 0), 0);
}

export function prizePercentages(prizes) {
  const total = totalWeight(prizes);
  if (total <= 0) return prizes.map(() => 0);
  return prizes.map((p) => (Math.max(0, Number(p.weight) || 0) / total) * 100);
}

export function rollPrize(prizes, rnd = Math.random) {
  const total = totalWeight(prizes);
  if (total <= 0) return prizes.length - 1;
  let r = rnd() * total;
  for (let i = 0; i < prizes.length; i++) {
    r -= Math.max(0, Number(prizes[i].weight) || 0);
    if (r <= 0) return i;
  }
  return prizes.length - 1;
}

// Score -> prize tier. Tiers are ordered best-first by threshold.
export function tierForScore(score, thresholds) {
  for (let i = 0; i < thresholds.length; i++) if (score >= thresholds[i]) return i;
  return thresholds.length;
}

export function defaultThresholds(count) {
  // count = prize count; last tier is the "no prize" slot
  if (count <= 1) return [1];
  const out = [];
  for (let i = 0; i < count - 1; i++) out.push(Math.max(1, Math.round(14 - i * 4)));
  return out;
}

export function validateConfig(cfg) {
  const raw = cfg || {};
  const errors = [];
  const c = sanitizeConfig(cfg);
  if (!c.brand.trim()) errors.push("브랜드명을 입력하세요");
  if (!GAME_TYPES.some((g) => g.id === (raw && raw.game))) errors.push("게임 종류가 올바르지 않습니다");
  if (!c.prizes.length) errors.push("경품을 1개 이상 넣으세요");
  if (c.prizes.length < 2 && c.game === "roulette") errors.push("룰렛은 경품이 2개 이상이어야 합니다");
  if (c.prizes.length > 8) errors.push("경품은 8개까지 넣을 수 있습니다");
  if (totalWeight(c.prizes) <= 0) errors.push("경품 확률의 합이 0입니다");
  if (c.ctaUrl && !/^(https?:\/\/|tel:|mailto:)/i.test(c.ctaUrl)) errors.push("CTA 링크는 http(s) 또는 tel:로 시작해야 합니다");
  if (c.webhookUrl && !/^https?:\/\//i.test(c.webhookUrl)) errors.push("웹훅 주소는 http(s)로 시작해야 합니다");
  return errors;
}

export function sanitizeConfig(raw) {
  const c = { ...DEFAULT_CONFIG, ...(raw || {}) };
  const prizes = Array.isArray(c.prizes) ? c.prizes.slice(0, 8) : DEFAULT_CONFIG.prizes;
  return {
    ...c,
    game: GAME_TYPES.some((g) => g.id === c.game) ? c.game : "roulette",
    brand: String(c.brand ?? "").slice(0, 40),
    slogan: String(c.slogan ?? "").slice(0, 70),
    logo: String(c.logo ?? "").slice(0, 4),
    logoImage: typeof c.logoImage === "string" && c.logoImage.startsWith("data:image/") ? c.logoImage : "",
    title: String(c.title ?? "").slice(0, 40),
    subtitle: String(c.subtitle ?? "").slice(0, 80),
    cta: String(c.cta ?? "").slice(0, 30),
    ctaUrl: String(c.ctaUrl ?? "").slice(0, 300),
    footer: String(c.footer ?? "").slice(0, 120),
    color: safeColor(c.color, DEFAULT_CONFIG.color),
    color2: safeColor(c.color2, DEFAULT_CONFIG.color2),
    bg: safeColor(c.bg, DEFAULT_CONFIG.bg),
    duration: clampInt(c.duration, 8, 60, 20),
    oncePerDay: !!c.oncePerDay,
    collectLeads: !!c.collectLeads,
    watermark: !!c.watermark,
    webhookUrl: String(c.webhookUrl ?? "").slice(0, 300),
    prizes: prizes.map((p) => ({
      name: String(p?.name ?? "").slice(0, 30) || "경품",
      code: String(p?.code ?? "").slice(0, 24),
      weight: clampInt(p?.weight, 0, 999, 1),
    })),
    thresholds: Array.isArray(c.thresholds) ? c.thresholds.map((n) => clampInt(n, 0, 999, 5)) : undefined,
  };
}

export function buildEmbedSnippet(hostedUrl, height = 760) {
  const url = String(hostedUrl || "");
  if (!/^https?:\/\//i.test(url)) return "";
  return `<iframe src="${escapeHtml(url)}" title="브랜드 미니게임" style="width:100%;max-width:480px;height:${height}px;border:0;border-radius:20px;overflow:hidden" loading="lazy" allow="autoplay; clipboard-write"></iframe>`;
}
