'use strict';
/* AutoBill Guard 진단 엔진 단위 테스트 — node --test */
const test = require('node:test');
const assert = require('node:assert/strict');
const ABG = require('../engine.js');

function sum(rows, k) { return rows.reduce((a, r) => a + r[k], 0); }
function sample(id) { return ABG.SAMPLES.find(s => s.id === id); }

test('금액 파싱과 포맷', () => {
  assert.equal(ABG.parseMoney('1,234,000원'), 1234000);
  assert.equal(ABG.parseMoney(''), 0);
  assert.equal(ABG.parseMoney(-500), 0);
  assert.equal(ABG.parseMoney('12,000 원'), 12000);
  assert.equal(ABG.fmt(1234000), '1,234,000');
  assert.equal(ABG.fmt(0), '0');
});

test('항목명 매칭 — 괄호·앞뒤 구분', () => {
  assert.equal(ABG.matchItem('엔진오일 교환').id, 'engine_oil');
  assert.equal(ABG.matchItem('엔진오일 필터').id, 'oil_filter');
  assert.equal(ABG.matchItem('브레이크 패드(앞)').id, 'pad_front');
  assert.equal(ABG.matchItem('브레이크 패드(뒤)').id, 'pad_rear');
  assert.equal(ABG.matchItem('브레이크 디스크(뒤)').id, 'rotor_rear');
  assert.equal(ABG.matchItem('로어암 교체(좌)').id, 'lower_arm');
  assert.equal(ABG.matchItem('미션오일 교환').id, 'mission_oil');
  assert.equal(ABG.matchItem('오일교환').id, 'engine_oil');
  assert.equal(ABG.matchItem('없는항목xyz'), null);
});

test('샘플 1 — 엔진오일 + 첨가제: 첨가제 3종 전액 과잉', () => {
  const s = sample('oil');
  const r = ABG.diagnose({ vehicle: s.vehicle, venue: s.venue, items: s.items });
  assert.equal(r.totals.quoted, 434000);
  assert.equal(r.totals.savings, 253100);
  assert.equal(r.totals.fair, 180900);
  assert.equal(r.totals.counts['과잉'], 4);
  assert.equal(r.totals.counts['정상'], 1);
  const add = r.rows.filter(x => ['엔진 플러싱', '연료첨가제', '인젝터 클리너'].includes(x.name));
  add.forEach(x => {
    assert.equal(x.level, '과잉');
    assert.equal(x.savings, x.quote, x.name + ' 전액 절감이어야 함');
    assert.ok(x.issues.some(i => i.type === '불필요 첨가제'));
  });
  // 정상 항목은 절감 0
  const filt = r.rows.find(x => x.name === '엔진오일 필터');
  assert.equal(filt.level, '정상');
  assert.equal(filt.savings, 0);
});

test('샘플 2 — 브레이크: 로터 과다 부품가 + 공임 중복', () => {
  const s = sample('brake');
  const r = ABG.diagnose({ vehicle: s.vehicle, venue: s.venue, items: s.items });
  assert.equal(r.totals.quoted, 1055000);
  assert.equal(r.totals.fair, 630000);
  assert.equal(r.totals.savings, 425000);
  const rotor = r.rows.find(x => x.name === '브레이크 디스크(앞)');
  assert.equal(rotor.level, '과잉');
  assert.ok(rotor.issues.some(i => i.type === '과다 부품가'));
  assert.ok(rotor.issues.some(i => i.type === '과다 공임'));
  assert.ok(rotor.issues.some(i => i.type === '중복 공임'));
  const cleaner = r.rows.find(x => x.name === '브레이크 클리너');
  assert.equal(cleaner.savings, cleaner.quote);
  // 절감 합계가 행별 합과 일치 (이중 계산 없음)
  assert.equal(r.totals.savings, sum(r.rows, 'savings'));
  assert.ok(r.totals.quoted - r.totals.savings === r.totals.fair);
});

test('샘플 3 — 하체: 공임 중복만 정확히 잡는다', () => {
  const s = sample('suspension');
  const r = ABG.diagnose({ vehicle: s.vehicle, venue: s.venue, items: s.items });
  assert.equal(r.totals.quoted, 870000);
  assert.equal(r.totals.savings, 132000);
  assert.equal(r.totals.fair, 738000);
  assert.equal(r.totals.counts['정상'], 3);
  assert.equal(r.totals.counts['과잉'], 4);
  const ball = r.rows.filter(x => x.name.indexOf('볼조인트') === 0);
  assert.equal(ball.length, 2);
  ball.forEach(x => {
    assert.equal(x.level, '과잉');
    assert.ok(x.issues.some(i => i.type === '중복 공임'));
    assert.ok(x.savings > 0);
  });
  const align = r.rows.find(x => x.name === '휠얼라인먼트');
  assert.equal(align.level, '정상');
  assert.equal(r.totals.savingsPct, 15);
});

