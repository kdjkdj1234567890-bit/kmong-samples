'use strict';
/* MediBill Guard 판독 엔진 단위 테스트 — node --test */
const test = require('node:test');
const assert = require('node:assert/strict');
const MBG = require('../engine.js');

function preset(id) {
  return MBG.PRESETS.find((p) => p.id === id);
}
function run(id, gen = '4') {
  const p = preset(id);
  return MBG.diagnose({ specialty: p.specialty, generation: gen, items: p.items, dateLabel: '2026-12-10' });
}
function noSentenceDot(text, label) {
  const bad = String(text).split('\n').filter((line) => /\.\s*$/.test(line));
  assert.equal(bad.length, 0, label + ' 문장 끝 마침표: ' + JSON.stringify(bad.slice(0, 3)));
}

test('금액 파싱과 포맷', () => {
  assert.equal(MBG.parseMoney('1,234,000원'), 1234000);
  assert.equal(MBG.parseMoney(' 12,000 원 '), 12000);
  assert.equal(MBG.parseMoney(''), 0);
  assert.equal(MBG.parseMoney(-500), 0);
  assert.equal(MBG.parseMoney(null), 0);
  assert.equal(MBG.fmt(0), '0');
  assert.equal(MBG.fmt(9570000), '9,570,000');
  assert.equal(MBG.pct(0.152), '15.2%');
  assert.equal(MBG.pct(0.2), '20%');
});

test('항목명 매칭 — 괄호·접미어·과목 우선', () => {
  assert.equal(MBG.matchItem('임플란트(1개)', 'dental').id, 'implant');
  assert.equal(MBG.matchItem('뼈이식', 'dental').id, 'bone_graft');
  assert.equal(MBG.matchItem('지르코니아 크라운', 'dental').id, 'crown');
  assert.equal(MBG.matchItem('신경치료(치아 1개·3회)', 'dental').id, 'root_canal');
  assert.equal(MBG.matchItem('신경 재치료(비급여·1치아)', 'dental').id, 'root_canal_private');
  assert.equal(MBG.matchItem('비급여 신경치료', 'dental').id, 'root_canal_private');
  assert.equal(MBG.matchItem('도수치료 1회', 'rehab').id, 'manual');
  assert.equal(MBG.matchItem('체외충격파치료', 'rehab').id, 'eswt');
  assert.equal(MBG.matchItem('추나(복잡·1회)', 'kmed').id, 'chuna_complex');
  assert.equal(MBG.matchItem('추나(특수·1회)', 'kmed').id, 'chuna_special');
  assert.equal(MBG.matchItem('약침술', 'kmed').id, 'pharmacopuncture');
  assert.equal(MBG.matchItem('없는항목xyz', 'dental'), null);
});

test('샘플 1 — 치과: 과잉 2건·주의 2건·적정 1건', () => {
  const r = run('dental');
  assert.equal(r.totals.quoted, 9570000);
  assert.equal(r.totals.savings, 1450000);
  assert.equal(r.totals.fair, 8120000);
  assert.equal(r.totals.counts['과잉'], 2);
  assert.equal(r.totals.counts['주의'], 2);
  assert.equal(r.totals.counts['적정'], 1);
  const implant = r.rows.find((x) => x.itemId === 'implant');
  assert.equal(implant.level, '과잉');
  assert.equal(implant.savings, 1000000);
  assert.ok(implant.issues.some((i) => i.type === '시세 상한 초과'));
  const crown = r.rows.find((x) => x.itemId === 'crown');
  assert.equal(crown.level, '주의');
  assert.equal(crown.savings, 200000);
});

test('샘플 2 — 도수치료: 20회·10회 횟수 계산과 3대 비급여 한도', () => {
  const r = run('rehab');
  assert.equal(r.totals.quoted, 11000000);
  assert.equal(r.totals.savings, 1450000);
  const manual = r.rows.find((x) => x.itemId === 'manual');
  assert.equal(manual.quote, 6000000);
  assert.equal(manual.savings, 900000);
  assert.ok(r.insurance.caps.some((c) => c.label.includes('도수')));
  assert.equal(r.insurance.payoutLow, 5600000);
  assert.equal(r.insurance.payoutHigh, 5600000);
  assert.ok(r.checklist.some((c) => c.title.includes('10회 단위 효과 입증')));
});

