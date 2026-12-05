import { Game } from "./game.js";
import { Sound } from "./audio.js";
import { loadSave, writeSave } from "./storage.js";
import { makeT } from "./i18n.js";
import { SKINS, formatScore, unlockedSkins, nextSkin, UPGRADES, addXp } from "./core.js";

// ---- test / debug instrumentation (harmless in production) ----
window.__errors = [];
window.addEventListener("error", (e) => window.__errors.push(String(e.message)));
window.addEventListener("unhandledrejection", (e) => window.__errors.push(String(e.reason)));
const origError = console.error.bind(console);
console.error = (...args) => { window.__errors.push(args.map(String).join(" ")); origError(...args); };

const $ = (id) => document.getElementById(id);
const stage = $("stage");
const canvas = $("game");
const sound = new Sound();
let save = loadSave();
let lang = save.lang || "ko";
let t = makeT(lang);

const game = new Game({
  canvas,
  sound,
  onEvent: (type, data) => handleEvent(type, data),
});

let state = "menu"; // menu | playing | levelup | paused | result
let hudTick = 0;
let lastHud = {};
let resultShown = false;
let rafId = 0;
let lastTime = 0;

// ---------- boot ----------

function boot() {
  sound.setMuted(!!save.muted);
  applyLang();
  renderSkins();
  renderStats();
  show("menu");
  $("hud").classList.remove("on");
  window.addEventListener("resize", () => game.resize());
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  stage.addEventListener("pointerdown", onPointerDown);
  stage.addEventListener("pointermove", onPointerMove);
  stage.addEventListener("pointerup", onPointerUp);
  stage.addEventListener("pointercancel", onPointerUp);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state === "playing") pause();
  });
  wireButtons();
  lastTime = performance.now();
  loop(lastTime);
}

// ---------- screens ----------

function show(name) {
  for (const id of ["menu", "levelup", "pause", "result"]) {
    const el = $(id);
    el.classList.toggle("on", id === name);
  }
}

function hideScreens() {
  for (const id of ["menu", "levelup", "pause", "result"]) $(id).classList.remove("on");
}

function renderStats() {
  $("statBest").textContent = formatScore(save.best);
  $("statKills").textContent = formatScore(save.totalKills);
  $("statRuns").textContent = formatScore(save.runs);
  $("hudBest").textContent = `${lang === "ko" ? "최고" : "BEST"} ${formatScore(save.best)}`;
  $("skinKills").textContent = `${formatScore(save.totalKills)} ${lang === "ko" ? "킬" : "kills"}`;
}

function renderSkins() {
  const box = $("skins");
  const unlocked = new Set(unlockedSkins(save.totalKills).map((s) => s.id));
  box.innerHTML = "";
  for (const s of SKINS) {
    const b = document.createElement("button");
    b.className = "skin" + (s.id === save.skin ? " sel" : "") + (unlocked.has(s.id) ? "" : " locked");
    b.style.setProperty("--sc", s.body);
    b.title = unlocked.has(s.id) ? (lang === "ko" ? s.ko : s.en) : t("unlockAt", { n: s.unlockKills });
    b.setAttribute("aria-label", b.title);
    b.innerHTML = "<i></i>";
    b.addEventListener("click", () => {
      if (!unlocked.has(s.id)) {
        toast(t("unlockAt", { n: s.unlockKills }));
        return;
      }
      save.skin = s.id;
      writeSave(save);
      sound.init();
      sound.ui();
      renderSkins();
    });
    box.appendChild(b);
  }
}

