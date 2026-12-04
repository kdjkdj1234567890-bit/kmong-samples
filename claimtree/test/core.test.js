/* CLAIMTREE 규칙 엔진 단위 테스트 — node --test test/ */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../assets/core.js');

const codes = (r) => r.issues.map((i) => i.code + (i.claim ? ':' + i.claim : ''));

test('파서: 【청구항 N】 형식에서 항을 분리한다', () => {
  const claims = C.parseClaims(C.SAMPLES.broken.text);
  assert.deepEqual(claims.map((c) => c.no), [1, 2, 3, 4, 5, 6, 7, 9]);
  assert.ok(claims[0].body.startsWith('하나 이상의 센서로부터'));
  assert.ok(claims[1].body.startsWith('제1항에 있어서'));
});

test('파서: "1." 형식과 【청구범위】 밖의 설명을 무시한다', () => {
  const text = [
    '【명세서】',
    '【발명의 설명】',
    '본 발명은 진단 방법에 관한 것이다.',
    '【청구범위】',
    '1. 진동 신호를 수신하는 단계를 포함하는 진단 방법.',
    '2. 제1항에 있어서, 상기 진동 신호는 1kHz로 수집되는 진단 방법.',
    '【요약서】',
    '1. 요약 내용입니다.'
  ].join('\n');
  const claims = C.parseClaims(text);
  assert.deepEqual(claims.map((c) => c.no), [1, 2]);
});

test('파서: 영어 청구항 인용도 읽는다', () => {
  const text = [
    '1. A method comprising receiving a vibration signal.',
    '2. The method of claim 1, wherein the signal is sampled at 1 kHz.',
    '3. The method according to claim 1 or 2, wherein the model is a CNN.'
  ].join('\n');
  const r = C.analyze(text);
  assert.equal(r.stats.total, 3);
  assert.equal(r.claims[2].refs.length, 2);
  assert.equal(r.stats.independent, 1);
});

test('규칙: 택일적이지 않은 다중 인용을 오류로 잡는다 (시행령 §5⑤)', () => {
  const r = C.analyze(C.SAMPLES.broken.text);
  const hit = r.issues.find((i) => i.code === 'E05');
  assert.ok(hit, 'E05가 있어야 한다');
  assert.equal(hit.claim, 3);
});

test('규칙: 다중 인용항이 다중 인용항을 인용하면 오류 (시행령 §5⑥)', () => {
  const r = C.analyze(C.SAMPLES.broken.text);
  const hit = r.issues.find((i) => i.code === 'E06');
  assert.ok(hit, 'E06이 있어야 한다');
  assert.equal(hit.claim, 5);
});

test('규칙: 후행 항 인용과 번호 누락 (시행령 §5⑦⑧)', () => {
  const r = C.analyze(C.SAMPLES.broken.text);
  assert.ok(r.issues.some((i) => i.code === 'E08' && i.claim === 7));
  assert.ok(r.issues.some((i) => i.code === 'E01' && i.claim === 9));
});

test('규칙: 정리된 초안은 오류 0', () => {
  const r = C.analyze(C.SAMPLES.clean.text);
  assert.equal(r.stats.total, 10);
  assert.equal(r.stats.errors, 0, JSON.stringify(codes(r)));
  assert.equal(r.stats.independent, 2);
  assert.equal(r.stats.multi, 3);
  assert.ok(r.stats.score >= 90);
});

test('규칙: 존재하지 않는 항 인용', () => {
  const r = C.analyze('【청구항 1】 장치.\n【청구항 2】 제5항에 있어서, 상기 장치는 센서를 포함하는 장치.');
  assert.ok(r.issues.some((i) => i.code === 'E04'));
});

test('규칙: 청구항 1이 종속항이면 오류', () => {
  const r = C.analyze('【청구항 1】 제2항에 있어서, 상기 장치는 센서를 포함하는 장치.\n【청구항 2】 센서를 포함하는 장치.');
  assert.ok(r.issues.some((i) => i.code === 'E02'));
  assert.ok(r.issues.some((i) => i.code === 'E08'));
});

test('규칙: 불명확 표현·명세서 참조를 주의로 잡는다', () => {
  const r = C.analyze('【청구항 1】 도면에 도시된 바와 같이 약 10 내지 20개의 센서 등을 포함하는 장치.');
  assert.ok(r.issues.some((i) => i.code === 'W03'));
  assert.ok(r.issues.some((i) => i.code === 'W04'));
});

test('관납료: 10항 전자출원 = 출원 46,000 / 심사 676,000 / 3년 등록 399,000', () => {
  const f = C.computeFees(10, { filing: 'electronic' });
  assert.equal(f.gross.filing, 46000);
  assert.equal(f.gross.exam, 166000 + 51000 * 10);
  assert.equal(f.gross.reg3, (13000 + 12000 * 10) * 3);
  assert.equal(f.gross.total, 1121000);
});

test('관납료: 19~29세 개인 85% 감경', () => {
  const f = C.computeFees(10, { discount: 'young' });
  assert.equal(f.net.filing, 6900);
  assert.equal(f.net.exam, 101400);
  assert.equal(f.net.reg3, 59850);
  assert.equal(f.net.total, 168150);
});

test('관납료: 청구항 1항당 증분은 감경 전 87,000원', () => {
  const a = C.computeFees(5, {});
  const b = C.computeFees(6, {});
  assert.equal(b.gross.total - a.gross.total, 87000);
  assert.equal(C.computeFees(6, {}).marginalPerClaim.gross, 87000);
  assert.equal(C.computeFees(6, { discount: 'young' }).marginalPerClaim.net, 13050);
});

test('관납료: 서면출원 20면 초과 가산', () => {
  const f = C.computeFees(8, { filing: 'paper', pages: 24 });
  assert.equal(f.gross.filing, 66000 + 4 * 1000);
});

test('보정 비교: 삭제·수정을 구분한다', () => {
  const d = C.diffClaims(C.SAMPLES.revisionBefore.text, C.SAMPLES.revisionAfter.text);
  assert.equal(d.beforeCount, 10);
  assert.equal(d.afterCount, 8);
  assert.equal(d.removed.length, 2);
  assert.equal(d.added.length, 0);
  assert.ok(d.modified.length >= 1);
  assert.ok(d.renumbered.length >= 1, '번호 재부여 추적');
});

test('요약문 생성', () => {
  const r = C.analyze(C.SAMPLES.clean.text);
  const s = C.summarize(r, C.computeFees(10, {}));
  assert.match(s, /청구항 구조 점검 결과/);
  assert.match(s, /1,121,000원/);
});
