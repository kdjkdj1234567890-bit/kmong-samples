import test from "node:test";
import assert from "node:assert/strict";
import {
  clamp, comboMultiplier, scoreFor, xpToNext, spawnTable, spawnInterval, pickWeighted,
  applyUpgrade, rollOffers, baseStats, UPGRADES, registerKill, addXp, createRun,
  unlockedSkins, nextSkin, formatScore, timeBonus, ENEMIES, ROUND_SECONDS, normalizeWeights, rollPrize,
} from "../js/core.js";

test("clamp keeps values inside the arena bounds", () => {
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(42, 0, 10), 10);
  assert.equal(clamp(7, 0, 10), 7);
});

test("combo multiplier steps up every 4 kills and caps at 5x", () => {
  assert.equal(comboMultiplier(0), 1);
  assert.equal(comboMultiplier(3), 1);
  assert.equal(comboMultiplier(4), 1.5);
  assert.equal(comboMultiplier(8), 2);
  assert.equal(comboMultiplier(12), 2.5);
  assert.equal(comboMultiplier(400), 5);
});

test("scoreFor rounds base score times multiplier", () => {
  assert.equal(scoreFor(100, 1), 100);
  assert.equal(scoreFor(150, 1.5), 225);
  assert.equal(scoreFor(220, 2.5), 550);
});

test("xp curve grows and never stalls", () => {
  assert.equal(xpToNext(1), 6);
  assert.equal(xpToNext(2), 8);
  assert.ok(xpToNext(10) > xpToNext(9));
});

test("enemy waves unlock dashers and spitters over time, boss is never random", () => {
  const early = spawnTable(0).map((e) => e.type);
  assert.deepEqual(early, ["grunt"]);
  const mid = spawnTable(12).map((e) => e.type);
  assert.ok(mid.includes("dasher"));
  assert.ok(!mid.includes("spitter"));
  const late = spawnTable(40).map((e) => e.type);
  assert.ok(late.includes("spitter"));
  assert.ok(late.includes("tank"));
  assert.ok(!late.includes("boss"));
});

test("spawn interval tightens but floors at 0.42s", () => {
  assert.ok(spawnInterval(0) > spawnInterval(30));
  assert.ok(spawnInterval(30) > spawnInterval(59));
  assert.equal(spawnInterval(1000), 0.42);
});

test("pickWeighted honours weights and always returns a valid type", () => {
  const table = [{ type: "a", w: 1 }, { type: "b", w: 0 }];
  for (let i = 0; i < 50; i++) assert.equal(pickWeighted(table, () => Math.random()), "a");
  const table2 = [{ type: "a", w: 50 }, { type: "b", w: 50 }];
  assert.equal(pickWeighted(table2, () => 0.1), "a");
  assert.equal(pickWeighted(table2, () => 0.9), "b");
  assert.equal(pickWeighted(table2, () => 1), "b");
});

test("applying an upgrade changes the intended stat and stops at max", () => {
  const s = baseStats();
  applyUpgrade(s, "dmg");
  assert.equal(s.damage, 3);
  for (let i = 0; i < 10; i++) applyUpgrade(s, "dmg");
  const cap = UPGRADES.find((u) => u.id === "dmg").max;
  assert.equal(s.damage, 2 + cap);
  assert.equal(s.taken.dmg, cap);
});

test("max hp upgrade raises the ceiling and heals one", () => {
  const s = baseStats();
  s.hp = 1;
  applyUpgrade(s, "maxhp");
  assert.equal(s.maxHp, 4);
  assert.equal(s.hp, 2);
});

test("fire rate and dash upgrades stay within sane limits", () => {
  const s = baseStats();
  for (let i = 0; i < 5; i++) applyUpgrade(s, "rate");
  assert.ok(s.fireInterval >= 0.1 && s.fireInterval < 0.42);
  for (let i = 0; i < 3; i++) applyUpgrade(s, "dash");
  assert.ok(s.dashCd >= 0.5);
  assert.equal(s.dashDamage, 3 + 6);
});

test("offers are three distinct affordable upgrades", () => {
  const s = baseStats();
  const offers = rollOffers(s, () => 0.25);
  assert.equal(offers.length, 3);
  assert.equal(new Set(offers.map((o) => o.id)).size, 3);

  const maxed = baseStats();
  for (const u of UPGRADES) maxed.taken[u.id] = u.max;
  assert.equal(rollOffers(maxed).length, 0);

  const oneLeft = baseStats();
  for (const u of UPGRADES) if (u.id !== "orb") oneLeft.taken[u.id] = u.max;
  assert.deepEqual(rollOffers(oneLeft).map((o) => o.id), ["orb"]);
});

test("kills build a combo chain and break when too slow", () => {
  const run = createRun();
  run.t = 1;
  registerKill(run, "grunt");
  assert.equal(run.chain, 1);
  assert.equal(run.score, 100);
  run.t = 2;
  registerKill(run, "grunt");
  assert.equal(run.chain, 2);
  run.t = 10;
  registerKill(run, "grunt");
  assert.equal(run.chain, 1);
  assert.equal(run.bestChain, 2);
});

test("combo multiplier is applied to kill score", () => {
  const run = createRun();
  run.t = 1;
  for (let i = 0; i < 4; i++) {
    run.t = 1 + i * 0.4;
    registerKill(run, "grunt");
  }
  // 4th kill lands on chain 4 -> x1.5
  assert.equal(run.score, 100 + 100 + 100 + 150);
});

test("xp levels multiple times and queues one choice per level", () => {
  const run = createRun();
  addXp(run, xpToNext(1) + xpToNext(2) + 1);
  assert.equal(run.level, 3);
  assert.equal(run.pendingLevels, 2);
  assert.equal(run.xp, 1);
});

test("skins unlock by lifetime kills", () => {
  assert.equal(unlockedSkins(0).length, 1);
  assert.equal(unlockedSkins(120).length, 2);
  assert.equal(unlockedSkins(99999).length, 6);
  assert.equal(nextSkin(0).id, "ember");
  assert.equal(nextSkin(99999), null);
});

test("score formatting and end bonus", () => {
  assert.equal(formatScore(0), "0");
  assert.equal(formatScore(1234567), "1,234,567");
  assert.equal(timeBonus(0), 0);
  assert.equal(timeBonus(30), 600);
  assert.equal(ROUND_SECONDS, 60);
});

test("enemy damage values are non-zero and boss is the beefiest", () => {
  assert.ok(ENEMIES.grunt.hp > 0 && ENEMIES.tank.hp > ENEMIES.grunt.hp);
  assert.ok(ENEMIES.boss.hp > ENEMIES.tank.hp * 5);
});

test("brand prize weights normalise and roll within the right bucket", () => {
  const prizes = [{ weight: 1 }, { weight: 3 }, { weight: 0 }];
  assert.deepEqual(normalizeWeights(prizes), [0.25, 0.75, 0]);
  assert.equal(rollPrize(prizes, () => 0.1), 0);
  assert.equal(rollPrize(prizes, () => 0.5), 1);
  assert.equal(rollPrize(prizes, () => 0.999), 1);
  // zero-total falls back to the last prize instead of NaN
  assert.equal(rollPrize([{ weight: 0 }, { weight: 0 }], () => 0.5), 1);
});