test('차종·기준이 바뀌면 적정가와 절감액이 달라진다', () => {
  const s = sample('brake');
  const general = ABG.diagnose({ vehicle: 'suv', venue: 'general', items: s.items });
  const dealer = ABG.diagnose({ vehicle: 'suv', venue: 'dealer', items: s.items });
  assert.equal(general.vehicle.rate, 38000);
  assert.equal(dealer.vehicle.rate, 38000);
  assert.ok(dealer.totals.fair > general.totals.fair, '서비스센터 기준이 적정가가 높아야 함');
  assert.ok(dealer.totals.savings < general.totals.savings, '서비스센터 기준은 절감액이 줄어야 함');
  const light = ABG.diagnose({ vehicle: 'light', venue: 'general', items: [{ name: '엔진오일 교환', parts: 50000, labor: 20000, qty: 1 }] });
  const imp = ABG.diagnose({ vehicle: 'imported', venue: 'general', items: [{ name: '엔진오일 교환', parts: 50000, labor: 20000, qty: 1 }] });
  assert.ok(imp.rows[0].ref.partsMax > light.rows[0].ref.partsMax);
});

test('수량 계산 — 부품가만 수량 곱, 공임은 행 단위', () => {
  const r = ABG.diagnose({
    vehicle: 'compact', venue: 'general',
    items: [{ name: '타이어 교체', parts: 100000, labor: 30000, qty: 4 }]
  });
  assert.equal(r.rows[0].quote, 430000);
  assert.equal(r.rows[0].ref.laborMax, Math.round(0.5 * 4 * 33000));
});

test('알 수 없는 항목은 미확인으로 두고 절감액을 만들지 않는다', () => {
  const r = ABG.diagnose({
    vehicle: 'compact', venue: 'general',
    items: [{ name: '알 수 없는 공사', parts: 500000, labor: 100000, qty: 1 }]
  });
  assert.equal(r.rows[0].level, '미확인');
  assert.equal(r.rows[0].savings, 0);
  assert.equal(r.totals.savings, 0);
  assert.equal(r.totals.quoted, 600000);
  assert.equal(r.hasUnknown, true);
});

test('빈 입력과 공백 항목에서 터지지 않는다', () => {
  const r = ABG.diagnose({ items: [] });
  assert.equal(r.totals.quoted, 0);
  assert.equal(r.totals.savings, 0);
  assert.equal(r.rows.length, 0);
  assert.ok(r.script.indexOf('안녕하세요') === 0);
  const r2 = ABG.diagnose({ items: [{ name: '  ', parts: '', labor: '' }] });
  assert.equal(r2.rows.length, 1);
  assert.equal(r2.totals.quoted, 0);
});

test('확인 문구 — 과잉 항목만 질문으로, 마침표로 끝나지 않는다', () => {
  const s = sample('oil');
  const r = ABG.diagnose({ vehicle: s.vehicle, venue: s.venue, items: s.items });
  assert.ok(r.questions.length >= 4);
  assert.ok(r.questions.every(q => /[?요다]$/.test(q)), '질문은 물음표나 요체로 끝나야 함');
  const lines = r.script.split('\n');
  lines.forEach(l => assert.ok(!/\.$/.test(l.trim()), '마침표로 끝나는 줄: ' + l));
  assert.ok(r.script.includes('청구 합계'));
  assert.ok(r.script.includes('참고 적정 상한'));
  assert.ok(r.script.includes('감사합니다'));
});

test('정상 견적은 질문 없이 정상 문구', () => {
  const r = ABG.diagnose({
    vehicle: 'compact', venue: 'general',
    items: [{ name: '엔진오일 필터', parts: 12000, labor: 5000, qty: 1 }]
  });
  assert.equal(r.totals.savings, 0);
  assert.equal(r.questions.length, 0);
  assert.ok(r.script.includes('별도 확인 요청은 없습니다'));
});

test('첨가제와 오일 교환이 같이 있으면 첨가제만 과잉 처리', () => {
  const r = ABG.diagnose({
    vehicle: 'compact', venue: 'general',
    items: [
      { name: '엔진오일 교환', parts: 60000, labor: 25000, qty: 1 },
      { name: '엔진 플러싱', parts: 35000, labor: 25000, qty: 1 }
    ]
  });
  assert.equal(r.rows[0].level, '정상');
  assert.equal(r.rows[1].level, '과잉');
  assert.equal(r.totals.savings, 60000);
});

test('절감액은 청구액을 넘지 않고 음수가 없다', () => {
  const r = ABG.diagnose({
    vehicle: 'imported', venue: 'general',
    items: [{ name: '엔진오일 교환', parts: 1000, labor: 1000, qty: 1 }]
  });
  assert.ok(r.totals.savings >= 0);
  assert.ok(r.totals.fair <= r.totals.quoted);
  r.rows.forEach(x => { assert.ok(x.savings >= 0); assert.ok(x.fair >= 0); });
});
