/* PestQuote Guard 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__regTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var M = window.PQG;
  var T = window.__regTests = [];
  var TODAY = '2026-12-27';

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
      if (String(findings[i].text).indexOf(sub) >= 0 || String(findings[i].detail || '').indexOf(sub) >= 0) return findings[i];
    }
    return null;
  }
  function fac(id) { return M.facilityById(id); }

  function baseInput(extra) {
    var d = {
      preset: null, today: TODAY, name: '테스트 현장', facility: 'food', area: 500,
      quotePerVisit: 340000, visitsPerYear: 9, setupFee: 0, contractMonths: 12,
      workMin: 50, travelMin: 40, wageHourly: 12000, chemCost: 4500, fuelCost: 3000, supplyCost: 1500, otherCost: 0,
      monthFixed: 300000, monthVisits: 60, targetMarginPct: 35
    };
    if (extra) Object.keys(extra).forEach(function (k) { d[k] = extra[k]; });
    return d;
  }
  function comp(extra) { return M.compute(baseInput(extra)); }

  /* ── 1. 상수·데이터 ── */
  eq('VERSION', M.VERSION, '1.0.0');
  eq('MAX_SLOTS', M.MAX_SLOTS, 8);
  eq('RATIO_LOW', M.RATIO_LOW, 0.80);
  eq('RATIO_HIGH', M.RATIO_HIGH, 1.10);
  eq('RATIO_OVER', M.RATIO_OVER, 1.40);
  eq('MAX_AREA', M.MAX_AREA, 2000000);
  eq('MAX_QUOTE', M.MAX_QUOTE, 1000000000);
  eq('MAX_VISITS', M.MAX_VISITS, 365);
  eq('MAX_MONTHS', M.MAX_MONTHS, 120);
  eq('DEFAULT_TARGET_MARGIN_PCT', M.DEFAULT_TARGET_MARGIN_PCT, 35);
  eq('DEFAULT_WAGE_HOURLY', M.DEFAULT_WAGE_HOURLY, 12000);
  eq('DEFAULT_CONTRACT_MONTHS', M.DEFAULT_CONTRACT_MONTHS, 12);
  eq('MIN_WAGE_2026', M.MIN_WAGE_2026, 10320);
  eq('SPRAY_ML_PER_M2', M.SPRAY_ML_PER_M2, 40);
  eq('ULV_ML_PER_M2', M.ULV_ML_PER_M2, 0.4);
  eq('BAIT_SPACING_M', M.BAIT_SPACING_M, 15);
  eq('BAIT_MIN', M.BAIT_MIN, 4);
  eq('FACILITIES.length', M.FACILITIES.length, 16);
  eq('PRESETS.length', M.PRESETS.length, 3);
  eq('BANDS keys', ['9','5','3','104','none'].every(function (k) { return !!M.BANDS[k]; }), true);
  eq('BAND 9 visits', M.BANDS['9'].visits, 9);
  eq('BAND 5 visits', M.BANDS['5'].visits, 5);
  eq('BAND 3 visits', M.BANDS['3'].visits, 3);
  eq('BAND 104 visits', M.BANDS['104'].visits, 104);
  eq('BAND none visits', M.BANDS['none'].visits, 0);
  eq('BAND 9 schedule', M.BANDS['9'].schedule, '4~9월 매월 1회 · 10~3월 2개월마다 1회');
  eq('FACILITIES[0].id', M.FACILITIES[0].id, 'food');
  eq('FACILITIES ids', M.FACILITIES.map(function (f) { return f.id; }).join(','),
    'food,lodging,bus,terminal,mart,hospital,meal,dorm,hall,school,academy,office,daycare,apartment,house,toilet');

  /* 원가계산표 기본료 (2026.1.1 · 1회 기준) */
  eq('food baseFee', fac('food').baseFee, 313000);
  eq('food extraFee', fac('food').extraFee, 170);
  eq('lodging baseFee', fac('lodging').baseFee, 217000);
  eq('lodging extraFee', fac('lodging').extraFee, 7430);
  eq('bus baseFee', fac('bus').baseFee, 351000);
  eq('bus extraFee', fac('bus').extraFee, 14190);
  eq('terminal baseFee', fac('terminal').baseFee, 219000);
  eq('terminal extraFee', fac('terminal').extraFee, 190);
  eq('mart baseFee', fac('mart').baseFee, 460000);
  eq('mart extraFee', fac('mart').extraFee, 120);
  eq('hospital baseFee', fac('hospital').baseFee, 345000);
  eq('hospital extraFee', fac('hospital').extraFee, 150);
  eq('meal baseFee', fac('meal').baseFee, 313000);
  eq('meal extraFee', fac('meal').extraFee, 170);
  eq('dorm baseFee', fac('dorm').baseFee, 333000);
  eq('dorm extraFee', fac('dorm').extraFee, 170);
  eq('hall baseFee', fac('hall').baseFee, 303000);
  eq('hall extraFee', fac('hall').extraFee, 160);
  eq('school baseFee', fac('school').baseFee, 589000);
  eq('school extraFee', fac('school').extraFee, 100);
  eq('academy baseFee', fac('academy').baseFee, 313000);
  eq('academy extraFee', fac('academy').extraFee, 140);
  eq('office baseFee', fac('office').baseFee, 350000);
  eq('office extraFee', fac('office').extraFee, 90);
  eq('daycare baseFee', fac('daycare').baseFee, 334000);
  eq('daycare extraFee', fac('daycare').extraFee, 180);
  eq('apartment baseFee', fac('apartment').baseFee, 2438000);
  eq('apartment extraFee', fac('apartment').extraFee, 5020);
  eq('house baseFee', fac('house').baseFee, 205000);
  eq('house extraFee', fac('house').extraFee, 150);
  eq('toilet baseFee', fac('toilet').baseFee, 80000);
  eq('toilet extraFee', fac('toilet').extraFee, 810);
  eq('food band', fac('food').band, '9');
  eq('meal band', fac('meal').band, '5');
  eq('apartment band', fac('apartment').band, '3');
  eq('house band', fac('house').band, 'none');
  eq('toilet band', fac('toilet').band, '104');
  eq('facilityBaseM2 food', M.facilityBaseM2(fac('food')), 300);
  eq('facilityBaseM2 lodging', M.facilityBaseM2(fac('lodging')), 500);
  eq('facilityBaseM2 apartment', M.facilityBaseM2(fac('apartment')), 31800);
  eq('facilityBaseM2 toilet', M.facilityBaseM2(fac('toilet')), 20);
  eq('facilityIndex academy', M.facilityIndex('academy'), 10);
  eq('facilityIndex unknown', M.facilityIndex('nope'), 0);
  eq('facilityById unknown', M.facilityById('nope').id, 'food');
  eq('facilityLabel', M.facilityLabel('daycare'), '어린이집·유치원');

  /* ── 2. 유틸 ── */
  eq('num string', M.num('340,000'), 340000);
  eq('num empty', M.num(''), 0);
  eq('num null', M.num(null), 0);
  eq('num dash', M.num('-'), 0);
  eq('num negative', M.num('-5'), -5);
  eq('num junk', M.num('abc'), 0);
  eq('fmt 0', M.fmt(0), '0');
  eq('fmt 347000', M.fmt(347000), '347,000');
  eq('fmt -63000', M.fmt(-63000), '-63,000');
  eq('fmtDec 125.75', M.fmtDec(125.7485, 1), '125.7');
  eq('fmtDec 1234.5', M.fmtDec(1234.5, 1), '1,234.5');
  eq('pct 0.18146', M.pct(0.18146, 1), '18.1%');
  eq('pct 1', M.pct(1, 1), '100.0%');
  eq('signed +', M.signed(430000), '+430,000');
  eq('signed -', M.signed(-63000), '-63,000');
  eq('signed 0', M.signed(0), '0');
  eq('ceil1000 49230.77', M.ceil1000(49230.77), 50000);
  eq('ceil1000 exact', M.ceil1000(50000), 50000);
  eq('round1 0.04', M.round1(0.04), 0);
  eq('round1 0.2', M.round1(0.2), 0.2);
  ok('todayISO format', /^\d{4}-\d{2}-\d{2}$/.test(M.todayISO()), M.todayISO());

  /* ── 3. 기준 1회 원가 (refCalc) ── */
  eq('ref food 300', M.refCalc(fac('food'), 300).total, 313000);
  eq('ref food 500', M.refCalc(fac('food'), 500).total, 347000);
  eq('ref food 500 steps', M.refCalc(fac('food'), 500).extraSteps, 200);
  eq('ref food 500 extraAmount', M.refCalc(fac('food'), 500).extraAmount, 34000);
  eq('ref food 1000', M.refCalc(fac('food'), 1000).total, 432000);
  eq('ref food 500 scaled', M.refCalc(fac('food'), 500).scaled, false);
  eq('ref food 150 scaled', M.refCalc(fac('food'), 150).scaled, true);
  eq('ref food 150', M.refCalc(fac('food'), 150).total, 156500);
  eq('ref food 299', M.refCalc(fac('food'), 299).total, 311957);
  eq('ref food 299 scaled', M.refCalc(fac('food'), 299).scaled, true);
  eq('ref food 0', M.refCalc(fac('food'), 0).total, 0);
  eq('ref lodging 500', M.refCalc(fac('lodging'), 500).total, 217000);
  eq('ref lodging 600', M.refCalc(fac('lodging'), 600).total, 246720);
  eq('ref lodging 600 steps', M.refCalc(fac('lodging'), 600).extraSteps, 4);
  eq('ref lodging 612 ceil', M.refCalc(fac('lodging'), 612).extraSteps, 5);
  eq('ref lodging 612', M.refCalc(fac('lodging'), 612).total, 217000 + 5 * 7430);
  eq('ref lodging 400 scaled', M.refCalc(fac('lodging'), 400).total, 173600);
  eq('ref bus 300', M.refCalc(fac('bus'), 300).total, 351000);
  eq('ref bus 600', M.refCalc(fac('bus'), 600).total, 351000 + 10 * 14190);
  eq('ref bus 600 steps', M.refCalc(fac('bus'), 600).extraSteps, 10);
  eq('ref terminal 500', M.refCalc(fac('terminal'), 500).total, 219000 + 200 * 190);
  eq('ref mart 2500', M.refCalc(fac('mart'), 2500).total, 460000 + 500 * 120);
  eq('ref hospital 1500', M.refCalc(fac('hospital'), 1500).total, 345000 + 500 * 150);
  eq('ref meal 400', M.refCalc(fac('meal'), 400).total, 313000 + 100 * 170);
  eq('ref dorm 500', M.refCalc(fac('dorm'), 500).total, 333000 + 200 * 170);
  eq('ref hall 800', M.refCalc(fac('hall'), 800).total, 303000 + 300 * 160);
  eq('ref school 4000', M.refCalc(fac('school'), 4000).total, 589000 + 1000 * 100);
  eq('ref academy 1200', M.refCalc(fac('academy'), 1200).total, 313000 + 200 * 140);
  eq('ref office 2500', M.refCalc(fac('office'), 2500).total, 350000 + 500 * 90);
  eq('ref office 1000 scaled', M.refCalc(fac('office'), 1000).total, 175000);
  eq('ref daycare 600', M.refCalc(fac('daycare'), 600).total, 334000 + 300 * 180);
  eq('ref apartment 31800', M.refCalc(fac('apartment'), 31800).total, 2438000);
  eq('ref apartment 42400', M.refCalc(fac('apartment'), 42400).total, 2438000 + 100 * 5020);
  eq('ref apartment 42400 steps', M.refCalc(fac('apartment'), 42400).extraSteps, 100);
  eq('ref apartment 42400 qty', M.refCalc(fac('apartment'), 42400).qty, 400);
  eq('ref apartment 10600 scaled', M.refCalc(fac('apartment'), 10600).total, Math.round(2438000 * 10600 / 31800));
  eq('ref house 100', M.refCalc(fac('house'), 100).total, 205000);
  eq('ref house 200', M.refCalc(fac('house'), 200).total, 205000 + 100 * 150);
  eq('ref house 50 scaled', M.refCalc(fac('house'), 50).total, 102500);
  eq('ref toilet 20', M.refCalc(fac('toilet'), 20).total, 80000);
  eq('ref toilet 40', M.refCalc(fac('toilet'), 40).total, 80000 + 20 * 810);
  eq('ref toilet 10 scaled', M.refCalc(fac('toilet'), 10).total, 40000);

  /* ── 4. 법정 의무소독 상태 ── */
  eq('legal food 300', M.legalStatusFor(fac('food'), 300).key, 'yes');
  eq('legal food 300 mandatory', M.legalStatusFor(fac('food'), 300).mandatory, true);
  eq('legal food 299', M.legalStatusFor(fac('food'), 299).key, 'under');
  eq('legal food 299 mandatory', M.legalStatusFor(fac('food'), 299).mandatory, false);
  eq('legal food 299 visits still 9', M.legalStatusFor(fac('food'), 299).visits, 9);
  ok('legal food 299 text', M.legalStatusFor(fac('food'), 299).text.indexOf('연면적 300㎡ 미만') >= 0, M.legalStatusFor(fac('food'), 299).text);
  eq('legal lodging 500', M.legalStatusFor(fac('lodging'), 500).key, 'yes');
  eq('legal lodging 400', M.legalStatusFor(fac('lodging'), 400).key, 'under');
  eq('legal academy 1000', M.legalStatusFor(fac('academy'), 1000).key, 'yes');
  eq('legal academy 999', M.legalStatusFor(fac('academy'), 999).key, 'under');
  eq('legal office 2000', M.legalStatusFor(fac('office'), 2000).key, 'yes');
  eq('legal office 1999', M.legalStatusFor(fac('office'), 1999).key, 'under');
  eq('legal terminal 300', M.legalStatusFor(fac('terminal'), 300).key, 'yes');
  eq('legal terminal 299', M.legalStatusFor(fac('terminal'), 299).key, 'under');
  eq('legal apartment 31800', M.legalStatusFor(fac('apartment'), 31800).key, 'yes');
  eq('legal apartment 31799', M.legalStatusFor(fac('apartment'), 31799).key, 'under');
  eq('legal daycare condition', M.legalStatusFor(fac('daycare'), 300).key, 'condition');
  eq('legal daycare mandatory', M.legalStatusFor(fac('daycare'), 300).mandatory, true);
  eq('legal daycare visits', M.legalStatusFor(fac('daycare'), 300).visits, 5);
  eq('legal school condition', M.legalStatusFor(fac('school'), 100).key, 'condition');
  eq('legal house none', M.legalStatusFor(fac('house'), 100).key, 'none');
  eq('legal house mandatory', M.legalStatusFor(fac('house'), 100).mandatory, false);
  eq('legal house visits', M.legalStatusFor(fac('house'), 100).visits, 0);
  eq('legal toilet table', M.legalStatusFor(fac('toilet'), 20).key, 'table');
  eq('legal toilet visits 104', M.legalStatusFor(fac('toilet'), 20).visits, 104);
  eq('legal toilet mandatory false', M.legalStatusFor(fac('toilet'), 20).mandatory, false);
  eq('legal meal visits 5', M.legalStatusFor(fac('meal'), 300).visits, 5);
  eq('legal hospital visits 9', M.legalStatusFor(fac('hospital'), 1000).visits, 9);
  eq('legal mart visits 9', M.legalStatusFor(fac('mart'), 2000).visits, 9);

  /* ── 5. 정규화 · 기본값 ── */
  var n0 = M.normalize({});
  eq('normalize default facility', n0.facility, 'food');
  eq('normalize default area', n0.area, 0);
  eq('normalize default quote', n0.quotePerVisit, 0);
  eq('normalize default visits (band 9)', n0.visitsPerYear, 9);
  eq('normalize default contractMonths', n0.contractMonths, 12);
  eq('normalize default workMin', n0.workMin, 50);
  eq('normalize default travelMin', n0.travelMin, 40);
  eq('normalize default wage', n0.wageHourly, 12000);
  eq('normalize default chem', n0.chemCost, 4500);
  eq('normalize default fuel', n0.fuelCost, 3000);
  eq('normalize default supply', n0.supplyCost, 1500);
  eq('normalize default other', n0.otherCost, 0);
  eq('normalize default monthFixed', n0.monthFixed, 300000);
  eq('normalize default monthVisits', n0.monthVisits, 60);
  eq('normalize default target', n0.targetMarginPct, 35);
  eq('normalize default name', n0.name, '현장');
  eq('normalize unknown facility → food', M.normalize({ facility: 'nope' }).facility, 'food');
  var nHouse = M.normalize({ facility: 'house' });
  eq('normalize house visits default 12', nHouse.visitsPerYear, 12);
  var nDay = M.normalize({ facility: 'daycare' });
  eq('normalize daycare visits default 5', nDay.visitsPerYear, 5);
  var nToi = M.normalize({ facility: 'toilet' });
  eq('normalize toilet visits default 104', nToi.visitsPerYear, 104);
  var nClamp = M.normalize({ area: 5000000, quotePerVisit: 5000000000, visitsPerYear: 9999, contractMonths: 0, targetMarginPct: 99, workMin: 9999, wageHourly: 99999999 });
  eq('clamp area', nClamp.area, M.MAX_AREA);
  eq('clamp quote', nClamp.quotePerVisit, M.MAX_QUOTE);
  eq('clamp visits', nClamp.visitsPerYear, M.MAX_VISITS);
  eq('clamp contractMonths', nClamp.contractMonths, 1);
  eq('clamp target', nClamp.targetMarginPct, 80);
  eq('clamp workMin', nClamp.workMin, M.MAX_MINUTES);
  eq('clamp wage', nClamp.wageHourly, M.MAX_WAGE);
  ok('clamp flags recorded', nClamp.flags.clamped.length >= 6, nClamp.flags.clamped.join(','));
  var nNeg = M.normalize({ area: -100, quotePerVisit: -5, setupFee: -1, visitsPerYear: -3 });
  eq('neg area → 0', nNeg.area, 0);
  eq('neg quote → 0', nNeg.quotePerVisit, 0);
  eq('neg setup → 0', nNeg.setupFee, 0);
  eq('neg visits → 0', nNeg.visitsPerYear, 0);
  eq('empty visits → default', M.normalize({ facility: 'food', visitsPerYear: '' }).visitsPerYear, 9);
  eq('null contractMonths → 12', M.normalize({ contractMonths: null }).contractMonths, 12);
  eq('normalize name trim/slice', M.normalize({ name: '  A  ' }).name, 'A');
  eq('normalize name 80 chars sliced', M.normalize({ name: new Array(100).join('가') }).name.length, 60);

  /* ── 6. 프리셋 3종 ── */
  var r1 = M.compute(M.presetInput('restaurant'));
  eq('preset restaurant verdict', r1.verdict.label, '적정');
  eq('preset restaurant ref', r1.metrics.refPerVisit, 347000);
  eq('preset restaurant quote', r1.metrics.quotePerVisit, 340000);
  eq('preset restaurant ratio pct', M.pct(r1.metrics.ratio, 1), '98.0%');
  eq('preset restaurant annualQuote', r1.metrics.annualQuote, 3060000);
  eq('preset restaurant annualDiff', r1.metrics.annualDiff, -63000);
  eq('preset restaurant refAnnualLegal', r1.metrics.refAnnualLegal, 3123000);
  eq('preset restaurant legal 9', r1.metrics.bandVisits, 9);
  eq('preset restaurant visits 9', r1.metrics.visitsPerYear, 9);
  eq('preset restaurant lawKey', r1.metrics.lawKey, 'yes');
  eq('preset restaurant cost', r1.metrics.costPerVisit, 32000);
  eq('preset restaurant margin', r1.metrics.marginPerVisit, 308000);
  eq('preset restaurant marginRate pct', M.pct(r1.metrics.marginRate, 1), '90.6%');
  eq('preset restaurant recommended', r1.metrics.recommendedQuote, 50000);
  eq('preset restaurant recommendedMargin', r1.metrics.recommendedMargin, 18000);
  eq('preset restaurant bait', r1.metrics.baitStations, 6);
  eq('preset restaurant spray', r1.metrics.sprayLiters, 20);
  eq('preset restaurant ulv', r1.metrics.ulvLiters, 0.2);
  eq('preset restaurant vtitle', r1.verdict.title, '적정 — 기준 원가의 98.0%');
  ok('preset restaurant flags fair', r1.flags.fair === true);
  ok('preset restaurant legalApplies', r1.flags.legalApplies === true && r1.flags.legalMissing === false);
  ok('preset restaurant findings has ok', r1.findings.some(function (f) { return f.level === 'ok'; }));
  ok('preset restaurant finding 법정 소독횟수 충족', !!findText(r1.findings, '법정 소독횟수 충족'));
  ok('preset restaurant finding 목표 마진 달성', !!findText(r1.findings, '목표 마진 35% 달성'));

  var r2 = M.compute(M.presetInput('daycare'));
  eq('preset daycare verdict', r2.verdict.label, '주의');
  eq('preset daycare ref', r2.metrics.refPerVisit, 334000);
  eq('preset daycare ratio pct', M.pct(r2.metrics.ratio, 1), '125.7%');
  eq('preset daycare vtitle', r2.verdict.title, '주의 — 기준보다 25.7% 높음');
  eq('preset daycare annualQuote', r2.metrics.annualQuote, 2200000);
  eq('preset daycare annualQuoteVisits', r2.metrics.annualQuoteVisits, 2100000);
  eq('preset daycare annualDiff', r2.metrics.annualDiff, 430000);
  eq('preset daycare setup', r2.metrics.setupFee, 100000);
  eq('preset daycare setupShare pct', M.pct(r2.metrics.setupShare, 1), '4.5%');
  eq('preset daycare contractTotal', r2.metrics.contractTotal, 2200000);
  eq('preset daycare cost', r2.metrics.costPerVisit, 32000);
  eq('preset daycare margin pct', M.pct(r2.metrics.marginRate, 1), '92.4%');
  eq('preset daycare lawKey', r2.metrics.lawKey, 'condition');
  eq('preset daycare mandatory', r2.metrics.mandatory, true);
  eq('preset daycare visits 5', r2.metrics.visitsPerYear, 5);
  ok('preset daycare flags caution', r2.flags.caution === true);
  ok('preset daycare finding 초기 설치비', !!findText(r2.findings, '초기 설치비 100,000원'));
  ok('preset daycare finding 법정 대상 조건', !!findText(r2.findings, '법정 대상 조건'));
  ok('preset daycare no legalMissing', r2.flags.legalMissing === false);

  var r3 = M.compute(M.presetInput('academy'));
  eq('preset academy verdict', r3.verdict.label, '과다청구 의심');
  eq('preset academy ref', r3.metrics.refPerVisit, 313000);
  eq('preset academy ratio pct', M.pct(r3.metrics.ratio, 1), '166.1%');
  eq('preset academy vtitle', r3.verdict.title, '과다청구 의심 — 기준보다 66.1% 높음');
  eq('preset academy annualDiff', r3.metrics.annualDiff, 1035000);
  eq('preset academy contractMonths', r3.metrics.contractMonths, 24);
  eq('preset academy contractTotal', r3.metrics.contractTotal, 5500000);
  eq('preset academy annualQuote', r3.metrics.annualQuote, 2900000);
  eq('preset academy cost', r3.metrics.costPerVisit, 32000);
  eq('preset academy margin pct', M.pct(r3.metrics.marginRate, 1), '93.8%');
  ok('preset academy flags over', r3.flags.over === true);
  ok('preset academy finding 과다청구', !!findText(r3.findings, '과다청구 의심'));
  ok('preset academy finding 장기 계약', !!findText(r3.findings, '장기 계약 24개월'));
  eq('preset academy refExplain', M.refExplain(r3.metrics), '기본료 313,000원 (1000㎡ 기준)'.replace('1000', '1,000'));
  ok('presetInput independent copy', (function () { var a = M.presetInput('restaurant'); a.area = 1; return M.PRESETS[0].input.area === 500; })());
  eq('presetById unknown null', M.presetById('nope'), null);
  eq('presetInput unknown → restaurant', M.presetInput('nope').facility, 'food');

  /* ── 7. 판정 경계 (food 300㎡ · 기준 313,000원) ── */
  var b = function (q) { return M.compute(baseInput({ area: 300, quotePerVisit: q, visitsPerYear: 9 })); };
  eq('boundary 79.9% → 저가 주의', b(250000).verdict.label, '저가 주의');
  eq('boundary 80.0% → 적정', b(250400).verdict.label, '적정');
  eq('boundary 110.0% → 적정', b(344300).verdict.label, '적정');
  eq('boundary 110.1% → 주의', b(344301).verdict.label, '주의');
  eq('boundary 140.0% → 주의', b(438200).verdict.label, '주의');
  eq('boundary 140.1% → 과다청구 의심', b(438201).verdict.label, '과다청구 의심');
  eq('boundary 저가 level', b(250000).verdict.level, 'info');
  eq('boundary 적정 level', b(250400).verdict.level, 'good');
  eq('boundary 주의 level', b(344301).verdict.level, 'warn');
  eq('boundary 과다 level', b(438201).verdict.level, 'bad');
  ok('boundary flags', b(250000).flags.low && b(250400).flags.fair && b(344301).flags.caution && b(438201).flags.over);
  ok('boundary 140.0 not over', !b(438200).flags.over && b(438200).flags.caution);
  ok('boundary 80.0 not low', !b(250400).flags.low && b(250400).flags.fair);
  eq('verdict reasons exist', b(344301).verdict.reasons.length >= 2, true);
  ok('verdict reason text 기준 대비', b(344301).verdict.reasons.some(function (r) { return r.text.indexOf('기준 대비') === 0; }));

  /* 입력 대기 */
  var zq = comp({ quotePerVisit: 0 });
  eq('zero quote verdict', zq.verdict.label, '입력 대기');
  eq('zero quote level', zq.verdict.level, 'none');
  eq('zero quote findings length 1', zq.findings.length, 1);
  eq('zero quote finding info', zq.findings[0].level, 'info');
  ok('zero quote finding text', zq.findings[0].text.indexOf('견적 1회 단가') >= 0);
  eq('zero quote still ref', zq.metrics.refPerVisit, 347000);
  var za = comp({ area: 0 });
  eq('zero area verdict', za.verdict.label, '입력 대기');
  ok('zero area title 면적', za.verdict.title.indexOf('면적을 입력하세요') >= 0, za.verdict.title);
  eq('zero area ref 0', za.metrics.refPerVisit, 0);
  eq('zero area bait 0', za.metrics.baitStations, 0);
  eq('zero area perimeter 0', za.metrics.perimeterM, 0);
  eq('zero area findings length 1', za.findings.length, 1);

  /* ── 8. 법정 횟수 (미달·초과·충족) ── */
  var lm = comp({ visitsPerYear: 6 });
  ok('legalMissing flag', lm.flags.legalMissing === true);
  ok('legalMissing bad finding', !!findText(lm.findings, '법정 소독횟수 미달'));
  eq('legalMissing finding level', findText(lm.findings, '법정 소독횟수 미달').level, 'bad');
  eq('legalMissing amount', findText(lm.findings, '법정 소독횟수 미달').amountText, '-3회');
  ok('legalMissing reason chip', lm.verdict.reasons.some(function (r) { return r.text.indexOf('법정 연 9회 미달') >= 0; }));
  ok('legalMissing still fair verdict', lm.verdict.label === '적정');
  var le = comp({ visitsPerYear: 12 });
  ok('legalExcess flag', le.flags.legalExcess === true);
  ok('legalExcess info finding', !!findText(le.findings, '법정 최소보다 3회 추가 방문'));
  eq('legalExcess extraVisitCost', le.metrics.extraVisitCost, 3 * 347000);
  eq('legalExcess amount', findText(le.findings, '법정 최소보다 3회 추가 방문').amountText, '+3회');
  eq('legalExcess annualQuote', le.metrics.annualQuote, 340000 * 12);
  eq('legalExcess annualDiff', le.metrics.annualDiff, (340000 - 347000) * 12);
  ok('legalExcess annualDiff negative', le.metrics.annualDiff < 0);
  ok('legalExcess reason chip', le.verdict.reasons.some(function (r) { return r.text.indexOf('법정보다 3회 추가') >= 0; }));
  var lf = comp({ visitsPerYear: 9 });
  ok('legalFull no missing no excess', !lf.flags.legalMissing && !lf.flags.legalExcess && lf.flags.legalApplies);
  ok('legalFull ok finding', !!findText(lf.findings, '법정 소독횟수 충족 — 연 9회'));
  ok('legalFull reason chip', lf.verdict.reasons.some(function (r) { return r.text === '법정 연 9회 충족'; }));

  /* 면적 미만(비의무) */
  var under = M.compute(baseInput({ area: 150, quotePerVisit: 150000, visitsPerYear: 9 }));
  eq('under lawKey', under.metrics.lawKey, 'under');
  eq('under scaled ref', under.metrics.refPerVisit, 156500);
  ok('under refScaled', under.metrics.refScaled === true);
  ok('under nonMandatory flag', under.flags.nonMandatory === true);
  eq('under ratio pct', M.pct(under.metrics.ratio, 1), '95.8%');
  eq('under verdict', under.verdict.label, '적정');
  ok('under finding 비대상', !!findText(under.findings, '법정 의무소독 대상 아님'));
  ok('under finding text 300㎡ 미만', !!findText(under.findings, '연면적 300㎡ 미만'));
  ok('under finding 면적 비례', findText(under.findings, '면적 비례').detail.indexOf('313,000 × 150/300') >= 0, findText(under.findings, '면적 비례').detail);
  ok('under no legalMissing', under.flags.legalMissing === false);
  ok('under reason chip', under.verdict.reasons.some(function (r) { return r.text.indexOf('법정 대상 아님') >= 0; }));
  ok('under refExplain', M.refExplain(under.metrics).indexOf('기본료 313,000원 × 150/300㎡') === 0, M.refExplain(under.metrics));

  /* 단독주택 · 조건 · 공동화장실 */
  var house = M.compute(baseInput({ facility: 'house', area: 100, quotePerVisit: 205000, visitsPerYear: 12 }));
  eq('house lawKey', house.metrics.lawKey, 'none');
  eq('house verdict', house.verdict.label, '적정');
  ok('house finding 단독주택', !!findText(house.findings, '단독주택'));
  ok('house reason 법정 의무 없음', house.verdict.reasons.some(function (r) { return r.text === '법정 의무 없음'; }));
  ok('house legalApplies false', house.flags.legalApplies === false);
  eq('house refAnnualLegal 0', house.metrics.refAnnualLegal, 0);
  var cond = M.compute(baseInput({ facility: 'daycare', area: 300, quotePerVisit: 334000, visitsPerYear: 5 }));
  ok('condition finding', !!findText(cond.findings, '법정 대상 조건'));
  eq('condition mandatory', cond.metrics.mandatory, true);
  eq('condition verdict', cond.verdict.label, '적정');
  var toi = M.compute(baseInput({ facility: 'toilet', area: 20, quotePerVisit: 40000, visitsPerYear: 104 }));
  eq('toilet lawKey', toi.metrics.lawKey, 'table');
  ok('toilet legalApplies', toi.flags.legalApplies === true);
  ok('toilet finding 원가계산표 소독횟수', !!findText(toi.findings, '원가계산표 소독횟수 기준'));
  eq('toilet ratio pct', M.pct(toi.metrics.ratio, 1), '50.0%');
  eq('toilet verdict 저가', toi.verdict.label, '저가 주의');
  var toiMissing = M.compute(baseInput({ facility: 'toilet', area: 20, quotePerVisit: 40000, visitsPerYear: 52 }));
  ok('toilet legalMissing', toiMissing.flags.legalMissing === true);

  /* ── 9. 방역업체 원가·마진 ── */
  eq('laborCost 90min', comp({}).metrics.laborCost, 18000);
  eq('fixedAlloc 300000/60', comp({}).metrics.fixedAlloc, 5000);
  eq('fixedAlloc 0 visits', comp({ monthVisits: 0 }).metrics.fixedAlloc, 0);
  eq('costPerVisit default', comp({}).metrics.costPerVisit, 32000);
  eq('costPerVisit with other', comp({ otherCost: 1000 }).metrics.costPerVisit, 33000);
  eq('costPerVisit no chem', comp({ chemCost: 0 }).metrics.costPerVisit, 27500);
  eq('laborCost 60min 15000', comp({ workMin: 30, travelMin: 30, wageHourly: 15000 }).metrics.laborCost, 15000);
  var loss = comp({ quotePerVisit: 30000 });
  ok('loss flag', loss.flags.loss === true);
  eq('loss margin', loss.metrics.marginPerVisit, -2000);
  eq('loss annualMargin', loss.metrics.annualMargin, -18000);
  ok('loss bad finding', !!findText(loss.findings, '적자 — 회당 실원가 32,000원 > 견적 30,000원'));
  eq('loss finding level', findText(loss.findings, '적자').level, 'bad');
  eq('loss amountText', findText(loss.findings, '적자').amountText, '-2,000원/회');
  ok('loss reason chip', loss.verdict.reasons.some(function (r) { return r.text === '적자 2,000원/회'; }));
  eq('loss breakEven', loss.metrics.breakEven, 32000);
  var missT = comp({ quotePerVisit: 40000 });
  eq('missTarget margin', missT.metrics.marginPerVisit, 8000);
  eq('missTarget marginRate pct', M.pct(missT.metrics.marginRate, 1), '20.0%');
  ok('missTarget flag false', missT.flags.meetsTarget === false);
  ok('missTarget warn finding', !!findText(missT.findings, '목표 마진 35% 미달'));
  eq('missTarget finding level', findText(missT.findings, '목표 마진 35% 미달').level, 'warn');
  eq('missTarget recommended in detail', findText(missT.findings, '목표 마진 35% 미달').detail.indexOf('50,000원') >= 0, true);
  ok('missTarget reason chip', missT.verdict.reasons.some(function (r) { return r.text === '마진율 20.0%' && r.level === 'warn'; }));
  var meetT = comp({ quotePerVisit: 50000 });
  ok('meetsTarget flag', meetT.flags.meetsTarget === true);
  eq('meetsTarget marginRate pct', M.pct(meetT.metrics.marginRate, 1), '36.0%');
  ok('meetsTarget ok finding', !!findText(meetT.findings, '목표 마진 35% 달성'));
  eq('recommendedQuote 32000', comp({}).metrics.recommendedQuote, 50000);
  eq('recommendedQuote 0 cost', comp({ workMin: 0, travelMin: 0, wageHourly: 0, chemCost: 0, fuelCost: 0, supplyCost: 0, monthFixed: 0 }).metrics.recommendedQuote, 0);
  var zeroCost = comp({ workMin: 0, travelMin: 0, wageHourly: 0, chemCost: 0, fuelCost: 0, supplyCost: 0, monthFixed: 0 });
  ok('zero cost info finding', !!findText(zeroCost.findings, '방역업체 원가 0원'));
  ok('zero cost not loss', zeroCost.flags.loss === false);
  var noChem = comp({ chemCost: 0 });
  ok('chemCost 0 warn', !!findText(noChem.findings, '약제·재료비 0원'));
  eq('chemCost 0 level', findText(noChem.findings, '약제·재료비 0원').level, 'warn');
  var highTarget = comp({ targetMarginPct: 80 });
  ok('target 80 recommended higher', highTarget.metrics.recommendedQuote === 160000, highTarget.metrics.recommendedQuote);
  var zeroTarget = comp({ targetMarginPct: 0 });
  eq('target 0 recommended = cost', zeroTarget.metrics.recommendedQuote, 32000);

  /* ── 10. 초기비 · 계약기간 · 부가 계산 ── */
  var setupBig = comp({ quotePerVisit: 100000, setupFee: 150000 });
  ok('setupFee > quote warn', !!findText(setupBig.findings, '초기 설치비 150,000원이 1회 단가보다 큼'));
  eq('setupBig setup share', setupBig.metrics.setupShare, 0.15 / 1.05);
  var c6 = comp({ contractMonths: 6 });
  ok('contract 6 finding', !!findText(c6.findings, '계약 6개월'));
  eq('contract 6 total', c6.metrics.contractTotal, 340000 * 9 / 2);
  eq('contract 6 monthly', c6.metrics.monthlyQuote, 3060000 / 12);
  var c24 = comp({ contractMonths: 24 });
  ok('contract 24 finding', !!findText(c24.findings, '장기 계약 24개월'));
  eq('contract 24 total', c24.metrics.contractTotal, 340000 * 9 * 2);
  var c12 = comp({});
  ok('contract 12 no contract finding', !findText(c12.findings, '계약 12개월') && !findText(c12.findings, '장기 계약'));
  eq('perimeter food 500', Math.round(c12.metrics.perimeterM), 89);
  eq('bait food 500', c12.metrics.baitStations, 6);
  eq('bait small area min 4', comp({ area: 10, quotePerVisit: 10000 }).metrics.baitStations, 4);
  eq('bait food 1000', comp({ area: 1000 }).metrics.baitStations, 9);
  eq('spray 500', c12.metrics.sprayLiters, 20);
  eq('spray 1000', comp({ area: 1000 }).metrics.sprayLiters, 40);
  eq('spray 10', comp({ area: 10 }).metrics.sprayLiters, 0.4);
  eq('ulv 500', c12.metrics.ulvLiters, 0.2);
  eq('ulv 1000', comp({ area: 1000 }).metrics.ulvLiters, 0.4);

  /* ── 11. 아파트·숙박 단위 환산 ── */
  var apt = M.compute(baseInput({ facility: 'apartment', area: 42400, quotePerVisit: 2940000, visitsPerYear: 3 }));
  eq('apt qty 400세대', apt.metrics.qty, 400);
  eq('apt qtyText', M.qtyText(apt.metrics), '400세대');
  eq('apt ref', apt.metrics.refPerVisit, 2940000);
  eq('apt verdict', apt.verdict.label, '적정');
  eq('apt band 3', apt.metrics.bandVisits, 3);
  ok('apt legalApplies', apt.flags.legalApplies === true);
  eq('apt legal ok finding', !!findText(apt.findings, '법정 소독횟수 충족 — 연 3회'), true);
  var lod = M.compute(baseInput({ facility: 'lodging', area: 600, quotePerVisit: 246720, visitsPerYear: 9 }));
  eq('lodging qty 24실', lod.metrics.qty, 24);
  eq('lodging qtyText', M.qtyText(lod.metrics), '24실');
  eq('lodging ref', lod.metrics.refPerVisit, 246720);
  eq('lodging verdict', lod.verdict.label, '적정');
  var bus = M.compute(baseInput({ facility: 'bus', area: 600, quotePerVisit: 492900, visitsPerYear: 9 }));
  eq('bus qty 20대', bus.metrics.qty, 20);
  eq('bus qtyText', M.qtyText(bus.metrics), '20대');
  eq('bus verdict', bus.verdict.label, '적정');
  ok('bus condition law', bus.metrics.lawKey === 'condition');

  /* ── 12. 요약·CSV ── */
  var sum = M.summaryText(r1);
  ok('summary name', sum.indexOf('한식당 500㎡') >= 0);
  ok('summary facility', sum.indexOf('식품접객업소') >= 0);
  ok('summary ref', sum.indexOf('기준 1회 원가: 347,000원') >= 0);
  ok('summary verdict', sum.indexOf('판정: 적정 — 기준의 98.0%') >= 0);
  ok('summary annual', sum.indexOf('연간 3,060,000원') >= 0);
  ok('summary operator', sum.indexOf('회당 실원가 32,000원') >= 0);
  ok('summary bait', sum.indexOf('먹이통 6개') >= 0);
  ok('summary disclaimer', sum.indexOf('참고용 시뮬레이션') >= 0);
  eq('summary null', M.summaryText(null), '');
  var sumA = M.summaryText(r3);
  ok('summary academy 과다', sumA.indexOf('과다청구 의심') >= 0);
  ok('summary academy contract', sumA.indexOf('계약 24개월 총액 5,500,000원') >= 0);
  var sumL = M.summaryText(loss);
  ok('summary loss', sumL.indexOf('마진 -2,000원') >= 0, sumL);

  var csv = M.csvText(r1);
  ok('csv header', csv.indexOf('구분,항목,값,단위/메모') === 0);
  ok('csv has ref row', csv.indexOf('원가계산표,기준 1회 원가,347000,') >= 0);
  ok('csv has verdict row', csv.indexOf('판정,판정,적정,') >= 0);
  ok('csv has ops row', csv.indexOf('방역업체,회당 실원가,32000,') >= 0);
  ok('csv has disclaimer', csv.indexOf('참고용 시뮬레이션') >= 0);
  ok('csv line count > 40', csv.split('\r\n').length > 40, csv.split('\r\n').length);
  var csvName = M.csvText(comp({ name: '식당, "A"동' }));
  ok('csv quoting', csvName.indexOf('"식당, ""A""동"') >= 0);
  eq('csv null', M.csvText(null), '');

  /* ── 13. 진단 정렬·항목 ── */
  ok('findings has amountText', r1.findings.some(function (f) { return f.amountText !== ''; }));
  ok('findings levels valid', r1.findings.every(function (f) { return ['ok', 'warn', 'bad', 'info'].indexOf(f.level) >= 0; }));
  ok('over findings has bad', r3.findings.some(function (f) { return f.level === 'bad'; }));
  ok('fair findings has no bad', !r1.findings.some(function (f) { return f.level === 'bad'; }));
  ok('all findings have text', r1.findings.every(function (f) { return typeof f.text === 'string' && f.text.length > 4; }));
  ok('reference caveat finding present', !!findText(r1.findings, '원가계산표는 공공 예정가격 기준'));
  ok('소독업 신고 finding present (mandatory)', !!findText(r1.findings, '소독업 신고 업체만'));
  ok('소독업 신고 finding absent (house)', !findText(house.findings, '소독업 신고 업체만'));
})();
