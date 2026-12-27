/* BrokerFee Guard 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__regTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var M = window.BFG;
  var T = window.__regTests = [];
  var TODAY = '2026-12-28';

  function ok(name, cond, detail) {
    T.push({ name: name, pass: !!cond, detail: detail == null ? '' : String(detail) });
  }
  function eq(name, actual, expected) {
    ok(name, actual === expected, 'actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected));
  }
  function near(name, actual, expected, tol) {
    var d = Math.abs(actual - expected);
    ok(name, isFinite(actual) && d <= (tol == null ? 1e-6 : tol), 'actual=' + actual + ' expected=' + expected);
  }
  function findText(findings, sub) {
    for (var i = 0; i < findings.length; i++) {
      if (String(findings[i].text).indexOf(sub) >= 0 || String(findings[i].detail || '').indexOf(sub) >= 0 || String(findings[i].amountText || '').indexOf(sub) >= 0) return findings[i];
    }
    return null;
  }
  function hasLevel(findings, level, sub) {
    for (var i = 0; i < findings.length; i++) {
      if (findings[i].level === level && (String(findings[i].text).indexOf(sub) >= 0 || String(findings[i].detail || '').indexOf(sub) >= 0)) return true;
    }
    return false;
  }

  function baseInput(extra) {
    var d = {
      preset: null, today: TODAY, name: '테스트 매물', property: 'house', dealType: 'sale', price: 500000000,
      deposit: 0, monthlyRent: 0, taxType: 'general', quote: 1700000, quoteVatMode: 'excluded', parties: 'both',
      extraFee: 0, brokerForm: 'person', coverage: 200000000, damage: 0, brokerFault: false
    };
    if (extra) Object.keys(extra).forEach(function (k) { d[k] = extra[k]; });
    return d;
  }
  function comp(extra) { return M.compute(baseInput(extra)); }
  /* 거래금액만 바꿔 구간·상한을 확인하는 헬퍼 (견적 0 → 판정 대기) */
  function capOf(property, dealType, price, extra) {
    var x = { property: property, dealType: dealType, price: price, quote: 0 };
    if (extra) Object.keys(extra).forEach(function (k) { x[k] = extra[k]; });
    return M.compute(baseInput(x)).metrics;
  }

  /* ── 1. 상수·데이터 ── */
  eq('VERSION', M.VERSION, '1.0.0');
  eq('MAX_SLOTS', M.MAX_SLOTS, 8);
  eq('RATIO_GOOD', M.RATIO_GOOD, 0.90);
  eq('RATIO_CAP', M.RATIO_CAP, 1.00);
  eq('MONTHLY_MULT', M.MONTHLY_MULT, 100);
  eq('MONTHLY_MULT_SMALL', M.MONTHLY_MULT_SMALL, 70);
  eq('SMALL_THRESHOLD', M.SMALL_THRESHOLD, 50000000);
  eq('VAT_GENERAL', M.VAT_GENERAL, 0.10);
  eq('VAT_SIMPLE', M.VAT_SIMPLE, 0.04);
  eq('OFFICETEL_MAX_M2', M.OFFICETEL_MAX_M2, 85);
  eq('COVERAGE_MIN_PERSON', M.COVERAGE_MIN_PERSON, 200000000);
  eq('COVERAGE_MIN_CORP', M.COVERAGE_MIN_CORP, 400000000);
  eq('COVERAGE_MIN_BRANCH', M.COVERAGE_MIN_BRANCH, 200000000);
  eq('MAX_PRICE', M.MAX_PRICE, 1e13);
  eq('MAX_RENT', M.MAX_RENT, 1e9);
  eq('MAX_QUOTE', M.MAX_QUOTE, 1e11);
  eq('MAX_EXTRA', M.MAX_EXTRA, 1e10);
  eq('MAX_COVERAGE', M.MAX_COVERAGE, 1e12);
  eq('MAX_DAMAGE', M.MAX_DAMAGE, 1e12);
  eq('DEFAULT_COVERAGE_PERSON', M.DEFAULT_COVERAGE_PERSON, 200000000);
  eq('DEFAULT_COVERAGE_CORP', M.DEFAULT_COVERAGE_CORP, 400000000);
  eq('HOUSE_SALE_BRACKETS.length', M.HOUSE_SALE_BRACKETS.length, 6);
  eq('HOUSE_RENT_BRACKETS.length', M.HOUSE_RENT_BRACKETS.length, 6);
  eq('OFFICETEL_RATES.sale', M.OFFICETEL_RATES.sale, 0.005);
  eq('OFFICETEL_RATES.rent', M.OFFICETEL_RATES.rent, 0.004);
  eq('OTHER_RATE', M.OTHER_RATE, 0.009);
  eq('PROPERTY_TYPES.length', M.PROPERTY_TYPES.length, 3);
  eq('DEAL_TYPES.length', M.DEAL_TYPES.length, 3);
  eq('TAX_TYPES.length', M.TAX_TYPES.length, 3);
  eq('BROKER_FORMS.length', M.BROKER_FORMS.length, 2);
  eq('RATE_ROWS.length', M.RATE_ROWS.length, 15);
  eq('PRESETS.length', M.PRESETS.length, 3);
  eq('PROPERTY_TYPES ids', M.PROPERTY_TYPES.map(function (x) { return x.id; }).join(','), 'house,officetel,other');
  eq('DEAL_TYPES ids', M.DEAL_TYPES.map(function (x) { return x.id; }).join(','), 'sale,jeonse,monthly');
  eq('TAX_TYPES ids', M.TAX_TYPES.map(function (x) { return x.id; }).join(','), 'general,simple,unknown');
  eq('TAX_TYPES vatRate', M.TAX_TYPES.map(function (x) { return x.vatRate; }).join(','), '0.1,0.04,0');
  eq('BROKER_FORMS ids', M.BROKER_FORMS.map(function (x) { return x.id; }).join(','), 'person,corp');
  eq('BROKER_FORMS min', M.BROKER_FORMS.map(function (x) { return x.min; }).join(','), '200000000,400000000');
  eq('PRESETS ids', M.PRESETS.map(function (x) { return x.id; }).join(','), 'fair,caution,over');
  eq('RATE_ROWS ids', M.RATE_ROWS.map(function (x) { return x.id; }).join(','),
    'sale-1,sale-2,sale-3,sale-4,sale-5,sale-6,rent-1,rent-2,rent-3,rent-4,rent-5,rent-6,off-sale,off-rent,other');

  /* 주택 매매·교환 요율표 값 (시행규칙 별표 1) */
  eq('sale-1 rate', M.HOUSE_SALE_BRACKETS[0].rate, 0.006);
  eq('sale-1 cap', M.HOUSE_SALE_BRACKETS[0].capAmount, 250000);
  eq('sale-2 rate', M.HOUSE_SALE_BRACKETS[1].rate, 0.005);
  eq('sale-2 cap', M.HOUSE_SALE_BRACKETS[1].capAmount, 800000);
  eq('sale-3 rate', M.HOUSE_SALE_BRACKETS[2].rate, 0.004);
  eq('sale-3 cap', M.HOUSE_SALE_BRACKETS[2].capAmount, null);
  eq('sale-4 rate', M.HOUSE_SALE_BRACKETS[3].rate, 0.005);
  eq('sale-5 rate', M.HOUSE_SALE_BRACKETS[4].rate, 0.006);
  eq('sale-6 rate', M.HOUSE_SALE_BRACKETS[5].rate, 0.007);
  eq('sale-6 max', M.HOUSE_SALE_BRACKETS[5].max, null);
  /* 주택 임대차 요율표 값 */
  eq('rent-1 rate', M.HOUSE_RENT_BRACKETS[0].rate, 0.005);
  eq('rent-1 cap', M.HOUSE_RENT_BRACKETS[0].capAmount, 200000);
  eq('rent-2 rate', M.HOUSE_RENT_BRACKETS[1].rate, 0.004);
  eq('rent-2 cap', M.HOUSE_RENT_BRACKETS[1].capAmount, 300000);
  eq('rent-3 rate', M.HOUSE_RENT_BRACKETS[2].rate, 0.003);
  eq('rent-3 cap', M.HOUSE_RENT_BRACKETS[2].capAmount, null);
  eq('rent-4 rate', M.HOUSE_RENT_BRACKETS[3].rate, 0.004);
  eq('rent-5 rate', M.HOUSE_RENT_BRACKETS[4].rate, 0.005);
  eq('rent-6 rate', M.HOUSE_RENT_BRACKETS[5].rate, 0.006);
  eq('rent-6 max', M.HOUSE_RENT_BRACKETS[5].max, null);

  /* ── 2. 구간 경계 (반열린 구간: 하한 이상 ~ 상한 미만) ── */
  eq('sale 49,999,999 구간', capOf('house', 'sale', 49999999).bracketId, 'sale-1');
  eq('sale 50,000,000 구간', capOf('house', 'sale', 50000000).bracketId, 'sale-2');
  eq('sale 50,000,000 요율 0.5%', capOf('house', 'sale', 50000000).rate, 0.005);
  eq('sale 199,999,999 구간', capOf('house', 'sale', 199999999).bracketId, 'sale-2');
  eq('sale 200,000,000 구간', capOf('house', 'sale', 200000000).bracketId, 'sale-3');
  eq('sale 899,999,999 구간', capOf('house', 'sale', 899999999).bracketId, 'sale-3');
  eq('sale 900,000,000 구간', capOf('house', 'sale', 900000000).bracketId, 'sale-4');
  eq('sale 1,199,999,999 구간', capOf('house', 'sale', 1199999999).bracketId, 'sale-4');
  eq('sale 1,200,000,000 구간', capOf('house', 'sale', 1200000000).bracketId, 'sale-5');
  eq('sale 1,499,999,999 구간', capOf('house', 'sale', 1499999999).bracketId, 'sale-5');
  eq('sale 1,500,000,000 구간', capOf('house', 'sale', 1500000000).bracketId, 'sale-6');
  eq('rent 49,999,999 구간', capOf('house', 'jeonse', 49999999).bracketId, 'rent-1');
  eq('rent 50,000,000 구간', capOf('house', 'jeonse', 50000000).bracketId, 'rent-2');
  eq('rent 99,999,999 구간', capOf('house', 'jeonse', 99999999).bracketId, 'rent-2');
  eq('rent 100,000,000 구간', capOf('house', 'jeonse', 100000000).bracketId, 'rent-3');
  eq('rent 599,999,999 구간', capOf('house', 'jeonse', 599999999).bracketId, 'rent-3');
  eq('rent 600,000,000 구간', capOf('house', 'jeonse', 600000000).bracketId, 'rent-4');
  eq('rent 1,199,999,999 구간', capOf('house', 'jeonse', 1199999999).bracketId, 'rent-4');
  eq('rent 1,200,000,000 구간', capOf('house', 'jeonse', 1200000000).bracketId, 'rent-5');
  eq('rent 1,499,999,999 구간', capOf('house', 'jeonse', 1499999999).bracketId, 'rent-5');
  eq('rent 1,500,000,000 구간', capOf('house', 'jeonse', 1500000000).bracketId, 'rent-6');
  eq('houseBracket sale 0', M.houseBracket('sale', 0).id, 'sale-1');
  eq('houseBracket rent 0', M.houseBracket('rent', 0).id, 'rent-1');

  /* ── 3. 상한 계산 (요율 금액 내림 · 한도액 min) ── */
  eq('매매 4,000만 상한 240,000', capOf('house', 'sale', 40000000).cap, 240000);
  eq('매매 4,000만 한도 미적용', capOf('house', 'sale', 40000000).capBasis, 'rate');
  eq('매매 4,500만 상한 250,000 (한도액)', capOf('house', 'sale', 45000000).cap, 250000);
  eq('매매 4,500만 한도 적용', capOf('house', 'sale', 45000000).capBasis, 'limit');
  eq('매매 4,500만 요율 금액 270,000', capOf('house', 'sale', 45000000).rateAmount, 270000);
  eq('매매 49,999,999 요율 금액 내림', capOf('house', 'sale', 49999999).rateAmount, 299999);
  eq('매매 49,999,999 상한 250,000', capOf('house', 'sale', 49999999).cap, 250000);
  eq('매매 5,000만 상한 250,000', capOf('house', 'sale', 50000000).cap, 250000);
  eq('매매 1억 상한 500,000', capOf('house', 'sale', 100000000).cap, 500000);
  eq('매매 1.6억 상한 800,000 (한도와 동일)', capOf('house', 'sale', 160000000).cap, 800000);
  eq('매매 1.6억 요율 기준', capOf('house', 'sale', 160000000).capBasis, 'rate');
  eq('매매 1.7억 상한 800,000 (한도액)', capOf('house', 'sale', 170000000).cap, 800000);
  eq('매매 1.7억 한도 적용', capOf('house', 'sale', 170000000).capBasis, 'limit');
  eq('매매 1.7억 요율 금액 850,000', capOf('house', 'sale', 170000000).rateAmount, 850000);
  eq('매매 199,999,999 상한 800,000', capOf('house', 'sale', 199999999).cap, 800000);
  eq('매매 2억 상한 800,000', capOf('house', 'sale', 200000000).cap, 800000);
  eq('매매 2억 요율 기준', capOf('house', 'sale', 200000000).capBasis, 'rate');
  eq('매매 5억 상한 2,000,000', capOf('house', 'sale', 500000000).cap, 2000000);
  eq('매매 8.999억 요율 금액 내림', capOf('house', 'sale', 899999999).rateAmount, 3599999);
  eq('매매 9억 상한 4,500,000', capOf('house', 'sale', 900000000).cap, 4500000);
  eq('매매 12억 상한 7,200,000', capOf('house', 'sale', 1200000000).cap, 7200000);
  eq('매매 15억 상한 10,500,000', capOf('house', 'sale', 1500000000).cap, 10500000);
  eq('매매 20억 상한 14,000,000', capOf('house', 'sale', 2000000000).cap, 14000000);
  /* 임대차 */
  eq('전세 1,000만 상한 50,000', capOf('house', 'jeonse', 10000000).cap, 50000);
  eq('전세 4,000만 상한 200,000', capOf('house', 'jeonse', 40000000).cap, 200000);
  eq('전세 4,000만 요율 기준', capOf('house', 'jeonse', 40000000).capBasis, 'rate');
  eq('전세 4,100만 상한 200,000 (한도액)', capOf('house', 'jeonse', 41000000).cap, 200000);
  eq('전세 4,100만 한도 적용', capOf('house', 'jeonse', 41000000).capBasis, 'limit');
  eq('전세 4,999만 상한 200,000', capOf('house', 'jeonse', 49999999).cap, 200000);
  eq('전세 5,000만 상한 200,000', capOf('house', 'jeonse', 50000000).cap, 200000);
  eq('전세 5,000만 요율 기준', capOf('house', 'jeonse', 50000000).capBasis, 'rate');
  eq('전세 7,500만 상한 300,000', capOf('house', 'jeonse', 75000000).cap, 300000);
  eq('전세 8,000만 상한 300,000 (한도액)', capOf('house', 'jeonse', 80000000).cap, 300000);
  eq('전세 8,000만 한도 적용', capOf('house', 'jeonse', 80000000).capBasis, 'limit');
  eq('전세 1억 상한 300,000', capOf('house', 'jeonse', 100000000).cap, 300000);
  eq('전세 5억 상한 1,500,000', capOf('house', 'jeonse', 500000000).cap, 1500000);
  eq('전세 6억 상한 2,400,000', capOf('house', 'jeonse', 600000000).cap, 2400000);
  eq('전세 12억 상한 6,000,000', capOf('house', 'jeonse', 1200000000).cap, 6000000);
  eq('전세 15억 상한 9,000,000', capOf('house', 'jeonse', 1500000000).cap, 9000000);
  /* 주거용 오피스텔 */
  eq('오피스텔 매매 3억 상한 1,500,000', capOf('officetel', 'sale', 300000000).cap, 1500000);
  eq('오피스텔 매매 구간 id', capOf('officetel', 'sale', 300000000).bracketId, 'off-sale');
  eq('오피스텔 매매 0.5%', capOf('officetel', 'sale', 300000000).rate, 0.005);
  eq('오피스텔 전세 2억 상한 800,000', capOf('officetel', 'jeonse', 200000000).cap, 800000);
  eq('오피스텔 전세 구간 id', capOf('officetel', 'jeonse', 200000000).bracketId, 'off-rent');
  eq('오피스텔 전세 0.4%', capOf('officetel', 'jeonse', 200000000).rate, 0.004);
  eq('오피스텔 매매 한도 없음', capOf('officetel', 'sale', 900000000).cap, 4500000);
  /* 주택 외 */
  eq('상가 매매 5억 상한 4,500,000', capOf('other', 'sale', 500000000).cap, 4500000);
  eq('상가 매매 0.9%', capOf('other', 'sale', 500000000).rate, 0.009);
  eq('상가 구간 id other', capOf('other', 'sale', 500000000).bracketId, 'other');
  eq('토지 전세 3억 상한 2,700,000', capOf('other', 'jeonse', 300000000).cap, 2700000);
  eq('상가 월세 보증 5천·월 100 상한 1,350,000', M.compute(baseInput({ property: 'other', dealType: 'monthly', deposit: 50000000, monthlyRent: 1000000, quote: 0 })).metrics.cap, 1350000);

  /* ── 4. 월세 환산보증금 (보증금 + 월세×100, 5천만원 미만이면 ×70) ── */
  var c1 = M.monthlyConvert(5000000, 400000);
  eq('월세 500/40 base100', c1.base100, 45000000);
  eq('월세 500/40 70배 적용', c1.small, true);
  eq('월세 500/40 mult', c1.mult, 70);
  eq('월세 500/40 거래금액 3,300만', c1.amount, 33000000);
  var c2 = M.monthlyConvert(10000000, 390000);
  eq('월세 1,000/39 base100 4,900만', c2.base100, 49000000);
  eq('월세 1,000/39 70배', c2.mult, 70);
  eq('월세 1,000/39 거래금액 3,730만', c2.amount, 37300000);
  var c3 = M.monthlyConvert(10000000, 400000);
  eq('월세 1,000/40 base100 5,000만', c3.base100, 50000000);
  eq('월세 1,000/40 정확히 5천만 → 100배', c3.mult, 100);
  eq('월세 1,000/40 small false', c3.small, false);
  eq('월세 1,000/40 거래금액 5,000만', c3.amount, 50000000);
  var c4 = M.monthlyConvert(10000000, 500000);
  eq('월세 1,000/50 100배', c4.mult, 100);
  eq('월세 1,000/50 거래금액 6,000만', c4.amount, 60000000);
  var c5 = M.monthlyConvert(10000000, 400000);
  eq('월세 1,000/40 100배', c5.mult, 100);
  eq('월세 1,000/40 거래금액 5,000만', c5.amount, 50000000);
  var c6 = M.monthlyConvert(20000000, 700000);
  eq('월세 2,000/70 100배', c6.mult, 100);
  eq('월세 2,000/70 거래금액 9,000만', c6.amount, 90000000);
  var c7 = M.monthlyConvert(5000000, 300000);
  eq('월세 500/30 70배', c7.mult, 70);
  eq('월세 500/30 거래금액 2,600만', c7.amount, 26000000);
  var c8 = M.monthlyConvert(30000000, 0);
  eq('월세 0이면 70배 미적용', c8.mult, 100);
  eq('월세 0 거래금액 = 보증금', c8.amount, 30000000);
  eq('월세 0 small false', c8.small, false);
  eq('monthlyConvert 음수 0', M.monthlyConvert(-100, -50).amount, 0);

  /* 월세 계약 상한 */
  eq('월세 500/40 거래금액 3,300만', comp({ dealType: 'monthly', deposit: 5000000, monthlyRent: 400000 }).metrics.dealAmount, 33000000);
  eq('월세 500/40 상한 165,000', comp({ dealType: 'monthly', deposit: 5000000, monthlyRent: 400000 }).metrics.cap, 165000);
  eq('월세 500/40 70배 flag', comp({ dealType: 'monthly', deposit: 5000000, monthlyRent: 400000 }).flags.monthly70, true);
  eq('월세 100/39 상한 186,500', comp({ dealType: 'monthly', deposit: 10000000, monthlyRent: 390000 }).metrics.cap, 186500);
  eq('월세 100/40 상한 200,000', comp({ dealType: 'monthly', deposit: 10000000, monthlyRent: 400000 }).metrics.cap, 200000);
  eq('월세 100/40 100배 flag', comp({ dealType: 'monthly', deposit: 10000000, monthlyRent: 400000 }).flags.monthly70, false);
  eq('월세 100/50 상한 240,000', comp({ dealType: 'monthly', deposit: 10000000, monthlyRent: 500000 }).metrics.cap, 240000);
  eq('월세 2,000/70 상한 300,000 (한도)', comp({ dealType: 'monthly', deposit: 20000000, monthlyRent: 700000 }).metrics.cap, 300000);
  eq('월세 2,000/70 한도 적용', comp({ dealType: 'monthly', deposit: 20000000, monthlyRent: 700000 }).metrics.capBasis, 'limit');
  eq('월세 5,000/80 상한 390,000', comp({ dealType: 'monthly', deposit: 50000000, monthlyRent: 800000 }).metrics.cap, 390000);
  eq('월세 1억/100 상한 600,000', comp({ dealType: 'monthly', deposit: 100000000, monthlyRent: 1000000 }).metrics.cap, 600000);
  eq('월세 3억/150 상한 1,350,000', comp({ dealType: 'monthly', deposit: 300000000, monthlyRent: 1500000 }).metrics.cap, 1350000);
  eq('월세 500/40 진단 70배 문구', findText(comp({ dealType: 'monthly', deposit: 5000000, monthlyRent: 400000 }).findings, '월세 환산보증금 70배 적용') !== null, true);

  /* ── 5. 판정 경계 (90% 이하 적정 · 90~100% 주의 · 100% 초과 과다) ── */
  var v90 = comp({ price: 500000000, quote: 1800000 });
  eq('상한 2,000,000 · 견적 1,800,000 → 적정', v90.verdict.label, '적정');
  eq('상한의 정확히 90% → 적정', v90.flags.good, true);
  near('비율 0.90', v90.metrics.ratio, 0.90, 1e-9);
  eq('상한의 90% title', v90.verdict.title, '적정 — 법정 상한의 90.0%');
  var v9001 = comp({ price: 500000000, quote: 1800001 });
  eq('1,800,001 → 주의', v9001.verdict.label, '주의');
  eq('주의 제목', v9001.verdict.title, '주의 — 한도 근접 (법정 상한의 90.0%)');
  var v100 = comp({ price: 500000000, quote: 2000000 });
  eq('상한과 동일 2,000,000 → 주의', v100.verdict.label, '주의');
  eq('상한과 동일 → over 아님', v100.flags.over, false);
  eq('상한과 동일 → caution', v100.flags.caution, true);
  var v100p = comp({ price: 500000000, quote: 2000001 });
  eq('상한 초과 2,000,001 → 과다청구 의심', v100p.verdict.label, '과다청구 의심');
  eq('과다청구 의심 제목', v100p.verdict.title, '과다청구 의심 — 법정 상한 초과 1원 (100.0%)');
  eq('과다 차액 1', v100p.metrics.diff, 1);
  var vOver = comp({ dealType: 'monthly', deposit: 5000000, monthlyRent: 400000, quote: 250000 });
  eq('프리셋 과다 판정', vOver.verdict.label, '과다청구 의심');
  eq('프리셋 과다 차액 85,000', vOver.metrics.diff, 85000);
  near('프리셋 과다 비율 1.51515', vOver.metrics.ratio, 250000 / 165000, 1e-9);
  eq('프리셋 과다 pct 표시 151.5', M.fmtDec(vOver.metrics.ratioPct, 1), '151.5');
  eq('프리셋 과다 title', vOver.verdict.title, '과다청구 의심 — 법정 상한 초과 85,000원 (151.5%)');
  eq('프리셋 과다 부가세 25,000', vOver.metrics.quoteVat, 25000);
  eq('프리셋 과다 총액 275,000', vOver.metrics.quoteGross, 275000);
  eq('프리셋 과다 부가세 포함 차액 93,500', vOver.metrics.diffGross, 93500);
  eq('프리셋 과다 이유칩', vOver.verdict.reasons[0].text, '법정 상한 대비 151.5%');
  eq('프리셋 과다 진단 bad', hasLevel(vOver.findings, 'bad', '과다청구 의심'), true);
  eq('프리셋 과다 진단 초과분 문구', findText(vOver.findings, '초과분 85,000원은 사례·증여 등 어떠한 명목으로도 받을 수 없습니다') !== null, true);
  eq('프리셋 과다 진단 제33조', findText(vOver.findings, '제33조 제1항 제3호') !== null, true);

  /* ── 6. 프리셋 3종 값 ── */
  var p1 = M.compute(M.presetInput('fair'));
  eq('프리셋 적정 판정', p1.verdict.label, '적정');
  eq('프리셋 적정 상한 2,000,000', p1.metrics.cap, 2000000);
  eq('프리셋 적정 견적 1,700,000', p1.metrics.quoteSupply, 1700000);
  eq('프리셋 적정 비율 85.0', M.fmtDec(p1.metrics.ratioPct, 1), '85.0');
  eq('프리셋 적정 부가세 170,000', p1.metrics.quoteVat, 170000);
  eq('프리셋 적정 총액 1,870,000', p1.metrics.quoteGross, 1870000);
  eq('프리셋 적정 차액 -300,000', p1.metrics.diff, -300000);
  eq('프리셋 적정 차액 부가세 포함 -330,000', p1.metrics.diffGross, -330000);
  eq('프리셋 적정 쌍방 상한 4,000,000', p1.metrics.bothSidesCap, 4000000);
  eq('프리셋 적정 쌍방 총액 상한 4,400,000', p1.metrics.bothSidesGrossCap, 4400000);
  eq('프리셋 적정 쌍방 견적 3,740,000', p1.metrics.bothSidesQuoteGross, 3740000);
  eq('프리셋 적정 쌍방 차액 -660,000', p1.metrics.bothSidesDiffGross, -660000);
  eq('프리셋 적정 요청 요율 0.34%', M.fmtDec(p1.metrics.askedRatePct, 3), '0.340');
  eq('프리셋 적정 배지', p1.verdict.label, '적정');
  eq('프리셋 적정 tier text', M.taxById(p1.input.taxType).short, '일반과세자 10%');

  var p2 = M.compute(M.presetInput('caution'));
  eq('프리셋 주의 판정', p2.verdict.label, '주의');
  eq('프리셋 주의 상한 800,000', p2.metrics.cap, 800000);
  eq('프리셋 주의 오피스텔 id', p2.metrics.propertyId, 'officetel');
  eq('프리셋 주의 구간 off-rent', p2.metrics.bracketId, 'off-rent');
  eq('프리셋 주의 비율 95.0', M.fmtDec(p2.metrics.ratioPct, 1), '95.0');
  eq('프리셋 주의 부가세 30,400', p2.metrics.quoteVat, 30400);
  eq('프리셋 주의 총액 790,400', p2.metrics.quoteGross, 790400);
  eq('프리셋 주의 차액 -40,000', p2.metrics.diff, -40000);
  eq('프리셋 주의 title', p2.verdict.title, '주의 — 한도 근접 (법정 상한의 95.0%)');
  eq('프리셋 주의 진단 warn', hasLevel(p2.findings, 'warn', '한도 근접'), true);
  eq('프리셋 주의 간이과세자 문구', findText(p2.findings, '간이과세자 — 부가세 4% 상당') !== null, true);
  eq('프리셋 주의 국토부 유권해석', findText(p2.findings, '국토교통부 2026 유권해석') !== null, true);

  var p3 = M.compute(M.presetInput('over'));
  eq('프리셋 과다 판정', p3.verdict.label, '과다청구 의심');
  eq('프리셋 과다 거래금액 33,000,000', p3.metrics.dealAmount, 33000000);
  eq('프리셋 과다 상한 165,000', p3.metrics.cap, 165000);
  eq('프리셋 과다 monthly70', p3.flags.monthly70, true);

  /* ── 7. 부가세 처리 ── */
  var tGenInc = comp({ price: 500000000, quote: 1870000, quoteVatMode: 'included', taxType: 'general' });
  eq('일반 포함 1,870,000 공급가액 1,700,000', tGenInc.metrics.quoteSupply, 1700000);
  eq('일반 포함 부가세 170,000', tGenInc.metrics.quoteVat, 170000);
  eq('일반 포함 총액 1,870,000', tGenInc.metrics.quoteGross, 1870000);
  eq('일반 포함 판정 적정', tGenInc.verdict.label, '적정');
  var tGenInc2 = comp({ price: 500000000, quote: 2200000, quoteVatMode: 'included', taxType: 'general' });
  eq('일반 포함 2,200,000 공급가액 2,000,000', tGenInc2.metrics.quoteSupply, 2000000);
  eq('일반 포함 2,200,000 → 딱 상한 주의', tGenInc2.verdict.label, '주의');
  eq('일반 포함 2,200,000 diff 0', tGenInc2.metrics.diff, 0);
  var tSimple = comp({ property: 'officetel', dealType: 'jeonse', price: 200000000, quote: 790400, quoteVatMode: 'included', taxType: 'simple' });
  eq('간이 포함 790,400 공급가액 760,000', tSimple.metrics.quoteSupply, 760000);
  eq('간이 포함 부가세 30,400', tSimple.metrics.quoteVat, 30400);
  eq('간이 포함 판정 주의', tSimple.verdict.label, '주의');
  var tUnknown = comp({ price: 500000000, quote: 1700000, taxType: 'unknown' });
  eq('모름 부가세 0', tUnknown.metrics.quoteVat, 0);
  eq('모름 공급가액 = 입력', tUnknown.metrics.quoteSupply, 1700000);
  eq('모름 총액 = 입력', tUnknown.metrics.quoteGross, 1700000);
  eq('모름 판정 적정', tUnknown.verdict.label, '적정');
  eq('모름 진단 문구', findText(tUnknown.findings, '과세 유형 모름') !== null, true);
  var tUnknownInc = comp({ price: 500000000, quote: 1700000, taxType: 'unknown', quoteVatMode: 'included' });
  eq('모름 포함 공급가액 그대로', tUnknownInc.metrics.quoteSupply, 1700000);
  eq('모름 포함 부가세 0', tUnknownInc.metrics.quoteVat, 0);
  var tGenEx = comp({ price: 500000000, quote: 1700000, taxType: 'general' });
  eq('일반 별도 견적 = 공급가액', tGenEx.metrics.quoteSupply, 1700000);
  eq('일반 별도 부가세 170,000', tGenEx.metrics.quoteVat, 170000);
  eq('일반 별도 총액 1,870,000', tGenEx.metrics.quoteGross, 1870000);
  eq('일반 진단 문구', findText(tGenEx.findings, '일반과세자 — 부가세 10% 별도') !== null, true);
  eq('부가세 제외 판정 (법제처) 문구', findText(tGenEx.findings, '법제처 15-0523') !== null, true);

  /* ── 8. 실비 · 쌍방 부담 · 중개사 귀책 ── */
  var tExtra = comp({ price: 500000000, quote: 1700000, extraFee: 200000 });
  eq('실비 진단', findText(tExtra.findings, '실비 200,000원 별도 청구') !== null, true);
  eq('실비는 판정에 미반영', tExtra.verdict.label, '적정');
  eq('실비는 diff에 미반영', tExtra.metrics.diff, -300000);
  var tOne = comp({ price: 500000000, quote: 1700000, parties: 'one' });
  eq('한쪽 부담 flag', tOne.flags.bothParties, false);
  eq('한쪽도 쌍방 상한 값은 계산', tOne.metrics.bothSidesCap, 4000000);
  var tFault = comp({ price: 500000000, quote: 1700000, brokerFault: true });
  eq('중개사 귀책 flag', tFault.flags.brokerFault, true);
  eq('중개사 귀책 진단', findText(tFault.findings, '중개보수 지급 대상 아님') !== null, true);
  eq('중개사 귀책 이유칩', tFault.verdict.reasons.some(function (r) { return r.text === '중개사 귀책 무효·취소·해제'; }), true);
  eq('중개사 귀책 아니오 문구', findText(comp({}).findings, '거래 무효·취소·해제가 중개사의 고의·과실') !== null, true);

  /* ── 9. 손해배상 보장 (시행령 제24조 — 개인 2억 · 법인 4억) ── */
  var cPerson = comp({ coverage: 200000000 });
  eq('개인 보장 충족', cPerson.metrics.coverageOK, true);
  eq('개인 법정 최소 2억', cPerson.metrics.minCoverage, 200000000);
  var cPersonShort = comp({ coverage: 150000000 });
  eq('개인 보장 1.5억 → 부족', cPersonShort.metrics.coverageOK, false);
  eq('개인 보장 부족 진단', hasLevel(cPersonShort.findings, 'bad', '손해배상 보장금액 부족 — 150,000,000원 < 법정 최소 200,000,000원'), true);
  eq('개인 보장 부족 이유칩', cPersonShort.verdict.reasons.some(function (r) { return r.text === '손해배상 보장금액 부족'; }), true);
  var cCorp = comp({ brokerForm: 'corp', coverage: 400000000 });
  eq('법인 보장 4억 충족', cCorp.metrics.coverageOK, true);
  eq('법인 법정 최소 4억', cCorp.metrics.minCoverage, 400000000);
  var cCorpDefault = comp({ brokerForm: 'corp', coverage: null });
  eq('법인 보장금액 기본 4억', cCorpDefault.metrics.coverage, 400000000);
  var cCorpShort = comp({ brokerForm: 'corp', coverage: 200000000 });
  eq('법인 2억 → 부족', cCorpShort.metrics.coverageOK, false);
  eq('법인 보장 부족분 2억 표시', findText(cCorpShort.findings, '200,000,000원 부족') !== null, true);
  var dWithin = comp({ damage: 100000000 });
  eq('손해 1억 ≤ 보장 2억', dWithin.metrics.damageOver, false);
  near('보장 비율 0.5', dWithin.metrics.damageRatio, 0.5, 1e-9);
  eq('손해 보장 범위 내 문구', findText(dWithin.findings, '보장 범위 내 (50.0%)') !== null, true);
  var dOver = comp({ damage: 300000000 });
  eq('손해 3억 > 보장 2억', dOver.metrics.damageOver, true);
  eq('부족분 1억', dOver.metrics.shortfall, 100000000);
  near('보장 비율 1.5', dOver.metrics.damageRatio, 1.5, 1e-9);
  eq('손해 초과 진단', hasLevel(dOver.findings, 'bad', '손해액 300,000,000원이 보장금액 200,000,000원을 초과 — 부족분 100,000,000원'), true);
  eq('손해 초과 이유칩', dOver.verdict.reasons.some(function (r) { return r.text === '손해액 보장금액 초과'; }), true);

  /* ── 10. 입력 대기 · 0 처리 ── */
  var z1 = comp({ price: 0 });
  eq('거래금액 0 → 입력 대기', z1.verdict.label, '입력 대기');
  eq('거래금액 0 제목', z1.verdict.title, '거래금액을 입력하세요');
  eq('거래금액 0 상한 0', z1.metrics.cap, 0);
  eq('거래금액 0 진단 안내', findText(z1.findings, '거래금액을 입력하면 법정 중개보수 상한을 계산합니다') !== null, true);
  var z2 = comp({ price: 500000000, quote: 0 });
  eq('견적 0 → 입력 대기', z2.verdict.label, '입력 대기');
  eq('견적 0 제목', z2.verdict.title, '견적 중개보수를 입력하세요');
  eq('견적 0 상한 유지', z2.metrics.cap, 2000000);
  eq('견적 0 대기 부제', z2.verdict.sub.indexOf('법정 상한 2,000,000원') >= 0, true);
  eq('견적 0 진단 안내', findText(z2.findings, '견적 중개보수를 입력하면 상한 대비 판정을 계산합니다') !== null, true);
  eq('견적 0 flags none', z2.flags.good || z2.flags.caution || z2.flags.over, false);
  var z3 = comp({ dealType: 'monthly', deposit: 0, monthlyRent: 0, quote: 0 });
  eq('월세 0/0 → 입력 대기', z3.verdict.label, '입력 대기');

  /* ── 11. 정규화·클램프 ── */
  var n1 = M.normalize({ property: 'xxx', dealType: 'yyy', taxType: 'zzz', quoteVatMode: 'qq', parties: 'tt', brokerForm: 'kk' });
  eq('잘못된 property → house', n1.property, 'house');
  eq('잘못된 dealType → sale', n1.dealType, 'sale');
  eq('잘못된 taxType → unknown', n1.taxType, 'unknown');
  eq('잘못된 quoteVatMode → excluded', n1.quoteVatMode, 'excluded');
  eq('잘못된 parties → both', n1.parties, 'both');
  eq('잘못된 brokerForm → person', n1.brokerForm, 'person');
  eq('클램프 기록 6개', n1.flags.clamped.length, 6);
  eq('기본 이름', n1.name, '매물');
  var n2 = M.normalize({ name: '가나다라마바사아자차카타파하가나다라마바사아자차카타파하가나다라마바사아자차카타파하가나다라마바사아자차카타파하가나다라마바사아자차카타파하가나다라마바사아자차카타파하', price: 1e15, quote: -5000, extraFee: 1e12, coverage: 1e14, damage: 1e14, monthlyRent: 1e12 });
  eq('이름 60자 제한', n2.name.length, 60);
  eq('price 상한 클램프', n2.price, 1e13);
  eq('음수 quote 0', n2.quote, 0);
  eq('extraFee 상한 클램프', n2.extraFee, 1e10);
  eq('coverage 상한 클램프', n2.coverage, 1e12);
  eq('damage 상한 클램프', n2.damage, 1e12);
  eq('monthlyRent 상한 클램프', n2.monthlyRent, 1e9);
  var n3 = M.normalize({ brokerForm: 'corp', coverage: '' });
  eq('법인 coverage 빈값 → 4억', n3.coverage, 400000000);
  var n4 = M.normalize({ brokerForm: 'person', coverage: '' });
  eq('개인 coverage 빈값 → 2억', n4.coverage, 200000000);
  eq('문자열 숫자 파싱', M.num('1,234,500원'), 1234500);
  eq('빈 문자열 num 0', M.num(''), 0);
  eq('today 기본값 형식', /^\d{4}-\d{2}-\d{2}$/.test(M.normalize({}).today), true);
  eq('presetInput 복사(원본 불변)', (function () { var a = M.presetInput('fair'); a.price = 1; return M.PRESETS[0].input.price === 500000000; })(), true);
  eq('presetInput 잘못된 id → 첫 프리셋', M.presetInput('nope').name, '래미안 아파트 매매 5억');
  eq('presetById 없음 → null', M.presetById('nope'), null);
  eq('propertyById 없음 → house', M.propertyById('nope').id, 'house');
  eq('taxById 없음 → unknown', M.taxById('nope').id, 'unknown');
  eq('brokerFormById 없음 → person', M.brokerFormById('nope').id, 'person');
  eq('bracketFor 주택 sale', M.bracketFor('house', 'sale', 500000000).id, 'sale-3');
  eq('bracketFor 주택 rent', M.bracketFor('house', 'rent', 500000000).id, 'rent-3');
  eq('bracketFor 오피스텔 rent', M.bracketFor('officetel', 'monthly', 500000000).id, 'off-rent');
  eq('bracketFor 주택외 sale', M.bracketFor('other', 'sale', 100000000).id, 'other');
  eq('bracketFor 0', M.bracketFor('house', 'sale', 0).id, 'sale-1');

  /* ── 12. 포맷 함수 ── */
  eq('fmt 1234567', M.fmt(1234567), '1,234,567');
  eq('fmt 0', M.fmt(0), '0');
  eq('fmtDec 1234.567 1자리', M.fmtDec(1234.567, 1), '1,234.6');
  eq('pct 0.95', M.pct(0.95, 1), '95.0%');
  eq('pct Infinity', M.pct(Infinity, 1), '—');
  eq('signed +10000', M.signed(10000), '+10,000');
  eq('signed -10000', M.signed(-10000), '-10,000');
  eq('signed 0', M.signed(0), '0');
  eq('floor 166666.665', M.floor(166666.665), 166666);
  eq('round 166666.5', M.round(166666.5), 166667);
  eq('round1 151.5151', M.round1(151.5151), 151.5);
  eq('round1 85.04', M.round1(85.04), 85.0);
  eq('clamp', M.clamp(15, 0, 10), 10);

  /* ── 13. 요약·CSV 문구 ── */
  var res1 = comp({ price: 500000000, quote: 1700000 });
  var sum1 = M.summaryText(res1);
  eq('요약 제목', sum1.indexOf('[BrokerFee Guard] 테스트 매물 — 주택 · 매매·교환') === 0, true);
  eq('요약 거래금액', sum1.indexOf('거래금액: 500,000,000원 (매매·교환가액 500,000,000원') >= 0, true);
  eq('요약 법정 상한', sum1.indexOf('법정 상한: 2,000,000원 (주택 매매·교환 2억원 이상 9억원 미만') >= 0, true);
  eq('요약 상한 산식', sum1.indexOf('500,000,000원 × 0.4% = 2,000,000원') >= 0, true);
  eq('요약 판정', sum1.indexOf('판정: 적정 — 법정 상한의 85.0% (-300,000원 여유)') >= 0, true);
  eq('요약 부가세', sum1.indexOf('+ 부가세 170,000원(10%) = 총액 1,870,000원') >= 0, true);
  eq('요약 손해배상', sum1.indexOf('손해배상 보장: 200,000,000원 (개인 법정 최소 200,000,000원 · 충족)') >= 0, true);
  eq('요약 면책', sum1.indexOf('※ 참고용 시뮬레이션') >= 0, true);
  var sum2 = M.summaryText(comp({ dealType: 'monthly', deposit: 5000000, monthlyRent: 400000, quote: 250000 }));
  eq('요약 70배 문구', sum2.indexOf('× 70 = 33,000,000원 (×100 합계 45,000,000원 < 5천만원 → 70배)') >= 0, true);
  eq('요약 과다 판정', sum2.indexOf('판정: 과다청구 의심 — 법정 상한의 151.5% (+85,000원 초과 · 부가세 포함 +93,500원)') >= 0, true);
  eq('요약 한도액 산식', M.summaryText(comp({ price: 45000000, quote: 250000 })).indexOf('→ 한도액 250,000원 적용') >= 0, true);
  var csv1 = M.csvText(res1);
  eq('CSV 헤더', csv1.indexOf('구분,항목,값,단위/메모') === 0, true);
  eq('CSV 거래금액 행', csv1.indexOf('거래금액,거래금액,500000000,') >= 0, true);
  eq('CSV 상한 행', csv1.indexOf('법정상한,법정 상한 (일방),2000000,') >= 0, true);
  eq('CSV 견적 공급가액', csv1.indexOf('견적,견적 공급가액,1700000,') >= 0, true);
  eq('CSV 판정 행', csv1.indexOf('판정,판정,적정,') >= 0, true);
  eq('CSV 손해배상 보장금액', csv1.indexOf('손해배상,보장금액,200000000,') >= 0, true);
  eq('CSV 면책', csv1.indexOf('참고용 시뮬레이션') >= 0, true);
  eq('CSV 셀 따옴표 처리', M.csvText(comp({ name: 'A,B "C"' })).indexOf('"A,B ""C"""') >= 0, true);
  var csvM = M.csvText(comp({ dealType: 'monthly', deposit: 5000000, monthlyRent: 400000, quote: 250000 }));
  eq('CSV 월세 보증금 행', csvM.indexOf('거래금액,월세 보증금,5000000,') >= 0, true);
  eq('CSV 월세 배수 70', csvM.indexOf('거래금액,적용 배수,70,') >= 0, true);
  eq('CSV 빈 res', M.csvText(null), '');
  eq('요약 빈 res', M.summaryText(null), '');
  eq('dealAmountExplain 전세', M.dealAmountExplain(comp({ dealType: 'jeonse', price: 300000000 }).metrics), '전세보증금 300,000,000원');
  eq('dealAmountExplain 매매', M.dealAmountExplain(res1.metrics), '매매·교환가액 500,000,000원 (교환은 큰 쪽 가액)');
  eq('capExplain 한도 적용', M.capExplain(comp({ price: 45000000, quote: 0 }).metrics), '45,000,000원 × 0.6% = 270,000원 → 한도액 250,000원 적용');

  /* ── 14. 진단 항목 세부 ── */
  var f1 = comp({ price: 500000000, quote: 1700000 }).findings;
  eq('진단 주택 구간 문구', findText(f1, '2억원 이상 9억원 미만 — 상한요율 0.4% · 한도액 없음') !== null, true);
  eq('진단 쌍방 한도 문구', findText(f1, '중개보수는 중개의뢰인 쌍방으로부터 각각 받되 일방 한도가 2,000,000원') !== null, true);
  eq('진단 적정 문구', findText(f1, '법정 상한 범위 내 적정 — 법정 상한의 85.0%') !== null, true);
  eq('진단 견적 요율 문구', findText(f1, '견적 요율 0.340% — 상한요율 0.4% 기준') !== null, true);
  eq('진단 지급 시기 문구', findText(f1, '지급 시기는 거래대금 지급 완료일') !== null, true);
  eq('진단 손해배상 충족 문구', findText(f1, '손해배상 보장금액 충족 — 200,000,000원 (개인 · 법정 최소 200,000,000원)') !== null, true);
  eq('진단 법정 요율 상한 안내', findText(f1, '법정 요율은 상한 — 실제 보수는 협의로 정하고 한도 초과는 금지') !== null, true);
  eq('진단 주택 면적 1/2 문구', findText(f1, '주택 면적이 1/2 이상이면 주택 요율') !== null, true);
  var f2 = comp({ price: 170000000, quote: 0 }).findings;
  eq('진단 한도액 적용 문구', findText(f2, '한도액 적용 — 요율 금액 850,000원 > 한도액 800,000원 → 법정 상한 800,000원') !== null, true);
  var f3 = comp({ property: 'officetel', dealType: 'jeonse', price: 200000000, taxType: 'simple', quote: 760000 }).findings;
  eq('진단 오피스텔 문구', findText(f3, '주거용 오피스텔 — 상한요율 0.4% (한도액 없음)') !== null, true);
  var f4 = comp({ property: 'other', price: 500000000, quote: 4500000 }).findings;
  eq('진단 주택 외 문구', findText(f4, '주택 외 — 0.9% 이내 협의 (사무소 게시 상한요율 이하)') !== null, true);
  eq('주택 외 상한 동일 → 주의', comp({ property: 'other', price: 500000000, quote: 4500000 }).verdict.label, '주의');
  var f5 = comp({ dealType: 'monthly', deposit: 10000000, monthlyRent: 400000, quote: 200000 }).findings;
  eq('진단 월세 100배 문구', findText(f5, '월세 환산보증금 100배 적용 — 50,000,000원') !== null, true);
  eq('월세 100/40 상한 동일 → 주의', comp({ dealType: 'monthly', deposit: 10000000, monthlyRent: 400000, quote: 200000 }).verdict.label, '주의');

  window.__regTests = T;
})();