function applyLang() {
  document.documentElement.lang = lang;
  $("menuTagline").textContent = t("tagline");
  $("menuSub").textContent = t("sub");
  $("playLabel").textContent = t("play");
  $("statBestLabel").textContent = t("best");
  $("statKillsLabel").textContent = t("totalKills");
  $("statRunsLabel").textContent = t("runs");
  $("howtoTitle").textContent = t("howto");
  $("howMove").textContent = t("move");
  $("howFire").textContent = t("autofire");
  $("howDash").textContent = t("dash");
  $("howLevel").textContent = t("levelupNote");
  $("skinsTitle").textContent = t("skins");
  $("specsTitle").textContent = lang === "ko" ? "이 게임의 구성" : "Inside the game";
  $("specRound").textContent = lang === "ko" ? "라운드" : "round";
  $("specUp").textContent = lang === "ko" ? "강화" : "upgrades";
  $("specEnemy").textContent = lang === "ko" ? "적 유형" : "enemies";
  $("specBoss").textContent = lang === "ko" ? "보스" : "boss";
  $("btnLang").textContent = t("lang");
  $("soundLabel").textContent = t("sound");
  $("soundState").textContent = save.muted ? "OFF" : "ON";
  $("levelKicker").textContent = lang === "ko" ? "레벨 업" : "LEVEL UP";
  $("levelTitle").textContent = t("choose");
  $("levelHint").textContent = t("chooseHint");
  $("pauseTitle").textContent = t("paused");
  $("resumeLabel").textContent = t("resume");
  $("quitLabel").textContent = t("quit");
  $("retryLabel").textContent = t("retry");
  $("menuLabel").textContent = t("menu");
  $("shareLabel").textContent = t("share");
  $("scoreLabel2").textContent = t("score");
  $("rKills").textContent = t("kills");
  $("rCombo").textContent = t("maxCombo");
  $("rLevel").textContent = t("level");
  $("rTime").textContent = lang === "ko" ? "시간" : "Time";
  $("hudScoreLabel").textContent = "SCORE";
  $("comboLabel").textContent = "COMBO";
  $("bannerText").textContent = lang === "ko" ? "보스 접근" : "BOSS APPROACHING";
  renderStats();
}

// ---------- buttons ----------

function wireButtons() {
  $("btnPlay").addEventListener("click", () => { sound.init(); startGame(); });
  $("btnRetry").addEventListener("click", () => { sound.init(); startGame(); });
  $("btnMenu").addEventListener("click", toMenu);
  $("btnResume").addEventListener("click", resume);
  $("btnQuit").addEventListener("click", toMenu);
  $("btnPause").addEventListener("click", () => (state === "playing" ? pause() : resume()));
  $("btnMute").addEventListener("click", toggleMute);
  $("btnLang").addEventListener("click", toggleLang);
  $("btnSound").addEventListener("click", toggleMute);
  $("btnDash").addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    if (state === "playing") game.tryDash();
  });
  $("btnShare").addEventListener("click", shareResult);
}

function toggleMute() {
  save.muted = !save.muted;
  writeSave(save);
  sound.init();
  sound.setMuted(save.muted);
  if (!save.muted && state === "playing") sound.startMusic();
  $("btnMute").classList.toggle("muted", save.muted);
  $("soundState").textContent = save.muted ? "OFF" : "ON";
  if (state === "menu") sound.ui();
}

function toggleLang() {
  lang = lang === "ko" ? "en" : "ko";
  save.lang = lang;
  writeSave(save);
  t = makeT(lang);
  applyLang();
  sound.init();
  sound.ui();
  if (state === "levelup") renderOffers(game.offers);
}

// ---------- game flow ----------

function startGame() {
  hideScreens();
  state = "playing";
  resultShown = false;
  lastHud = {};
  $("hud").classList.add("on");
  $("btnPause").classList.remove("hidden");
  game.start(save.skin);
  game.resize();
  renderHearts(game.player.maxHp, game.player.hp);
  $("timerFill").style.width = "100%";
  $("timerFill").classList.remove("warn");
  $("xpFill").style.width = "0%";
  $("hudScore").textContent = "0";
  $("hudLevel").textContent = `${t("level")} 1`;
  $("combo").classList.remove("on");
}

function pause() {
  if (state !== "playing") return;
  state = "paused";
  show("pause");
}

function resume() {
  if (state !== "paused") return;
  hideScreens();
  state = "playing";
  lastTime = performance.now();
}

function toMenu() {
  state = "menu";
  game.state = "idle";
  game.stopMusic(0.3);
  hideScreens();
  $("hud").classList.remove("on");
  show("menu");
  renderStats();
  renderSkins();
}

