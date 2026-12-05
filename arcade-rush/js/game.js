import {
  ENEMIES, ROUND_SECONDS, BOSS_AT, SKINS, baseStats, applyUpgrade, rollOffers,
  createRun, registerKill, addXp, spawnTable, spawnInterval, pickWeighted,
  xpToNext, comboMultiplier, clamp, timeBonus,
} from "./core.js";

const TAU = Math.PI * 2;
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

export class Game {
  constructor({ canvas, sound, onEvent }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.sound = sound;
    this.onEvent = onEvent || (() => {});
    this.w = 900;
    this.h = 1200;
    this.dpr = 1;
    this.running = false;
    this.over = false;
    this.shake = 0;
    this.hitstop = 0;
    this.flash = 0;
    this.slowmo = 0;
    this.bgT = 0;
    this.dust = [];
    this.state = "idle";
    this.idSeq = 1;
    this.skin = SKINS[0];
    this.reset();
    this.resize();
  }

  // ---------- setup ----------

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(320, Math.round(rect.width));
    const h = Math.max(420, Math.round(rect.height));
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.player) {
      this.player.x = clamp(this.player.x, 28, w - 28);
      this.player.y = clamp(this.player.y, 28, h - 28);
      this.player.tx = clamp(this.player.tx, 28, w - 28);
      this.player.ty = clamp(this.player.ty, 28, h - 28);
    }
    this.seedDust();
  }

  seedDust() {
    const n = Math.round((this.w * this.h) / 26000);
    this.dust = Array.from({ length: n }, () => ({
      x: Math.random() * this.w,
      y: Math.random() * this.h,
      r: rand(0.6, 1.9),
      v: rand(4, 16),
      a: rand(0.08, 0.3),
    }));
  }

  reset() {
    this.enemies = [];
    this.bullets = [];
    this.ebullets = [];
    this.orbs = [];
    this.particles = [];
    this.floats = [];
    this.telegraphs = [];
    this.ghosts = [];
    this.t = 0;
    this.run = createRun();
    this.spawnT = 0.9;
    this.boss = null;
    this.bossAddT = 0;
    this.offers = [];
    this.aim = -Math.PI / 2;
    this.over = false;
    this.shake = 0;
    this.flash = 0;
    this.hitstop = 0;
    this.dash = { cd: 0, active: 0, dirX: 1, dirY: 0, hits: new Set() };
    this.sound.setIntensity(0);
  }

  start(skinId) {
    this.reset();
    this.state = "playing";
    this.running = true;
    this.skin = SKINS.find((s) => s.id === skinId) || SKINS[0];
    this.stats = baseStats();
    this.player = {
      x: this.w / 2, y: this.h * 0.62, tx: this.w / 2, ty: this.h * 0.62,
      vx: 0, vy: 0, r: 16.5, hp: this.stats.hp, maxHp: this.stats.maxHp,
      invuln: 0.8, fireT: 0.25, rot: -Math.PI / 2, trail: [],
    };
    this.sound.setIntensity(0.5);
    this.sound.startMusic();
    this.onEvent("start", {});
  }

  stopMusic(fade) {
    this.sound.stopMusic(fade);
  }

  // ---------- input ----------

  dragBy(dx, dy) {
    if (!this.player || this.state !== "playing") return;
    this.player.tx = clamp(this.player.tx + dx * 1.18, 26, this.w - 26);
    this.player.ty = clamp(this.player.ty + dy * 1.18, 26, this.h - 26);
  }

  setKeys(k) {
    this.keys = k;
  }

  touchDash() {
    this.tryDash();
  }

  tryDash() {
    if (this.state !== "playing" || this.over) return;
    if (this.dash.cd > 0 || this.dash.active > 0) return;
    const p = this.player;
    let dx = p.vx, dy = p.vy;
    const mag = Math.hypot(dx, dy);
    if (mag < 30) {
      dx = Math.cos(this.aim);
      dy = Math.sin(this.aim);
    } else {
      dx /= mag;
      dy /= mag;
    }
    this.dash.active = 0.16;
    this.dash.cd = this.stats.dashCd;
    this.dash.dirX = dx;
    this.dash.dirY = dy;
    this.dash.hits = new Set();
    p.invuln = Math.max(p.invuln, 0.34);
    this.sound.dash();
    this.shake = Math.max(this.shake, 5);
    for (let i = 0; i < 14; i++) {
      this.spark(p.x, p.y, rand(-160, 160) - dx * 120, rand(-160, 160) - dy * 120, pick([this.skin.body, this.skin.trail, "#FFFFFF"]), rand(2, 4), rand(0.2, 0.45));
    }
    this.onEvent("dash", {});
  }

  // ---------- loop ----------

  step(dt) {
    if (this.state !== "playing") return;
    this.bgT += dt;

    if (this.hitstop > 0) {
      this.hitstop -= dt;
      this.updateCosmetic(dt * 0.35);
      return;
    }

    if (this.slowmo > 0) {
      this.slowmo -= dt;
      dt *= 0.4;
    }

    this.t += dt;
    this.run.t = this.t;
    this.shake = Math.max(0, this.shake - dt * 34);
    this.flash = Math.max(0, this.flash - dt * 2.4);

    const remain = Math.max(0, ROUND_SECONDS - this.t);
    if (this.t >= BOSS_AT && !this.run.bossSpawned) {
      this.run.bossSpawned = true;
      this.spawnBoss();
    }
    if (this.t >= ROUND_SECONDS && !this.over) {
      this.finish(true);
      return;
    }

    this.updatePlayer(dt);
    this.updateSpawns(dt);
    this.updateEnemies(dt);
    this.updateBullets(dt);
    this.updateEnemyBullets(dt);
    this.updateOrbs(dt);
    this.updateCosmetic(dt);

    this.sound.setIntensity(this.boss ? 2 : this.t > 30 ? 1.4 : this.t > 12 ? 1 : 0.5);

    this.onEvent("hud", { remain, score: this.run.score, level: this.run.level, xp: this.run.xp, xpNeed: this.run.xpNeed, hp: this.player.hp, maxHp: this.player.maxHp, dashCd: this.dash.cd, dashMax: this.stats.dashCd, chain: this.run.chain, mult: comboMultiplier(this.run.chain) });
  }

  updateCosmetic(dt) {
    for (const d of this.dust) {
      d.y -= d.v * dt;
      if (d.y < -4) {
        d.y = this.h + 4;
        d.x = Math.random() * this.w;
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vx *= 1 - 3.2 * dt;
      p.vy *= 1 - 3.2 * dt;
      if (p.kind === "ring") p.r += p.grow * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.life -= dt;
      f.y -= 46 * dt;
      if (f.life <= 0) this.floats.splice(i, 1);
    }
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      this.ghosts[i].life -= dt;
      if (this.ghosts[i].life <= 0) this.ghosts.splice(i, 1);
    }
    if (this.particles.length > 520) this.particles.splice(0, this.particles.length - 520);
  }

  updatePlayer(dt) {
    const p = this.player;
    const st = this.stats;
    p.invuln = Math.max(0, p.invuln - dt);
    this.dash.cd = Math.max(0, this.dash.cd - dt);

    if (this.keys) {
      let kx = 0, ky = 0;
      if (this.keys.has("a") || this.keys.has("arrowleft")) kx -= 1;
      if (this.keys.has("d") || this.keys.has("arrowright")) kx += 1;
      if (this.keys.has("w") || this.keys.has("arrowup")) ky -= 1;
      if (this.keys.has("s") || this.keys.has("arrowdown")) ky += 1;
      if (kx || ky) {
        const m = Math.hypot(kx, ky) || 1;
        p.tx = clamp(p.tx + (kx / m) * st.speed * 1.25 * dt, 26, this.w - 26);
        p.ty = clamp(p.ty + (ky / m) * st.speed * 1.25 * dt, 26, this.h - 26);
      }
    }

    if (this.dash.active > 0) {
      this.dash.active -= dt;
      const boost = 980;
      p.x = clamp(p.x + this.dash.dirX * boost * dt, 22, this.w - 22);
      p.y = clamp(p.y + this.dash.dirY * boost * dt, 22, this.h - 22);
      p.tx = p.x;
      p.ty = p.y;
      this.ghosts.push({ x: p.x, y: p.y, rot: p.rot, life: 0.28, max: 0.28 });
      if (Math.random() < 0.7) {
        this.particles.push({ kind: "dot", x: p.x, y: p.y, vx: rand(-40, 40), vy: rand(-40, 40), life: 0.3, max: 0.3, r: rand(1.5, 3), color: this.skin.trail });
      }
      // dash slice
      for (const e of this.enemies) {
        if (this.dash.hits.has(e.id)) continue;
        if (Math.hypot(e.x - p.x, e.y - p.y) < e.r + p.r + 16) {
          this.dash.hits.add(e.id);
          this.damageEnemy(e, st.dashDamage, false, true);
        }
      }
    } else {
      const ease = 1 - Math.pow(0.0008, dt);
      const nx = p.x + (p.tx - p.x) * Math.min(1, ease * 1.6);
      const ny = p.y + (p.ty - p.y) * Math.min(1, ease * 1.6);
      p.vx = (nx - p.x) / Math.max(dt, 1e-4);
      p.vy = (ny - p.y) / Math.max(dt, 1e-4);
      p.x = clamp(nx, 22, this.w - 22);
      p.y = clamp(ny, 22, this.h - 22);
    }

    p.trail.unshift({ x: p.x, y: p.y });
    if (p.trail.length > 14) p.trail.pop();

    const moving = Math.hypot(p.vx, p.vy) > 20;
    if (moving) p.rot += (((Math.atan2(p.vy, p.vx) + Math.PI / 2) - p.rot + Math.PI * 3) % TAU - Math.PI) * Math.min(1, dt * 12);

    // auto fire at nearest enemy
    p.fireT -= dt;
    const target = this.nearestEnemy(p.x, p.y, 900);
    if (target && p.fireT <= 0) {
      p.fireT = st.fireInterval;
      this.fireAt(target, p);
    }
    if (target) this.aim = Math.atan2(target.y - p.y, target.x - p.x);

    // pickup handled in updateOrbs
  }

  nearestEnemy(x, y, maxDist) {
    let best = null, bd = maxDist * maxDist;
    for (const e of this.enemies) {
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  fireAt(target, p) {
    const st = this.stats;
    const base = Math.atan2(target.y - p.y, target.x - p.x);
    const n = st.projectiles;
    const spread = n > 1 ? 0.11 : 0;
    for (let i = 0; i < n; i++) {
      const a = base + (i - (n - 1) / 2) * spread;
      const crit = Math.random() < st.crit;
      this.bullets.push({
        x: p.x + Math.cos(a) * 18, y: p.y + Math.sin(a) * 18,
        vx: Math.cos(a) * 760, vy: Math.sin(a) * 760,
        r: crit ? 6 : 4.4, dmg: st.damage * (crit ? st.critMul : 1),
        crit, pierce: st.pierce, hit: new Set(), life: 1.1, ang: a,
      });
    }
    this.sound.shoot();
    this.particles.push({ kind: "ring", x: p.x + Math.cos(base) * 20, y: p.y + Math.sin(base) * 20, vx: 0, vy: 0, life: 0.14, max: 0.14, r: 5, grow: 90, color: this.skin.body, width: 2 });
  }

  // ---------- spawns ----------

  updateSpawns(dt) {
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = spawnInterval(this.t) * rand(0.82, 1.18);
      const type = pickWeighted(spawnTable(this.t));
      const count = this.t > 32 && Math.random() < 0.35 ? 2 : 1;
      for (let i = 0; i < count; i++) this.queueSpawn(type);
    }
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const tg = this.telegraphs[i];
      tg.life -= dt;
      if (tg.life <= 0) {
        this.telegraphs.splice(i, 1);
        this.spawnEnemy(tg.type, tg.x, tg.y);
      }
    }
  }

  edgePoint() {
    const m = 46;
    const side = (Math.random() * 4) | 0;
    if (side === 0) return { x: rand(m, this.w - m), y: -m };
    if (side === 1) return { x: this.w + m, y: rand(m, this.h - m) };
    if (side === 2) return { x: rand(m, this.w - m), y: this.h + m };
    return { x: -m, y: rand(m, this.h - m) };
  }

  queueSpawn(type, x, y) {
    const p = x == null ? this.edgePoint() : { x, y };
    this.telegraphs.push({ type, x: p.x, y: p.y, life: 0.42, max: 0.42 });
  }

  spawnEnemy(type, x, y) {
    const d = ENEMIES[type];
    const hpScale = 1 + Math.max(0, this.t - 20) * 0.012;
    const e = {
      id: this.idSeq++, type, x, y, r: d.radius, hp: Math.round(d.hp * hpScale), maxHp: Math.round(d.hp * hpScale),
      speed: d.speed * (1 + Math.max(0, this.t - 25) * 0.006), flash: 0, rot: rand(0, TAU),
      phase: rand(0, TAU), shootT: rand(1.2, 2.6), kx: 0, ky: 0, born: 0.22,
    };
    this.enemies.push(e);
    if (type === "boss") this.boss = e;
    this.particles.push({ kind: "ring", x, y, vx: 0, vy: 0, life: 0.35, max: 0.35, r: 6, grow: 120, color: d.color, width: 2 });
  }

  spawnBoss() {
    const side = (Math.random() * 4) | 0;
    let x = this.w / 2, y = -90;
    if (side === 1) { x = this.w + 90; y = this.h / 2; }
    if (side === 2) { x = this.w / 2; y = this.h + 90; }
    if (side === 3) { x = -90; y = this.h / 2; }
    this.queueSpawn("boss", x, y);
    this.sound.boss();
    this.shake = 12;
    this.flash = 0.35;
    this.onEvent("boss", {});
  }

  // ---------- enemies ----------

  updateEnemies(dt) {
    const p = this.player;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.flash = Math.max(0, e.flash - dt * 5);
      e.born = Math.max(0, e.born - dt);
      e.rot += dt * (e.type === "tank" ? 0.5 : 1.2);
      const dx = p.x - e.x, dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;

      if (e.born <= 0) {
        if (e.type === "spitter") {
          const want = 250;
          const dir = d > want + 20 ? 1 : d < want - 20 ? -1 : 0;
          e.x += (dx / d) * e.speed * dir * dt;
          e.y += (dy / d) * e.speed * dir * dt;
          e.x += (-dy / d) * e.speed * 0.55 * dt * Math.sin(e.phase += dt * 0.9);
          e.y += (dx / d) * e.speed * 0.55 * dt * Math.sin(e.phase);
          e.shootT -= dt;
          if (e.shootT <= 0 && d < 620) {
            e.shootT = 2.3;
            this.enemyShot(e, Math.atan2(dy, dx), 210, 1);
          }
        } else if (e.type === "dasher") {
          e.phase += dt * 2.6;
          const wob = Math.sin(e.phase * 3) * 0.55;
          const a = Math.atan2(dy, dx) + wob;
          e.x += Math.cos(a) * e.speed * dt;
          e.y += Math.sin(a) * e.speed * dt;
        } else if (e.type === "boss") {
          const want = 210;
          const dir = d > want ? 1 : -0.4;
          e.x += (dx / d) * e.speed * dir * dt;
          e.y += (dy / d) * e.speed * dir * dt;
          e.shootT -= dt;
          if (e.shootT <= 0) {
            e.shootT = 2.3;
            const n = 14;
            const off = rand(0, TAU);
            for (let k = 0; k < n; k++) this.enemyShot(e, off + (k / n) * TAU, 165, 1, 6);
            this.shake = 8;
          }
          this.bossAddT -= dt;
          if (this.bossAddT <= 0) {
            this.bossAddT = 6;
            this.queueSpawn("grunt", e.x + rand(-40, 40), e.y + rand(-40, 40));
            this.queueSpawn("grunt", e.x + rand(-40, 40), e.y + rand(-40, 40));
          }
        } else {
          e.x += (dx / d) * e.speed * dt;
          e.y += (dy / d) * e.speed * dt;
        }
      }

      e.x += e.kx * dt;
      e.y += e.ky * dt;
      e.kx *= 1 - 6 * dt;
      e.ky *= 1 - 6 * dt;
      e.x = clamp(e.x, -120, this.w + 120);
      e.y = clamp(e.y, -120, this.h + 120);

      // contact
      if (d < e.r + p.r - 2 && p.invuln <= 0 && e.born <= 0) {
        this.hurt(e.type === "boss" ? 2 : 1, e.x, e.y);
      }
    }

    // separation so blobs don't stack perfectly
    for (let a = 0; a < this.enemies.length; a++) {
      const A = this.enemies[a];
      for (let b = a + 1; b < this.enemies.length; b++) {
        const B = this.enemies[b];
        const dx = B.x - A.x, dy = B.y - A.y;
        const d = Math.hypot(dx, dy);
        const min = (A.r + B.r) * 0.86;
        if (d > 0 && d < min) {
          const push = ((min - d) / d) * 0.5;
          A.x -= dx * push; A.y -= dy * push;
          B.x += dx * push; B.y += dy * push;
        }
      }
    }
  }

  enemyShot(e, ang, speed, dmg, r = 5) {
    this.ebullets.push({ x: e.x, y: e.y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, r, dmg, life: 5 });
    this.sound.hit();
  }

  hurt(amount, sx, sy) {
    const p = this.player;
    if (p.invuln > 0 || this.over) return;
    p.hp -= amount;
    p.invuln = 1.15;
    this.flash = 0.6;
    this.shake = 16;
    this.hitstop = 0.08;
    this.sound.hurt();
    const a = Math.atan2(p.y - sy, p.x - sx);
    p.tx = clamp(p.tx + Math.cos(a) * 34, 26, this.w - 26);
    p.ty = clamp(p.ty + Math.sin(a) * 34, 26, this.h - 26);
    for (let i = 0; i < 18; i++) {
      this.spark(p.x, p.y, Math.cos(a + rand(-1, 1)) * rand(80, 320), Math.sin(a + rand(-1, 1)) * rand(80, 320), "#FF4D6D", rand(2, 4), rand(0.25, 0.55));
    }
    this.run.chain = 0;
    this.onEvent("hurt", { hp: p.hp });
    if (p.hp <= 0) this.finish(false);
  }

  damageEnemy(e, dmg, crit, fromDash = false) {
    if (e.dead) return;
    e.hp -= dmg;
    e.flash = 1;
    const n = fromDash ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      this.spark(e.x, e.y, Math.cos(a) * rand(40, 220) * (fromDash ? 1.6 : 1), Math.sin(a) * rand(40, 220) * (fromDash ? 1.6 : 1), crit ? "#FFE066" : ENEMIES[e.type].color, rand(1.5, 3.4), rand(0.16, 0.4));
    }
    if (!fromDash) this.sound.hit();
    if (crit) this.float(e.x, e.y - e.r, `-${Math.round(dmg)}`, "#FFE066", 15);
    if (e.hp <= 0) this.killEnemy(e);
  }

  killEnemy(e) {
    e.dead = true;
    const i = this.enemies.indexOf(e);
    if (i >= 0) this.enemies.splice(i, 1);
    const def = ENEMIES[e.type];
    const { gain, mult } = registerKill(this.run, e.type);
    this.sound.kill();
    this.shake = Math.max(this.shake, e.type === "boss" ? 22 : e.type === "tank" ? 8 : 4);
    if (e.type === "boss") {
      this.boss = null;
      this.hitstop = 0.12;
      this.flash = 0.5;
      this.float(this.w / 2, this.h * 0.3, "+" + gain, "#FFD44D", 26);
      this.onEvent("bossDown", { gain });
    }
    for (let k = 0; k < (e.type === "boss" ? 46 : e.type === "tank" ? 20 : 11); k++) {
      const a = rand(0, TAU), sp = rand(60, e.type === "boss" ? 520 : 300);
      this.spark(e.x, e.y, Math.cos(a) * sp, Math.sin(a) * sp, def.color, rand(2, e.type === "boss" ? 6 : 4), rand(0.2, 0.7));
    }
    this.particles.push({ kind: "ring", x: e.x, y: e.y, vx: 0, vy: 0, life: 0.45, max: 0.45, r: e.r * 0.5, grow: e.type === "boss" ? 620 : 200, color: def.color, width: e.type === "boss" ? 6 : 2.5 });
    this.float(e.x, e.y - e.r - 6, `+${gain}`, mult >= 2 ? "#FFD44D" : "#EAF2FF", mult >= 2 ? 17 : 13, mult);
    const orbCount = e.type === "boss" ? 18 : e.type === "tank" ? 4 : Math.random() < 0.5 ? 1 : 0;
    for (let k = 0; k < orbCount; k++) {
      const a = rand(0, TAU), rr = rand(0, e.r);
      this.orbs.push({ x: e.x + Math.cos(a) * rr, y: e.y + Math.sin(a) * rr, vx: rand(-40, 40), vy: rand(-40, 40), r: 4.5, val: 1, phase: rand(0, TAU) });
    }
    if (this.run.pendingLevels > 0 && !this.choosing) this.emitLevelUp();
  }

  emitLevelUp() {
    this.choosing = true;
    this.offers = rollOffers(this.stats);
    this.sound.levelUp();
    this.onEvent("levelup", { offers: this.offers, level: this.run.level });
  }

  chooseUpgrade(id) {
    applyUpgrade(this.stats, id);
    this.player.maxHp = this.stats.maxHp;
    this.player.hp = Math.min(this.stats.hp, this.player.maxHp);
    this.run.pendingLevels -= 1;
    this.choosing = false;
    this.offers = [];
    if (this.run.pendingLevels > 0) {
      this.emitLevelUp();
    } else {
      this.onEvent("resume", {});
    }
  }

  // ---------- projectiles ----------

  updateBullets(dt) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.life <= 0 || b.x < -30 || b.x > this.w + 30 || b.y < -30 || b.y > this.h + 30) {
        this.bullets.splice(i, 1);
        continue;
      }
      for (const e of this.enemies) {
        if (b.hit.has(e.id)) continue;
        if (Math.hypot(e.x - b.x, e.y - b.y) < e.r + b.r + 4) {
          b.hit.add(e.id);
          this.damageEnemy(e, b.dmg, b.crit);
          const a = Math.atan2(b.vy, b.vx);
          for (let k = 0; k < 5; k++) this.spark(b.x, b.y, Math.cos(a + rand(-1.2, 1.2)) * rand(60, 220), Math.sin(a + rand(-1.2, 1.2)) * rand(60, 220), b.crit ? "#FFE066" : this.skin.body, rand(1.5, 3), rand(0.12, 0.3));
          this.particles.push({ kind: "ring", x: b.x, y: b.y, vx: 0, vy: 0, life: 0.16, max: 0.16, r: 3, grow: 80, color: b.crit ? "#FFE066" : "#FFFFFF", width: 1.6 });
          if (b.pierce > 0) {
            b.pierce -= 1;
          } else {
            this.bullets.splice(i, 1);
            break;
          }
        }
      }
    }
  }

  updateEnemyBullets(dt) {
    for (let i = this.ebullets.length - 1; i >= 0; i--) {
      const b = this.ebullets[i];
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.life <= 0 || b.x < -40 || b.x > this.w + 40 || b.y < -40 || b.y > this.h + 40) {
        this.ebullets.splice(i, 1);
        continue;
      }
      const p = this.player;
      if (Math.hypot(p.x - b.x, p.y - b.y) < p.r + b.r) {
        this.ebullets.splice(i, 1);
        this.hurt(b.dmg, b.x, b.y);
      }
    }
  }

  updateOrbs(dt) {
    const p = this.player;
    const st = this.stats;
    const magnet = st.magnet;
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.phase += dt * 4;
      const dx = p.x - o.x, dy = p.y - o.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < magnet) {
        const pull = 900 / Math.max(40, d);
        o.vx += (dx / d) * pull * 60 * dt;
        o.vy += (dy / d) * pull * 60 * dt;
      }
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.vx *= 1 - 1.6 * dt;
      o.vy *= 1 - 1.6 * dt;
      if (d < p.r + 10) {
        this.orbs.splice(i, 1);
        addXp(this.run, o.val * st.orbValue);
        this.sound.pickup(this.run.kills);
        this.particles.push({ kind: "dot", x: o.x, y: o.y, vx: rand(-30, 30), vy: rand(-60, -10), life: 0.3, max: 0.3, r: rand(1.5, 2.6), color: "#7CF7FF" });
        if (this.run.pendingLevels > 0 && !this.choosing) this.emitLevelUp();
      }
    }
  }

  // ---------- effects ----------

  spark(x, y, vx, vy, color, r, life) {
    this.particles.push({ kind: "dot", x, y, vx, vy, life, max: life, r, color });
  }

  float(x, y, text, color, size, mult) {
    this.floats.push({ x, y, text, color, size, life: 0.85, max: 0.85, mult });
  }

  finish(victory) {
    if (this.over) return;
    this.over = true;
    this.state = "over";
    this.running = false;
    this.run.victory = victory;
    const bonus = victory ? 1000 + (this.player ? this.player.hp : 0) * 300 : 0;
    this.run.score += bonus;
    if (victory && this.player) this.float(this.player.x, this.player.y - 40, `+${bonus}`, "#7CFFB2", 22);
    this.slowmo = 0;
    if (victory) {
      this.sound.win();
      this.flash = 0.5;
      for (let i = 0; i < 60; i++) {
        const a = rand(0, TAU), sp = rand(80, 460);
        this.spark(this.player.x, this.player.y, Math.cos(a) * sp, Math.sin(a) * sp, pick(["#FFD44D", "#7CF7FF", "#FF8AD4", "#FFFFFF"]), rand(2, 5), rand(0.4, 1.1));
      }
    } else {
      this.sound.over();
      this.shake = 24;
      this.hitstop = 0.14;
      for (let i = 0; i < 40; i++) {
        const a = rand(0, TAU), sp = rand(60, 340);
        this.spark(this.player.x, this.player.y, Math.cos(a) * sp, Math.sin(a) * sp, pick([this.skin.body, "#FF4D6D"]), rand(2, 4), rand(0.3, 0.8));
      }
    }
    this.sound.stopMusic(0.8);
    this.onEvent("end", {
      victory, score: this.run.score, kills: this.run.kills, level: this.run.level,
      bestCombo: this.run.bestChain, time: Math.min(ROUND_SECONDS, this.t), bonus,
    });
  }

  // ---------- render ----------

  draw() {
    const ctx = this.ctx;
    const { w, h } = this;
    ctx.save();
    let ox = 0, oy = 0;
    if (this.shake > 0.1) {
      ox = rand(-1, 1) * this.shake;
      oy = rand(-1, 1) * this.shake;
    }
    ctx.translate(ox, oy);

    // background
    const g = ctx.createRadialGradient(w * 0.5, h * 0.52, 40, w * 0.5, h * 0.52, Math.max(w, h) * 0.78);
    g.addColorStop(0, "#0B1226");
    g.addColorStop(0.55, "#070B16");
    g.addColorStop(1, "#03050B");
    ctx.fillStyle = g;
    ctx.fillRect(-40, -40, w + 80, h + 80);

    this.drawGrid(ctx);

    // dust
    ctx.globalCompositeOperation = "lighter";
    for (const d of this.dust) {
      ctx.fillStyle = `rgba(130,190,255,${d.a})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";

    this.drawTelegraphs(ctx);
    this.drawOrbs(ctx);
    this.drawEnemies(ctx);
    this.drawBullets(ctx);
    this.drawParticles(ctx);
    if (this.player && this.state !== "idle") this.drawPlayer(ctx);
    this.drawFloats(ctx);

    ctx.restore();

    // flash & vignette
    if (this.flash > 0.01) {
      ctx.fillStyle = `rgba(255,60,80,${this.flash * 0.22})`;
      ctx.fillRect(0, 0, w, h);
    }
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.72);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.62)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    if (this.boss && !this.boss.dead) this.drawBossBar(ctx);
  }

  drawGrid(ctx) {
    const step = 84;
    const t = this.bgT;
    ctx.strokeStyle = "rgba(96,150,255,0.075)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    const off = (t * 14) % step;
    for (let x = -step + off; x < this.w + step; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.h);
    }
    for (let y = -step + ((t * 8) % step); y < this.h + step; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.w, y);
    }
    ctx.stroke();

    // arena rim glow
    const pad = 10;
    ctx.strokeStyle = "rgba(70,220,255,0.16)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad, pad, this.w - pad * 2, this.h - pad * 2);
  }

  drawTelegraphs(ctx) {
    for (const tg of this.telegraphs) {
      const p = 1 - tg.life / tg.max;
      const color = ENEMIES[tg.type].color;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.25 + p * 0.5;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tg.x, tg.y, 10 + (1 - p) * 26, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 0.14 + p * 0.3;
      ctx.beginPath();
      ctx.arc(tg.x, tg.y, 4 + p * 10, 0, TAU);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    }
  }

  drawOrbs(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const o of this.orbs) {
      const pulse = 1 + Math.sin(o.phase) * 0.18;
      ctx.fillStyle = "rgba(124,247,255,0.28)";
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r * 3.2 * pulse, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#BFFCFF";
      ctx.beginPath();
      ctx.moveTo(o.x, o.y - o.r * pulse);
      ctx.lineTo(o.x + o.r * pulse, o.y);
      ctx.lineTo(o.x, o.y + o.r * pulse);
      ctx.lineTo(o.x - o.r * pulse, o.y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  drawEnemies(ctx) {
    for (const e of this.enemies) {
      const def = ENEMIES[e.type];
      const r = e.r;
      ctx.save();
      ctx.translate(e.x, e.y);
      if (e.born > 0) {
        const s = 1 - e.born / 0.22;
        ctx.scale(s, s);
        ctx.globalAlpha = s;
      }
      const hurtMix = e.flash;
      const col = hurtMix > 0.15 ? "#FFFFFF" : def.color;

      ctx.globalCompositeOperation = "lighter";
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 2.1);
      grad.addColorStop(0, hexA(def.color, 0.5));
      grad.addColorStop(1, hexA(def.color, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 2.1, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";

      ctx.rotate(e.rot);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = col;
      ctx.fillStyle = hexA(def.color, hurtMix > 0.15 ? 0.85 : 0.18);
      ctx.beginPath();
      if (def.shape === "triangle") {
        const R = r * 1.15;
        for (let i = 0; i < 3; i++) {
          const a = -Math.PI / 2 + (i / 3) * TAU;
          const x = Math.cos(a) * R, y = Math.sin(a) * R;
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
      } else if (def.shape === "chevron") {
        ctx.moveTo(0, -r * 1.3);
        ctx.lineTo(r, r * 0.9);
        ctx.lineTo(0, r * 0.42);
        ctx.lineTo(-r, r * 0.9);
      } else if (def.shape === "hex") {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          const x = Math.cos(a) * r, y = Math.sin(a) * r;
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
      } else if (def.shape === "diamond") {
        ctx.moveTo(0, -r);
        ctx.lineTo(r * 0.82, 0);
        ctx.lineTo(0, r);
        ctx.lineTo(-r * 0.82, 0);
      } else {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          const x = Math.cos(a) * r, y = Math.sin(a) * r;
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (def.shape === "boss") {
        ctx.rotate(-e.rot * 1.6);
        ctx.strokeStyle = hexA("#FF9BB0", 0.75);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.66, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.36, 0.6, 2.4);
        ctx.stroke();
        ctx.rotate(e.rot * 3.2);
        ctx.fillStyle = "#FFE1E7";
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.16, 0, TAU);
        ctx.fill();
      } else if (def.shape === "diamond") {
        ctx.rotate(-e.rot);
        ctx.fillStyle = "#E9FFF4";
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.24, 0, TAU);
        ctx.fill();
      }

      ctx.restore();

      if (e.type === "tank" && e.hp < e.maxHp) {
        const wdt = r * 1.5;
        const pct = Math.max(0, e.hp / e.maxHp);
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        ctx.fillRect(e.x - wdt / 2, e.y - r - 8, wdt, 3);
        ctx.fillStyle = def.color;
        ctx.fillRect(e.x - wdt / 2, e.y - r - 8, wdt * pct, 3);
      }
    }
  }

  drawBullets(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const b of this.bullets) {
      const len = 16;
      const a = Math.atan2(b.vy, b.vx);
      ctx.strokeStyle = b.crit ? "rgba(255,230,120,0.95)" : hexA(this.skin.body, 0.95);
      ctx.lineWidth = b.r * 1.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(b.x - Math.cos(a) * len, b.y - Math.sin(a) * len);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 0.62, 0, TAU);
      ctx.fill();
      ctx.fillStyle = hexA(b.crit ? "#FFE066" : this.skin.body, 0.22);
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 3.4, 0, TAU);
      ctx.fill();
    }
    for (const b of this.ebullets) {
      ctx.fillStyle = "rgba(255,77,109,0.24)";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 3, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#FF5C7C";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#FFD9E1";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 0.45, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  drawParticles(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const p of this.particles) {
      const a = Math.max(0, p.life / p.max);
      if (p.kind === "ring") {
        ctx.strokeStyle = hexA(p.color, a * 0.9);
        ctx.lineWidth = p.width || 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, TAU);
        ctx.stroke();
      } else {
        ctx.fillStyle = hexA(p.color, a);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.4 + a * 0.6), 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawPlayer(ctx) {
    const p = this.player;
    // trail
    for (let i = p.trail.length - 1; i >= 0; i--) {
      const t = p.trail[i];
      const a = (1 - i / p.trail.length) * 0.28;
      ctx.fillStyle = hexA(this.skin.trail, a);
      ctx.beginPath();
      ctx.arc(t.x, t.y, p.r * (0.7 - i / p.trail.length * 0.5), 0, TAU);
      ctx.fill();
    }
    for (const g of this.ghosts) {
      const a = g.life / g.max;
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.rot);
      ctx.globalAlpha = a * 0.5;
      ctx.strokeStyle = this.skin.body;
      ctx.lineWidth = 2;
      this.bladePath(ctx, p.r);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(p.x, p.y);
    // invulnerability shimmer
    if (p.invuln > 0) {
      ctx.globalAlpha = 0.55 + Math.sin(performance.now() / 45) * 0.35;
      ctx.strokeStyle = "rgba(255,255,255,0.5)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, p.r + 8, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = "lighter";
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, p.r * 3.6);
    glow.addColorStop(0, hexA(this.skin.body, 0.55));
    glow.addColorStop(1, hexA(this.skin.trail, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, p.r * 3.6, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";

    ctx.rotate(p.rot);
    // engine flame
    const fl = 0.7 + Math.sin(performance.now() / 38) * 0.3;
    ctx.globalCompositeOperation = "lighter";
    const fg = ctx.createLinearGradient(0, p.r * 0.6, 0, p.r * 1.9 * fl);
    fg.addColorStop(0, hexA(this.skin.body, 0.85));
    fg.addColorStop(1, hexA(this.skin.trail, 0));
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-p.r * 0.3, p.r * 0.5);
    ctx.lineTo(0, p.r * (1.5 + fl * 0.55));
    ctx.lineTo(p.r * 0.3, p.r * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = this.skin.body;
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 1.4;
    this.bladePath(ctx, p.r);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = this.skin.core;
    ctx.beginPath();
    ctx.moveTo(0, -p.r * 0.62);
    ctx.lineTo(p.r * 0.26, p.r * 0.1);
    ctx.lineTo(-p.r * 0.26, p.r * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  bladePath(ctx, r) {
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.25);
    ctx.lineTo(r * 0.62, r * 0.35);
    ctx.lineTo(r * 0.2, r * 0.18);
    ctx.lineTo(0, r * 0.85);
    ctx.lineTo(-r * 0.2, r * 0.18);
    ctx.lineTo(-r * 0.62, r * 0.35);
    ctx.closePath();
  }

  drawFloats(ctx) {
    ctx.save();
    ctx.textAlign = "center";
    for (const f of this.floats) {
      const a = Math.min(1, f.life / f.max * 1.6);
      ctx.globalAlpha = a;
      const pop = f.life > f.max - 0.12 ? 1.25 : 1;
      ctx.font = `800 ${Math.round(f.size * pop)}px Inter, "Pretendard", system-ui, sans-serif`;
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      if (f.mult && f.mult >= 2) {
        ctx.font = `700 ${Math.round(f.size * 0.62)}px Inter, system-ui, sans-serif`;
        ctx.fillText(`x${f.mult}`, f.x, f.y - f.size * 0.95);
      }
    }
    ctx.restore();
  }

  drawBossBar(ctx) {
    const b = this.boss || this.enemies.find((e) => e.type === "boss");
    if (!b) return;
    const wdt = Math.min(this.w - 80, 420);
    const x = (this.w - wdt) / 2;
    const y = 22;
    ctx.save();
    ctx.fillStyle = "rgba(8,10,18,0.72)";
    ctx.fillRect(x - 3, y - 3, wdt + 6, 14);
    ctx.fillStyle = "rgba(255,59,92,0.92)";
    ctx.fillRect(x, y, wdt * Math.max(0, b.hp / b.maxHp), 8);
    ctx.restore();
  }
}

function hexA(hex, a) {
  const h = hex.replace("#", "");
  const v = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(v, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
