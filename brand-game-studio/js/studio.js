import {
  GAME_TYPES, PALETTES, DEFAULT_CONFIG, sanitizeConfig, validateConfig,
  prizePercentages, escapeHtml, buildEmbedSnippet,
} from "./core.js";
import { buildGameHtml } from "./games.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const KEY = "bgs.studio.config.v1";

const PRESETS = {
  clinic: {
    game: "roulette",
    brand: "밝은미소 치과",
    slogan: "웃음이 건강해지는 곳",
    logo: "🦷",
    title: "오늘의 행운 뽑기",
    subtitle: "룰렛을 돌리고 진료 할인 쿠폰을 받아가세요",
    cta: "전화로 예약하기",
    ctaUrl: "tel:062-000-0000",
    color: "#1F6BFF", color2: "#38D6C4", bg: "#070B1A",
    footer: "이벤트 기간 내 1인 1회 · 쿠폰은 내원 시 확인합니다",
    prizes: [
      { name: "스케일링 50% 할인", code: "SMILE50", weight: 1 },
      { name: "진료비 10% 할인", code: "SMILE10", weight: 3 },
      { name: "치과 용품 세트", code: "GIFTKIT", weight: 1 },
      { name: "다음 기회에", code: "", weight: 3 },
    ],
  },
  cafe: {
    game: "catch",
    brand: "데일리 커피",
    slogan: "오늘도 한 잔, 운도 한 번",
    logo: "☕",
    title: "20초 안에 다 담아라",
    subtitle: "떨어지는 원두를 바구니로 받아 쿠폰을 받아가세요",
    cta: "가까운 매장 찾기",
    ctaUrl: "https://example.com/stores",
    color: "#C86B3C", color2: "#FFD9A0", bg: "#1A0F0A",
    outer: "",
    footer: "1일 1회 참여 · 쿠폰은 매장에서 확인합니다",
    duration: 20,
    prizes: [
      { name: "아메리카노 1잔", code: "AMERICANO", weight: 1 },
      { name: "전 메뉴 20% 할인", code: "CAFE20", weight: 2 },
      { name: "쿠키 1개", code: "COOKIE", weight: 2 },
      { name: "다음 기회에", code: "", weight: 4 },
    ],
  },
  shop: {
    game: "runner",
    brand: "무브 스니커즈",
    slogan: "한 걸음 더, 가볍게",
    logo: "👟",
    title: "쿠폰 러시",
    subtitle: "장애물을 뛰어넘어 쿠폰을 모아보세요",
    cta: "신상품 보기",
    ctaUrl: "https://example.com/new",
    color: "#FF4D7E", color2: "#FFB86B", bg: "#180A12",
    footer: "이벤트 기간 내 1회 · 쿠폰은 온라인 결제에 사용할 수 있습니다",
    duration: 25,
    prizes: [
      { name: "3만원 할인", code: "MOVE30K", weight: 1 },
      { name: "1만원 할인", code: "MOVE10K", weight: 2 },
      { name: "무료 배송", code: "SHIPFREE", weight: 3 },
      { name: "다음 기회에", code: "", weight: 4 },
    ],
  },
};

let cfg = load();
let iframe = null;
let rebuildTimer = 0;

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return sanitizeConfig({ ...DEFAULT_CONFIG, ...JSON.parse(raw) });
  } catch {}
  return sanitizeConfig(DEFAULT_CONFIG);
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(cfg));
    flashSaved();
  } catch {}
}

// ---------------- render ----------------

function renderGames() {
  const box = $("#gameTypes");
  box.innerHTML = "";
  for (const g of GAME_TYPES) {
    const b = document.createElement("button");
    b.className = "game-card" + (cfg.game === g.id ? " sel" : "");
    b.type = "button";
    b.innerHTML = `<span class="gi">${g.icon}</span><b>${g.name}</b><small>${g.line}</small><em>${g.best}</em>`;
    b.addEventListener("click", () => {
      cfg.game = g.id;
      renderGames();
      update();
    });
    box.appendChild(b);
  }
}

function labelPct() {
  const pct = prizePercentages(cfg.prizes);
  return pct.map((p) => (p % 1 === 0 ? p.toFixed(0) : p.toFixed(1)));
}