test('샘플 3 — 피부과: 미용 시술 전액 면책', () => {
  const r = run('derm');
  assert.equal(r.totals.quoted, 7400000);
  assert.equal(r.totals.savings, 1200000);
  assert.equal(r.insurance.exemptTotal, 7400000);
  assert.equal(r.insurance.payoutLow, 0);
  assert.equal(r.insurance.payoutHigh, 0);
  assert.ok(r.rows.every((x) => x.item.cosmetic));
  assert.ok(r.checklist.some((c) => c.title.includes('미용 목적')));
});

test('샘플 4 — 한의원: 약침·한약·특수추나 판정', () => {
  const r = run('kmed');
  assert.equal(r.totals.quoted, 3700000);
  assert.equal(r.totals.savings, 630000);
  assert.equal(r.totals.counts['과잉'], 3);
  assert.equal(r.insurance.exemptTotal, 600000);
  const herbal = r.rows.find((x) => x.itemId === 'herbal');
  assert.equal(herbal.level, '과잉');
  assert.ok(herbal.flags.some((f) => f.type === '보장 제외'));
  assert.ok(r.checklist.some((c) => c.title.includes('한약')));
});

test('상한 경계 — 정확히 상한은 적정, 15% 초과는 과잉', () => {
  const exact = MBG.judgeRow({ name: '임플란트', unit: 2500000, qty: 1 }, 'dental');
  assert.equal(exact.level, '적정');
  assert.equal(exact.savings, 0);
  const near = MBG.judgeRow({ name: '임플란트', unit: 2875000, qty: 1 }, 'dental');
  assert.equal(near.level, '주의');
  assert.equal(near.savings, 375000);
  const over = MBG.judgeRow({ name: '임플란트', unit: 2875001, qty: 1 }, 'dental');
  assert.equal(over.level, '과잉');
  assert.equal(over.savings, 375001);
});

test('하한 미만 — 지나치게 싼 견적은 주의', () => {
  const low = MBG.judgeRow({ name: '임플란트', unit: 500000, qty: 1 }, 'dental');
  assert.equal(low.level, '주의');
  assert.ok(low.issues.some((i) => i.type === '시세 하한 미만'));
  assert.equal(low.savings, 0);
});

test('시세 없는 항목은 미확인으로 남고 보상 판단에서 빠짐', () => {
  const r = MBG.diagnose({ specialty: 'dental', generation: '4', items: [{ name: '알 수 없는 시술', unit: 900000, qty: 1 }] });
  assert.equal(r.rows[0].level, '미확인');
  assert.equal(r.totals.savings, 0);
  assert.equal(r.insurance.pendingTotal, 900000);
  assert.equal(r.insurance.payoutHigh, 0);
  assert.ok(r.insurance.notes.some((n) => n.includes('미확인')));
});

test('횟수 초과 — 세션 경고와 횟수 곱 절감액', () => {
  const row = MBG.judgeRow({ name: '도수치료', unit: 300000, qty: 60 }, 'rehab');
  assert.equal(row.level, '과잉');
  assert.equal(row.quote, 18000000);
  assert.equal(row.savings, 2700000);
  assert.ok(row.issues.some((i) => i.type === '과다 횟수'));
  assert.ok(row.flags.some((f) => f.type === '10회 단위 입증'));
});

test('실손 세대별 — 같은 임플란트 300만원의 보상 차이', () => {
  const items = [{ name: '임플란트(1개)', unit: 3000000, qty: 1 }];
  const g1 = MBG.diagnose({ specialty: 'dental', generation: '1', items }).insurance;
  const g2 = MBG.diagnose({ specialty: 'dental', generation: '2', items }).insurance;
  const g3 = MBG.diagnose({ specialty: 'dental', generation: '3', items }).insurance;
  const g4 = MBG.diagnose({ specialty: 'dental', generation: '4', items }).insurance;
  assert.deepEqual([g1.payoutLow, g1.payoutHigh], [2400000, 3000000]);
  assert.deepEqual([g2.payoutLow, g2.payoutHigh], [2400000, 2700000]);
  assert.deepEqual([g3.payoutLow, g3.payoutHigh], [2100000, 2400000]);
  assert.deepEqual([g4.payoutLow, g4.payoutHigh], [140000, 140000]);
});