function handleEvent(type, data) {
  if (type === "levelup") {
    if (state === "playing") state = "levelup";
    renderOffers(data.offers);
    show("levelup");
    return;
  }
  if (type === "resume") {
    if (state === "levelup") {
      hideScreens();
      state = "playing";
      lastTime = performance.now();
    }
    return;
  }
  if (type === "hud") {
    updateHud(data);
    return;
  }
  if (type === "hurt") {
    const p = game.player;
    renderHearts(p.maxHp, p.hp);
    return;
  }
  if (type === "boss") {
    banner(lang === "ko" ? "보스 접근" : "BOSS APPROACHING");
    return;
  }
  if (type === "bossDown") {
    banner(lang === "ko" ? "보스 격파" : "BOSS DOWN");
    return;
  }
  if (type === "end") {
    endGame(data);
    return;
  }
}

function renderOffers(offers) {
  const box = $("offers");
  box.innerHTML = "";
  offers.forEach((up, i) => {
    const b = document.createElement("button");
    b.className = "offer";
    b.setAttribute("data-upgrade", up.id);
    const taken = game.stats?.taken?.[up.id] || 0;
    b.innerHTML = `<span class="num">${i + 1}</span>
      <span class="ico">${up.icon}</span>
      <h3>${up.name[lang]}</h3>
      <p>${up.desc[lang]}</p>
      <span class="rank">${taken ? `${taken}/${up.max}` : `1/${up.max}`}</span>`;
    b.addEventListener("click", () => choose(up.id, b));
    box.appendChild(b);
  });
}

let choosing = false;
function choose(id, el) {
  if (choosing || state !== "levelup") return;
  choosing = true;
  el?.classList.add("picked");
  sound.ui();
  setTimeout(() => {
    choosing = false;
    game.chooseUpgrade(id);
  }, 130);
}

function endGame(d) {
  if (resultShown) return;
  resultShown = true;
  state = "result";
  $("hud").classList.remove("on");
  const isBest = d.score > save.best;
  save.runs += 1;
  save.totalKills += d.kills;
  save.bestCombo = Math.max(save.bestCombo, d.bestCombo);
  if (isBest) save.best = d.score;
  writeSave(save);

  const newSkin = nextSkin(save.totalKills);
  $("resultKicker").textContent = d.victory ? (lang === "ko" ? "생존 성공" : "SURVIVED") : lang === "ko" ? "결과" : "RESULT";
  $("resultTitle").textContent = d.victory ? t("victory") : t("defeated");
  $("resultTitle").className = d.victory ? "win" : "lose";
  $("recordBadge").hidden = !isBest;
  $("resultKills").textContent = formatScore(d.kills);
  $("resultCombo").textContent = d.bestCombo || 0;
  $("resultLevel").textContent = d.level;
  $("resultTime").textContent = `${d.time.toFixed(1)}s`;
  $("resultBest").textContent = t("bestLine", { n: formatScore(save.best) });
  countUp($("resultScore"), d.score, 620);
  if (newSkin && save.totalKills - d.kills < newSkin.unlockKills) {
    toast(t("unlockAt", { n: newSkin.unlockKills }) + (lang === "ko" ? " 해금" : ""));
  }
  show("result");
  renderSkins();
}

function countUp(el, target, ms) {
  const t0 = performance.now();
  const tick = (now) => {
    const p = Math.min(1, (now - t0) / ms);
    const v = Math.round(target * (1 - Math.pow(1 - p, 3)));
    el.textContent = formatScore(v);
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function renderHearts(max, hp) {
  const box = $("hearts");
  if (box.childElementCount !== max) {
    box.innerHTML = "";
    for (let i = 0; i < max; i++) {
      const d = document.createElement("span");
      d.className = "heart";
      box.appendChild(d);
    }
  }
  [...box.children].forEach((el, i) => el.classList.toggle("off", i >= hp));
}

// ---------- HUD ----------

function updateHud(d) {
  hudTick++;
  if (hudTick % 2) return;
  $("hudScore").textContent = formatScore(d.score);
  const pct = Math.max(0, Math.min(1, d.remain / 60));
  $("timerFill").style.width = `${pct * 100}%`;
  $("timerFill").classList.toggle("warn", d.remain <= 10);
  $("hudLevel").textContent = `${t("level")} ${d.level}`;
  $("xpFill").style.width = `${Math.max(0, Math.min(100, (d.xp / d.xpNeed) * 100))}%`;
  if (d.hp !== lastHud.hp || d.maxHp !== lastHud.maxHp) renderHearts(d.maxHp, d.hp);
  const cd = Math.max(0, d.dashCd) / Math.max(0.001, d.dashMax);
  $("dashRing").style.strokeDashoffset = `${Math.min(100, cd * 100)}`;
  $("btnDash").classList.toggle("ready", cd <= 0.001);
  const comboOn = d.chain >= 2;
  $("combo").classList.toggle("on", comboOn);
  if (comboOn) $("comboMult").textContent = `x${d.mult}`;
  lastHud = d;
}

let bannerTimer = 0;
function banner(text) {
  $("bannerText").textContent = text;
  $("banner").classList.add("on");
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => $("banner").classList.remove("on"), 1500);
}

let toastTimer = 0;
function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("on"), 1600);
}