function renderPrizes() {
  const box = $("#prizes");
  box.innerHTML = "";
  const pct = labelPct();
  cfg.prizes.forEach((p, i) => {
    const row = document.createElement("div");
    row.className = "prize-row";
    row.innerHTML = `
      <input class="p-name" value="${escapeHtml(p.name)}" placeholder="경품 이름" maxlength="30" aria-label="경품 이름 ${i + 1}">
      <input class="p-code" value="${escapeHtml(p.code)}" placeholder="쿠폰 코드 (없으면 꽝)" maxlength="24" aria-label="쿠폰 코드 ${i + 1}">
      <input class="p-weight" type="number" min="0" max="99" value="${p.weight}" aria-label="가중치 ${i + 1}">
      <span class="p-pct">${pct[i]}%</span>
      <button class="p-del" title="삭제" aria-label="경품 삭제 ${i + 1}">×</button>`;
    row.querySelector(".p-name").addEventListener("input", (e) => { cfg.prizes[i].name = e.target.value; update(true); });
    row.querySelector(".p-code").addEventListener("input", (e) => { cfg.prizes[i].code = e.target.value; update(true); });
    row.querySelector(".p-weight").addEventListener("input", (e) => {
      cfg.prizes[i].weight = Math.max(0, Math.min(99, parseInt(e.target.value, 10) || 0));
      const ps = labelPct();
      $$("#prizes .p-pct").forEach((el, k) => (el.textContent = `${ps[k]}%`));
      update(true);
    });
    row.querySelector(".p-del").addEventListener("click", () => {
      if (cfg.prizes.length <= 2) return;
      cfg.prizes.splice(i, 1);
      renderPrizes();
      update();
    });
    box.appendChild(row);
  });
  $("#addPrize").disabled = cfg.prizes.length >= 8;
  $("#prizeSum").textContent = `${cfg.prizes.length}개`;
}

function syncForm() {
  $("#brand").value = cfg.brand;
  $("#slogan").value = cfg.slogan;
  $("#logoEmoji").value = cfg.logo;
  $("#title").value = cfg.title;
  $("#subtitle").value = cfg.subtitle;
  $("#cta").value = cfg.cta;
  $("#ctaUrl").value = cfg.ctaUrl;
  $("#color").value = cfg.color;
  $("#color2").value = cfg.color2;
  $("#bg").value = cfg.bg;
  $("#duration").value = cfg.duration;
  $("#durationOut").textContent = `${cfg.duration}초`;
  $("#oncePerDay").checked = cfg.oncePerDay;
  $("#collectLeads").checked = cfg.collectLeads;
  $("#watermark").checked = cfg.watermark;
  $("#footer").value = cfg.footer;
  $("#webhook").value = cfg.webhookUrl;
  $("#logoPreview").textContent = cfg.logo || "★";
  if (cfg.logoImage) {
    $("#logoPreview").innerHTML = `<img src="${cfg.logoImage}" alt="">`;
  }
  const pal = PALETTES.find((p) => p.color.toLowerCase() === cfg.color.toLowerCase());
  $$(".palette").forEach((el) => el.classList.toggle("sel", pal && el.dataset.p === pal.name));
}

// ---------------- preview ----------------

function build() {
  const errors = validateConfig(cfg);
  const box = $("#errors");
  if (errors.length) {
    box.hidden = false;
    box.innerHTML = errors.map((e) => `<li>${escapeHtml(e)}</li>`).join("");
  } else {
    box.hidden = true;
  }
  $("#btnDownload").disabled = errors.length > 0;
  $("#btnCopy").disabled = errors.length > 0;
  if (errors.length) return;
  const html = buildGameHtml(sanitizeConfig(cfg));
  $("#frame").srcdoc = html;
  $("#bytes").textContent = `${(new Blob([html]).size / 1024).toFixed(1)} KB`;
}

function scheduleBuild() {
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(build, 280);
}

function update(soft) {
  if (!soft) save();
  else save();
  if (soft) scheduleBuild();
  else build();
}

// ---------------- export ----------------

function fileName() {
  const base = (cfg.brand || "brand").replace(/[^\w가-힣]+/g, "-").replace(/^-|-$/g, "");
  return `${base}-${cfg.game}-game.html`;
}

async function copyCode() {
  const html = buildGameHtml(sanitizeConfig(cfg));
  try {
    await navigator.clipboard.writeText(html);
    toast("HTML 코드를 복사했습니다");
  } catch {
    const ta = document.createElement("textarea");
    ta.value = html;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    toast("HTML 코드를 복사했습니다");
  }
}

function download() {
  const html = buildGameHtml(sanitizeConfig(cfg));
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  toast("HTML 파일을 내려받았습니다");
}

function openPreview() {
  const html = buildGameHtml(sanitizeConfig(cfg));
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  window.open(URL.createObjectURL(blob), "_blank", "noopener");
}

let toastT = 0;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("on");
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove("on"), 1800);
}

let savedT = 0;
function flashSaved() {
  const el = $("#saveState");
  if (!el) return;
  el.textContent = "저장됨";
  el.classList.add("on");
  clearTimeout(savedT);
  savedT = setTimeout(() => {
    el.textContent = "자동 저장";
    el.classList.remove("on");
  }, 1200);
}

// ---------------- wiring ----------------