test('4세대 통원 1회 20만원 한도 — 고액 단일 치료', () => {
  const r = MBG.diagnose({ specialty: 'dental', generation: '4', items: [{ name: '임플란트', unit: 3000000, qty: 1 }] });
  assert.equal(r.insurance.payoutLow, 140000);
  assert.ok(r.checklist.some((c) => c.title.includes('통원 1회당 20만원 한도')));
});

test('3세대 3대 비급여 50회 한도 — 60회 도수치료는 세션 캡', () => {
  const r = MBG.diagnose({ specialty: 'rehab', generation: '3', items: [{ name: '도수치료', unit: 100000, qty: 60 }] });
  assert.ok(r.insurance.caps.some((c) => c.detail.includes('50회')));
  assert.ok(r.insurance.payoutHigh < 60 * 70000);
});

test('급여 항목 — 비급여 전환 의심 플래그와 체크리스트', () => {
  const r = MBG.diagnose({ specialty: 'dental', generation: '4', items: [{ name: '신경치료', unit: 500000, qty: 1 }] });
  const row = r.rows[0];
  assert.equal(row.level, '과잉');
  assert.ok(row.flags.some((f) => f.type === '급여 항목'));
  assert.ok(r.checklist.some((c) => c.title.includes('급여 항목 본인부담')));
});

test('합계 불변식 — 적정액 = 견적 - 절감, 절감은 음수 없음', () => {
  ['dental', 'rehab', 'derm', 'kmed'].forEach((id) => {
    const r = run(id);
    assert.equal(r.totals.fair, r.totals.quoted - r.totals.savings);
    assert.ok(r.totals.savings >= 0);
    assert.equal(r.totals.counts['과잉'] + r.totals.counts['주의'] + r.totals.counts['적정'] + r.totals.counts['미확인'], r.rows.length);
  });
});

test('리포트 — 핵심 수치 포함, 문장 끝 마침표 없음', () => {
  const r = run('dental');
  assert.ok(r.report.includes('9,570,000원'));
  assert.ok(r.report.includes('1,450,000원'));
  assert.ok(r.report.includes('과다 청구 추정'));
  assert.ok(r.report.includes('4세대'));
  assert.ok(r.report.includes('체크리스트'));
  noSentenceDot(r.report, '리포트');
});

test('병원 확인 문구 — 과잉·주의 항목 포함, 마침표 없음', () => {
  const r = run('dental');
  assert.ok(r.script.includes('임플란트'));
  assert.ok(r.script.includes('크라운'));
  assert.ok(r.script.includes('세부내역서'));
  noSentenceDot(r.script, '확인 문구');
});

test('UI 문구 전수 — 카탈로그·프리셋·체크리스트·보험 안내 마침표 없음', () => {
  MBG.CATALOG.forEach((c) => {
    noSentenceDot(c.basis || '', c.id + ' basis');
    noSentenceDot(c.note || '', c.id + ' note');
  });
  MBG.PRESETS.forEach((p) => {
    noSentenceDot(p.title, p.id + ' title');
    noSentenceDot(p.sub, p.id + ' sub');
  });
  MBG.SPECIALTIES.forEach((s) => noSentenceDot(s.short, s.id + ' short'));
  Object.values(MBG.GENERATIONS).forEach((g) => {
    noSentenceDot(g.summary, g.id + ' summary');
  });
  ['dental', 'rehab', 'derm', 'kmed'].forEach((id) => {
    const r = run(id);
    r.checklist.forEach((c) => noSentenceDot(c.detail, id + ' checklist'));
    r.insurance.notes.forEach((n) => noSentenceDot(n, id + ' insurance note'));
    r.rows.forEach((row) => {
      row.issues.forEach((i) => noSentenceDot(i.detail, id + ' issue'));
      row.flags.forEach((f) => noSentenceDot(f.detail, id + ' flag'));
    });
  });
});

test('결정성 — 같은 입력은 같은 결과', () => {
  const a = run('dental');
  const b = run('dental');
  assert.equal(a.report, b.report);
  assert.equal(a.totals.savings, b.totals.savings);
  assert.equal(a.insurance.payoutHigh, b.insurance.payoutHigh);
});