// ---------- input ----------

const keys = new Set();
let pointer = null;

function onKeyDown(e) {
  const k = e.key.toLowerCase();
  if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) e.preventDefault();
  keys.add(k);
  game.setKeys(keys);
  if (k === " " && state === "playing") game.tryDash();
  if (k === "p" || k === "escape") {
    if (state === "playing") pause();
    else if (state === "paused") resume();
  }
  if (k === "m") toggleMute();
  if (state === "levelup" && ["1", "2", "3"].includes(k)) {
    const btn = $("offers").children[Number(k) - 1];
    btn?.click();
  }
  if (state === "menu" && (k === "enter" || k === " ")) {
    sound.init();
    startGame();
  }
  if (state === "result" && k === "enter") {
    sound.init();
    startGame();
  }
}

function onKeyUp(e) {
  keys.delete(e.key.toLowerCase());
  game.setKeys(keys);
}

function onPointerDown(e) {
  if (state !== "playing") return;
  if (e.target.closest("button")) return;
  sound.init();
  pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
  try {
    stage.setPointerCapture?.(e.pointerId);
  } catch {
    /* some browsers reject capture for synthetic or already-released pointers */
  }
}

function onPointerMove(e) {
  if (state !== "playing" || !pointer || e.pointerId !== pointer.id) return;
  const dx = e.clientX - pointer.x;
  const dy = e.clientY - pointer.y;
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  game.dragBy(dx * 1.35, dy * 1.35);
}

function onPointerUp(e) {
  if (pointer && e.pointerId === pointer.id) pointer = null;
}

// ---------- main loop ----------

function loop(now) {
  rafId = requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;
  if (state === "playing") {
    game.step(dt);
  } else if (state === "menu" || state === "result") {
    game.bgT += dt;
    game.updateCosmetic(dt);
  }
  if (state !== "paused" && state !== "levelup") game.draw();
  else game.draw();
}

// ---------- share ----------

async function shareResult() {
  const text = lang === "ko"
    ? `ARCADE RUSH · ${formatScore(game.run.score)}점 · ${game.run.kills}킬 · ${game.run.level}Lv`
    : `ARCADE RUSH · ${formatScore(game.run.score)} pts · ${game.run.kills} kills`;
  try {
    await navigator.clipboard.writeText(text);
    toast(t("copied"));
  } catch {
    toast(text);
  }
}

// ---------- debug hooks used by the automated tests ----------
window.__ARCADE = {
  game, save, sound,
  get state() { return state; },
  start: startGame,
  pause, resume, toMenu,
  choose,
  spawnAt(type, x, y) { game.queueSpawn(type, x, y); },
  spawnNow(type, x, y) { game.spawnEnemy(type, x, y); },
  setPlayer(x, y) { game.player.tx = x; game.player.ty = y; game.player.x = x; game.player.y = y; },
  clearEnemies() { game.enemies.length = 0; game.boss = null; },
  dash: () => game.tryDash(),
  hud: () => ({ ...lastHud }),
  offers: () => game.offers.map((o) => o.id),
  giveXp(n) { addXp(game.run, n); if (game.run.pendingLevels > 0 && !game.choosing) game.emitLevelUp(); },
  end: (victory) => game.finish(victory),
  lang: () => lang,
};

boot();
