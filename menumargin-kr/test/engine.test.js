/* MenuMargin KR 계산 엔진 단위 테스트 — node test/engine.test.js */
const assert = require('assert');
const MM = require('../engine.js');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.log('FAIL ' + name + ' — ' + e.message); }
}
function eq(a, b, msg) { assert.strictEqual(a, b, msg || (a + ' ≠ ' + b)); }
function near(a, b, tol, msg) { assert.ok(Math.abs(a - b) <= tol, msg || (a + ' ≉ ' + b)); }

const st = MM.defaultState();
const hall = MM.findChannel(st, 'hall');
const baemin = MM.findChannel(st, 'baemin');
const mara = MM.findMenu(st, 'm-maratang');
const amer = MM.findMenu(st, 'm-americano');
const donk = MM.findMenu(st, 'm-donkatsu');
const croffle = MM.findMenu(st, 'm-croffle');

/* ── 원가 합산 ── */
test('아메리카노 식자재 원가 779원', () => eq(MM.menuFoodCost(amer), 779));
test('마라탕 식자재 원가 5,910원', () => eq(MM.menuFoodCost(mara), 5910));
test('돈까스 세트 식자재 원가 5,720원', () => eq(MM.menuFoodCost(donk), 5720));
test('일괄 입력 모드 원가', () => {
  const m = { mode: 'lump', lumpCost: 3200, items: [{ qty: 1, unitCost: 999 }] };
  eq(MM.menuFoodCost(m), 3200);
});
test('레시피 수량 0·음수는 0으로 처리', () => {
  const m = { mode: 'items', items: [{ qty: -3, unitCost: 100 }, { qty: 2, unitCost: 50 }] };
  eq(MM.menuFoodCost(m), 100);
});

/* ── 홀 판매 ── */
const hAmer = MM.computeChannel(amer, hall, st.shop);
test('홀 아메리카노 부가세 제외 매출 4,091원', () => eq(hAmer.supply, 4091));
test('홀 아메리카노 결제수수료 68원(1.5%)', () => eq(hAmer.payment, 68));
test('홀은 중개이용료·배달비 0', () => { eq(hAmer.broker, 0); eq(hAmer.delivery, 0); });
test('홀 아메리카노 순이익 3,244원', () => eq(hAmer.profit, 3244));
test('홀 아메리카노 실마진율 79.3%', () => eq(hAmer.margin, 79.3));
test('홀 아메리카노 판정 안전', () => eq(hAmer.signal, 'safe'));
test('홀은 수수료 부가세 없음', () => eq(hAmer.feeVat, 0));

/* ── 배달앱 ── */
const bMara = MM.computeChannel(mara, baemin, st.shop);
test('배민 마라탕 부가세 제외 매출 10,909원', () => eq(bMara.supply, 10909));
test('배민 중개이용료 851원(7.8%)', () => eq(bMara.broker, 851));
test('배민 결제수수료 360원(3%)', () => eq(bMara.payment, 360));
test('배민 배달비 부담 3,400원', () => eq(bMara.delivery, 3400));
test('배민 수수료 부가세 461원(합계의 10%)', () => eq(bMara.feeVat, 461));
test('배민 총 수수료 5,072원', () => eq(bMara.fees, 5072));
test('배민 마라탕 실수령액 6,928원', () => eq(bMara.deposit, 6928));
test('배민 마라탕 순이익 -873원', () => eq(bMara.profit, -873));
test('배민 마라탕 실마진율 -8.0%', () => eq(bMara.margin, -8));
test('배민 마라탕 판정 적자', () => eq(bMara.signal, 'loss'));
test('배민 원가율 54.2%', () => eq(bMara.costRate, 54.2));

const bDonk = MM.computeChannel(donk, baemin, st.shop);
test('배민 돈까스 순이익 1,611원', () => eq(bDonk.profit, 1611));
test('배민 돈까스 실마진율 11.8% → 주의', () => { eq(bDonk.margin, 11.8); eq(bDonk.signal, 'watch'); });

const yMara = MM.computeChannel(mara, MM.findChannel(st, 'yogiyo'), st.shop);
test('요기배달은 중개료가 높아도 배달비가 낮아 배민보다 조금 낫다', () => {
  assert.ok(yMara.profit > bMara.profit, yMara.profit + ' vs ' + bMara.profit);
  assert.ok(yMara.broker > bMara.broker, yMara.broker + ' vs ' + bMara.broker);
});
test('요기배달 배달비 2,900원', () => eq(yMara.delivery, 2900));