function bind() {
  const on = (id, ev, fn) => $(id).addEventListener(ev, fn);

  $("#presetClinic").addEventListener("click", () => loadPreset("clinic"));
  $("#presetCafe").addEventListener("click", () => loadPreset("cafe"));
  $("#presetShop").addEventListener("click", () => loadPreset("shop"));

  on("#brand", "input", (e) => { cfg.brand = e.target.value; update(true); });
  on("#slogan", "input", (e) => { cfg.slogan = e.target.value; update(true); });
  on("#logoEmoji", "input", (e) => {
    cfg.logo = e.target.value.slice(0, 4);
    cfg.logoImage = "";
    $("#logoPreview").textContent = cfg.logo || "★";
    update(true);
  });
  on("#logoFile", "change", (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 400 * 1024) { toast("이미지는 400KB 이하만 올릴 수 있습니다"); return; }
    const r = new FileReader();
    r.onload = () => {
      cfg.logoImage = String(r.result);
      $("#logoPreview").innerHTML = `<img src="${cfg.logoImage}" alt="">`;
      update(true);
    };
    r.readAsDataURL(f);
  });
  $("#logoClear").addEventListener("click", () => {
    cfg.logoImage = "";
    $("#logoPreview").textContent = cfg.logo || "★";
    update(true);
  });
  on("#title", "input", (e) => { cfg.title = e.target.value; update(true); });
  on("#subtitle", "input", (e) => { cfg.subtitle = e.target.value; update(true); });
  on("#cta", "input", (e) => { cfg.cta = e.target.value; update(true); });
  on("#ctaUrl", "input", (e) => { cfg.ctaUrl = e.target.value; update(true); });
  on("#color", "input", (e) => { cfg.color = e.target.value; update(true); });
  on("#color2", "input", (e) => { cfg.color2 = e.target.value; update(true); });
  on("#bg", "input", (e) => { cfg.bg = e.target.value; update(false); });

  $$(".palette").forEach((el) => el.addEventListener("click", () => {
    const p = PALETTES.find((x) => x.name === el.dataset.p);
    Object.assign(cfg, { color: p.color, color2: p.color2, bg: p.bg });
    syncForm();
    update();
  }));

  on("#duration", "input", (e) => {
    cfg.duration = parseInt(e.target.value, 10);
    $("#durationOut").textContent = `${cfg.duration}초`;
    update(true);
  });
  on("#oncePerDay", "change", (e) => { cfg.oncePerDay = e.target.checked; update(true); });
  on("#collectLeads", "change", (e) => { cfg.collectLeads = e.target.checked; update(true); });
  on("#watermark", "change", (e) => { cfg.watermark = e.target.checked; update(true); });
  on("#footer", "input", (e) => { cfg.footer = e.target.value; update(true); });
  on("#webhook", "input", (e) => { cfg.webhookUrl = e.target.value; update(true); });

  $("#addPrize").addEventListener("click", () => {
    if (cfg.prizes.length >= 8) return;
    cfg.prizes.push({ name: "새 경품", code: "NEWCODE", weight: 1 });
    renderPrizes();
    update();
  });

  $("#btnDownload").addEventListener("click", download);
  $("#btnCopy").addEventListener("click", copyCode);
  $("#btnOpen").addEventListener("click", openPreview);
  $("#btnReload").addEventListener("click", build);

  $("#btnEmbed").addEventListener("click", () => {
    const url = $("#hostedUrl").value.trim();
    const code = buildEmbedSnippet(url, 760);
    const out = $("#embedOut");
    out.hidden = false;
    out.value = code || "http(s) 주소를 입력하면 임베드 코드가 만들어집니다";
    if (!code) { out.hidden = false; }
    else {
      out.select();
      navigator.clipboard?.writeText(code).then(() => toast("임베드 코드를 복사했습니다")).catch(() => {});
    }
  });

  $("#deviceMobile").addEventListener("click", () => setDevice("mobile"));
  $("#deviceDesktop").addEventListener("click", () => setDevice("desktop"));
}

function loadPreset(name) {
  const p = PRESETS[name];
  if (!p) return;
  cfg = sanitizeConfig({ ...DEFAULT_CONFIG, ...p, oncePerDay: true, collectLeads: false, watermark: true });
  renderGames();
  renderPrizes();
  syncForm();
  build();
  save();
  toast("샘플을 불러왔습니다");
}

function setDevice(kind) {
  const frame = $("#frameWrap");
  frame.classList.toggle("desktop", kind === "desktop");
  $("#deviceMobile").classList.toggle("sel", kind === "mobile");
  $("#deviceDesktop").classList.toggle("sel", kind === "desktop");
  $("#deviceSize").textContent = kind === "mobile" ? "390 × 760" : "1080 × 760";
}

// ---------------- boot ----------------

function boot() {
  const hero = document.getElementById("heroFrame");
  if (hero) hero.srcdoc = buildGameHtml(sanitizeConfig({ ...DEFAULT_CONFIG, ...PRESETS.cafe }));
  renderGames();
  renderPrizes();
  syncForm();
  bind();
  build();
  setDevice("mobile");
  if (window.__errors) window.__errors.length = 0;
}

boot();
