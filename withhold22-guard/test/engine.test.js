/* Withhold22 Guard 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__whgTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var M = window.WHG;
  var T = window.__whgTests = [];
  var TODAY = '2027-01-01';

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
  function hasText(list, sub) {
    for (var i = 0; i < list.length; i++) {
      var s = String(list[i].text) + ' ' + String(list[i].detail || '') + ' ' + String(list[i].amountText || '');
      if (s.indexOf(sub) >= 0) return true;
    }
    return false;
  }
  function findLevel(list, sub) {
    for (var i = 0; i < list.length; i++) {
      var s = String(list[i].text) + ' ' + String(list[i].detail || '');
      if (s.indexOf(sub) >= 0) return list[i].level;
    }
    return null;
  }

  function base(extra) {
    var d = {
      preset: null, today: TODAY, name: '테스트 건', category: 'general', mode: 'single',
      workDate: '2026-12-28', amount: 1000000, payDate: '2027-01-05',
      firstAmount: 1000000, firstPayDate: '2026-12-30', secondAmount: 2000000, secondPayDate: '2027-01-05',
      annualAmount: 0, risk1: false, risk2: false, risk3: false, risk4: false
    };
    if (extra) Object.keys(extra).forEach(function (k) { d[k] = extra[k]; });
    return d;
  }
  function comp(extra) { return M.compute(base(extra)); }
  function presetComp(id, extra) {
    var inp = M.presetInput(id); inp.today = TODAY;
    if (extra) Object.keys(extra).forEach(function (k) { inp[k] = extra[k]; });
    return M.compute(inp);
  }

  /* ── 1. 상수·데이터 ── */
  eq('VERSION', M.VERSION, '1.0.0');
  eq('MAX_SLOTS', M.MAX_SLOTS, 8);
  eq('CUTOFF', M.CUTOFF, '2027-01-01');
  eq('EPS', M.EPS, 1e-9);
  eq('CATEGORIES 10종', M.CATEGORIES.length, 10);
  eq('MODES 2종', M.MODES.length, 2);
  eq('RATE_ROWS 10행', M.RATE_ROWS.length, 10);
  eq('RISK_ITEMS 4항목', M.RISK_ITEMS.length, 4);
  eq('PRESETS 3종', M.PRESETS.length, 3);
  eq('category general', M.CATEGORIES[0].id, 'general');
  eq('category general short', M.CATEGORIES[0].short, '일반 인적용역');
  eq('category medical short', M.CATEGORIES[1].short, '의료보건 용역');
  eq('category insurance short', M.CATEGORIES[2].short, '보험모집인');
  eq('category door short', M.CATEGORIES[3].short, '방문판매원');
  eq('category drink short', M.CATEGORIES[4].short, '음료품 계약배달');
  eq('category athlete short', M.CATEGORIES[5].short, '외국인 직업운동가');
  eq('category other short', M.CATEGORIES[6].short, '기타소득');
  eq('category daily short', M.CATEGORIES[7].short, '일용근로자');
  eq('category invoice short', M.CATEGORIES[8].short, '세금계산서 발급');
  eq('category employee short', M.CATEGORIES[9].short, '근로소득');
  eq('categoryById fallback', M.categoryById('nope').id, 'general');
  eq('modeById fallback', M.modeById('nope').id, 'single');
  eq('presetById unknown null', M.presetById('nope'), null);
  eq('RATE_ROWS general afterShort', M.RATE_ROWS[0].afterShort, '2.2%');
  eq('RATE_ROWS medical afterShort', M.RATE_ROWS[1].afterShort, '3.3% 유지');
  eq('RATE_ROWS athlete afterShort', M.RATE_ROWS[5].afterShort, '22%');
  eq('RATE_ROWS other afterShort', M.RATE_ROWS[6].afterShort, '8.8%');
  eq('RATE_ROWS invoice afterShort', M.RATE_ROWS[8].afterShort, '원천징수 비대상');
  eq('RATE_ROWS general basis', M.RATE_ROWS[0].basis, '제129조①3호 본문');
  eq('RATE_ROWS medical basis', M.RATE_ROWS[1].basis, '제129조①3호 가목');
  eq('RATE_ROWS insurance basis', M.RATE_ROWS[2].basis, '제129조①3호 나목 1)');
  eq('RATE_ROWS door basis', M.RATE_ROWS[3].basis, '제129조①3호 나목 2)');
  eq('RATE_ROWS drink basis', M.RATE_ROWS[4].basis, '제129조①3호 나목 3)');
  eq('RATE_ROWS athlete basis', M.RATE_ROWS[5].basis, '제129조①3호 다목');
  eq('RATE_ROWS other basis', M.RATE_ROWS[6].basis, '제129조①6호 라목');
  eq('RISK_ITEMS[0] short', M.RISK_ITEMS[0].short, '지시·감독');
  eq('RISK_ITEMS[1] short', M.RISK_ITEMS[1].short, '고정 급여');
  eq('RISK_ITEMS[2] short', M.RISK_ITEMS[2].short, '회사 장비·보고체계');
  eq('RISK_ITEMS[3] short', M.RISK_ITEMS[3].short, '전속·시간 판매');
  eq('PRESETS[0] id', M.PRESETS[0].id, 'general2027');
  eq('PRESETS[0] label', M.PRESETS[0].label, '일반 외주 2026-12 작업 → 2027-01 지급 100만 원');
  eq('PRESETS[1] id', M.PRESETS[1].id, 'split');
  eq('PRESETS[1] label', M.PRESETS[1].label, '선금·잔금 분할 지급 300만 원');
  eq('PRESETS[2] id', M.PRESETS[2].id, 'insurance');
  eq('PRESETS[2] label', M.PRESETS[2].label, '보험모집인 3.3% 유지 200만 원');
  eq('PRESETS[0] note has 2028', M.PRESETS[0].note.indexOf('2028년 5월') >= 0, true);

  /* ── 2. 유틸 ── */
  eq('num comma', M.num('1,234,567'), 1234567);
  eq('num empty', M.num(''), 0);
  eq('num null', M.num(null), 0);
  eq('num junk', M.num('abc'), 0);
  eq('clamp', M.clamp(15, 0, 10), 10);
  eq('round', M.round(2.5), 3);
  eq('round1', M.round1(3.3000000000000003), 3.3);
  eq('floor10 1234.56', M.floor10(1234.56), 1230);
  eq('floor10 5', M.floor10(5), 0);
  eq('floor10 15', M.floor10(15), 10);
  eq('fmt 1000000', M.fmt(1000000), '1,000,000');
  eq('fmt 0', M.fmt(0), '0');
  eq('fmtDec 2.566', M.fmtDec(2.566, 2), '2.57');
  eq('fmtRaw int', M.fmtRaw(20000), '20,000');
  eq('fmtRaw dec', M.fmtRaw(24691.34), '24,691.34');
  eq('pctText 2', M.pctText(2), '2%');
  eq('pctText 0.2', M.pctText(0.2), '0.2%');
  eq('pctText 8.8', M.pctText(8.8), '8.8%');
  eq('pctText 20', M.pctText(20), '20%');
  eq('signed +', M.signed(11000), '+11,000');
  eq('signed -', M.signed(-11000), '-11,000');
  eq('signed 0', M.signed(0), '0');

  /* ── 3. 날짜·기한 ── */
  var d1 = M.parseDate('2027-01-01');
  eq('parseDate 2027-01-01 iso', d1.iso, '2027-01-01');
  eq('parseDate 2027-01-01 금', d1.dowLabel, '금');
  eq('parseDate display', d1.display, '2027-01-01 (금)');
  eq('parseDate 2026-12-31 목', M.parseDate('2026-12-31').dowLabel, '목');
  eq('parseDate 2027-01-05 화', M.parseDate('2027-01-05').dowLabel, '화');
  eq('parseDate 2026-12-30 수', M.parseDate('2026-12-30').dowLabel, '수');
  eq('parseDate 2026-12-28 월', M.parseDate('2026-12-28').dowLabel, '월');
  eq('parseDate 2027-01-10 일', M.parseDate('2027-01-10').dowLabel, '일');
  eq('parseDate invalid month', M.parseDate('2027-13-01'), null);
  eq('parseDate invalid day', M.parseDate('2027-02-30'), null);
  eq('parseDate invalid format', M.parseDate('2027/01/01'), null);
  eq('parseDate empty', M.parseDate(''), null);
  eq('parseDate null', M.parseDate(null), null);

  var dl1 = M.deadlineFor('2027-01-05');
  eq('deadline 1/5 지급 base', dl1.baseISO, '2027-02-10');
  eq('deadline 1/5 지급 due', dl1.dueISO, '2027-02-10');
  eq('deadline 1/5 지급 요일', dl1.dueDisplay, '2027-02-10 (수)');
  eq('deadline 1/5 지급 shifted', dl1.shifted, false);
  eq('deadline 1/5 지급 dueText', dl1.dueText, '2027-02-10 (수)');
  var dl2 = M.deadlineFor('2026-12-30');
  eq('deadline 12/30 지급 base', dl2.baseISO, '2027-01-10');
  eq('deadline 12/30 지급 shifted', dl2.shifted, true);
  eq('deadline 12/30 지급 addDays', dl2.addDays, 1);
  eq('deadline 12/30 지급 due', dl2.dueISO, '2027-01-11');
  eq('deadline 12/30 지급 dueText', dl2.dueText, '2027-01-10 (일) → 2027-01-11 (월) 순연');
  ok('deadline 12/30 note 일요일', dl2.note.indexOf('일요일') >= 0 && dl2.note.indexOf('국세기본법 제5조①') >= 0, dl2.note);
  eq('deadline 12/31 지급 due', M.deadlineFor('2026-12-31').dueISO, '2027-01-11');
  var dl3 = M.deadlineFor('2027-03-05');
  eq('deadline 3/5 지급 base 4/10 토', dl3.baseDisplay, '2027-04-10 (토)');
  eq('deadline 3/5 지급 due 4/12 월', dl3.dueISO, '2027-04-12');
  eq('deadline 3/5 지급 addDays 2', dl3.addDays, 2);
  ok('deadline 3/5 note 토요일', dl3.note.indexOf('토요일') >= 0, dl3.note);
  eq('deadline 6/5 지급 due 7/12', M.deadlineFor('2027-06-05').dueISO, '2027-07-12');
  eq('deadline 12/5 지급 → 2028-01-10 월', M.deadlineFor('2027-12-05').dueISO, '2028-01-10');
  eq('deadline 12/5 지급 shifted 없음', M.deadlineFor('2027-12-05').shifted, false);
  eq('deadline 12/5 지급 요일', M.deadlineFor('2027-12-05').dueDisplay, '2028-01-10 (월)');
  eq('deadline 2027-01-10 지급 → 2/10', M.deadlineFor('2027-01-10').dueISO, '2027-02-10');
  eq('deadline 2027-02-10 지급 → 3/10', M.deadlineFor('2027-02-10').dueISO, '2027-03-10');
  eq('deadline 2027-05-05 지급 → 6/10', M.deadlineFor('2027-05-05').dueDisplay, '2027-06-10 (목)');
  eq('deadline invalid null', M.deadlineFor('bad'), null);

  /* ── 4. 세율 판정 ── */
  var r1 = M.rateFor('general', '2026-12-31');
  eq('general 2026-12-31 regime', r1.regime, 'general2026');
  eq('general 2026-12-31 income', r1.incomePct, 3);
  eq('general 2026-12-31 local', r1.localPct, 0.3);
  eq('general 2026-12-31 total', r1.totalPct, 3.3);
  eq('general 2026-12-31 badge', r1.badge, '3.3%');
  eq('general 2026-12-31 applicable', r1.applicable, true);
  var r2 = M.rateFor('general', '2027-01-01');
  eq('general 2027-01-01 regime', r2.regime, 'general2027');
  eq('general 2027-01-01 income', r2.incomePct, 2);
  eq('general 2027-01-01 local', r2.localPct, 0.2);
  eq('general 2027-01-01 total', r2.totalPct, 2.2);
  eq('general 2027-01-01 badge', r2.badge, '2.2%');
  eq('general 2027-01-01 covered', r2.covered, true);
  eq('general 2027-01-01 basis', r2.basis, '제129조①3호 본문');
  eq('general 2027-06-15 badge', M.rateFor('general', '2027-06-15').badge, '2.2%');
  eq('general 2026-01-01 badge', M.rateFor('general', '2026-01-01').badge, '3.3%');
  var rMed = M.rateFor('medical', '2027-03-01');
  eq('medical 2027 income 3', rMed.incomePct, 3);
  eq('medical 2027 badge', rMed.badge, '3.3% 유지');
  eq('medical 2027 covered false', rMed.covered, false);
  eq('medical 2027 basis', rMed.basis, '제129조①3호 가목');
  eq('insurance badge', M.rateFor('insurance', '2027-03-01').badge, '3.3% 유지');
  eq('insurance income', M.rateFor('insurance', '2027-03-01').incomePct, 3);
  eq('door badge', M.rateFor('door', '2027-03-01').badge, '3.3% 유지');
  eq('door basis', M.rateFor('door', '2027-03-01').basis, '제129조①3호 나목 2)');
  eq('drink badge', M.rateFor('drink', '2027-03-01').badge, '3.3% 유지');
  eq('drink basis', M.rateFor('drink', '2027-03-01').basis, '제129조①3호 나목 3)');
  eq('insurance 2026 badge', M.rateFor('insurance', '2026-06-01').badge, '3.3% 유지');
  var rAth = M.rateFor('athlete', '2027-03-01');
  eq('athlete income 20', rAth.incomePct, 20);
  eq('athlete total 22', rAth.totalPct, 22);
  eq('athlete badge', rAth.badge, '22%');
  eq('athlete basis', rAth.basis, '제129조①3호 다목');
  var rOth = M.rateFor('other', '2027-03-01');
  eq('other income 8', rOth.incomePct, 8);
  eq('other total 8.8', rOth.totalPct, 8.8);
  eq('other badge', rOth.badge, '8.8%');
  eq('other basis', rOth.basis, '제129조①6호 라목');
  var rDaily = M.rateFor('daily', '2027-03-01');
  eq('daily applicable false', rDaily.applicable, false);
  eq('daily badge', rDaily.badge, '원천징수 비대상');
  var rInv = M.rateFor('invoice', '2027-03-01');
  eq('invoice applicable false', rInv.applicable, false);
  eq('invoice badge', rInv.badge, '원천징수 비대상');
  var rEmp = M.rateFor('employee', '2027-03-01');
  eq('employee applicable false', rEmp.applicable, false);
  eq('employee badge', rEmp.badge, '대상 아님');
  eq('rateFor no date → 2027 취급', M.rateFor('general', 'bad').regime, 'general2027');

  /* ── 5. 세액·절사 ── */
  var t1 = M.taxFor(1000000, 2);
  eq('tax 100만 2% 소득세', t1.incomeTax, 20000);
  eq('tax 100만 2% 지방세', t1.localTax, 2000);
  eq('tax 100만 2% 합계', t1.totalTax, 22000);
  eq('tax 100만 2% 실수령', t1.net, 978000);
  var t2 = M.taxFor(1000000, 3);
  eq('tax 100만 3% 소득세', t2.incomeTax, 30000);
  eq('tax 100만 3% 지방세', t2.localTax, 3000);
  eq('tax 100만 3% 합계', t2.totalTax, 33000);
  eq('tax 100만 3% 실수령', t2.net, 967000);
  eq('tax 200만 3% 합계', M.taxFor(2000000, 3).totalTax, 66000);
  eq('tax 200만 2% 합계', M.taxFor(2000000, 2).totalTax, 44000);
  var t3 = M.taxFor(1234567, 2);
  eq('tax 1,234,567 2% 소득세 24,690', t3.incomeTax, 24690);
  eq('tax 1,234,567 2% 지방세 2,460', t3.localTax, 2460);
  eq('tax 1,234,567 2% 합계 27,150', t3.totalTax, 27150);
  eq('tax 1,234,567 2% 실수령', t3.net, 1207417);
  eq('tax 1,234,567 2% raw', t3.incomeRaw, 24691.34);
  var t4 = M.taxFor(1234567, 3);
  eq('tax 1,234,567 3% 소득세 37,030', t4.incomeTax, 37030);
  eq('tax 1,234,567 3% 지방세 3,700', t4.localTax, 3700);
  eq('tax 1,234,567 3% 합계 40,730', t4.totalTax, 40730);
  var t5 = M.taxFor(1234567, 20);
  eq('tax 1,234,567 20% 소득세 246,910', t5.incomeTax, 246910);
  eq('tax 1,234,567 20% 지방세 24,690', t5.localTax, 24690);
  eq('tax 1,234,567 20% 합계 271,600', t5.totalTax, 271600);
  eq('tax 1,234,567 20% 실수령', t5.net, 962967);
  var t6 = M.taxFor(1234567, 8);
  eq('tax 1,234,567 8% 소득세 98,760', t6.incomeTax, 98760);
  eq('tax 1,234,567 8% 지방세 9,870', t6.localTax, 9870);
  eq('tax 1,234,567 8% 합계 108,630', t6.totalTax, 108630);
  var t7 = M.taxFor(999990, 2);
  eq('tax 999,990 2% 소득세 19,990', t7.incomeTax, 19990);
  eq('tax 999,990 2% 지방세 1,990', t7.localTax, 1990);
  eq('tax 999,990 2% 합계 21,980', t7.totalTax, 21980);
  var t8 = M.taxFor(9999, 2);
  eq('tax 9,999 2% 소득세 190', t8.incomeTax, 190);
  eq('tax 9,999 2% 지방세 10', t8.localTax, 10);
  eq('tax 9,999 2% 합계 200', t8.totalTax, 200);
  eq('tax 100 2% 0원', M.taxFor(100, 2).totalTax, 0);
  eq('tax 0 2% 0원', M.taxFor(0, 2).totalTax, 0);
  eq('tax 음수 → 0', M.taxFor(-50000, 2).amount, 0);
  eq('tax 최대 clamp', M.taxFor(5e12, 2).amount, 1e12);
  eq('tax 최대 2% 소득세', M.taxFor(5e12, 2).incomeTax, 20000000000);
  eq('tax 항상 10원 배수', t3.incomeTax % 10 === 0 && t3.localTax % 10 === 0 && t4.incomeTax % 10 === 0 && t7.localTax % 10 === 0, true);
  eq('tax floor10 정확', M.floor10(20000) === 20000 && M.floor10(19999.99) === 19990, true);

  /* ── 6. 2026 기준선 ── */
  eq('baseline general 3', M.baselineIncomePct('general'), 3);
  eq('baseline medical 3', M.baselineIncomePct('medical'), 3);
  eq('baseline insurance 3', M.baselineIncomePct('insurance'), 3);
  eq('baseline door 3', M.baselineIncomePct('door'), 3);
  eq('baseline drink 3', M.baselineIncomePct('drink'), 3);
  eq('baseline athlete 20', M.baselineIncomePct('athlete'), 20);
  eq('baseline other 8', M.baselineIncomePct('other'), 8);
  eq('baseline daily null', M.baselineIncomePct('daily'), null);
  eq('baseline invoice null', M.baselineIncomePct('invoice'), null);
  eq('baseline employee null', M.baselineIncomePct('employee'), null);

  /* ── 7. 입력 정규화 ── */
  var n1 = M.normalize({ category: 'nope', mode: 'weird', workDate: 'bad', payDate: 'bad', amount: '-500', annualAmount: 'x' });
  eq('normalize category fallback', n1.category, 'general');
  eq('normalize mode fallback', n1.mode, 'single');
  eq('normalize workDate fallback', n1.workDate, '2026-12-28');
  eq('normalize payDate fallback', n1.payDate, '2027-01-05');
  eq('normalize amount negative → 0', n1.amount, 0);
  eq('normalize annualAmount junk → 0', n1.annualAmount, 0);
  eq('normalize name default', n1.name, '프리랜서 원천징수 건');
  eq('normalize name trim 60', M.normalize({ name: '  ' + new Array(80).join('가') }).name.length, 60);
  eq('normalize default firstPayDate', M.normalize({}).firstPayDate, '2026-12-30');
  eq('normalize default secondPayDate', M.normalize({}).secondPayDate, '2027-01-05');
  var p0 = M.presetInput('general2027');
  eq('presetInput general category', p0.category, 'general');
  eq('presetInput general amount', p0.amount, 1000000);
  eq('presetInput general payDate', p0.payDate, '2027-01-05');
  eq('presetInput general annual', p0.annualAmount, 12000000);
  eq('presetInput general preset', p0.preset, 'general2027');
  var p1 = M.presetInput('split');
  eq('presetInput split mode', p1.mode, 'split');
  eq('presetInput split firstAmount', p1.firstAmount, 1000000);
  eq('presetInput split firstPayDate', p1.firstPayDate, '2026-12-30');
  eq('presetInput split secondAmount', p1.secondAmount, 2000000);
  eq('presetInput split secondPayDate', p1.secondPayDate, '2027-01-05');
  eq('presetInput split annual', p1.annualAmount, 36000000);
  var p2 = M.presetInput('insurance');
  eq('presetInput insurance category', p2.category, 'insurance');
  eq('presetInput insurance amount', p2.amount, 2000000);
  eq('presetInput insurance payDate', p2.payDate, '2027-01-08');
  eq('presetInput unknown → first preset', M.presetInput('zzz').category, 'general');

  /* ── 8. 프리셋 ① 일반 외주 100만 원 (2027-01 지급) ── */
  var rGen = presetComp('general2027');
  var mGen = rGen.metrics, vGen = rGen.verdict;
  eq('gen badge', mGen.badge, '2.2%');
  eq('gen badgeSub', mGen.badgeSub, '소득세 2% + 지방소득세 0.2%');
  eq('gen incomeTax', mGen.incomeTax, 20000);
  eq('gen localTax', mGen.localTax, 2000);
  eq('gen withholding', mGen.withholding, 22000);
  eq('gen net', mGen.net, 978000);
  eq('gen amountTotal', mGen.amountTotal, 1000000);
  eq('gen oldWithholding', mGen.oldWithholding, 33000);
  eq('gen diffNet', mGen.diffNet, 11000);
  eq('gen baselinePct', mGen.baselinePct, 3);
  eq('gen baselineLabel', mGen.baselineLabel, '3.3%');
  eq('gen effectivePct', mGen.effectivePct, 2.2);
  eq('gen effectivePctText', mGen.effectivePctText, '2.20%');
  eq('gen has2027', mGen.has2027, true);
  eq('gen all2026', mGen.all2026, false);
  eq('gen crossYear', mGen.crossYear, true);
  eq('gen covered', mGen.covered, true);
  eq('gen workDateDisplay', mGen.workDateDisplay, '2026-12-28 (월)');
  eq('gen payDateDisplay', mGen.payDateDisplay, '2027-01-05 (화)');
  eq('gen annual active', mGen.annual.active, true);
  eq('gen annual applicable', mGen.annual.applicable, true);
  eq('gen annual new', mGen.annual.newWithholding, 264000);
  eq('gen annual old', mGen.annual.oldWithholding, 396000);
  eq('gen annual delta', mGen.annual.delta, 132000);
  eq('gen annual newIncomeTax', mGen.annual.newIncomeTax, 240000);
  eq('gen tranche count', mGen.tranches.length, 1);
  eq('gen tranche key', mGen.tranches[0].key, 'single');
  eq('gen tranche rate badge', mGen.tranches[0].rate.badge, '2.2%');
  eq('gen tranche due', mGen.tranches[0].deadline.dueText, '2027-02-10 (수)');
  eq('gen tranche dueISO', mGen.tranches[0].deadline.dueISO, '2027-02-10');
  eq('gen tranche shifted', mGen.tranches[0].deadline.shifted, false);
  eq('gen tranche diffNet', mGen.tranches[0].diffNet, 11000);
  eq('gen tranche oldTotalTax', mGen.tranches[0].oldTotalTax, 33000);
  eq('gen verdict level', vGen.level, 'good');
  eq('gen verdict label', vGen.label, '2.2% 적용');
  eq('gen verdict badge', vGen.badge, '2.2%');
  eq('gen verdict title', vGen.title, '2.2% 적용 — 2027-01-01 이후 지급분 (지급일 기준)');
  ok('gen verdict sub 금액', vGen.sub.indexOf('지급 1,000,000원 − 원천징수 22,000원') >= 0 && vGen.sub.indexOf('실수령 978,000원') >= 0 && vGen.sub.indexOf('+11,000원') >= 0, vGen.sub);
  ok('gen verdict sub 작업 2026', vGen.sub.indexOf('작업 완료 2026-12-28 (월)이 2026년이어도') >= 0, vGen.sub);
  eq('gen reasons count', vGen.reasons.length, 6);
  ok('gen reason 지급일', vGen.reasons[0].text === '지급일 2027-01-05 (화) → 2.2%', vGen.reasons[0].text);
  ok('gen reason 작업 2026', vGen.reasons[1].text === '작업 2026년 · 지급 2027년 → 지급일 기준 적용', vGen.reasons[1].text);
  ok('gen reason 소득세', vGen.reasons[2].text === '소득세 20,000원 + 지방소득세 2,000원 = 원천징수 22,000원', vGen.reasons[2].text);
  ok('gen reason 차액', vGen.reasons[3].text === '2026년 3.3% 대비 +11,000원', vGen.reasons[3].text);
  ok('gen reason 정산', vGen.reasons[4].text === '2028년 5월 정산 −11,000원', vGen.reasons[4].text);
  ok('gen reason 체크', vGen.reasons[5].text === '가짜 3.3% 체크 0/4', vGen.reasons[5].text);
  eq('gen findings count', rGen.findings.length, 12);
  eq('gen finding0 level', rGen.findings[0].level, 'good');
  eq('gen finding0 text', rGen.findings[0].text, '2.2% 적용 — 2027-01-01 이후 지급분 (지급일 기준)');
  ok('gen finding 지급일 기준', hasText(rGen.findings, '지급일 기준 — 용역 완료 2026-12-28 (월)이 아니라 실제 지급일이 기준'));
  ok('gen finding 부칙 제16조', hasText(rGen.findings, '부칙 제16조') && hasText(rGen.findings, '지급하는 경우부터 2% 적용'));
  ok('gen finding 소득세 계산', hasText(rGen.findings, '소득세 20,000원 = 1,000,000원 × 2% = 20,000원 (10원 미만 절사)'));
  ok('gen finding 지방세 계산', hasText(rGen.findings, '지방소득세 2,000원 = 소득세 20,000원 × 10% = 2,000원'));
  ok('gen finding 지방세법', hasText(rGen.findings, '지방세법 제103조의13①'));
  ok('gen finding 실수령', hasText(rGen.findings, '실수령 978,000원 = 지급액 1,000,000원 − 원천징수 22,000원'));
  ok('gen finding 2026 대비', hasText(rGen.findings, '2026년 3.3% 대비 +11,000원 더 받음'));
  ok('gen finding 5월 정산 경고', findLevel(rGen.findings, '2028년 5월 종합소득세 정산에서 환급이 11,000원 줄거나') === 'warn');
  ok('gen finding 신고 기한', hasText(rGen.findings, '원천세 신고·납부 — 2027-01-05 (화) 지급 → 2027-02-10 (수)까지'));
  ok('gen finding 연간', hasText(rGen.findings, '연간 예상 12,000,000원 — 2027년 원천징수 264,000원 (3.3%면 396,000원, 132,000원 덜 뗌)'));
  ok('gen finding 체크 0/4', hasText(rGen.findings, '가짜 3.3%·2.2% 근로자성 체크 — 신호 0/4 (해당 없음)'));
  ok('gen finding 과다 원천징수 경고', hasText(rGen.findings, '회사가 2027년 지급분을 3.3%로 계속 떼면 1.1%p(11,000원) 과다 원천징수'));
  ok('gen finding 면책', hasText(rGen.findings, '참고용 계산기 — 개별 거래는 세무서나 세무 전문가에게 확인하세요'));

  /* ── 9. 프리셋 ② 선금·잔금 분할 300만 원 ── */
  var rSp = presetComp('split');
  var mSp = rSp.metrics, vSp = rSp.verdict;
  eq('split badge', mSp.badge, '3.3%+2.2%');
  eq('split incomeTax', mSp.incomeTax, 70000);
  eq('split localTax', mSp.localTax, 7000);
  eq('split withholding', mSp.withholding, 77000);
  eq('split net', mSp.net, 2923000);
  eq('split amountTotal', mSp.amountTotal, 3000000);
  eq('split oldWithholding', mSp.oldWithholding, 99000);
  eq('split diffNet', mSp.diffNet, 22000);
  near('split effectivePct', mSp.effectivePct, 2.57, 1e-9);
  eq('split effectivePctText', mSp.effectivePctText, '2.57%');
  eq('split tranches 2', mSp.tranches.length, 2);
  eq('split first label', mSp.tranches[0].label, '선금');
  eq('split first rate', mSp.tranches[0].rate.badge, '3.3%');
  eq('split first regime', mSp.tranches[0].rate.regime, 'general2026');
  eq('split first income', mSp.tranches[0].incomeTax, 30000);
  eq('split first local', mSp.tranches[0].localTax, 3000);
  eq('split first total', mSp.tranches[0].totalTax, 33000);
  eq('split first net', mSp.tranches[0].net, 967000);
  eq('split first diffNet', mSp.tranches[0].diffNet, 0);
  eq('split first due', mSp.tranches[0].deadline.dueText, '2027-01-10 (일) → 2027-01-11 (월) 순연');
  eq('split first is2027', mSp.tranches[0].is2027, false);
  eq('split second label', mSp.tranches[1].label, '잔금');
  eq('split second rate', mSp.tranches[1].rate.badge, '2.2%');
  eq('split second regime', mSp.tranches[1].rate.regime, 'general2027');
  eq('split second income', mSp.tranches[1].incomeTax, 40000);
  eq('split second local', mSp.tranches[1].localTax, 4000);
  eq('split second total', mSp.tranches[1].totalTax, 44000);
  eq('split second net', mSp.tranches[1].net, 1956000);
  eq('split second diffNet', mSp.tranches[1].diffNet, 22000);
  eq('split second due', mSp.tranches[1].deadline.dueText, '2027-02-10 (수)');
  eq('split second is2027', mSp.tranches[1].is2027, true);
  eq('split payDateDisplay', mSp.payDateDisplay, '선금 2026-12-30 (수) · 잔금 2027-01-05 (화)');
  eq('split verdict level', vSp.level, 'good');
  eq('split verdict label', vSp.label, '지급일별 적용 (3.3%+2.2%)');
  eq('split verdict title', vSp.title, '지급일별 적용 — 선금 3.3% · 잔금 2.2% (지급일 기준)');
  eq('split badgeSub', mSp.badgeSub, '선금 소득세 3% + 지방 0.3% · 잔금 소득세 2% + 지방 0.2%');
  eq('split annual new', mSp.annual.newWithholding, 792000);
  eq('split annual old', mSp.annual.oldWithholding, 1188000);
  eq('split annual delta', mSp.annual.delta, 396000);
  eq('split findings count', rSp.findings.length, 14);
  ok('split finding 선금', hasText(rSp.findings, '선금 1,000,000원 · 2026-12-30 (수) 지급 → 3.3% (2026 지급)'));
  ok('split finding 잔금', hasText(rSp.findings, '잔금 2,000,000원 · 2027-01-05 (화) 지급 → 2.2% (2027 개정)'));
  ok('split finding 선금 순연 detail', hasText(rSp.findings, '신고·납부 2027-01-10 (일) → 2027-01-11 (월) 순연'));
  ok('split finding 소득세 합계', hasText(rSp.findings, '소득세 합계 70,000원 = 선금 30,000원 + 잔금 40,000원'));
  ok('split finding 지방세 합계', hasText(rSp.findings, '지방소득세 합계 7,000원 = 선금 3,000원 + 잔금 4,000원'));
  ok('split finding 2026 대비', hasText(rSp.findings, '2026년 3.3% 대비 +22,000원 더 받음'));
  ok('split finding 신고 두 건', hasText(rSp.findings, '원천세 신고·납부 — 선금 2026-12-30 (수) 지급 → 2027-01-10 (일) → 2027-01-11 (월) 순연 · 잔금 2027-01-05 (화) 지급 → 2027-02-10 (수)'));
  ok('split finding 연간', hasText(rSp.findings, '연간 예상 36,000,000원 — 2027년 원천징수 792,000원 (3.3%면 1,188,000원, 396,000원 덜 뗌)'));
  ok('split finding 과다 경고 22,000', hasText(rSp.findings, '1.1%p(22,000원) 과다 원천징수'));

  /* ── 10. 프리셋 ③ 보험모집인 3.3% 유지 200만 원 ── */
  var rIn = presetComp('insurance');
  var mIn = rIn.metrics, vIn = rIn.verdict;
  eq('ins badge', mIn.badge, '3.3% 유지');
  eq('ins incomeTax', mIn.incomeTax, 60000);
  eq('ins localTax', mIn.localTax, 6000);
  eq('ins withholding', mIn.withholding, 66000);
  eq('ins net', mIn.net, 1934000);
  eq('ins oldWithholding', mIn.oldWithholding, 66000);
  eq('ins diffNet', mIn.diffNet, 0);
  eq('ins covered', mIn.covered, false);
  eq('ins effectivePct', mIn.effectivePct, 3.3);
  eq('ins due', mIn.tranches[0].deadline.dueText, '2027-02-10 (수)');
  eq('ins annual active', mIn.annual.active, true);
  eq('ins annual applicable', mIn.annual.applicable, false);
  eq('ins annual delta', mIn.annual.delta, 0);
  eq('ins annual new', mIn.annual.newWithholding, 792000);
  eq('ins verdict level', vIn.level, 'info');
  eq('ins verdict label', vIn.label, '3.3% 유지');
  eq('ins verdict badge', vIn.badge, '3.3% 유지');
  eq('ins verdict title', vIn.title, '3.3% 유지 — 2027년 개정 제외 업종 (보험모집인)');
  ok('ins verdict sub 차액 0', vIn.sub.indexOf('2026년 대비 차액 0원') >= 0, vIn.sub);
  eq('ins findings count', rIn.findings.length, 10);
  ok('ins finding 차액 없음', hasText(rIn.findings, '2026년 3.3% 대비 차액 없음 — 3.3% 유지'));
  ok('ins finding 연간 차이 없음', hasText(rIn.findings, '연간 예상 — 2.2% 개정 대상(일반 인적용역)이 아니라 연간 차이 없음'));
  ok('ins finding 과다 경고 없음', !hasText(rIn.findings, '과다 원천징수'));

  /* ── 11. 지급일 경계 2026-12-31 vs 2027-01-01 ── */
  var b31 = comp({ amount: 1000000, payDate: '2026-12-31', workDate: '2026-12-20', annualAmount: 0 });
  eq('boundary 2026-12-31 badge', b31.metrics.badge, '3.3%');
  eq('boundary 2026-12-31 withholding', b31.metrics.withholding, 33000);
  eq('boundary 2026-12-31 net', b31.metrics.net, 967000);
  eq('boundary 2026-12-31 diffNet', b31.metrics.diffNet, 0);
  eq('boundary 2026-12-31 all2026', b31.metrics.all2026, true);
  eq('boundary 2026-12-31 has2027', b31.metrics.has2027, false);
  eq('boundary 2026-12-31 verdict level', b31.verdict.level, 'info');
  eq('boundary 2026-12-31 verdict label', b31.verdict.label, '3.3% 적용 (2026년 지급분)');
  eq('boundary 2026-12-31 verdict title', b31.verdict.title, '3.3% 적용 — 2026-12-31 이전 지급분 (지급일 기준)');
  eq('boundary 2026-12-31 due', b31.metrics.tranches[0].deadline.dueText, '2027-01-10 (일) → 2027-01-11 (월) 순연');
  ok('boundary 2026-12-31 finding 차액 없음', hasText(b31.findings, '2026년 3.3% 대비 차액 없음 — 3.3% (변동 없음)'));
  ok('boundary 2026-12-31 finding 과다 경고 없음', !hasText(b31.findings, '과다 원천징수'));
  var b01 = comp({ amount: 1000000, payDate: '2027-01-01', workDate: '2026-12-31', annualAmount: 0 });
  eq('boundary 2027-01-01 badge', b01.metrics.badge, '2.2%');
  eq('boundary 2027-01-01 withholding', b01.metrics.withholding, 22000);
  eq('boundary 2027-01-01 diffNet', b01.metrics.diffNet, 11000);
  eq('boundary 2027-01-01 verdict level', b01.verdict.level, 'good');
  eq('boundary 2027-01-01 verdict label', b01.verdict.label, '2.2% 적용');
  eq('boundary 2027-01-01 has2027', b01.metrics.has2027, true);
  eq('boundary 2027-01-01 crossYear', b01.metrics.crossYear, true);
  eq('boundary 2027-01-01 annual inactive finding', hasText(b01.findings, '연간 예상 지급액을 입력하면 2027년 덜 뗌과 2028년 5월 정산 영향을 계산합니다'), true);

  /* ── 12. 업종별 계산 ── */
  var cMed = comp({ category: 'medical', amount: 1000000, payDate: '2027-02-01', annualAmount: 0 });
  eq('medical compute badge', cMed.metrics.badge, '3.3% 유지');
  eq('medical compute withholding', cMed.metrics.withholding, 33000);
  eq('medical compute diffNet', cMed.metrics.diffNet, 0);
  eq('medical compute verdict level', cMed.verdict.level, 'info');
  eq('medical compute verdict label', cMed.verdict.label, '3.3% 유지');
  eq('door compute badge', comp({ category: 'door', payDate: '2027-02-01' }).metrics.badge, '3.3% 유지');
  eq('drink compute withholding', comp({ category: 'drink', payDate: '2027-02-01' }).metrics.withholding, 33000);
  var cAth = comp({ category: 'athlete', amount: 2000000, payDate: '2027-02-01', annualAmount: 0 });
  eq('athlete badge', cAth.metrics.badge, '22%');
  eq('athlete incomeTax', cAth.metrics.incomeTax, 400000);
  eq('athlete localTax', cAth.metrics.localTax, 40000);
  eq('athlete withholding', cAth.metrics.withholding, 440000);
  eq('athlete net', cAth.metrics.net, 1560000);
  eq('athlete diffNet', cAth.metrics.diffNet, 0);
  eq('athlete verdict level', cAth.verdict.level, 'info');
  eq('athlete verdict label', cAth.verdict.label, '22% (외국인 직업운동가)');
  ok('athlete finding 22% 근거', hasText(cAth.findings, '제129조①3호 다목') && cAth.verdict.sub.indexOf('2027년 개정(2%) 대상이 아닙니다') >= 0);
  var cOth = comp({ category: 'other', amount: 1000000, payDate: '2027-02-01', annualAmount: 0 });
  eq('other badge', cOth.metrics.badge, '8.8%');
  eq('other incomeTax', cOth.metrics.incomeTax, 80000);
  eq('other localTax', cOth.metrics.localTax, 8000);
  eq('other withholding', cOth.metrics.withholding, 88000);
  eq('other net', cOth.metrics.net, 912000);
  eq('other verdict level', cOth.verdict.level, 'info');
  eq('other verdict label', cOth.verdict.label, '8.8% (기타소득)');
  ok('other finding 정률경비', hasText(cOth.findings, '정률경비 60% 가정 시 총액 8% + 지방 0.8%'));

  /* ── 13. 원천징수 비대상 3종 ── */
  var cInv = comp({ category: 'invoice', amount: 3000000, payDate: '2027-02-01', annualAmount: 0 });
  eq('invoice badge', cInv.metrics.badge, '원천징수 비대상');
  eq('invoice withholding', cInv.metrics.withholding, 0);
  eq('invoice net = amount', cInv.metrics.net, 3000000);
  eq('invoice applicable', cInv.metrics.applicable, false);
  eq('invoice verdict level', cInv.verdict.level, 'info');
  eq('invoice verdict label', cInv.verdict.label, '원천징수 비대상 (세금계산서 발급)');
  ok('invoice verdict title', cInv.verdict.title.indexOf('원천징수 비대상 — 세금계산서 발급 사업자') === 0, cInv.verdict.title);
  eq('invoice findings 3', cInv.findings.length, 3);
  var cDaily = comp({ category: 'daily', amount: 150000, payDate: '2027-02-01', annualAmount: 0 });
  eq('daily badge', cDaily.metrics.badge, '원천징수 비대상');
  eq('daily withholding', cDaily.metrics.withholding, 0);
  eq('daily verdict level', cDaily.verdict.level, 'info');
  eq('daily verdict label', cDaily.verdict.label, '원천징수 비대상 (일용근로자)');
  ok('daily verdict title 일용', cDaily.verdict.title.indexOf('일용근로자 — 3.3%·2.2% 인적용역 원천징수 대상이 아님') === 0, cDaily.verdict.title);
  ok('daily finding 6% 방식', hasText(cDaily.findings, '(일급 − 15만 원) × 6%'));
  var cEmp = comp({ category: 'employee', amount: 2000000, payDate: '2027-01-10', annualAmount: 0 });
  eq('employee badge', cEmp.metrics.badge, '대상 아님');
  eq('employee withholding', cEmp.metrics.withholding, 0);
  eq('employee verdict level', cEmp.verdict.level, 'bad');
  eq('employee verdict label', cEmp.verdict.label, '대상 아님 (근로소득)');
  eq('employee verdict title', cEmp.verdict.title, '가짜 3.3% 주의 — 근로소득은 근로소득 간이세액표로 원천징수');
  ok('employee finding 가짜 3.3%', hasText(cEmp.findings, '가짜 3.3% 주의 — 근로소득은 근로소득 간이세액표로 원천징수'));

  /* ── 14. 근로자성 체크리스트 ── */
  var rk1 = comp({ risk1: true });
  eq('risk 1개 → warn', rk1.verdict.level, 'warn');
  eq('risk 1개 verdict label', rk1.verdict.label, '근로자성 주의 (1/4)');
  eq('risk 1개 riskCount', rk1.metrics.riskCount, 1);
  eq('risk 1개 riskShorts', rk1.metrics.riskShorts, '지시·감독');
  ok('risk 1개 제목', rk1.verdict.title.indexOf('가짜 3.3%·2.2% 주의 — 근로자성 신호 1개 (지시·감독)') === 0, rk1.verdict.title);
  ok('risk 1개 finding level', findLevel(rk1.findings, '가짜 3.3%·2.2% 근로자성 체크') === 'warn');
  ok('risk 1개 finding 목록', hasText(rk1.findings, '신호 1/4 (지시·감독)'));
  ok('risk 1개 reason', rk1.verdict.reasons[5].text === '가짜 3.3% 체크 1/4' && rk1.verdict.reasons[5].level === 'warn', rk1.verdict.reasons[5].text);
  var rk2 = comp({ risk2: true, risk4: true });
  eq('risk 2개 → warn', rk2.verdict.level, 'warn');
  eq('risk 2개 label', rk2.verdict.label, '근로자성 주의 (2/4)');
  eq('risk 2개 shorts', rk2.metrics.riskShorts, '고정 급여·전속·시간 판매');
  var rk3 = comp({ risk1: true, risk2: true, risk3: true });
  eq('risk 3개 → bad', rk3.verdict.level, 'bad');
  eq('risk 3개 label', rk3.verdict.label, '가짜 3.3%·2.2% 위험 (3/4)');
  ok('risk 3개 제목', rk3.verdict.title.indexOf('가짜 3.3%·2.2% 위험 — 근로자성 신호 4개 중 3개') === 0, rk3.verdict.title);
  ok('risk 3개 finding bad', findLevel(rk3.findings, '가짜 3.3%·2.2% 근로자성 체크') === 'bad');
  eq('risk 3개 reasons level', rk3.verdict.reasons[5].level, 'bad');
  var rk4 = comp({ risk1: true, risk2: true, risk3: true, risk4: true });
  eq('risk 4개 → bad', rk4.verdict.level, 'bad');
  eq('risk 4개 label', rk4.verdict.label, '가짜 3.3%·2.2% 위험 (4/4)');
  eq('risk 4개 shorts', rk4.metrics.riskShorts, '지시·감독·고정 급여·회사 장비·보고체계·전속·시간 판매');
  eq('risk 4개 items checked', rk4.metrics.riskItems.filter(function (x) { return x.checked; }).length, 4);

  /* ── 15. 연간 예상 ── */
  var an0 = comp({ annualAmount: 0 });
  eq('annual 0 → inactive', an0.metrics.annual.active, false);
  var an1 = comp({ annualAmount: 30000000 });
  eq('annual 3000만 new', an1.metrics.annual.newWithholding, 660000);
  eq('annual 3000만 old', an1.metrics.annual.oldWithholding, 990000);
  eq('annual 3000만 delta', an1.metrics.annual.delta, 330000);
  ok('annual finding 3000만', hasText(an1.findings, '연간 예상 30,000,000원 — 2027년 원천징수 660,000원 (3.3%면 990,000원, 330,000원 덜 뗌)'));
  var anOdd = comp({ annualAmount: 12345678 });
  eq('annual 12,345,678 new income', Math.floor(12345678 * 2 / 1000) * 10, 246910);
  eq('annual 12,345,678 new total', anOdd.metrics.annual.newWithholding, 246910 + 24690);
  eq('annual 12,345,678 old total', anOdd.metrics.annual.oldWithholding, 370370 + 37030);
  eq('annual 12,345,678 delta', anOdd.metrics.annual.delta, (370370 + 37030) - (246910 + 24690));

  /* ── 16. 분할 지급 — 같은 해 · 모두 2027 · 잔금 0 ── */
  var spSame = comp({ mode: 'split', firstAmount: 500000, firstPayDate: '2027-01-10', secondAmount: 700000, secondPayDate: '2027-02-15', annualAmount: 0 });
  eq('split same badge', spSame.metrics.badge, '2.2%');
  eq('split same withholding', spSame.metrics.withholding, 11000 + 15400);
  eq('split same diffNet', spSame.metrics.diffNet, 13200);
  eq('split same verdict good', spSame.verdict.level, 'good');
  eq('split same verdict title', spSame.verdict.title, '2.2% 적용 — 선금·잔금 모두 2027-01-01 이후 지급분 (지급일 기준)');
  eq('split same badgeSub', spSame.metrics.badgeSub, '선금·잔금 모두 2.2% — 소득세 2% + 지방소득세 0.2%');
  eq('split same tranche1 due', spSame.metrics.tranches[0].deadline.dueText, '2027-02-10 (수)');
  eq('split same tranche2 due', spSame.metrics.tranches[1].deadline.dueText, '2027-03-10 (수)');
  var spAll26 = comp({ mode: 'split', firstAmount: 1000000, firstPayDate: '2026-12-01', secondAmount: 2000000, secondPayDate: '2026-12-31', annualAmount: 0 });
  eq('split all2026 badge', spAll26.metrics.badge, '3.3%');
  eq('split all2026 withholding', spAll26.metrics.withholding, 33000 + 66000);
  eq('split all2026 diffNet', spAll26.metrics.diffNet, 0);
  eq('split all2026 verdict level', spAll26.verdict.level, 'info');
  eq('split all2026 verdict label', spAll26.verdict.label, '3.3% 적용 (2026년 지급분)');
  eq('split all2026 badgeSub', spAll26.metrics.badgeSub, '선금·잔금 모두 2026년 지급분 — 소득세 3% + 지방소득세 0.3%');
  var spOne = comp({ mode: 'split', firstAmount: 1000000, firstPayDate: '2027-01-03', secondAmount: 0, secondPayDate: '2027-02-03', annualAmount: 0 });
  eq('split 잔금 0 withholding', spOne.metrics.withholding, 22000);
  eq('split 잔금 0 net', spOne.metrics.net, 1000000 - 22000);
  eq('split 잔금 0 tranche2 total', spOne.metrics.tranches[1].totalTax, 0);
  var spOdd = comp({ mode: 'split', firstAmount: 1234567, firstPayDate: '2026-12-30', secondAmount: 1234567, secondPayDate: '2027-01-05', annualAmount: 0 });
  eq('split odd first income 37030', spOdd.metrics.tranches[0].incomeTax, 37030);
  eq('split odd second income 24690', spOdd.metrics.tranches[1].incomeTax, 24690);
  eq('split odd total', spOdd.metrics.withholding, 40730 + 27150);
  eq('split odd diff', spOdd.metrics.diffNet, 13580);
  ok('split odd 소득세 detail 절사', hasText(spOdd.findings, '1,234,567원 × 2% = 24,691.34원 → 10원 미만 절사 24,690원'));

  /* ── 16b. 분할인데 잔금 0원 → 금액 있는 선금만으로 판정 ── */
  var spZero26 = comp({ mode: 'split', firstAmount: 1000000, firstPayDate: '2026-12-30', secondAmount: 0, secondPayDate: '2027-01-05', annualAmount: 0 });
  eq('split 잔금0(선금 2026) badge', spZero26.metrics.badge, '3.3%');
  eq('split 잔금0(선금 2026) splitTwo', spZero26.metrics.splitTwo, false);
  eq('split 잔금0(선금 2026) activeCount', spZero26.metrics.activeCount, 1);
  eq('split 잔금0(선금 2026) verdict level', spZero26.verdict.level, 'info');
  eq('split 잔금0(선금 2026) verdict label', spZero26.verdict.label, '3.3% 적용 (2026년 지급분)');
  var spZero27 = comp({ mode: 'split', firstAmount: 1000000, firstPayDate: '2027-01-03', secondAmount: 0, secondPayDate: '2027-02-03', annualAmount: 0 });
  eq('split 잔금0(선금 2027) badge', spZero27.metrics.badge, '2.2%');
  eq('split 잔금0(선금 2027) verdict level', spZero27.verdict.level, 'good');
  eq('split 잔금0(선금 2027) verdict label', spZero27.verdict.label, '2.2% 적용');
  eq('split 잔금0(선금 2027) title', spZero27.verdict.title, '2.2% 적용 — 2027-01-01 이후 지급분 (지급일 기준)');
  ok('split 잔금0(선금 2027) 연간 finding', hasText(spZero27.findings, '연간 예상 지급액을 입력하면 2027년 덜 뗌과 2028년 5월 정산 영향을 계산합니다'));

  /* ── 17. amount 0 · 입력 대기 같은 상태 ── */
  var z = comp({ amount: 0, annualAmount: 0 });
  eq('amount 0 withholding', z.metrics.withholding, 0);
  eq('amount 0 net', z.metrics.net, 0);
  eq('amount 0 effectivePct', z.metrics.effectivePct, 2.2);
  eq('amount 0 effectivePctText', z.metrics.effectivePctText, '2.2%');
  ok('amount 0 finding 에 계산 없음', !hasText(z.findings, '소득세 0원 = 0원 ×'));

  /* ── 18. 요약·CSV ── */
  var sum = M.summaryText(rGen);
  ok('summary 머리', sum.indexOf('[Withhold22 Guard] 일반 외주 100만 원 (2027-01 지급) — 일반 인적용역 · 단건 지급') === 0, sum.slice(0, 80));
  ok('summary 적용 세율', sum.indexOf('적용 세율: 2.2% (소득세 2% + 지방소득세 0.2%) · 제129조①3호 본문 · 2027-01-01 이후 지급분') >= 0);
  ok('summary 지급일', sum.indexOf('용역 완료: 2026-12-28 (월) → 지급일: 2027-01-05 (화) (지급일 기준)') >= 0);
  ok('summary 합계', sum.indexOf('합계: 지급 1,000,000원 → 소득세 20,000원 + 지방소득세 2,000원 = 원천징수 22,000원 → 실수령 978,000원') >= 0);
  ok('summary 2026 대비', sum.indexOf('2026년 3.3% 대비: +11,000원 더 받음 (2028년 5월 종합소득세 정산에서 환급 감소·추가 납부로 −11,000원)') >= 0);
  ok('summary 연간', sum.indexOf('연간 예상 12,000,000원: 2027년 원천징수 264,000원 (3.3%면 396,000원) → 132,000원 덜 뗌 → 2028년 5월 정산 영향 −132,000원') >= 0);
  ok('summary 신고', sum.indexOf('원천세 신고·납부: 2027-01-05 (화) 지급 → 2027-02-10 (수)까지 (지급한 달 다음 달 10일, 토·일·공휴일 순연)') >= 0);
  ok('summary 체크', sum.indexOf('가짜 3.3%·2.2% 근로자성 체크: 0/4') >= 0);
  ok('summary 판정', sum.indexOf('판정: 2.2% 적용 — 2027-01-01 이후 지급분 (지급일 기준)') >= 0, sum.slice(-300));
  ok('summary 면책', sum.indexOf('참고용 계산기 — 개별 거래는 세무서나 세무 전문가에게 확인하세요 (2027-01-01)') >= 0);
  var sumSp = M.summaryText(rSp);
  ok('summary split 선금 줄', sumSp.indexOf('선금: 1,000,000원 · 2026-12-30 (수) 지급 → 3.3% · 소득세 30,000원 + 지방소득세 3,000원 = 33,000원 · 실수령 967,000원 · 신고·납부 2027-01-10 (일) → 2027-01-11 (월) 순연') >= 0, sumSp);
  ok('summary split 잔금 줄', sumSp.indexOf('잔금: 2,000,000원 · 2027-01-05 (화) 지급 → 2.2% · 소득세 40,000원 + 지방소득세 4,000원 = 44,000원 · 실수령 1,956,000원 · 신고·납부 2027-02-10 (수)') >= 0);
  ok('summary split 판정', sumSp.indexOf('판정: 지급일별 적용 — 선금 3.3% · 잔금 2.2% (지급일 기준)') >= 0);

  var csv = M.csvText(rGen);
  ok('csv 헤더', csv.indexOf('구분,항목,값,단위/메모') === 0, csv.slice(0, 40));
  ok('csv CRLF', csv.indexOf('\r\n') > 0);
  ok('csv 이름', csv.indexOf('기본,이름,"일반 외주 100만 원 (2027-01 지급)",""') >= 0);
  ok('csv 업종', csv.indexOf('기본,업종·소득 구분,"일반 인적용역"') >= 0);
  ok('csv 지급방식', csv.indexOf('기본,지급 방식,"단건 지급"') >= 0);
  ok('csv 적용 세율', csv.indexOf('세율,적용 세율 배지,"2.2%","소득세 2% + 지방소득세 0.2% · 제129조①3호 본문"') >= 0, csv.slice(0, 800));
  ok('csv 지급액', csv.indexOf('기본,지급액 합계,1000000,"원"') >= 0);
  ok('csv 지급건1 소득세', csv.indexOf('지급건1,지급 소득세,20000,') >= 0);
  ok('csv 지급건1 합계', csv.indexOf('지급건1,지급 원천징수 합계,22000,') >= 0);
  ok('csv 합계 실수령', csv.indexOf('합계,실수령액,978000,') >= 0);
  ok('csv 2026 비교', csv.indexOf('비교,2026년 3.3% 기준 원천징수,33000,') >= 0);
  ok('csv 2026 대비', csv.indexOf('비교,2026년 대비 추가 실수령,11000,') >= 0);
  ok('csv 5월 정산', csv.indexOf('비교,2028년 5월 정산 영향,-11000,') >= 0);
  ok('csv 연간', csv.indexOf('연간,연간 차액,132000,') >= 0);
  ok('csv 판정', csv.indexOf('판정,판정,"2.2% 적용","2.2% 적용 — 2027-01-01 이후 지급분 (지급일 기준)"') >= 0);
  ok('csv 면책', csv.indexOf('Withhold22 Guard') >= 0);
  var csvSp = M.csvText(rSp);
  ok('csv split 지급건2', csvSp.indexOf('지급건2,잔금 적용 세율,"2.2%"') >= 0);
  ok('csv split 합계', csvSp.indexOf('합계,원천징수 합계,77000,') >= 0);

  eq('summary empty', M.summaryText(null), '');
  eq('csv empty', M.csvText(null), '');
})();