/* ── 부가세·설정 스위치 ── */
test('판매가 부가세 미포함이면 매출=판매가', () => {
  const s = Object.assign({}, st.shop, { vatIncluded: false });
  eq(MM.computeChannel(amer, hall, s).supply, 4500);
});
test('수수료 부가세 끄면 10% 빠짐', () => {
  const ch = Object.assign({}, baemin, { feeVat: false });
  eq(MM.computeChannel(mara, ch, st.shop).fees, 4611);
});
test('주문당 메뉴 2개면 배달비 절반 부담', () => {
  const s = Object.assign({}, st.shop, { avgItemsPerOrder: 2 });
  eq(MM.computeChannel(mara, baemin, s).delivery, 1700);
});
test('할인 부담도 주문 수량으로 나뉨', () => {
  const ch = Object.assign({}, baemin, { discountBurden: 2000 });
  const s = Object.assign({}, st.shop, { avgItemsPerOrder: 2 });
  eq(MM.computeChannel(mara, ch, s).discount, 1000);
});
test('목표 마진 바꾸면 판정 바뀜', () => {
  const s = Object.assign({}, st.shop, { targetMargin: 60 });
  eq(MM.evaluateMenu(amer, { shop: s, channels: st.channels, menus: st.menus }).signal, 'safe');
  const s2 = Object.assign({}, st.shop, { targetMargin: 85 });
  eq(MM.evaluateMenu(amer, { shop: s2, channels: st.channels, menus: st.menus }).signal, 'watch');
});

/* ── 손익분기 ── */
test('아메리카노 월 손익분기 1,172개', () => eq(MM.evaluateMenu(amer, st).bep, 1172));
test('적자 메뉴는 손익분기 없음', () => eq(MM.evaluateMenu(mara, st).bep, null));

/* ── 권장 최소가 ── */
test('마라탕 목표 15% 최소가 15,800원', () => eq(MM.minPriceForMargin(mara, baemin, st), 15800));
test('최소가에서 마진 15% 이상', () => {
  const p = MM.minPriceForMargin(mara, baemin, st);
  assert.ok(MM.computeChannel(Object.assign({}, mara, { price: p }), baemin, st.shop).margin >= 15);
});
test('최소가 100원 아래면 마진 미달', () => {
  const p = MM.minPriceForMargin(mara, baemin, st);
  assert.ok(MM.computeChannel(Object.assign({}, mara, { price: p - 100 }), baemin, st.shop).margin < 15);
});
test('이미 안전한 메뉴의 최소가는 현재가 이하', () => {
  const p = MM.minPriceForMargin(amer, hall, st);
  assert.ok(p && p <= 4500, String(p));
});

/* ── 가격 인상 시뮬레이션 ── */
test('마라탕 1,000원 인상 시 순이익 증가', () => {
  const r = MM.priceScenario(mara, 13000, st, 0);
  eq(r.priceAfter, 13000);
  eq(r.deltaPrice, 1000);
  assert.ok(r.after.profit > r.before.profit, r.after.profit + ' vs ' + r.before.profit);
  assert.ok(r.deltaMargin > 0);
});
test('판매량 10% 감소 반영', () => {
  const r = MM.priceScenario(mara, 13000, st, -10);
  eq(r.qtyAfter, 378);
  eq(r.monthlyAfter, 378 * r.after.profit);
});
test('인상 후에도 적자면 신호 유지', () => {
  const r = MM.priceScenario(mara, 12100, st, 0);
  eq(r.signal, 'loss');
});

/* ── 전체 집계 ── */
const t = MM.totals(st);
test('메뉴 4개 집계', () => eq(t.count, 4));
test('신호 분포 안전2·주의1·적자1', () => { eq(t.safe, 2); eq(t.watch, 1); eq(t.loss, 1); });
test('월 매출 합계', () => eq(t.revenue, 4500 * 900 + 6500 * 300 + 12000 * 420 + 15000 * 380));
test('월 순이익 합계', () => eq(t.profit, 3244 * 900 + 3262 * 300 + (-873) * 420 + 1611 * 380));
test('최악 메뉴는 마라탕', () => eq(t.worst.id, 'm-maratang'));
test('최고 마진 메뉴는 아메리카노', () => eq(t.best.id, 'm-americano'));
test('고정비 차감 후 순익 계산', () => eq(t.netAfterFixed, t.profit - 3800000));
test('월 손익분기 매출은 양수', () => assert.ok(t.bepRevenue > 0));

