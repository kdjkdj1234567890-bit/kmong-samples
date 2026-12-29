/* CarReg Guard 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__regTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var M = window.CRG;
  var T = window.__regTests = [];
  var TODAY = '2026-12-29';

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
      preset: null, today: TODAY, name: '테스트 차량', dealType: 'new', vehicleType: 'passenger', fuel: 'gas', region: 'seoul',
      cc: 1998, price: 30000000, stdValue: 0, priceMode: 'included', evSize: 'mid', bondMode: 'sell', discountPct: 10,
      bondFaceOverride: '', plateType: 'general', stampFee: '', dealerFee: 0, warrantyFee: 0, agencyFee: 0, quoteTotal: 0
    };
    if (extra) Object.keys(extra).forEach(function (k) { d[k] = extra[k]; });
    return d;
  }
  function comp(extra) { return M.compute(baseInput(extra)); }
  function bondFace(extra) { var r = comp(extra); return r.metrics.bondFace; }
  function bondExempt(extra) { return comp(extra).metrics.bondExempt; }
  function presetComp(id, extra) {
    var inp = M.presetInput(id); inp.today = TODAY;
    if (extra) Object.keys(extra).forEach(function (k) { inp[k] = extra[k]; });
    return M.compute(inp);
  }

  /* ── 1. 상수·데이터 ── */
  eq('VERSION', M.VERSION, '1.0.0');
  eq('MAX_SLOTS', M.MAX_SLOTS, 8);
  eq('RATIO_GOOD', M.RATIO_GOOD, 1.00);
  eq('RATIO_WARN', M.RATIO_WARN, 1.10);
  eq('VAT_DIVISOR', M.VAT_DIVISOR, 1.1);
  eq('BOND_UNIT', M.BOND_UNIT, 5000);
  eq('DEFAULT_DISCOUNT_PCT', M.DEFAULT_DISCOUNT_PCT, 10);
  eq('INJI_FEE', M.INJI_FEE, 3000);
  eq('STAMP_NEW', M.STAMP_NEW, 2000);
  eq('STAMP_USED', M.STAMP_USED, 1000);
  eq('STAMP_CANCEL', M.STAMP_CANCEL, 1000);
  eq('LICENSE_CHANGE_FEE', M.LICENSE_CHANGE_FEE, 15000);
  eq('CANCEL_LICENSE_FEE', M.CANCEL_LICENSE_FEE, 15000);
  eq('CANCEL_STANDARD', M.CANCEL_STANDARD, 16000);
  eq('LIGHT_TAX_LIMIT', M.LIGHT_TAX_LIMIT, 750000);
  eq('ECO_TAX_LIMIT', M.ECO_TAX_LIMIT, 1400000);
  eq('SEOUL_ECO_BOND_LIMIT', M.SEOUL_ECO_BOND_LIMIT, 2500000);
  eq('SEOUL_HYBRID_BOND_LIMIT', M.SEOUL_HYBRID_BOND_LIMIT, 1400000);
  eq('REGION_HYBRID_BOND_LIMIT', M.REGION_HYBRID_BOND_LIMIT, 1500000);
  eq('LIGHT_TAX_END', M.LIGHT_TAX_END, '2027-12-31');
  eq('EV_TAX_END', M.EV_TAX_END, '2026-12-31');
  eq('HYDROGEN_TAX_END', M.HYDROGEN_TAX_END, '2027-12-31');
  eq('HYDROGEN_TRUCK_END', M.HYDROGEN_TRUCK_END, '2028-12-31');
  eq('SEOUL_ECO_BOND_END', M.SEOUL_ECO_BOND_END, '2026-12-31');
  eq('SEOUL_HYBRID_BOND_END', M.SEOUL_HYBRID_BOND_END, '2026-12-31');
  eq('BUSAN_NEW_BOND_END', M.BUSAN_NEW_BOND_END, '2026-12-31');
  eq('INCHEON_NEW_BOND_END', M.INCHEON_NEW_BOND_END, '2026-12-31');
  eq('DAEGU_EXEMPT_END', M.DAEGU_EXEMPT_END, '2029-12-31');
  eq('SEOUL_SMALL_END', M.SEOUL_SMALL_END, '2028-12-31');
  eq('MAX_PRICE', M.MAX_PRICE, 1e12);
  eq('MAX_QUOTE', M.MAX_QUOTE, 1e11);
  eq('MAX_FEE', M.MAX_FEE, 1e9);
  eq('MAX_CC', M.MAX_CC, 10000);
  eq('TAX_RATES passenger', M.TAX_RATES.passenger, 0.07);
  eq('TAX_RATES light', M.TAX_RATES.light, 0.04);
  eq('TAX_RATES van', M.TAX_RATES.van, 0.05);
  eq('TAX_RATES truck', M.TAX_RATES.truck, 0.05);
  eq('TAX_RATES business', M.TAX_RATES.business, 0.04);
  eq('VEHICLE_TYPES 길이', M.VEHICLE_TYPES.length, 5);
  eq('VEHICLE_TYPES ids', M.VEHICLE_TYPES.map(function (x) { return x.id; }).join(','), 'passenger,light,van,truck,business');
  eq('VEHICLE_TYPES rates', M.VEHICLE_TYPES.map(function (x) { return x.rate; }).join(','), '0.07,0.04,0.05,0.05,0.04');
  eq('FUELS 길이', M.FUELS.length, 4);
  eq('FUELS ids', M.FUELS.map(function (x) { return x.id; }).join(','), 'gas,hybrid,ev,hydrogen');
  eq('DEAL_TYPES 길이', M.DEAL_TYPES.length, 3);
  eq('DEAL_TYPES ids', M.DEAL_TYPES.map(function (x) { return x.id; }).join(','), 'new,used,cancel');
  eq('EV_SIZES ids', M.EV_SIZES.map(function (x) { return x.id; }).join(','), 'small,mid,large,mpv');
  eq('EV_SIZES rates', M.EV_SIZES.map(function (x) { return x.rate; }).join(','), '0.09,0.12,0.2,0.05');
  eq('REGIONS 길이', M.REGIONS.length, 9);
  eq('REGIONS ids', M.REGIONS.map(function (x) { return x.id; }).join(','), 'seoul,gyeonggi,incheon,busan,daegu,gwangju,daejeon,ulsan,other');
  eq('PLATES ids', M.PLATES.map(function (x) { return x.id; }).join(','), 'none,general,large,film,ev');
  eq('PLATES amounts', M.PLATES.map(function (x) { return x.amount; }).join(','), '0,7500,9000,21000,21700');
  eq('TAX_ROWS 길이', M.TAX_ROWS.length, 8);
  eq('BOND_ROWS 길이', M.BOND_ROWS.length, 9);
  eq('PRESETS 길이', M.PRESETS.length, 3);
  eq('PRESETS ids', M.PRESETS.map(function (x) { return x.id; }).join(','), 'fair,caution,over');
  eq('BOND_RATES.seoul.new.mid', M.BOND_RATES.seoul.new.mid, 0.12);
  eq('BOND_RATES.seoul.new.high', M.BOND_RATES.seoul.new.high, 0.20);
  eq('BOND_RATES.seoul.used.mid', M.BOND_RATES.seoul.used.mid, 0.06);
  eq('BOND_RATES.seoul.used.high', M.BOND_RATES.seoul.used.high, 0.06);
  eq('BOND_RATES.gyeonggi.new.mid', M.BOND_RATES.gyeonggi.new.mid, 0.08);
  eq('BOND_RATES.gyeonggi.new.high', M.BOND_RATES.gyeonggi.new.high, 0.12);
  eq('BOND_RATES.gyeonggi.used.mid', M.BOND_RATES.gyeonggi.used.mid, 0.04);
  eq('BOND_RATES.gyeonggi.used.high', M.BOND_RATES.gyeonggi.used.high, 0.06);
  eq('BOND_RATES.busan.new.mid', M.BOND_RATES.busan.new.mid, 0);
  eq('BOND_RATES.busan.used.mid', M.BOND_RATES.busan.used.mid, 0.04);
  eq('BOND_RATES.daegu.new.high', M.BOND_RATES.daegu.new.high, 0.05);
  eq('BOND_RATES.daegu.new.mid', M.BOND_RATES.daegu.new.mid, 0);
  eq('BOND_RATES.daegu.used.mid', M.BOND_RATES.daegu.used.mid, 0);
  eq('BOND_RATES.incheon.new.high', M.BOND_RATES.incheon.new.high, 0.05);
  eq('BOND_RATES.incheon.used.mid', M.BOND_RATES.incheon.used.mid, 0.03);
  eq('BOND_RATES.gwangju.new.mid', M.BOND_RATES.gwangju.new.mid, 0.04);
  eq('BOND_RATES.daejeon.new.mid', M.BOND_RATES.daejeon.new.mid, 0.04);
  eq('BOND_RATES.ulsan.new.mid', M.BOND_RATES.ulsan.new.mid, 0.08);
  eq('BOND_RATES.ulsan.new.high', M.BOND_RATES.ulsan.new.high, 0.12);
  eq('BOND_RATES.other.new.high', M.BOND_RATES.other.new.high, 0.05);

  /* ── 2. 유틸 ── */
  eq('num 숫자', M.num(1234), 1234);
  eq('num 콤마 문자열', M.num('1,234,567'), 1234567);
  eq('num 빈 문자열', M.num(''), 0);
  eq('num null', M.num(null), 0);
  eq('num 이상값', M.num('abc'), 0);
  eq('fmt 0', M.fmt(0), '0');
  eq('fmt 1984000', M.fmt(1984000), '1,984,000');
  eq('fmtDec 1자리', M.fmtDec(98.286, 1), '98.3');
  eq('pct 0.98286', M.pct(0.98286, 1), '98.3%');
  eq('signed +', M.signed(119170), '+119,170');
  eq('signed -', M.signed(-34000), '-34,000');
  eq('signed 0', M.signed(0), '0');
  eq('floor10 909090.88', M.floor10(909090.88), 909090);
  eq('floor10 2863636.3', M.floor10(2863636.3), 2863630);
  eq('floor10 1022725', M.floor10(1022725), 1022720);
  eq('floorUnit 3272727.24', M.floorUnit(3272727.24, 5000), 3270000);
  eq('floorUnit 4909090.8', M.floorUnit(4909090.8, 5000), 4905000);
  eq('floorUnit 800000', M.floorUnit(800000, 5000), 800000);
  eq('floor 22727272.72', M.floor(22727272.72), 22727272);
  eq('todayISO 형식', /^\d{4}-\d{2}-\d{2}$/.test(M.todayISO()), true);

  /* 배기량 구간 */
  eq('ccBand seoul 999', M.ccBand('seoul', 999), 'tiny');
  eq('ccBand seoul 1000', M.ccBand('seoul', 1000), 'low');
  eq('ccBand seoul 1599', M.ccBand('seoul', 1599), 'low');
  eq('ccBand seoul 1600', M.ccBand('seoul', 1600), 'mid');
  eq('ccBand seoul 1999', M.ccBand('seoul', 1999), 'mid');
  eq('ccBand seoul 2000', M.ccBand('seoul', 2000), 'high');
  eq('ccBand gyeonggi 1600', M.ccBand('gyeonggi', 1600), 'low');
  eq('ccBand gyeonggi 1601', M.ccBand('gyeonggi', 1601), 'mid');
  eq('ccBand gyeonggi 2000', M.ccBand('gyeonggi', 2000), 'mid');
  eq('ccBand gyeonggi 2001', M.ccBand('gyeonggi', 2001), 'high');
  eq('ccBand gwangju 1600', M.ccBand('gwangju', 1600), 'low');
  eq('ccBand gwangju 1601', M.ccBand('gwangju', 1601), 'mid');
  eq('ccBand gwangju 2000', M.ccBand('gwangju', 2000), 'mid');
  eq('ccBand gwangju 2001', M.ccBand('gwangju', 2001), 'high');
  eq('ccBand incheon 1600', M.ccBand('incheon', 1600), 'mid');
  eq('ccBand incheon 1999', M.ccBand('incheon', 1999), 'mid');
  eq('ccBand incheon 2000', M.ccBand('incheon', 2000), 'high');
  eq('ccBand ulsan 1600', M.ccBand('ulsan', 1600), 'mid');
  eq('ccBand ulsan 2000', M.ccBand('ulsan', 2000), 'high');

  /* ── 3. 정규화 ── */
  (function () {
    var n = M.normalize({});
    eq('normalize 기본 dealType', n.dealType, 'new');
    eq('normalize 기본 vehicleType', n.vehicleType, 'passenger');
    eq('normalize 기본 fuel', n.fuel, 'gas');
    eq('normalize 기본 region', n.region, 'seoul');
    eq('normalize 기본 priceMode', n.priceMode, 'included');
    eq('normalize 기본 bondMode', n.bondMode, 'sell');
    eq('normalize 기본 plateType 신차', n.plateType, 'general');
    eq('normalize 기본 stampFee 신차', n.stampFee, 2000);
    eq('normalize 기본 discountPct', n.discountPct, 10);
    eq('normalize 기본 bondFaceOverride', n.bondFaceOverride, null);
    eq('normalize 기본 이름', n.name, '차량');
    eq('normalize 중고 plateType 기본', M.normalize({ dealType: 'used' }).plateType, 'none');
    eq('normalize 중고 stampFee 기본', M.normalize({ dealType: 'used' }).stampFee, 1000);
    eq('normalize 말소 stampFee 기본', M.normalize({ dealType: 'cancel' }).stampFee, 1000);
    eq('normalize 말소 plateType 기본', M.normalize({ dealType: 'cancel' }).plateType, 'none');
    eq('normalize 잘못된 dealType', M.normalize({ dealType: 'xx' }).dealType, 'new');
    eq('normalize 잘못된 vehicleType', M.normalize({ vehicleType: 'xx' }).vehicleType, 'passenger');
    eq('normalize 잘못된 fuel', M.normalize({ fuel: 'xx' }).fuel, 'gas');
    eq('normalize 잘못된 region', M.normalize({ region: 'xx' }).region, 'seoul');
    eq('normalize 잘못된 evSize', M.normalize({ evSize: 'xx' }).evSize, 'mid');
    eq('normalize 잘못된 priceMode', M.normalize({ priceMode: 'xx' }).priceMode, 'included');
    eq('normalize 잘못된 bondMode', M.normalize({ bondMode: 'xx' }).bondMode, 'sell');
    eq('normalize 잘못된 plateType', M.normalize({ plateType: 'xx' }).plateType, 'general');
    eq('normalize 음수 price → 0', M.normalize({ price: -100 }).price, 0);
    eq('normalize 가격 상한', M.normalize({ price: 9e18 }).price, 1e12);
    eq('normalize 할인율 150 → 100', M.normalize({ discountPct: 150 }).discountPct, 100);
    eq('normalize 할인율 음수 → 0', M.normalize({ discountPct: -5 }).discountPct, 0);
    eq('normalize cc 상한', M.normalize({ cc: 999999 }).cc, 10000);
    eq('normalize quote 상한', M.normalize({ quoteTotal: 9e18 }).quoteTotal, 1e11);
    eq('normalize fee 상한', M.normalize({ agencyFee: 9e18 }).agencyFee, 1e9);
    eq('normalize clamped 기록', M.normalize({ price: -1 }).flags.clamped.indexOf('price') >= 0, true);
    eq('normalize 이름 60자 자름', M.normalize({ name: new Array(80).join('가') }).name.length, 60);
    eq('normalize 공백 이름 → 차량', M.normalize({ name: '   ' }).name, '차량');
    eq('normalize bondFaceOverride 0 유지', M.normalize({ bondFaceOverride: 0 }).bondFaceOverride, 0);
    eq('normalize bondFaceOverride 빈값 → null', M.normalize({ bondFaceOverride: '' }).bondFaceOverride, null);
  })();

  /* ── 4. 신차 승용 가솔린 (서울 · 1,998cc · 3,000만 원) ── */
  var r1 = comp({});
  eq('신차 과세표준 27,272,727', r1.metrics.taxable, 27272727);
  eq('신차 산출세액 1,909,090', r1.metrics.grossTax, 1909090);
  eq('신차 감면 0', r1.metrics.exemptionAmount, 0);
  eq('신차 취득세 1,909,090', r1.metrics.tax, 1909090);
  eq('신차 실효세율 7.0%', M.fmtDec(r1.metrics.effectiveRatePct, 2), '7.00');
  eq('신차 서울 공채 매입률 12%', r1.metrics.bondRatePct, 12);
  eq('신차 서울 공채 매입액 3,270,000', r1.metrics.bondFace, 3270000);
  eq('신차 서울 공채 할인 부담 327,000', r1.metrics.bondCost, 327000);
  eq('신차 수입인지 3,000', r1.metrics.inji, 3000);
  eq('신차 증지대 2,000', r1.metrics.stamp, 2000);
  eq('신차 번호판대 일반 7,500', r1.metrics.plateAmt, 7500);
  eq('신차 등록면허세 0', r1.metrics.licenseFee, 0);
  eq('신차 등록 실비 12,500', r1.metrics.legalFees, 12500);
  eq('신차 표준 실비용 2,248,590', r1.metrics.standard, 2248590);
  eq('신차 제시 0 판정 입력 대기', r1.verdict.label, '입력 대기');
  eq('신차 제시 0 vtitle', r1.verdict.title, '제시 총 부대비용을 입력하세요');
  eq('신차 제시 0 vsub 표준', r1.verdict.sub.indexOf('표준 실비용 2,248,590원') >= 0, true);
  eq('신차 flags hasTaxable', r1.flags.hasTaxable, true);
  eq('신차 flags hasQuote false', r1.flags.hasQuote, false);
  eq('신차 flags newCar', r1.flags.newCar, true);
  eq('신차 flags priceIncluded', r1.flags.priceIncluded, true);
  eq('신차 findings 과세표준', findText(r1.findings, '과세표준 27,272,727원 = 출고가 30,000,000원 ÷ 1.1') !== null, true);
  eq('신차 findings 세율', findText(r1.findings, '비영업용 승용 — 세율 7% · 산출세액 1,909,090원') !== null, true);
  eq('신차 findings 감면 없음', findText(r1.findings, '취득세 감면 해당 없음') !== null, true);
  eq('신차 findings 실효세율', findText(r1.findings, '실효 취득세율 7.00% — 취득세 1,909,090원') !== null, true);
  eq('신차 findings 공채 매입액', findText(r1.findings, '공채 매입액 3,270,000원 — 서울 서울 도시철도공채 — 1,600~2,000cc 12%') !== null, true);
  eq('신차 findings 공채 할인', findText(r1.findings, '공채 즉시 매도 할인 부담 327,000원 = 매입액 3,270,000원 × 할인율 10.0%') !== null, true);
  eq('신차 findings 등록 실비', findText(r1.findings, '등록 실비 12,500원 = 수입인지 3,000원 + 증지대 2,000원 + 번호판대 7,500원') !== null, true);
  eq('신차 findings 등록면허세 없음', findText(r1.findings, '취득 시 등록면허세 없음') !== null, true);
  eq('신차 findings 매매대행 없음', findText(r1.findings, '매매·대행 비용 없음') !== null, true);
  eq('신차 findings 신규등록 기한', findText(r1.findings, '신규등록은 임시운행허가 기간 만료일까지') !== null, true);
  eq('신차 findings 면책', findText(r1.findings, '참고용 시뮬레이션 — 지방세법') !== null, true);
  eq('신차 items 9개', r1.items.length, 9);
  eq('신차 items tax 1,909,090', r1.items[0].amount, 1909090);
  eq('신차 items bond 327,000', r1.items[1].amount, 327000);
  eq('신차 items 합 = standard', r1.items.reduce(function (s, x) { return s + x.amount; }, 0), r1.metrics.standard);

  /* VAT 제외 모드 */
  var r1b = comp({ price: 27272727, priceMode: 'excluded' });
  eq('VAT 제외 과세표준 그대로', r1b.metrics.taxable, 27272727);
  eq('VAT 제외 취득세 동일', r1b.metrics.tax, 1909090);
  eq('VAT 제외 포함환산 30,000,000', r1b.metrics.priceIncl, 30000000);
  eq('VAT 제외 findings 문구', findText(r1b.findings, '과세표준 27,272,727원 = 입력 공급가액') !== null, true);

  /* ── 5. 경차 ── */
  var light = comp({ vehicleType: 'light', price: 25000000, cc: 998 });
  eq('경차 과세표준 22,727,272', light.metrics.taxable, 22727272);
  eq('경차 산출세액 909,090', light.metrics.grossTax, 909090);
  eq('경차 감면 750,000', light.metrics.exemptionAmount, 750000);
  eq('경차 취득세 159,090', light.metrics.tax, 159090);
  eq('경차 flags lightExempt', light.flags.lightExempt, true);
  eq('경차 공채 면제', light.metrics.bondExempt, true);
  eq('경차 공채 면제 사유', light.metrics.bondReason.indexOf('경형자동차 — 채권 매입 대상 아님') >= 0, true);
  eq('경차 표준 실비용 171,590', light.metrics.standard, 171590);
  eq('경차 findings 감면', findText(light.findings, '경차 취득세 감면 750,000원 공제 — 취득세 159,090원') !== null, true);
  eq('경차 findings 공채 면제', findText(light.findings, '공채(채권) 매입 면제 — 경형자동차') !== null, true);
  var light2 = comp({ vehicleType: 'light', price: 10000000, cc: 998 });
  eq('경차 소액 산출세액 363,630', light2.metrics.grossTax, 363630);
  eq('경차 소액 감면 = 산출세액', light2.metrics.exemptionAmount, 363630);
  eq('경차 소액 취득세 0', light2.metrics.tax, 0);
  var lightOld = comp({ vehicleType: 'light', price: 25000000, cc: 998, today: '2028-01-01' });
  eq('경차 감면 종료 2028년', lightOld.metrics.exemptionAmount, 0);
  eq('경차 감면 종료 취득세 909,090', lightOld.metrics.tax, 909090);

  /* ── 6. 전기차 ── */
  var ev = comp({ fuel: 'ev', price: 45000000, region: 'seoul', evSize: 'mid', plateType: 'ev', agencyFee: 100000 });
  eq('전기차 과세표준 40,909,090', ev.metrics.taxable, 40909090);
  eq('전기차 산출세액 2,863,630', ev.metrics.grossTax, 2863630);
  eq('전기차 감면 1,400,000', ev.metrics.exemptionAmount, 1400000);
  eq('전기차 취득세 1,463,630', ev.metrics.tax, 1463630);
  eq('전기차 flags evExempt', ev.flags.evExempt, true);
  eq('전기차 서울 공채 기준매입액 4,905,000', ev.metrics.bondBaseFace, 4905000);
  eq('전기차 서울 공채 감면 2,500,000', ev.metrics.bondDeduction, 2500000);
  eq('전기차 서울 공채 매입액 2,405,000', ev.metrics.bondFace, 2405000);
  eq('전기차 공채 할인 240,500', ev.metrics.bondCost, 240500);
  eq('전기차 전기차 번호판 21,700', ev.metrics.plateAmt, 21700);
  eq('전기차 등록 실비 26,700', ev.metrics.legalFees, 26700);
  eq('전기차 표준 실비용 1,830,830', ev.metrics.standard, 1830830);
  eq('전기차 findings 감면 문구', findText(ev.findings, '전기차 취득세 감면 1,400,000원 공제 — 취득세 1,463,630원') !== null, true);
  eq('전기차 findings 감면 기한 문구', findText(ev.findings, '2026.12.31 취득분까지') !== null, true);
  eq('전기차 findings 공채 감면 문구', findText(ev.findings, '전기·수소차 공채 매입 감면 250만 원 (2026.12.31 등록분까지)') !== null, true);
  var evSmall = comp({ fuel: 'ev', price: 45000000, region: 'seoul', evSize: 'small', plateType: 'ev' });
  eq('전기차 소형 9% 기준매입액 3,680,000', evSmall.metrics.bondBaseFace, 3680000);
  eq('전기차 소형 매입액 1,180,000', evSmall.metrics.bondFace, 1180000);
  eq('전기차 소형 할인 118,000', evSmall.metrics.bondCost, 118000);
  var evLarge = comp({ fuel: 'ev', price: 45000000, region: 'seoul', evSize: 'large', plateType: 'ev' });
  eq('전기차 대형 20% 기준매입액 8,180,000', evLarge.metrics.bondBaseFace, 8180000);
  eq('전기차 대형 매입액 5,680,000', evLarge.metrics.bondFace, 5680000);
  var evMpv = comp({ fuel: 'ev', price: 45000000, region: 'seoul', evSize: 'mpv', plateType: 'ev' });
  eq('전기차 다목적 5% 면제(감면으로 0)', evMpv.metrics.bondExempt, true);
  eq('전기차 다목적 공채 부담 0', evMpv.metrics.bondCost, 0);
  eq('전기차 다목적 면제 사유', evMpv.metrics.bondReason, '공채 매입 감면으로 매입액 0원');
  var evUsed = comp({ fuel: 'ev', dealType: 'used', price: 30000000, region: 'seoul', plateType: 'none' });
  eq('중고 전기차 과세표준 30,000,000', evUsed.metrics.taxable, 30000000);
  eq('중고 전기차 취득세 700,000', evUsed.metrics.tax, 700000);
  eq('중고 전기차 서울 공채 6% 기준 1,800,000', evUsed.metrics.bondBaseFace, 1800000);
  eq('중고 전기차 공채 감면으로 면제', evUsed.metrics.bondExempt, true);
  eq('중고 전기차 공채 부담 0', evUsed.metrics.bondCost, 0);
  eq('전기차 경기 공채 면제', bondExempt({ fuel: 'ev', region: 'gyeonggi' }), true);
  eq('전기차 부산 공채 면제', bondExempt({ fuel: 'ev', region: 'busan' }), true);
  eq('전기차 대구 공채 면제', bondExempt({ fuel: 'ev', region: 'daegu' }), true);
  eq('전기차 인천 신규 공채 면제', bondExempt({ fuel: 'ev', region: 'incheon', dealType: 'new' }), true);
  eq('전기차 대전 공채 면제', bondExempt({ fuel: 'ev', region: 'daejeon' }), true);
  eq('전기차 울산 공채 면제', bondExempt({ fuel: 'ev', region: 'ulsan' }), true);
  var evAfter = comp({ fuel: 'ev', price: 45000000, today: '2027-01-01', plateType: 'ev' });
  eq('2027년 전기차 감면 0', evAfter.metrics.exemptionAmount, 0);
  eq('2027년 전기차 취득세 2,863,630', evAfter.metrics.tax, 2863630);
  eq('2027년 전기차 공채 감면 0', evAfter.metrics.bondDeduction, 0);
  eq('2027년 전기차 flags evExpired', evAfter.flags.evExpired, true);
  eq('2027년 전기차 findings 종료', findText(evAfter.findings, '전기차 취득세 감면 종료') !== null, true);

  /* ── 7. 수소차 ── */
  var hydro = comp({ fuel: 'hydrogen', price: 45000000, region: 'seoul', evSize: 'mid', plateType: 'ev' });
  eq('수소차 감면 1,400,000', hydro.metrics.exemptionAmount, 1400000);
  eq('수소차 취득세 1,463,630', hydro.metrics.tax, 1463630);
  eq('수소차 flags hydrogenExempt', hydro.flags.hydrogenExempt, true);
  eq('수소차 공채 감면 2,500,000', hydro.metrics.bondDeduction, 2500000);
  eq('수소차 findings 문구', findText(hydro.findings, '수소차 취득세 감면 1,400,000원 공제 — 취득세 1,463,630원') !== null, true);
  var hydroAfter = comp({ fuel: 'hydrogen', price: 45000000, today: '2028-01-01', plateType: 'ev' });
  eq('2028년 수소차 감면 0', hydroAfter.metrics.exemptionAmount, 0);
  var hydroTruck = comp({ fuel: 'hydrogen', vehicleType: 'truck', price: 45000000 });
  eq('수소 화물차 산출세액 2,045,450', hydroTruck.metrics.grossTax, 2045450);
  eq('수소 화물차 감면 1,022,720', hydroTruck.metrics.exemptionAmount, 1022720);
  eq('수소 화물차 취득세 1,022,730', hydroTruck.metrics.tax, 1022730);
  eq('수소 화물차 findings', findText(hydroTruck.findings, '수소 화물차 취득세 50% 경감') !== null, true);
  eq('수소 화물차 공채 자동 제외', hydroTruck.metrics.bondExempt, true);

  /* ── 8. 하이브리드 ── */
  var hyb = comp({ fuel: 'hybrid', price: 30000000, region: 'seoul' });
  eq('하이브리드 취득세 감면 0', hyb.metrics.exemptionAmount, 0);
  eq('하이브리드 취득세 1,909,090', hyb.metrics.tax, 1909090);
  eq('하이브리드 flags hybridFuel', hyb.flags.hybridFuel, true);
  eq('하이브리드 서울 공채 기준 3,270,000', hyb.metrics.bondBaseFace, 3270000);
  eq('하이브리드 서울 공채 감면 1,400,000', hyb.metrics.bondDeduction, 1400000);
  eq('하이브리드 서울 공채 매입액 1,870,000', hyb.metrics.bondFace, 1870000);
  eq('하이브리드 서울 할인 187,000', hyb.metrics.bondCost, 187000);
  eq('하이브리드 findings 문구', findText(hyb.findings, '하이브리드 취득세 감면 없음') !== null, true);
  eq('하이브리드 서울 소형(1,500cc) 면제', bondExempt({ fuel: 'hybrid', region: 'seoul', cc: 1500 }), true);
  var hybGg = comp({ fuel: 'hybrid', price: 30000000, region: 'gyeonggi' });
  eq('하이브리드 경기 공채 8% 2,180,000', hybGg.metrics.bondFace, 2180000);
  eq('하이브리드 경기 감면 없음', hybGg.metrics.bondDeduction, 0);
  eq('하이브리드 부산 면제', bondExempt({ fuel: 'hybrid', region: 'busan' }), true);
  eq('하이브리드 대구 면제', bondExempt({ fuel: 'hybrid', region: 'daegu' }), true);
  eq('하이브리드 인천 신규 면제', bondExempt({ fuel: 'hybrid', region: 'incheon', dealType: 'new' }), true);
  eq('하이브리드 인천 이전 3% 매입', comp({ fuel: 'hybrid', region: 'incheon', dealType: 'used', price: 30000000, plateType: 'none' }).metrics.bondFace, 900000);
  var hybGj = comp({ fuel: 'hybrid', price: 30000000, region: 'gwangju' });
  eq('하이브리드 광주 4% 기준 1,090,000', hybGj.metrics.bondBaseFace, 1090000);
  eq('하이브리드 광주 150만 감면 → 0', hybGj.metrics.bondExempt, true);
  var hybUs = comp({ fuel: 'hybrid', price: 30000000, region: 'ulsan' });
  eq('하이브리드 울산 8% 2,180,000', hybUs.metrics.bondFace, 2180000);
  eq('하이브리드 울산 감면 0', hybUs.metrics.bondDeduction, 0);

  /* ── 9. 중고차 ── */
  var used = comp({ dealType: 'used', price: 20000000, region: 'gyeonggi', cc: 1998, plateType: 'none', stampFee: 1000 });
  eq('중고 과세표준 20,000,000', used.metrics.taxable, 20000000);
  eq('중고 취득세 1,400,000', used.metrics.tax, 1400000);
  eq('중고 경기 공채 4% 800,000', used.metrics.bondFace, 800000);
  eq('중고 경기 할인 80,000', used.metrics.bondCost, 80000);
  eq('중고 증지대 1,000', used.metrics.stamp, 1000);
  eq('중고 번호판 유지 0', used.metrics.plateAmt, 0);
  eq('중고 등록면허세 0', used.metrics.licenseFee, 0);
  eq('중고 표준 실비용 1,484,000', used.metrics.standard, 1484000);
  eq('중고 flags used', used.flags.used, true);
  eq('중고 findings 과세표준', findText(used.findings, '과세표준 20,000,000원 = 실거래가') !== null, true);
  eq('중고 findings 번호 유지', findText(used.findings, '번호판 유지(변경 없음) — 번호판대·등록면허세 0원') !== null, true);
  eq('중고 findings 이전등록 기한', findText(used.findings, '이전등록 기한 — 매매 15일') !== null, true);
  var usedStd = comp({ dealType: 'used', price: 20000000, stdValue: 22000000, region: 'gyeonggi', cc: 1998, plateType: 'none' });
  eq('중고 시가표준액 > 실거래가 과세표준', usedStd.metrics.taxable, 22000000);
  eq('중고 시가표준액 취득세 1,540,000', usedStd.metrics.tax, 1540000);
  eq('중고 시가표준액 공채 880,000', usedStd.metrics.bondFace, 880000);
  eq('중고 시가표준액 findings warn', hasLevel(usedStd.findings, 'warn', '시가표준액이 실거래가') === true, true);
  var usedStdLow = comp({ dealType: 'used', price: 20000000, stdValue: 15000000, region: 'gyeonggi', cc: 1998, plateType: 'none' });
  eq('중고 시가표준액 < 실거래가 과세표준 유지', usedStdLow.metrics.taxable, 20000000);
  eq('중고 시가표준액 이하 findings', findText(usedStdLow.findings, '시가표준액 15,000,000원 이하') !== null, true);
  var usedPlate = comp({ dealType: 'used', price: 20000000, region: 'gyeonggi', cc: 1998, plateType: 'general' });
  eq('중고 번호 변경 번호판대 7,500', usedPlate.metrics.plateAmt, 7500);
  eq('중고 번호 변경 등록면허세 15,000', usedPlate.metrics.licenseFee, 15000);
  eq('중고 번호 변경 등록 실비 26,500', usedPlate.metrics.legalFees, 26500);
  eq('중고 번호 변경 표준 1,506,500', usedPlate.metrics.standard, 1506500);
  eq('중고 번호 변경 flags plateChanged', usedPlate.flags.plateChanged, true);
  eq('중고 번호 변경 findings', findText(usedPlate.findings, '번호 변경 시 등록면허세 15,000원 + 번호판대 7,500원 추가') !== null, true);

  /* ── 10. 공채 지역별 매입률 ── */
  var taxable20 = 20000000;
  function faceOf(region, deal, cc) {
    return comp({ region: region, dealType: deal, price: deal === 'new' ? 22000000 : 20000000, priceMode: 'excluded', cc: cc, vehicleType: 'passenger', fuel: 'gas', plateType: deal === 'new' ? 'general' : 'none' }).metrics.bondFace;
  }
  /* priceMode excluded 22,000,000 → 과세표준 22,000,000 — 대신 아래 taxable20 기준 위해 직접 계산 */
  function bondFaceAt(region, deal, cc, taxable) {
    return M.bondAuto(M.normalize({ region: region, dealType: deal, cc: cc, vehicleType: 'passenger', fuel: 'gas' }), taxable, TODAY).face;
  }
  eq('공채 신규 1,998cc 서울 12%', bondFaceAt('seoul', 'new', 1998, taxable20), 2400000);
  eq('공채 신규 1,998cc 경기 8%', bondFaceAt('gyeonggi', 'new', 1998, taxable20), 1600000);
  eq('공채 신규 1,998cc 인천 면제', bondFaceAt('incheon', 'new', 1998, taxable20), 0);
  eq('공채 신규 1,998cc 부산 면제', bondFaceAt('busan', 'new', 1998, taxable20), 0);
  eq('공채 신규 1,998cc 대구 면제', bondFaceAt('daegu', 'new', 1998, taxable20), 0);
  eq('공채 신규 1,998cc 광주 4%', bondFaceAt('gwangju', 'new', 1998, taxable20), 800000);
  eq('공채 신규 1,998cc 대전 4%', bondFaceAt('daejeon', 'new', 1998, taxable20), 800000);
  eq('공채 신규 1,998cc 울산 8%', bondFaceAt('ulsan', 'new', 1998, taxable20), 1600000);
  eq('공채 신규 1,998cc 기타 4%', bondFaceAt('other', 'new', 1998, taxable20), 800000);
  eq('공채 신규 2,497cc 서울 20%', bondFaceAt('seoul', 'new', 2497, taxable20), 4000000);
  eq('공채 신규 2,497cc 경기 12%', bondFaceAt('gyeonggi', 'new', 2497, taxable20), 2400000);
  eq('공채 신규 2,497cc 인천 5%', bondFaceAt('incheon', 'new', 2497, taxable20), 1000000);
  eq('공채 신규 2,497cc 부산 면제', bondFaceAt('busan', 'new', 2497, taxable20), 0);
  eq('공채 신규 2,497cc 대구 5%', bondFaceAt('daegu', 'new', 2497, taxable20), 1000000);
  eq('공채 신규 2,497cc 광주 5%', bondFaceAt('gwangju', 'new', 2497, taxable20), 1000000);
  eq('공채 신규 2,497cc 대전 5%', bondFaceAt('daejeon', 'new', 2497, taxable20), 1000000);
  eq('공채 신규 2,497cc 울산 12%', bondFaceAt('ulsan', 'new', 2497, taxable20), 2400000);
  eq('공채 신규 2,497cc 기타 5%', bondFaceAt('other', 'new', 2497, taxable20), 1000000);
  eq('공채 이전 1,998cc 서울 6%', bondFaceAt('seoul', 'used', 1998, taxable20), 1200000);
  eq('공채 이전 1,998cc 경기 4%', bondFaceAt('gyeonggi', 'used', 1998, taxable20), 800000);
  eq('공채 이전 1,998cc 인천 3%', bondFaceAt('incheon', 'used', 1998, taxable20), 600000);
  eq('공채 이전 1,998cc 부산 4%', bondFaceAt('busan', 'used', 1998, taxable20), 800000);
  eq('공채 이전 1,998cc 대구 면제', bondFaceAt('daegu', 'used', 1998, taxable20), 0);
  eq('공채 이전 1,998cc 광주 3%', bondFaceAt('gwangju', 'used', 1998, taxable20), 600000);
  eq('공채 이전 1,998cc 대전 4%', bondFaceAt('daejeon', 'used', 1998, taxable20), 800000);
  eq('공채 이전 1,998cc 울산 4%', bondFaceAt('ulsan', 'used', 1998, taxable20), 800000);
  eq('공채 이전 1,998cc 기타 3%', bondFaceAt('other', 'used', 1998, taxable20), 600000);
  eq('공채 이전 2,497cc 서울 6%', bondFaceAt('seoul', 'used', 2497, taxable20), 1200000);
  eq('공채 이전 2,497cc 경기 6%', bondFaceAt('gyeonggi', 'used', 2497, taxable20), 1200000);
  eq('공채 이전 2,497cc 인천 5%', bondFaceAt('incheon', 'used', 2497, taxable20), 1000000);
  eq('공채 이전 2,497cc 부산 4%', bondFaceAt('busan', 'used', 2497, taxable20), 800000);
  eq('공채 이전 2,497cc 대구 5%', bondFaceAt('daegu', 'used', 2497, taxable20), 1000000);
  eq('공채 이전 2,497cc 광주 5%', bondFaceAt('gwangju', 'used', 2497, taxable20), 1000000);
  eq('공채 이전 2,497cc 대전 5%', bondFaceAt('daejeon', 'used', 2497, taxable20), 1000000);
  eq('공채 이전 2,497cc 울산 6%', bondFaceAt('ulsan', 'used', 2497, taxable20), 1200000);
  eq('공채 이전 2,497cc 기타 5%', bondFaceAt('other', 'used', 2497, taxable20), 1000000);
  /* 경계 */
  eq('공채 신규 경기 1600cc 면제', comp({ region: 'gyeonggi', cc: 1600, price: 20000000, priceMode: 'excluded' }).metrics.bondExempt, true);
  eq('공채 신규 경기 1601cc 8%', comp({ region: 'gyeonggi', cc: 1601, price: 20000000, priceMode: 'excluded' }).metrics.bondFace, 1600000);
  eq('공채 신규 경기 2000cc 8%', comp({ region: 'gyeonggi', cc: 2000, price: 20000000, priceMode: 'excluded' }).metrics.bondFace, 1600000);
  eq('공채 신규 경기 2001cc 12%', comp({ region: 'gyeonggi', cc: 2001, price: 20000000, priceMode: 'excluded' }).metrics.bondFace, 2400000);
  eq('공채 신규 서울 1599cc 면제', comp({ region: 'seoul', cc: 1599, price: 20000000, priceMode: 'excluded' }).metrics.bondExempt, true);
  eq('공채 신규 서울 1600cc 12%', comp({ region: 'seoul', cc: 1600, price: 20000000, priceMode: 'excluded' }).metrics.bondFace, 2400000);
  eq('공채 신규 서울 999cc 경형 면제', comp({ region: 'seoul', cc: 999, price: 20000000, priceMode: 'excluded' }).metrics.bondExempt, true);
  eq('공채 신규 대전 1600cc 4%', comp({ region: 'daejeon', cc: 1600, price: 20000000, priceMode: 'excluded' }).metrics.bondFace, 800000);
  eq('공채 신규 서울 면제 사유 소형', comp({ region: 'seoul', cc: 1599, price: 20000000, priceMode: 'excluded' }).metrics.bondReason.indexOf('1,000~1,600cc 미만 신규·이전 매입 면제 (2028-12-31까지') >= 0, true);
  eq('공채 신규 부산 면제 사유', comp({ region: 'busan', cc: 1998, price: 20000000, priceMode: 'excluded' }).metrics.bondReason.indexOf('부산 — 비사업용 승용 신규등록 매입 면제 (2026.12.31까지') >= 0, true);
  eq('공채 신규 인천 면제 사유', comp({ region: 'incheon', cc: 1998, price: 20000000, priceMode: 'excluded' }).metrics.bondReason.indexOf('인천 — 1,600~2,000cc 미만 신규등록 매입 면제 (2026.12.31까지') >= 0, true);
  eq('공채 신규 대구 면제 사유', comp({ region: 'daegu', cc: 1998, price: 20000000, priceMode: 'excluded' }).metrics.bondReason.indexOf('대구 — 2,000cc 미만 신규·이전 매입 면제 (2029-12-31까지)') >= 0, true);
  /* 5,000원 절사 */
  eq('공채 5,000원 절사', bondFaceAt('seoul', 'new', 1998, 20050000), 2405000);
  eq('공채 5,000원 절사 2', bondFaceAt('seoul', 'new', 1998, 40000), 0);

  /* ── 11. 할인율·보유·직접입력 ── */
  eq('할인율 5%', presetComp('fair', { discountPct: 5 }).metrics.bondCost, 40000);
  eq('할인율 15%', presetComp('fair', { discountPct: 15 }).metrics.bondCost, 120000);
  eq('할인율 0%', presetComp('fair', { discountPct: 0 }).metrics.bondCost, 0);
  eq('할인율 100%', presetComp('fair', { discountPct: 100 }).metrics.bondCost, 800000);
  eq('할인율 5% 표준 재계산', presetComp('fair', { discountPct: 5 }).metrics.standard, 1984000 - 40000);
  var hold = comp({ bondMode: 'hold' });
  eq('만기 보유 부담 0', hold.metrics.bondCost, 0);
  eq('만기 보유 flags bondHold', hold.flags.bondHold, true);
  eq('만기 보유 표준 = 세금+수수료', hold.metrics.standard, 1909090 + 12500);
  eq('만기 보유 findings', findText(hold.findings, '공채 만기 보유 — 즉시 매도 할인 부담 0원') !== null, true);
  var overBond = comp({ bondFaceOverride: 1000000, discountPct: 10 });
  eq('공채 직접입력 매입액 1,000,000', overBond.metrics.bondFace, 1000000);
  eq('공채 직접입력 할인 100,000', overBond.metrics.bondCost, 100000);
  eq('공채 직접입력 flags', overBond.flags.bondOverridden, true);
  eq('공채 직접입력 findings', findText(overBond.findings, '공채 매입액 직접 입력 — 1,000,000원') !== null, true);
  var zeroBond = comp({ bondFaceOverride: 0 });
  eq('공채 직접입력 0 → 면제', zeroBond.metrics.bondExempt, true);
  eq('공채 직접입력 0 부담 0', zeroBond.metrics.bondCost, 0);
  var vanBond = comp({ vehicleType: 'van' });
  eq('승합 공채 자동 제외', vanBond.metrics.bondExempt, true);
  eq('승합 공채 사유', vanBond.metrics.bondReason.indexOf('승합 — 지자체별 정액·별도 기준') >= 0, true);
  eq('영업용 세율 4%', comp({ vehicleType: 'business', price: 30000000 }).metrics.taxRatePct, 4);
  eq('승합 세율 5%', comp({ vehicleType: 'van', price: 30000000 }).metrics.taxRatePct, 5);
  eq('화물 세율 5%', comp({ vehicleType: 'truck', price: 30000000 }).metrics.taxRatePct, 5);

  /* ── 12. 판정 경계 (프리셋 fair: 표준 1,984,000) ── */
  var fStd = 1984000;
  eq('fair 표준 1,984,000', presetComp('fair').metrics.standard, fStd);
  eq('fair 제시 1,950,000 적정', presetComp('fair').verdict.label, '적정');
  eq('fair vtitle', presetComp('fair').verdict.title, '적정 — 표준 실비용의 98.3%');
  eq('fair vsub', presetComp('fair').verdict.sub, '제시 1,950,000원 vs 표준 실비용 1,984,000원 (-34,000원) · 취득세·공채·수수료 항목별로 대조하세요');
  eq('fair flags good', presetComp('fair').flags.good, true);
  eq('fair 사실상 ratio', M.fmtDec(presetComp('fair').metrics.ratioPct, 1), '98.3');
  eq('fair diff -34,000', presetComp('fair').metrics.diff, -34000);
  eq('fair findings 적정', findText(presetComp('fair').findings, '표준 실비용 범위 내 적정 — 표준의 98.3%') !== null, true);
  var b100 = presetComp('fair', { quoteTotal: fStd });
  eq('딱 100% → 적정', b100.verdict.label, '적정');
  eq('딱 100% vtitle', b100.verdict.title, '적정 — 표준 실비용의 100.0%');
  eq('딱 100% diff 0', b100.metrics.diff, 0);
  var b101 = presetComp('fair', { quoteTotal: fStd + 1 });
  eq('100% 초과 1원 → 주의', b101.verdict.label, '주의');
  eq('100% 초과 1원 flags caution', b101.flags.caution, true);
  var b110 = presetComp('fair', { quoteTotal: 2182400 });
  eq('딱 110% → 주의', b110.verdict.label, '주의');
  eq('딱 110% ratio', M.fmtDec(b110.metrics.ratioPct, 1), '110.0');
  var b111 = presetComp('fair', { quoteTotal: 2182401 });
  eq('110% 초과 → 과다청구 의심', b111.verdict.label, '과다청구 의심');
  eq('110% 초과 flags over', b111.flags.over, true);
  var lowQ = presetComp('fair', { quoteTotal: 1000000 });
  eq('표준 90% 미만 → 적정 + lowQuote', lowQ.verdict.label, '적정');
  eq('lowQuote flag', lowQ.flags.lowQuote, true);
  eq('lowQuote findings', findText(lowQ.findings, '제시액이 표준 실비용보다 984,000원 낮습니다 — 누락 항목 확인') !== null, true);
  eq('lowQuote reasons', lowQ.verdict.reasons.some(function (x) { return x.text.indexOf('표준보다 999,000원 낮음') < 0 && x.text.indexOf('낮음 — 누락 확인') >= 0; }), true);

  /* 프리셋 2·3 */
  var pc = presetComp('caution');
  eq('caution 표준 1,830,830', pc.metrics.standard, 1830830);
  eq('caution 판정 주의', pc.verdict.label, '주의');
  eq('caution vtitle', pc.verdict.title, '주의 — 표준 실비용의 106.5%');
  eq('caution diff 119,170', pc.metrics.diff, 119170);
  eq('caution findings 주의', findText(pc.findings, '주의 — 표준 실비용의 106.5% (제시 1,950,000원 vs 표준 1,830,830원)') !== null, true);
  eq('caution reasons', pc.verdict.reasons.map(function (x) { return x.text; }).join(' | '), '표준 실비용 대비 106.5% | 취득세 1,463,630원 (감면 1,400,000원) | 공채 할인 240,500원 (10.0%) | 표준 초과 119,170원');
  var po = presetComp('over');
  eq('over 표준 3,164,000', po.metrics.standard, 3164000);
  eq('over 판정 과다청구 의심', po.verdict.label, '과다청구 의심');
  eq('over vtitle', po.verdict.title, '과다청구 의심 — 표준 실비용 초과 1,036,000원 (132.7%)');
  eq('over diff 1,036,000', po.metrics.diff, 1036000);
  eq('over flags over', po.flags.over, true);
  eq('over findings 과다', findText(po.findings, '과다청구 의심 — 표준 실비용 3,164,000원 대비 132.7% (+1,036,000원)') !== null, true);
  eq('over reasons', po.verdict.reasons.map(function (x) { return x.text; }).join(' | '), '표준 실비용 대비 132.7% | 취득세 2,450,000원 | 공채 할인 210,000원 (10.0%) | 표준 초과 1,036,000원');
  eq('presetInput 복사본', (function () { var a = M.presetInput('fair'); a.quoteTotal = 1; return M.presetInput('fair').quoteTotal; })(), 1950000);
  eq('presetById 없음 null', M.presetById('xx'), null);
  eq('presetInput 없음 → fair', M.presetInput('xx').name, '중고 준중형 승용 2,000만 (적정)');

  /* ── 13. 입력 대기 ── */
  var noPrice = comp({ price: 0, quoteTotal: 0 });
  eq('가격 0 입력 대기', noPrice.verdict.label, '입력 대기');
  eq('가격 0 vtitle', noPrice.verdict.title, '차량 가격을 입력하세요');
  eq('가격 0 상한 없음', noPrice.metrics.tax, 0);
  eq('가격 0 공채 0', noPrice.metrics.bondFace, 0);
  eq('가격 0 findings', findText(noPrice.findings, '차량 가격을 입력하면 취득세·공채·등록 실비용을 계산합니다') !== null, true);
  var withQuoteNoPrice = comp({ price: 0, quoteTotal: 500000 });
  eq('가격 0 제시만 → 입력 대기', withQuoteNoPrice.verdict.label, '입력 대기');
  eq('가격 0 제시만 vtitle', withQuoteNoPrice.verdict.title, '차량 가격을 입력하세요');

  /* ── 14. 말소·폐차·승계 참고 ── */
  var cancel = comp({ dealType: 'cancel', quoteTotal: 0 });
  eq('말소 판정 참고', cancel.verdict.label, '참고');
  eq('말소 verdict level info', cancel.verdict.level, 'info');
  eq('말소 vtitle', cancel.verdict.title, '말소등록 실비 16,000원 — 취득세·공채 없음');
  eq('말소 과세표준 0', cancel.metrics.taxable, 0);
  eq('말소 취득세 0', cancel.metrics.tax, 0);
  eq('말소 공채 0', cancel.metrics.bondFace, 0);
  eq('말소 수입인지 0', cancel.metrics.inji, 0);
  eq('말소 증지 1,000', cancel.metrics.stamp, 1000);
  eq('말소 번호판 0', cancel.metrics.plateAmt, 0);
  eq('말소 등록면허세 15,000', cancel.metrics.licenseFee, 15000);
  eq('말소 표준 16,000', cancel.metrics.standard, 16000);
  eq('말소 flags cancel', cancel.flags.cancel, true);
  eq('말소 findings 실비', findText(cancel.findings, '말소등록 실비 16,000원 — 수수료 1,000원 + 등록면허세 15,000원') !== null, true);
  eq('말소 findings 과태료', findText(cancel.findings, '말소등록 지연 과태료 — 소유자 최대 50만 원 · 폐차업자 최대 100만 원') !== null, true);
  eq('말소 findings 환급', findText(cancel.findings, '취득세 환급은 없습니다') !== null, true);
  eq('말소 findings 보상금', findText(cancel.findings, '폐차 보상금 = (차량중량 − 폐기물중량) × 1kg당 고철 단가') !== null, true);
  eq('말소 findings 승계', findText(cancel.findings, '승계(상속·증여)는 이전등록과 같습니다 — 취득세 과세') !== null, true);
  eq('말소 findings 면책', findText(cancel.findings, '말소등록 수수료·등록면허세 부과 방식은 지자체 안내에 따라') !== null, true);
  var cancelQ = comp({ dealType: 'cancel', quoteTotal: 16000 });
  eq('말소 제시 16,000 적정', cancelQ.verdict.label, '적정');
  eq('말소 제시 16,000 title', cancelQ.verdict.title, '적정 — 표준 실비용의 100.0%');
  var cancelOver = comp({ dealType: 'cancel', quoteTotal: 100000 });
  eq('말소 제시 100,000 과다 625%', cancelOver.verdict.label, '과다청구 의심');
  eq('말소 제시 100,000 ratio', M.fmtDec(cancelOver.metrics.ratioPct, 1), '625.0');
  eq('말소 과다 findings', findText(cancelOver.findings, '과다청구 의심 — 표준 실비용 16,000원 대비 100,000원 (625.0%)') !== null, true);
  var cancelAgency = comp({ dealType: 'cancel', quoteTotal: 0, agencyFee: 50000 });
  eq('말소 대행료 50,000 반영', cancelAgency.metrics.standard, 66000);

  /* ── 15. 요약·CSV ── */
  var sum = M.summaryText(presetComp('fair'));
  eq('요약 첫 줄', sum.split('\n')[0], '[CarReg Guard] 중고 준중형 승용 2,000만 (적정) — 중고차 이전등록 · 비영업용 승용 · 가솔린·디젤·LPG · 경기');
  eq('요약 과세표준', sum.indexOf('과세표준: 20,000,000원 (실거래가 20,000,000원)') >= 0, true);
  eq('요약 취득세', sum.indexOf('취득세: 1,400,000원 (세율 7% · 산출 1,400,000원 · 감면 없음)') >= 0, true);
  eq('요약 공채', sum.indexOf('공채: 경기 경기도 지역개발채권 4% → 매입액 800,000원 × 할인율 10.0% = 80,000원') >= 0, true);
  eq('요약 등록 실비', sum.indexOf('등록 실비: 수입인지 3,000원 + 증지대 1,000원 + 번호판대 0원 = 4,000원') >= 0, true);
  eq('요약 매매대행', sum.indexOf('매매·대행: 상사 매도비 300,000원 · 성능보험료 100,000원 · 등록대행료 100,000원 = 500,000원') >= 0, true);
  eq('요약 표준', sum.indexOf('표준 실비용: 1,984,000원') >= 0, true);
  eq('요약 판정', sum.indexOf('제시 총액: 1,950,000원 → 적정 (표준의 98.3% · -34,000원 여유)') >= 0, true);
  eq('요약 면책', sum.indexOf('참고용 시뮬레이션') >= 0, true);
  var sumEv = M.summaryText(presetComp('caution'));
  eq('요약 전기차 감면', sumEv.indexOf('− 감면 1,400,000원 (전기차 취득세 감면 1,400,000원)') >= 0, true);
  eq('요약 전기차 공채 감면', sumEv.indexOf('매입액 2,405,000원 (감면 2,500,000원 차감) × 할인율 10.0% = 240,500원') >= 0, true);
  var sumCancel = M.summaryText(cancel);
  eq('요약 말소 과세표준', sumCancel.indexOf('과세표준: 0원 (말소 — 과세표준 없음)') >= 0, true);
  eq('요약 말소 공채', sumCancel.indexOf('공채: 말소 — 공채 없음') >= 0, true);
  eq('요약 말소 판정', sumCancel.indexOf('제시 총액: 0원 → 참고 (표준의 0.0% · -16,000원 여유)') >= 0, true);
  eq('요약 null', M.summaryText(null), '');
  var csv = M.csvText(presetComp('fair'));
  eq('CSV 헤더', csv.split('\r\n')[0], '구분,항목,값,단위/메모');
  eq('CSV 차량명', csv.indexOf('기본,차량명,"중고 준중형 승용 2,000만 (적정)",') >= 0, true);
  eq('CSV 과세표준', csv.indexOf('과세표준,과세표준,20000000,') >= 0, true);
  eq('CSV 취득세', csv.indexOf('취득세,취득세,1400000,원') >= 0, true);
  eq('CSV 공채 매입액', csv.indexOf('공채,채권 매입액,800000,') >= 0, true);
  eq('CSV 공채 할인', csv.indexOf('공채,즉시 매도 할인 부담,80000,') >= 0, true);
  eq('CSV 표준 실비용', csv.indexOf('판정,표준 실비용,1984000,원') >= 0, true);
  eq('CSV 판정', csv.indexOf('판정,판정,적정,') >= 0, true);
  eq('CSV 면책', csv.indexOf('참고용 시뮬레이션') >= 0, true);
  eq('CSV null', M.csvText(null), '');
  var csvCancel = M.csvText(cancel);
  eq('CSV 말소 판정', csvCancel.indexOf('판정,판정,참고,') >= 0, true);
  eq('CSV 말소 등록면허세', csvCancel.indexOf('등록실비,등록면허세,15000,') >= 0, true);

  /* ── 16. 경계·비정상 ── */
  eq('음수 견적 → 0', comp({ quoteTotal: -100 }).metrics.quoteTotal, 0);
  eq('음수 가격 → 과세표준 0', comp({ price: -500 }).metrics.taxable, 0);
  eq('초대형 가격 보정 후 계산', comp({ price: 9e18, priceMode: 'excluded' }).metrics.taxable, 1e12);
  eq('가격 상한 취득세', comp({ price: 1e12, priceMode: 'excluded' }).metrics.tax, 70000000000);
  eq('cc 0 + 승용 → 경형 아님', comp({ cc: 0 }).metrics.bondExempt, false);
  eq('cc 0 + 승용 서울 → 중형 구간 기준', comp({ cc: 0, region: 'seoul' }).metrics.bondBand, 'mid');
  eq('cc 0 승용 서울 12% 매입', comp({ cc: 0, region: 'seoul' }).metrics.bondFace, 3270000);
  eq('ccBand 0 → mid', M.ccBand('seoul', 0), 'mid');
  eq('말소에서 dealerFee 무시', comp({ dealType: 'cancel', dealerFee: 500000, warrantyFee: 100000 }).metrics.standard, 16000);
  eq('말소에서 plateType 무시', comp({ dealType: 'cancel', plateType: 'ev' }).metrics.plateAmt, 0);
  eq('신차 stampFee 0 허용', comp({ stampFee: 0 }).metrics.stamp, 0);
  eq('신차 stampFee 2500 (타시도)', comp({ stampFee: 2500 }).metrics.standard, 1909090 + 327000 + 3000 + 2500 + 7500);
  eq('중고 타시도 증지 1500', comp({ dealType: 'used', price: 20000000, region: 'gyeonggi', cc: 1998, plateType: 'none', stampFee: 1500 }).metrics.standard, 1484000 + 500);
  eq('현금영수증·부가세 없음 안내', findText(r1.findings, '지방세법 제12조 제1항 제2호') !== null, true);
  eq('전기차 경기 findings 면제 사유', findText(comp({ fuel: 'ev', region: 'gyeonggi' }).findings, '경기 — 전기·수소차는 채권 매입 대상 아님') !== null, true);

  window.__regTests = T;
})();
