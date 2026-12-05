import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CONFIG, GAME_TYPES, sanitizeConfig, validateConfig, prizePercentages,
  totalWeight, rollPrize, tierForScore, defaultThresholds, buildEmbedSnippet,
  escapeHtml, clampInt, safeColor,
} from "../js/core.js";

test("three game types are offered", () => {
  assert.deepEqual(GAME_TYPES.map((g) => g.id), ["roulette", "catch", "runner"]);
});

test("defaults pass validation", () => {
  assert.deepEqual(validateConfig(DEFAULT_CONFIG), []);
});

test("brand and game are required", () => {
  const errs = validateConfig({ ...DEFAULT_CONFIG, brand: "   " });
  assert.ok(errs.some((e) => e.includes("브랜드명")));
  const errs2 = validateConfig({ ...DEFAULT_CONFIG, game: "pinball" });
  assert.ok(errs2.some((e) => e.includes("게임 종류")));
});

test("roulette needs at least two prizes and weights above zero", () => {
  const one = { ...DEFAULT_CONFIG, prizes: [{ name: "쿠폰", code: "A", weight: 1 }] };
  assert.ok(validateConfig(one).some((e) => e.includes("2개")));
  const zero = { ...DEFAULT_CONFIG, prizes: [{ name: "A", weight: 0 }, { name: "B", weight: 0 }] };
  assert.ok(validateConfig(zero).some((e) => e.includes("확률")));
});

test("CTAs and webhooks must be http(s)", () => {
  assert.ok(validateConfig({ ...DEFAULT_CONFIG, ctaUrl: "javascript:alert(1)" }).length > 0);
  assert.ok(validateConfig({ ...DEFAULT_CONFIG, webhookUrl: "ftp://x" }).length > 0);
  assert.equal(validateConfig({ ...DEFAULT_CONFIG, ctaUrl: "https://a.co" }).length, 0);
  assert.equal(validateConfig({ ...DEFAULT_CONFIG, ctaUrl: "tel:010-0000-0000" }).length, 0);
});

test("sanitize clamps numbers, lengths and colours", () => {
  const c = sanitizeConfig({
    ...DEFAULT_CONFIG,
    duration: 999,
    brand: "가".repeat(80),
    color: "red; background:url(x)",
    prizes: Array.from({ length: 20 }, (_, i) => ({ name: "p" + i, weight: i })),
  });
  assert.equal(c.duration, 60);
  assert.equal(c.brand.length, 40);
  assert.equal(c.color, DEFAULT_CONFIG.color);
  assert.equal(c.prizes.length, 8);
  assert.equal(sanitizeConfig({ ...DEFAULT_CONFIG, duration: 1 }).duration, 8);
});

test("sanitize only accepts data:image logos", () => {
  assert.equal(sanitizeConfig({ ...DEFAULT_CONFIG, logoImage: "https://evil/x.png" }).logoImage, "");
  assert.ok(sanitizeConfig({ ...DEFAULT_CONFIG, logoImage: "data:image/png;base64,AA" }).logoImage.startsWith("data:image"));
});

test("percentages sum to 100 and follow weights", () => {
  const p = [{ weight: 1 }, { weight: 3 }, { weight: 0 }];
  const pct = prizePercentages(p);
  assert.equal(Math.round(pct.reduce((a, b) => a + b, 0)), 100);
  assert.deepEqual(pct.map(Math.round), [25, 75, 0]);
  assert.equal(totalWeight(p), 4);
});

test("weighted roll lands in the configured buckets", () => {
  const prizes = [{ weight: 1 }, { weight: 1 }, { weight: 2 }];
  const counts = [0, 0, 0];
  let seed = 42;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = 0; i < 4000; i++) counts[rollPrize(prizes, rnd)]++;
  assert.ok(counts[2] > counts[0] && counts[2] > counts[1], JSON.stringify(counts));
  assert.ok(Math.abs(counts[0] / 4000 - 0.25) < 0.05, JSON.stringify(counts));
});

test("score tiers map best prize first", () => {
  const th = [12, 8, 4];
  assert.equal(tierForScore(20, th), 0);
  assert.equal(tierForScore(12, th), 0);
  assert.equal(tierForScore(9, th), 1);
  assert.equal(tierForScore(4, th), 2);
  assert.equal(tierForScore(0, th), 3);
  assert.deepEqual(defaultThresholds(4), [14, 10, 6]);
});

test("embed snippet is only produced for http urls and is escaped", () => {
  assert.equal(buildEmbedSnippet(""), "");
  assert.equal(buildEmbedSnippet("javascript:alert(1)"), "");
  const s = buildEmbedSnippet("https://a.co/game?x=1&y=2");
  assert.ok(s.startsWith("<iframe"));
  assert.ok(s.includes("&amp;y=2") || s.includes("&amp;amp;y=2"));
});

test("escapeHtml neutralises markup", () => {
  assert.equal(escapeHtml('<img src=x onerror="alert(1)">'),
    "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
});

test("helpers clamp and validate colours", () => {
  assert.equal(clampInt("12", 0, 10, 3), 10);
  assert.equal(clampInt("abc", 0, 10, 3), 3);
  assert.equal(safeColor("#12ABEF"), "#12ABEF");
  assert.equal(safeColor("rgb(0,0,0)", "#000"), "#000");
});