/* ── CSV / JSON ── */
const csv = MM.toCSV(st);
test('CSV 머리글·행 수', () => {
  const lines = csv.split('\r\n');
  eq(lines.length, 1 + 4 + 2);
  assert.ok(lines[0].startsWith('메뉴,분류,판매가'));
});
test('CSV에 적자 판정 포함', () => assert.ok(csv.includes('적자')));
test('CSV 쉼표·따옴표 이스케이프', () => {
  const s = MM.defaultState();
  s.menus = [MM.normalizeMenu({ name: 'A,"B"', category: '테스트', price: 1000, monthlyQty: 1, channelId: 'hall', mode: 'lump', lumpCost: 100 })];
  assert.ok(MM.toCSV(s).includes('"A,""B"""'));
});
test('JSON 왕복 보존', () => {
  const back = MM.fromJSON(MM.toJSON(st));
  eq(back.menus.length, st.menus.length);
  back.menus.forEach((m, i) => {
    eq(m.id, st.menus[i].id);
    eq(m.name, st.menus[i].name);
    eq(m.price, st.menus[i].price);
    eq(m.channelId, st.menus[i].channelId);
    eq(m.items.length, st.menus[i].items.length);
    eq(m.items[0].unitCost, st.menus[i].items[0].unitCost);
  });
  eq(back.shop.fixedMonthly, st.shop.fixedMonthly);
  eq(back.channels.length, st.channels.length);
});
test('CSV 텍스트 칸에 마침표 종결 없음', () => {
  MM.toCSV(st).split('\r\n').forEach(line => {
    line.split(',').forEach(cell => {
      const t = cell.replace(/^"|"$/g, '');
      assert.ok(!/[가-힣]\.$/.test(t), t);
    });
  });
});
test('깨진 JSON 거부', () => {
  assert.throws(() => MM.fromJSON('{nope'), /JSON/);
});
test('menus 없는 JSON 거부', () => {
  assert.throws(() => MM.fromJSON('{"shop":{}}'), /menus/);
});
test('채널이 빠진 JSON은 프리셋 채워 넣기', () => {
  const raw = JSON.parse(MM.toJSON(st));
  raw.channels = [{ id: 'hall', name: '홀', brokerRate: 0, paymentRate: 0 }];
  const back = MM.normalize(raw);
  eq(back.channels.length, MM.CHANNELS.length);
});
test('없는 채널을 가리키는 메뉴는 첫 채널로 보정', () => {
  const raw = JSON.parse(MM.toJSON(st));
  raw.menus[0].channelId = 'nope';
  const back = MM.normalize(raw);
  eq(back.menus[0].channelId, back.channels[0].id);
});
test('중복 메뉴 id 정리', () => {
  const raw = JSON.parse(MM.toJSON(st));
  raw.menus[1].id = raw.menus[0].id;
  const back = MM.normalize(raw);
  assert.notStrictEqual(back.menus[0].id, back.menus[1].id);
});

/* ── 경계값 ── */
test('가격 0원 메뉴는 마진 0·적자', () => {
  const r = MM.computeChannel({ price: 0, mode: 'lump', lumpCost: 1000 }, hall, st.shop);
  eq(r.price, 0); eq(r.margin, 0); eq(r.signal, 'loss');
});
test('빈 메뉴 상태 집계', () => {
  const t2 = MM.totals(MM.emptyState());
  eq(t2.count, 0); eq(t2.profit, 0); eq(t2.bepRevenue, null); eq(t2.worst, null);
});
test('샘플 모든 채널 계산에서 NaN 없음', () => {
  st.menus.forEach(m => {
    st.channels.forEach(ch => {
      const c = MM.computeChannel(m, ch, st.shop);
      Object.keys(c).forEach(k => {
        if (typeof c[k] === 'number') assert.ok(isFinite(c[k]), m.name + '/' + ch.name + '/' + k);
    });
    });
  });
});
test('샘플 4개 모두 최소가 계산됨', () => {
  st.menus.forEach(m => assert.ok(MM.evaluateMenu(m, st).minPrice > 0, m.name));
});

console.log('\n총 ' + (pass + fail) + '건 · 통과 ' + pass + ' · 실패 ' + fail);
process.exit(fail ? 1 : 0);
