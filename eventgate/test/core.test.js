const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../assets/core.js');

test('요강 파싱: 글자수·해시태그·태그 인원·금지어·마감', () => {
  const r = E.parseRequirements(E.SAMPLES.rules.text);
  assert.equal(r.minLen, 50);
  assert.equal(r.maxLen, 200);
  assert.equal(r.spaceMode, 'include');
  assert.deepEqual(r.hashtags.sort(), ['#신제품출시', '#우리브랜드이벤트'].sort());
  assert.equal(r.mentions, 2);
  assert.ok(r.banned.includes('최고'));
  assert.ok(r.banned.some((b) => b.includes('100%')));
  assert.equal(r.deadline, '2026-12-10');
  assert.equal(r.follow, true);
  assert.equal(r.like, true);
  assert.equal(r.save, true);
});

test('요강 파싱: 공백 제외 기준', () => {
  const r = E.parseRequirements('댓글 30자 이상 100자 이내로 작성해 주세요. 공백 제외.');
  assert.equal(r.minLen, 30);
  assert.equal(r.maxLen, 100);
  assert.equal(r.spaceMode, 'exclude');
});

test('검수: 정상 답변은 실격 위험 없음', () => {
  const req = E.parseRequirements(E.SAMPLES.rules.text);
  const r = E.checkAnswer(E.SAMPLES.goodAnswer.text, req);
  assert.equal(r.errors, 0, JSON.stringify(r.issues));
  assert.equal(r.disqualified, false);
  assert.ok(r.metrics.charsWith >= 50);
  assert.equal(r.metrics.hashtags, 2);
  assert.equal(r.metrics.mentions, 2);
});

test('검수: 금지어·개인정보·해시태그 누락·글자수 미달', () => {
  const req = E.parseRequirements(E.SAMPLES.rules.text);
  const r = E.checkAnswer(E.SAMPLES.badAnswer.text, req);
  const codes = r.issues.map((i) => i.code);
  assert.ok(codes.includes('L01'), '글자수');
  assert.ok(codes.includes('L03'), '필수 해시태그');
  assert.ok(codes.includes('L08'), '금지어');
  assert.ok(codes.includes('L10'), '개인정보');
  assert.equal(r.disqualified, true);
  assert.ok(r.score < 60);
});

test('기대값: 확률·기대값·분당 기대값 정렬', () => {
  const ev = E.computeEV(E.SAMPLES.events);
  assert.equal(ev.count, 5);
  const first = ev.ranked[0];
  assert.equal(first.name, '커피 기프티콘 댓글 이벤트');
  const earbuds = ev.rows.find((r) => r.name === '무선이어폰 추첨');
  assert.ok(Math.abs(earbuds.ev - 129000 * (5 / 8400)) < 0.01);
  assert.ok(ev.totalEV > 0);
});

test('기대값: 마감 D-day 계산', () => {
  const d = E.daysUntil('2026-12-10');
  assert.equal(typeof d, 'number');
  assert.equal(E.daysUntil(''), null);
});

test('원장: URL 정규화가 쿼리·www를 제거한다', () => {
  assert.equal(E.normalizeUrl('https://www.instagram.com/p/ABC123/?igsh=xyz'), 'instagram.com/p/ABC123');
  assert.equal(E.normalizeUrl('http://m.brand.co.kr/event/1/'), 'brand.co.kr/event/1');
});

test('원장: 제목이 같으면 다른 링크라도 중복으로 묶는다', () => {
  const rows = E.parseLedger(E.SAMPLES.ledger);
  assert.equal(rows.length, 5);
  const dups = E.findDuplicates(rows, []);
  assert.ok(dups.length >= 2, '중복 그룹 2개 이상');
  const sizes = dups.map((g) => g.items.length).sort();
  assert.deepEqual(sizes, [2, 2], '무선이어폰 2건 + 커피 2건');
});

test('원장: 기존 원장과의 충돌도 표시', () => {
  const saved = E.parseLedger('인스타그램\t무선이어폰 추첨\t2026-12-01\thttps://instagram.com/p/ABC123/');
  const rows = E.parseLedger('인스타그램\t무선이어폰 추첨 이벤트\t2026-12-02\thttps://www.instagram.com/p/ABC123/?utm=1');
  const dups = E.findDuplicates(rows, saved);
  assert.equal(dups.length, 1);
  assert.equal(dups[0].items.length, 2);
  assert.ok(dups[0].items.some((i) => i.source === 'saved'));
});

test('원장 통계', () => {
  const s = E.ledgerStats(E.parseLedger(E.SAMPLES.ledger));
  assert.equal(s.total, 5);
  assert.equal(s.byPlatform['인스타그램'], 3);
});
