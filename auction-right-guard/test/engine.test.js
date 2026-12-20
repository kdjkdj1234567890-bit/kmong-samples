/* AuctionRight Guard 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__argTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var A = window.ARG;
  var T = window.__argTests = [];
  var TODAY = '2026-12-20';

  function ok(name, cond, detail) {
    T.push({ name: name, pass: !!cond, detail: detail == null ? '' : String(detail) });
  }
  function eq(name, actual, expected) {
    ok(name, actual === expected, 'actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected));
  }
  function near(name, actual, expected, tol) {
    var d = Math.abs(actual - expected);
    ok(name, isFinite(actual) && d <= (tol == null ? 1 : tol), 'actual=' + actual + ' expected=' + expected);
  }
  function hasKey(j, key) {
    for (var i = 0; i < j.findings.length; i++) if (j.findings[i].key === key) return j.findings[i];
    return null;
  }
  function ftext(j) { return j.findings.map(function (f) { return f.text; }).join(' | '); }

  function baseInput(extra) {
    var x = {
      preset: null, today: TODAY,
      property: {
        name: '테스트 물건', type: 'house', region: 'seoul',
        appraisal: 500000000, minPrice: 350000000, bidPrice: 400000000, marketPrice: 500000000,
        houseCount: 0, adjusted: false, over85: false, seizure: false, taxManual: null,
        auctionFee: 0, taxDue: 0, evictionCost: 0, repairCost: 0,
        loan: { principal: 0, rate: 0, months: 0 }
      },
      rights: [], tenants: []
    };
    if (extra) {
      if (extra.property) Object.keys(extra.property).forEach(function (k) {
        if (k === 'loan' && extra.property.loan) {
          Object.keys(extra.property.loan).forEach(function (lk) { x.property.loan[lk] = extra.property.loan[lk]; });
        } else x.property[k] = extra.property[k];
      });
      if (extra.rights) x.rights = extra.rights;
      if (extra.tenants) x.tenants = extra.tenants;
      if (extra.today) x.today = extra.today;
    }
    return x;
  }
  function run(extra) {
    var input = baseInput(extra);
    var res = A.compute(input);
    return { input: input, res: res, j: A.judge(res), t: res.totals, d: res.distribution, a: res.assume };
  }
  function calc(id) {
    var input = A.presetInput(id, TODAY);
    var res = A.compute(input);
    return { input: input, res: res, j: A.judge(res), t: res.totals, d: res.distribution, a: res.assume };
  }

  /* ══ 1. 로드·상수 ══ */
  ok('엔진 전역 로드', !!A && typeof A.compute === 'function' && typeof A.judge === 'function');
  eq('버전', A.VERSION, '1.0.0');
  eq('지역 4종', Object.keys(A.REGIONS).length, 4);
  eq('서울 소액임차인 상한 1억6,500만', A.REGIONS.seoul.limit, 165000000);
  eq('서울 최우선변제 5,500만', A.REGIONS.seoul.amount, 55000000);
  eq('과밀억제권역 상한 1억4,500만', A.REGIONS.capital.limit, 145000000);
  eq('과밀억제권역 최우선변제 4,800만', A.REGIONS.capital.amount, 48000000);
  eq('광역시 상한 8,500만', A.REGIONS.metro.limit, 85000000);
  eq('광역시 최우선변제 2,800만', A.REGIONS.metro.amount, 28000000);
  eq('그 밖 상한 7,500만', A.REGIONS.other.limit, 75000000);
  eq('그 밖 최우선변제 2,500만', A.REGIONS.other.amount, 25000000);
  eq('권리 유형 10종', Object.keys(A.RIGHT_TYPES).length, 10);
  eq('근저당 말소기준 후보', A.RIGHT_TYPES.mortgage.basis, true);
  eq('저당 말소기준 후보', A.RIGHT_TYPES.jeodang.basis, true);
  eq('압류 말소기준 후보', A.RIGHT_TYPES.apryu.basis, true);
  eq('가압류 말소기준 후보', A.RIGHT_TYPES.gainsi.basis, true);
  eq('담보가등기 말소기준 후보', A.RIGHT_TYPES.collateral_gad.basis, true);
  eq('경매개시결정 말소기준 후보', A.RIGHT_TYPES.auction_apply.basis, true);
  eq('전세권 조건부 기준', A.RIGHT_TYPES.jeonse.basis, 'conditional');
  eq('가처분 말소기준 아님', A.RIGHT_TYPES.gachibun.basis, false);
  eq('소유권이전가등기 말소기준 아님', A.RIGHT_TYPES.transfer_gad.basis, false);
  eq('임차권등기 말소기준 아님', A.RIGHT_TYPES.jeonse_reg.basis, false);
  eq('프리셋 5종', A.PRESETS.length, 5);
  eq('프리셋 id 순서', A.PRESETS.map(function (p) { return p.id; }).join(','), 'safe-house,trap-tenant,commercial-multi,small-tenant,prior-right');
  eq('보유 주택수 4단계', A.HOUSE_COUNTS.length, 4);
  eq('판정 라벨 3단계', A.LEVEL_LABEL.ok + '/' + A.LEVEL_LABEL.warn + '/' + A.LEVEL_LABEL.bad, '안전/주의/위험·입찰보류');

  /* ══ 2. 유틸 ══ */
  eq('fmt 양수', A.fmt(1234567), '1,234,567');
  eq('fmt 음수', A.fmt(-5000), '-5,000');
  eq('fmt 0', A.fmt(0), '0');
  eq('signed 양수', A.signed(1000), '+1,000');
  eq('signed 음수', A.signed(-100), '-100');
  eq('pct 19.6%', A.pct(0.196), '19.6%');
  eq('pct null', A.pct(null), '—');
  eq('rateStr 4.6%', A.rateStr(0.046), '4.6%');
  eq('rateStr 1%', A.rateStr(0.01), '1%');
  eq('rateStr 2.33%', A.rateStr(0.0233333333), '2.33%');
  ok('parseISO 2024-02-30 무효', A.parseISO('2024-02-30') === null);
  eq('validISO 윤년 2024-02-29', A.validISO('2024-02-29'), '2024-02-29');
  eq('validISO 2023-02-29 무효', A.validISO('2023-02-29'), '');
  eq('addDays 월 경계', A.addDays('2024-02-28', 1), '2024-02-29');
  eq('addDays 연말', A.addDays('2023-12-31', 1), '2024-01-01');
  eq('num 콤마 문자열', A.num('420,000,000'), 420000000);
  eq('num 원 단위 문자열', A.num('1,000원'), 1000);
  eq('num null', A.num(null), 0);
  eq('houseBaseRate 5억 1%', A.houseBaseRate(500000000), 0.01);
  eq('houseBaseRate 6억 1%', A.houseBaseRate(600000000), 0.01);
  near('houseBaseRate 7.5억 2%', A.houseBaseRate(750000000), 0.02, 1e-12);
  near('houseBaseRate 9억 3%', A.houseBaseRate(900000000), 0.03, 1e-12);
  eq('houseBaseRate 10억 3%', A.houseBaseRate(1000000000), 0.03);

  /* ══ 3. 취득세 ══ */
  function taxOf(price, prop) {
    var p = { type: 'house', houseCount: 0, adjusted: false, over85: false };
    if (prop) Object.keys(prop).forEach(function (k) { p[k] = prop[k]; });
    return A.acquisitionTax(price, p);
  }
  var t1 = taxOf(500000000);
  eq('취득세 5억 취득세 500만', t1.acq, 5000000);
  eq('취득세 5억 교육세 50만', t1.edu, 500000);
  eq('취득세 5억 농특세 0', t1.rural, 0);
  eq('취득세 5억 합계 550만', t1.total, 5500000);
  eq('취득세 6억 합계 660만', taxOf(600000000).total, 6600000);
  var t75 = taxOf(750000000);
  near('취득세 7.5억 세율 2%', t75.rate, 0.02, 1e-12);
  eq('취득세 7.5억 취득세 1,500만', t75.acq, 15000000);
  eq('취득세 7.5억 교육세 150만', t75.edu, 1500000);
  eq('취득세 7.5억 합계 1,650만', t75.total, 16500000);
  var t8 = taxOf(800000000);
  eq('취득세 8억 취득세 18,666,667', t8.acq, 18666667);
  eq('취득세 8억 교육세 1,866,667', t8.edu, 1866667);
  eq('취득세 8억 합계 20,533,334', t8.total, 20533334);
  eq('취득세 9억 합계 2,970만', taxOf(900000000).total, 29700000);
  eq('취득세 10억 합계 3,300만', taxOf(1000000000).total, 33000000);
  var t10o = taxOf(1000000000, { over85: true });
  eq('취득세 10억 85㎡ 초과 농특세 200만', t10o.rural, 2000000);
  eq('취득세 10억 85㎡ 초과 합계 3,500만', t10o.total, 35000000);
  eq('취득세 7.5억 85㎡ 초과 합계 1,800만', taxOf(750000000, { over85: true }).total, 18000000);
  var t2adj = taxOf(1000000000, { houseCount: 1, adjusted: true });
  eq('취득세 2주택 조정 8% 취득세 8,000만', t2adj.acq, 80000000);
  eq('취득세 2주택 조정 교육세 400만', t2adj.edu, 4000000);
  eq('취득세 2주택 조정 합계 8,400만', t2adj.total, 84000000);
  eq('취득세 2주택 조정 85㎡ 초과 합계 9,000만', taxOf(1000000000, { houseCount: 1, adjusted: true, over85: true }).total, 90000000);
  eq('취득세 2주택 비조정 5억 1.1%', taxOf(500000000, { houseCount: 1, adjusted: false }).total, 5500000);
  var t3adj = taxOf(1000000000, { houseCount: 2, adjusted: true });
  eq('취득세 3주택 조정 12% 취득세 1억 2,000만', t3adj.acq, 120000000);
  eq('취득세 3주택 조정 교육세 400만', t3adj.edu, 4000000);
  eq('취득세 3주택 조정 합계 1억 2,400만', t3adj.total, 124000000);
  eq('취득세 3주택 조정 85㎡ 초과 합계 1억 3,400만', taxOf(1000000000, { houseCount: 2, adjusted: true, over85: true }).total, 134000000);
  eq('취득세 3주택 비조정 8% 합계 8,400만', taxOf(1000000000, { houseCount: 2, adjusted: false }).total, 84000000);
  var t4 = taxOf(500000000, { houseCount: 3 });
  eq('취득세 4주택 12% 취득세 6,000만', t4.acq, 60000000);
  eq('취득세 4주택 교육세 200만', t4.edu, 2000000);
  eq('취득세 4주택 합계 6,200만', t4.total, 62000000);
  eq('취득세 4주택 85㎡ 초과 합계 6,700만', taxOf(500000000, { houseCount: 3, over85: true }).total, 67000000);
  var tc = taxOf(660000000, { type: 'commercial' });
  eq('취득세 상가 660M 취득세 2,640만', tc.acq, 26400000);
  eq('취득세 상가 660M 교육세 264만', tc.edu, 2640000);
  eq('취득세 상가 660M 농특세 132만', tc.rural, 1320000);
  eq('취득세 상가 660M 합계 3,036만', tc.total, 30360000);
  eq('취득세 상가 5억 합계 2,300만', taxOf(500000000, { type: 'commercial' }).total, 23000000);
  eq('취득세 상가 85㎡ 초과 동일', taxOf(500000000, { type: 'commercial', over85: true }).total, 23000000);
  eq('취득세 상가 주택수·조정 무관', taxOf(500000000, { type: 'commercial', houseCount: 2, adjusted: true }).total, 23000000);
  eq('취득세 낙찰가 0', taxOf(0).total, 0);

  /* ══ 4. 프리셋 1 — 안전 물건 ══ */
  (function () {
    var c = calc('safe-house'), r = c.res, t = c.t, d = c.d, a = c.a, j = c.j;
    eq('안전 판정', j.level, 'ok');
    eq('안전 라벨', j.label, '안전');
    ok('안전 제목 안전마진', j.title.indexOf('인수금액 0원 · 안전마진 109,780,000원') === 0, j.title);
    eq('안전 말소기준 유형', r.basis.type, 'mortgage');
    eq('안전 말소기준일', r.basis.date, '2023-05-10');
    eq('안전 말소기준 금액', r.basis.amount, 320000000);
    eq('안전 기준권리 idx', r.basis.idx, 0);
    ok('안전 기준권리 근거', r.basis.reason.indexOf('후보 중 설정일이 가장 빠른 2023-05-10') >= 0, r.basis.reason);
    ok('안전 대항력 기준 안내', r.basis.opposeRule.indexOf('다음 날 0시') >= 0 && r.basis.opposeRule.indexOf('2023-05-10') >= 0);
    ok('안전 소액임차인 기준 안내', r.basis.smallRule.indexOf('85,000,000원') >= 0 && r.basis.smallRule.indexOf('28,000,000원') >= 0, r.basis.smallRule);
    eq('안전 권리 판정', r.rights.map(function (x) { return x.status; }).join(','), 'extinguish,extinguish');
    eq('안전 근저당 기준표시', r.rights[0].statusLabel, '기준·소멸');
    eq('안전 가압류 소멸표시', r.rights[0].isBasis, true);
    eq('안전 임차인 대항력 없음', r.tenants[0].hasOpposition, false);
    eq('안전 임차인 대항력 취득일', r.tenants[0].opposeDate, '2024-06-02');
    eq('안전 임차인 우선변제권', r.tenants[0].hasPriority, true);
    eq('안전 임차인 소액 아님', r.tenants[0].isSmall, false);
    eq('안전 임차인 배당 5,750만', r.tenants[0].dividend, 57500000);
    eq('안전 임차인 인수 0', r.tenants[0].assumed, 0);
    eq('안전 배당재원 4억 1,750만', d.distributable, 417500000);
    eq('안전 배당 행 수 3', d.rows.length, 3);
    eq('안전 근저당 배당 3억 2,000만', r.rights[0].dividend, 320000000);
    eq('안전 가압류 배당 4,000만', r.rights[1].dividend, 40000000);
    eq('안전 임차인 배당행 5,750만', d.rows[2].dividend, 57500000);
    eq('안전 임차인 부족액 9,250만', d.rows[2].shortfall, 92500000);
    eq('안전 배당 합계', d.paidTotal, 417500000);
    eq('안전 잔여 0', d.remainder, 0);
    eq('안전 부족 합계 9,250만', d.shortfallTotal, 92500000);
    eq('안전 인수보증금 합계 0', a.tenantDeposit, 0);
    eq('안전 인수권리 합계 0', a.rights, 0);
    eq('안전 취득세 462만', t.taxTotal, 4620000);
    eq('안전 대출이자 1,260만', t.interest, 12600000);
    eq('안전 실매입원가', t.totalCost, 450220000);
    eq('안전 실투자금', t.equity, 170220000);
    eq('안전 마진', t.margin, 109780000);
    near('안전 마진율', t.marginRate, 109780000 / 560000000, 1e-9);
    near('안전 ROI', t.roi, 109780000 / 170220000, 1e-9);
    near('안전 입찰가/감정가', t.bidRatio, 420 / 520, 1e-9);
    ok('안전 진단 basis', !!hasKey(j, 'basis') && hasKey(j, 'basis').level === 'ok');
    ok('안전 진단 margin', !!hasKey(j, 'margin'));
    ok('안전 진단 shortfall', !!hasKey(j, 'shortfall'));
    ok('안전 진단 소멸 임차인', !!hasKey(j, 'sold-0'));
    ok('안전 진단 warn 없음', j.findings.every(function (f) { return f.level === 'ok'; }));
  })();

  /* ══ 5. 프리셋 2 — 함정 물건 (선순위 대항력 임차인 미배당) ══ */
  (function () {
    var c = calc('trap-tenant'), r = c.res, t = c.t, d = c.d, a = c.a, j = c.j;
    eq('함정 판정', j.level, 'bad');
    eq('함정 라벨', j.label, '위험·입찰보류');
    ok('함정 제목 인수부담·역마진', j.title.indexOf('인수부담 190,000,000원') === 0 && j.title.indexOf('역마진') >= 0, j.title);
    eq('함정 말소기준일', r.basis.date, '2023-08-20');
    eq('함정 말소기준 금액', r.basis.amount, 390000000);
    eq('함정 압류 소멸', r.rights[1].status, 'extinguish');
    var park = r.tenants[0], lee = r.tenants[1];
    eq('함정 박○ 대항력', park.hasOpposition, true);
    eq('함정 박○ 대항력 취득일', park.opposeDate, '2023-02-11');
    eq('함정 박○ 우선변제 없음', park.hasPriority, false);
    eq('함정 박○ 소액 아님', park.isSmall, false);
    eq('함정 박○ 배당 0', park.dividend, 0);
    eq('함정 박○ 인수 1억 9,000만', park.assumed, 190000000);
    eq('함정 이○ 대항력', lee.hasOpposition, true);
    eq('함정 이○ 우선변제권', lee.hasPriority, true);
    eq('함정 이○ 소액임차인', lee.isSmall, true);
    eq('함정 이○ 최우선변제 5,500만', lee.smallAmount, 55000000);
    eq('함정 이○ 배당 6,000만', lee.dividend, 60000000);
    eq('함정 이○ 인수 0', lee.assumed, 0);
    eq('함정 배당 첫 행 최우선', d.rows[0].kind + ':' + d.rows[0].dividend, 'small:55000000');
    ok('함정 2행 이○ 우선변제 500만', d.rows[1].name.indexOf('이○') >= 0 && d.rows[1].dividend === 5000000, d.rows[1].name + ':' + d.rows[1].dividend);
    eq('함정 근저당 배당 2억 7,800만', r.rights[0].dividend, 278000000);
    eq('함정 근저당 부족 1억 1,200만', r.rights[0].shortfall, 112000000);
    eq('함정 압류 배당 0', r.rights[1].dividend, 0);
    eq('함정 잔여 0', d.remainder, 0);
    eq('함정 인수보증금 합계', a.tenantDeposit, 190000000);
    eq('함정 인수 합계', a.total, 190000000);
    eq('함정 취득세 374만', t.taxTotal, 3740000);
    eq('함정 대출이자 1,000만', t.interest, 10000000);
    eq('함정 실매입원가', t.totalCost, 560740000);
    eq('함정 실투자금', t.equity, 360740000);
    eq('함정 마진 -9,074만', t.margin, -90740000);
    near('함정 마진율', t.marginRate, -90740000 / 470000000, 1e-9);
    ok('함정 진단 인수보증금', !!hasKey(j, 'assume-deposit-0') && hasKey(j, 'assume-deposit-0').level === 'bad' && hasKey(j, 'assume-deposit-0').amount === 190000000);
    ok('함정 진단 소액임차인', !!hasKey(j, 'small-1'));
    ok('함정 진단 대항력 완제', !!hasKey(j, 'opposition-1') && hasKey(j, 'opposition-1').level === 'warn');
    ok('함정 진단 역마진', !!hasKey(j, 'margin') && hasKey(j, 'margin').level === 'bad');
    ok('함정 진단 부족액', !!hasKey(j, 'shortfall'));
    ok('함정 진단 문구 금액', ftext(j).indexOf('잔액 190,000,000원을 매수인이 인수') >= 0, ftext(j));
  })();

  /* ══ 6. 프리셋 3 — 상가 다중 권리 ══ */
  (function () {
    var c = calc('commercial-multi'), r = c.res, t = c.t, d = c.d, a = c.a, j = c.j;
    eq('상가 판정 주의', j.level, 'warn');
    eq('상가 라벨', j.label, '주의');
    ok('상가 제목 대항력 임차인', j.title.indexOf('대항력 임차인') >= 0, j.title);
    eq('상가 말소기준 전세권', r.basis.type, 'jeonse');
    eq('상가 말소기준일', r.basis.date, '2022-01-20');
    eq('상가 말소기준 금액', r.basis.amount, 80000000);
    ok('상가 기준권리 근거 배당요구', r.basis.reason.indexOf('배당요구') >= 0, r.basis.reason);
    eq('상가 권리 5건 모두 소멸', r.rights.map(function (x) { return x.status; }).join(','), 'extinguish,extinguish,extinguish,extinguish,extinguish');
    eq('상가 전세권 기준표시', r.rights[0].statusLabel, '기준·소멸');
    eq('상가 인수권리 0', a.rights, 0);
    eq('상가 인수보증금 0', a.tenantDeposit, 0);
    eq('상가 소액임차인 미적용 정○', r.tenants[0].isSmall, false);
    eq('상가 소액임차인 미적용 한○', r.tenants[1].isSmall, false);
    eq('상가 정○ 대항력', r.tenants[0].hasOpposition, true);
    eq('상가 정○ 배당 3,000만', r.tenants[0].dividend, 30000000);
    eq('상가 한○ 대항력 없음', r.tenants[1].hasOpposition, false);
    eq('상가 한○ 배당 0', r.tenants[1].dividend, 0);
    eq('상가 배당재원 6억 5,700만', d.distributable, 657000000);
    eq('상가 배당 행 수 7', d.rows.length, 7);
    eq('상가 1행 정○', d.rows[0].kind + ':' + d.rows[0].dividend, 'tenant:30000000');
    eq('상가 2행 전세권', d.rows[1].kind + ':' + d.rows[1].dividend, 'right:80000000');
    eq('상가 근저당 배당 4억 5,000만', r.rights[1].dividend, 450000000);
    eq('상가 가압류 배당 5,000만', r.rights[2].dividend, 50000000);
    eq('상가 가등기 배당 4,700만', r.rights[3].dividend, 47000000);
    eq('상가 가등기 부족 7,300만', r.rights[3].shortfall, 73000000);
    eq('상가 가처분 배당 0', r.rights[4].dividend, 0);
    eq('상가 배당 합계 6억 5,700만', d.paidTotal, 657000000);
    eq('상가 잔여 0', d.remainder, 0);
    eq('상가 부족 합계 2억 2,300만', d.shortfallTotal, 223000000);
    eq('상가 취득세 3,036만', t.taxTotal, 30360000);
    eq('상가 대출이자 2,600만', t.interest, 26000000);
    eq('상가 실매입원가', t.totalCost, 743360000);
    eq('상가 실투자금', t.equity, 243360000);
    eq('상가 마진', t.margin, 176640000);
    near('상가 ROI', t.roi, 176640000 / 243360000, 1e-9);
    ok('상가 진단 대항력 완제', hasKey(j, 'opposition-0') && hasKey(j, 'opposition-0').level === 'warn');
    ok('상가 진단 소멸 임차인', !!hasKey(j, 'sold-1'));
    ok('상가 진단 비과세 아님', !!hasKey(j, 'tax') && hasKey(j, 'tax').level === 'ok');
  })();

  /* ══ 7. 프리셋 4 — 소액임차인 ══ */
  (function () {
    var c = calc('small-tenant'), r = c.res, t = c.t, d = c.d, a = c.a, j = c.j;
    eq('소액 판정 안전', j.level, 'ok');
    ok('소액 제목 안전마진', j.title.indexOf('안전마진 50,995,000원') >= 0, j.title);
    eq('소액 말소기준일', r.basis.date, '2023-09-01');
    var choi = r.tenants[0];
    eq('소액 최○ 대항력 없음', choi.hasOpposition, false);
    eq('소액 최○ 대항력 취득일', choi.opposeDate, '2024-02-02');
    eq('소액 최○ 우선변제권', choi.hasPriority, true);
    eq('소액 최○ 소액임차인', choi.isSmall, true);
    eq('소액 최○ 최우선변제 5,500만', choi.smallAmount, 55000000);
    eq('소액 최○ 배당 8,000만', choi.dividend, 80000000);
    eq('소액 최○ 인수 0', choi.assumed, 0);
    eq('소액 배당 4행', d.rows.length, 4);
    eq('소액 1행 최우선 5,500만', d.rows[0].kind + ':' + d.rows[0].dividend, 'small:55000000');
    eq('소액 2행 근저당 1억 6,000만', d.rows[1].kind + ':' + d.rows[1].dividend, 'right:160000000');
    eq('소액 3행 최○ 2,500만', d.rows[2].kind + ':' + d.rows[2].dividend, 'tenant:25000000');
    eq('소액 4행 구청 1,350만', d.rows[3].kind + ':' + d.rows[3].dividend, 'right:13500000');
    eq('소액 구청 부족 150만', r.rights[1].shortfall, 1500000);
    eq('소액 배당 합계 2억 5,350만', d.paidTotal, 253500000);
    eq('소액 잔여 0', d.remainder, 0);
    eq('소액 부족 합계 150만', d.shortfallTotal, 1500000);
    eq('소액 취득세 280.5만', t.taxTotal, 2805000);
    eq('소액 대출이자 720만', t.interest, 7200000);
    eq('소액 실매입원가', t.totalCost, 274005000);
    eq('소액 실투자금', t.equity, 124005000);
    eq('소액 마진', t.margin, 50995000);
    near('소액 ROI', t.roi, 50995000 / 124005000, 1e-9);
    ok('소액 진단 small-0', !!hasKey(j, 'small-0'));
    ok('소액 진단 soldfull-0', !!hasKey(j, 'soldfull-0'));
    ok('소액 진단 warn 없음', j.findings.every(function (f) { return f.level === 'ok'; }));
  })();

  /* ══ 8. 프리셋 5 — 선순위 인수 ══ */
  (function () {
    var c = calc('prior-right'), r = c.res, t = c.t, d = c.d, a = c.a, j = c.j;
    eq('선순위 판정 위험', j.level, 'bad');
    ok('선순위 제목 인수부담·역마진', j.title.indexOf('인수부담 130,000,000원') === 0 && j.title.indexOf('역마진') >= 0, j.title);
    eq('선순위 말소기준일', r.basis.date, '2022-02-10');
    eq('선순위 말소기준 idx', r.basis.idx, 2);
    eq('선순위 권리 상태', r.rights.map(function (x) { return x.status; }).join(','), 'assume,assume,extinguish,extinguish');
    eq('선순위 가처분 인수 6,000만', r.rights[0].assumed, 60000000);
    eq('선순위 전세권 인수 7,000만', r.rights[1].assumed, 70000000);
    ok('선순위 가처분 안내', r.rights[0].note.indexOf('가처분') >= 0);
    ok('선순위 전세권 안내', r.rights[1].note.indexOf('배당요구') >= 0);
    eq('선순위 인수권리 합계 1억 3,000만', a.rights, 130000000);
    eq('선순위 인수 합계', a.total, 130000000);
    var choi = r.tenants[0];
    eq('선순위 최○ 소액임차인', choi.isSmall, true);
    eq('선순위 최○ 최우선변제 2,800만', choi.smallAmount, 28000000);
    eq('선순위 최○ 배당 4,000만', choi.dividend, 40000000);
    eq('선순위 최○ 인수 0', choi.assumed, 0);
    eq('선순위 배당 행 4', d.rows.length, 4);
    eq('선순위 1행 최우선 2,800만', d.rows[0].kind + ':' + d.rows[0].dividend, 'small:28000000');
    eq('선순위 2행 근저당 1억 5,000만', d.rows[1].kind + ':' + d.rows[1].dividend, 'right:150000000');
    eq('선순위 3행 최○ 1,200만', d.rows[2].kind + ':' + d.rows[2].dividend, 'tenant:12000000');
    eq('선순위 4행 압류 2,000만', d.rows[3].kind + ':' + d.rows[3].dividend, 'right:20000000');
    eq('선순위 배당 합계 2억 1,000만', d.paidTotal, 210000000);
    eq('선순위 잔여 2,350만', d.remainder, 23500000);
    eq('선순위 취득세 258.5만', t.taxTotal, 2585000);
    eq('선순위 대출이자 500만', t.interest, 5000000);
    eq('선순위 실매입원가', t.totalCost, 383585000);
    eq('선순위 실투자금', t.equity, 283585000);
    eq('선순위 마진 -6,358.5만', t.margin, -63585000);
    ok('선순위 진단 인수권리', !!hasKey(j, 'assume-right') && hasKey(j, 'assume-right').amount === 130000000);
    ok('선순위 진단 잔여', !!hasKey(j, 'surplus'));
    ok('선순위 진단 small-0', !!hasKey(j, 'small-0'));
  })();

  /* ══ 9. 엣지 케이스 ══ */
  /* 말소기준권리 없음 */
  (function () {
    var c = run({ rights: [], tenants: [] });
    eq('기준권리 없음 basis.date', c.res.basis.date, '');
    eq('기준권리 없음 판정 bad', c.j.level, 'bad');
    ok('기준권리 없음 진단', hasKey(c.j, 'basis') && hasKey(c.j, 'basis').level === 'bad');
    eq('기준권리 없음 배당 0', c.d.paidTotal, 0);
    eq('기준권리 없음 실투자금 = 낙찰가 + 취득세', c.t.equity, 400000000 + 4400000);
  })();

  /* 기준권리 없는데 권리는 있는 경우 → 모두 인수 처리 */
  (function () {
    var c = run({ rights: [{ type: 'gachibun', date: '2021-01-01', amount: 10000000 }, { type: 'transfer_gad', date: '2021-02-01', amount: 20000000 }] });
    eq('기준 없음 가처분 인수', c.res.rights[0].status, 'assume');
    eq('기준 없음 인수권리 3,000만', c.a.rights, 30000000);
    eq('기준 없음 판정 bad', c.j.level, 'bad');
    ok('기준 없음 인수 안내', c.res.rights[0].note.indexOf('말소기준권리가 없어') >= 0);
  })();

  /* 전세권 경매신청 → 기준권리 */
  (function () {
    var c = run({
      rights: [
        { type: 'jeonse', date: '2022-03-01', amount: 50000000, auctionApply: true },
        { type: 'mortgage', date: '2022-06-01', amount: 100000000 }
      ]
    });
    eq('전세권 경매신청 기준', c.res.basis.type, 'jeonse');
    eq('전세권 경매신청 기준일', c.res.basis.date, '2022-03-01');
    ok('전세권 경매신청 근거', c.res.basis.reason.indexOf('경매를 신청') >= 0, c.res.basis.reason);
    eq('전세권 경매신청 근저당 소멸', c.res.rights[1].status, 'extinguish');
  })();

  /* 전세권 배당요구 하였으나 최선순위 아님 → 기준 아님, 앞선 가처분·전세권은 인수 */
  (function () {
    var c = run({
      rights: [
        { type: 'gachibun', date: '2021-01-01', amount: 10000000 },
        { type: 'jeonse', date: '2021-06-01', amount: 50000000, demand: true },
        { type: 'mortgage', date: '2022-01-01', amount: 100000000 }
      ]
    });
    eq('전세권 비최선순위 기준 아님', c.res.basis.type, 'mortgage');
    eq('전세권 비최선순위 인수', c.res.rights[1].status, 'assume');
    eq('비최선순위 인수 합계 6,000만', c.a.rights, 60000000);
  })();

  /* 같은 날짜 처리 */
  (function () {
    var c = run({
      rights: [
        { type: 'mortgage', date: '2022-01-01', amount: 100000000, owner: 'A' },
        { type: 'mortgage', date: '2022-01-01', amount: 200000000, owner: 'B' }
      ]
    });
    eq('같은 날짜 선순위 기준', c.res.basis.idx, 0);
    eq('같은 날짜 후순위 소멸', c.res.rights[1].status, 'extinguish');
    ok('같은 날짜 배당 순서', c.d.rows[0].name.indexOf('A') >= 0 && c.d.rows[1].name.indexOf('B') >= 0, c.d.rows[0].name + '/' + c.d.rows[1].name);
  })();
  (function () {
    var c = run({
      rights: [
        { type: 'gachibun', date: '2022-01-01', amount: 10000000 },
        { type: 'mortgage', date: '2022-01-01', amount: 100000000 }
      ]
    });
    eq('같은 날짜 가처분(앞 순번)은 인수', c.res.rights[0].status, 'assume');
    eq('같은 날짜 근저당 기준', c.res.basis.type, 'mortgage');
  })();

  /* 대항력 경계 */
  (function () {
    var rights = [{ type: 'mortgage', date: '2023-01-10', amount: 100000000 }];
    var a = run({ rights: rights, tenants: [{ name: 'A', deposit: 30000000, moveIn: '2023-01-09', confirmDate: '', occupy: true, demand: false }] });
    eq('대항력 경계 같은 날 0시 인정', a.res.tenants[0].hasOpposition, true);
    var b = run({ rights: rights, tenants: [{ name: 'B', deposit: 30000000, moveIn: '2023-01-10', confirmDate: '', occupy: true, demand: false }] });
    eq('대항력 경계 하루 늦으면 불인정', b.res.tenants[0].hasOpposition, false);
    eq('대항력 경계 취득일', b.res.tenants[0].opposeDate, '2023-01-11');
  })();

  /* 점유 없음 → 대항력·우선변제·소액 모두 없음 */
  (function () {
    var c = run({
      rights: [{ type: 'mortgage', date: '2023-01-01', amount: 100000000 }],
      tenants: [{ name: 'A', deposit: 50000000, moveIn: '2022-01-01', confirmDate: '2022-01-05', occupy: false, demand: true }]
    });
    var x = c.res.tenants[0];
    eq('점유 없음 대항력 없음', x.hasOpposition, false);
    eq('점유 없음 우선변제 없음', x.hasPriority, false);
    eq('점유 없음 소액 아님', x.isSmall, false);
    eq('점유 없음 배당 0', x.dividend, 0);
    eq('점유 없음 인수 0', x.assumed, 0);
    eq('점유 없음 행 없음', c.d.rows.length, 1);
  })();

  /* 전입신고 없음 → 대항력 없음 */
  (function () {
    var c = run({
      rights: [{ type: 'mortgage', date: '2023-01-01', amount: 100000000 }],
      tenants: [{ name: 'A', deposit: 50000000, moveIn: '', confirmDate: '2022-01-05', occupy: true, demand: true }]
    });
    eq('전입일 없음 대항력 없음', c.res.tenants[0].hasOpposition, false);
    eq('전입일 없음 우선변제 없음', c.res.tenants[0].hasPriority, false);
    ok('전입일 없음 안내', hasKey(c.j, 'sold-0') && hasKey(c.j, 'sold-0').detail.indexOf('점유 또는 전입신고') >= 0);
  })();

  /* 소액임차인 경계 */
  (function () {
    var rights = [{ type: 'mortgage', date: '2023-01-01', amount: 300000000 }];
    var a = run({ property: { appraisal: 600000000 }, rights: rights, tenants: [{ name: 'A', deposit: 165000000, moveIn: '2024-01-01', confirmDate: '', occupy: true, demand: false }] });
    eq('소액 기준 상한 정확히 → 대상', a.res.tenants[0].isSmall, true);
    eq('소액 기준 상한 정확히 → 5,500만', a.res.tenants[0].smallAmount, 55000000);
    var b = run({ property: { appraisal: 600000000 }, rights: rights, tenants: [{ name: 'B', deposit: 165000001, moveIn: '2024-01-01', confirmDate: '', occupy: true, demand: false }] });
    eq('소액 기준 상한 +1원 → 제외', b.res.tenants[0].isSmall, false);
    var c = run({ property: { appraisal: 600000000, region: 'other' }, rights: rights, tenants: [{ name: 'C', deposit: 20000000, moveIn: '2024-01-01', confirmDate: '', occupy: true, demand: false }] });
    eq('보증금 < 한도 → 보증금 전액', c.res.tenants[0].smallAmount, 20000000);
    eq('그 밖 지역 한도 2,500만', c.res.tenants[0].smallFull, 20000000);
  })();

  /* 소액임차인 주택가액 1/2 한도 비율 분배 */
  (function () {
    var c = run({
      property: { appraisal: 80000000, region: 'other', bidPrice: 80000000, marketPrice: 80000000 },
      rights: [{ type: 'mortgage', date: '2023-01-01', amount: 40000000 }],
      tenants: [
        { name: 'A', deposit: 60000000, moveIn: '2024-01-01', confirmDate: '', occupy: true, demand: false },
        { name: 'B', deposit: 40000000, moveIn: '2024-01-02', confirmDate: '', occupy: true, demand: false }
      ]
    });
    eq('1/2 한도 축소 적용', c.d.smallScaled, true);
    eq('1/2 한도 4,000만', c.d.smallCap, 40000000);
    eq('비율 분배 A 2,000만', c.res.tenants[0].smallAmount, 20000000);
    eq('비율 분배 B 2,000만', c.res.tenants[1].smallAmount, 20000000);
    ok('비율 분배 안내', hasKey(c.j, 'small-0') && hasKey(c.j, 'small-0').detail.indexOf('1/2 한도로 비율 분배') >= 0);
  })();

  /* 상가는 소액임차인 미적용 */
  (function () {
    var c = run({
      property: { type: 'commercial' },
      rights: [{ type: 'mortgage', date: '2023-01-01', amount: 300000000 }],
      tenants: [{ name: 'A', deposit: 30000000, moveIn: '2024-01-01', confirmDate: '2024-01-02', occupy: true, demand: true }]
    });
    eq('상가 소액 미적용', c.res.tenants[0].isSmall, false);
    eq('상가 최우선변제 0', c.res.tenants[0].smallAmount, 0);
    ok('상가 안내 문구', c.res.basis.smallRule.indexOf('적용하지 않습니다') >= 0, c.res.basis.smallRule);
  })();

  /* 경매개시결정 후 대항요건 → 소액 제외 */
  (function () {
    var rights = [
      { type: 'auction_apply', date: '2024-03-01', amount: 0 },
      { type: 'mortgage', date: '2023-01-01', amount: 100000000 }
    ];
    var a = run({ rights: rights, tenants: [{ name: 'A', deposit: 50000000, moveIn: '2024-03-05', confirmDate: '', occupy: true, demand: false }] });
    eq('경매개시 후 전입 → 소액 제외', a.res.tenants[0].isSmall, false);
    ok('경매개시 후 전입 안내', a.res.tenants[0].smallBlock.indexOf('경매개시결정') >= 0 && !!hasKey(a.j, 'smallblock-0'));
    var b = run({ rights: rights, tenants: [{ name: 'B', deposit: 50000000, moveIn: '2024-02-25', confirmDate: '', occupy: true, demand: false }] });
    eq('경매개시 전 전입 → 소액 대상', b.res.tenants[0].isSmall, true);
    eq('경매개시 전 전입 → 서울 5,000만(보증금 전액)', b.res.tenants[0].smallAmount, 50000000);
  })();

  /* 대항력 + 확정일자 없음 + 배당요구 → 일반채권자 후순위 배당 */
  (function () {
    var c = run({
      property: { appraisal: 300000000, region: 'other', bidPrice: 200000000, marketPrice: 300000000 },
      rights: [{ type: 'mortgage', date: '2023-01-01', amount: 100000000 }],
      tenants: [{ name: 'A', deposit: 60000000, moveIn: '2022-01-01', confirmDate: '', occupy: true, demand: true }]
    });
    var x = c.res.tenants[0];
    eq('일반채권자 소액 2,500만', x.smallAmount, 25000000);
    eq('일반채권자 대항력', x.hasOpposition, true);
    eq('일반채권자 우선변제 없음', x.hasPriority, false);
    eq('일반채권자 배당 6,000만', x.dividend, 60000000);
    eq('일반채권자 인수 0', x.assumed, 0);
    eq('일반채권자 행 맨 뒤', c.d.rows[c.d.rows.length - 1].kind, 'general');
    eq('일반채권자 행 금액 3,500만', c.d.rows[c.d.rows.length - 1].dividend, 35000000);
    eq('일반채권자 잔여 4,000만', c.d.remainder, 40000000);

    var d = run({
      property: { appraisal: 300000000, region: 'other', bidPrice: 200000000, marketPrice: 300000000 },
      rights: [{ type: 'mortgage', date: '2023-01-01', amount: 100000000 }],
      tenants: [{ name: 'A', deposit: 60000000, moveIn: '2022-01-01', confirmDate: '', occupy: true, demand: false }]
    });
    eq('배당요구 없음 배당 2,500만(최우선만)', d.res.tenants[0].dividend, 25000000);
    eq('배당요구 없음 인수 3,500만', d.res.tenants[0].assumed, 35000000);
    ok('배당요구 없음 판정 bad', d.j.level === 'bad' && !!hasKey(d.j, 'assume-deposit-0'));
  })();

  /* 임차권등기 — note 처리, 합계 제외, 경고 */
  (function () {
    var c = run({
      rights: [
        { type: 'jeonse_reg', date: '2022-01-01', amount: 80000000 },
        { type: 'mortgage', date: '2022-06-01', amount: 100000000 }
      ],
      tenants: [{ name: 'A', deposit: 80000000, moveIn: '2021-12-01', confirmDate: '2021-12-05', occupy: true, demand: true }]
    });
    eq('임차권등기 note 상태', c.res.rights[0].status, 'note');
    eq('임차권등기 인수 합계 제외', c.a.rights, 0);
    ok('임차권등기 경고', hasKey(c.j, 'lease-reg') && hasKey(c.j, 'lease-reg').level === 'warn');
    eq('임차권등기 외 대항력 임차인 인정', c.res.tenants[0].hasOpposition, true);
  })();

  /* 낙찰가 0 → 최저매각가 대체 */
  (function () {
    var c = run({ property: { bidPrice: 0, minPrice: 350000000 } });
    eq('입찰가 0 → 최저매각가 대체', c.res.property.bidPrice, 350000000);
    eq('입찰가 0 대체 후 배당재원', c.d.distributable, 350000000);
  })();

  /* 입찰가 < 최저매각가 → 주의 */
  (function () {
    var c = run({ property: { bidPrice: 300000000, minPrice: 350000000, evictionCost: 1000000, repairCost: 1000000 }, rights: [{ type: 'mortgage', date: '2023-01-01', amount: 100000000 }] });
    ok('최저매각가 미만 경고', !!hasKey(c.j, 'bid-low') && hasKey(c.j, 'bid-low').level === 'warn');
    eq('최저매각가 미만 판정 warn', c.j.level, 'warn');
  })();

  /* 예상 시세 0 → ROI null, margin none warn */
  (function () {
    var c = run({ property: { marketPrice: 0 }, rights: [{ type: 'mortgage', date: '2023-01-01', amount: 100000000 }] });
    eq('시세 0 ROI null', c.t.roi, null);
    ok('시세 0 경고', !!hasKey(c.j, 'margin-none') && hasKey(c.j, 'margin-none').level === 'warn');
    eq('시세 0 판정 warn', c.j.level, 'warn');
  })();

  /* 대출 0 → 이자 0, 실투자금 = 실매입원가 */
  (function () {
    var c = run({ rights: [{ type: 'mortgage', date: '2023-01-01', amount: 100000000 }] });
    eq('대출 0 이자 0', c.t.interest, 0);
    eq('대출 0 실투자금 = 실매입원가', c.t.equity, c.t.totalCost);
  })();

  /* 대출 > 총비용 → equity 경고 */
  (function () {
    var c = run({ property: { loan: { principal: 900000000, rate: 4, months: 12 } }, rights: [{ type: 'mortgage', date: '2023-01-01', amount: 100000000 }] });
    ok('자기자본 0 이하 경고', c.t.equity <= 0 && !!hasKey(c.j, 'equity'));
    ok('자기자본 0 이하 ROI null', c.t.roi === null);
  })();

  /* 명도비·수리비 0 → 경고 */
  (function () {
    var c = run({ property: { evictionCost: 0, repairCost: 0 }, rights: [{ type: 'mortgage', date: '2023-01-01', amount: 100000000 }] });
    ok('명도·수리비 0 경고', !!hasKey(c.j, 'nocost'));
  })();

  /* 유치권 */
  (function () {
    var c = run({ property: { seizure: true, evictionCost: 1000000, repairCost: 1000000 }, rights: [{ type: 'mortgage', date: '2023-01-01', amount: 100000000 }] });
    ok('유치권 진단 bad', !!hasKey(c.j, 'lien') && hasKey(c.j, 'lien').level === 'bad');
    eq('유치권 판정 bad', c.j.level, 'bad');
  })();

  /* 안전마진율 10% 미만 → 주의 */
  (function () {
    var c = run({
      property: { appraisal: 500000000, bidPrice: 480000000, minPrice: 350000000, marketPrice: 500000000, evictionCost: 1000000, repairCost: 1000000 },
      rights: [{ type: 'mortgage', date: '2023-01-01', amount: 100000000 }]
    });
    ok('마진율 10% 미만 경고', !!hasKey(c.j, 'margin-low'));
    eq('마진율 10% 미만 판정 warn', c.j.level, 'warn');
    ok('감정가 90% 이상 입찰 경고도', !!hasKey(c.j, 'bid-high'));
  })();

  /* 당해세 배당 */
  (function () {
    var c = run({
      property: { taxDue: 30000000, bidPrice: 200000000, marketPrice: 250000000 },
      rights: [{ type: 'mortgage', date: '2023-01-01', amount: 180000000 }]
    });
    eq('당해세 행 존재', c.d.rows[0].kind, 'tax');
    eq('당해세 3,000만 배당', c.d.rows[0].dividend, 30000000);
    eq('당해세 후 근저당 배당 1억 7,000만', c.res.rights[0].dividend, 170000000);
    eq('당해세 후 잔여 0', c.d.remainder, 0);
  })();

  /* 배당 순위: 같은 날짜 근저당 vs 확정일자 임차인 → 근저당 먼저 */
  (function () {
    var c = run({
      property: { bidPrice: 300000000, marketPrice: 350000000, appraisal: 350000000 },
      rights: [{ type: 'mortgage', date: '2023-06-01', amount: 200000000 }],
      tenants: [{ name: 'A', deposit: 170000000, moveIn: '2021-01-01', confirmDate: '2023-06-01', occupy: true, demand: true }]
    });
    eq('같은 날 확정일자 임차인은 뒤 순위', c.d.rows[0].kind, 'right');
    eq('근저당 먼저 전액 배당', c.res.rights[0].dividend, 200000000);
    eq('임차인 뒤 순위 배당 1억', c.res.tenants[0].dividend, 100000000);
    eq('대항력 임차인 미배당 인수 7,000만', c.res.tenants[0].assumed, 70000000);
  })();

  /* normalize: 콤마·빈 행 처리 */
  (function () {
    var n = A.normalize({
      property: { bidPrice: '400,000,000', appraisal: '5억' },
      rights: [{ type: 'mortgage', date: '', amount: 0, owner: '' }, { type: 'x', date: '2023-01-01', amount: 100 }],
      tenants: [{ name: '', deposit: 0, moveIn: '', confirmDate: '' }]
    });
    eq('normalize 콤마', n.property.bidPrice, 400000000);
    eq('normalize 숫자 아님 0', n.property.appraisal, 0);
    eq('normalize 빈 권리 행 제외', n.rights.length, 0);
    eq('normalize 알 수 없는 유형 제외', n.rights.length, 0);
    eq('normalize 빈 임차인 행 제외', n.tenants.length, 0);
    var n2 = A.normalize({ property: {}, rights: [{ type: 'mortgage', date: '2024-02-30', amount: 100000000 }] });
    eq('normalize 잘못된 날짜는 빈 날짜로', n2.rights.length, 1);
    eq('normalize 잘못된 날짜 date 빈값', n2.rights[0].date, '');
    var c2 = A.compute({ property: { region: 'seoul' }, rights: [{ type: 'mortgage', date: '2024-02-30', amount: 100000000 }] });
    eq('잘못된 날짜 권리는 날짜 없음 상태', c2.rights[0].statusLabel, '날짜 없음');
  })();

  /* 수동 취득세 */
  (function () {
    var c = run({ property: { taxManual: 1000000 }, rights: [{ type: 'mortgage', date: '2023-01-01', amount: 100000000 }] });
    eq('수동 취득세 반영', c.res.tax.total, 1000000);
    eq('수동 취득세 autoTotal', c.res.tax.autoTotal, 4400000);
    ok('수동 취득세 진단', hasKey(c.j, 'tax') && hasKey(c.j, 'tax').text.indexOf('수동 입력') >= 0);
    eq('수동 취득세 실매입원가', c.t.totalCost, 400000000 + 1000000);
  })();

  /* 요약·체크리스트 텍스트 */
  (function () {
    var c = calc('safe-house');
    var sum = A.summaryText(c.input, c.res, c.j);
    ok('요약 머리', sum.indexOf('[경매 권리분석 요약 — AuctionRight Guard]') === 0);
    ok('요약 판정 포함', sum.indexOf('안전') >= 0 && sum.indexOf('인수금액 0원') >= 0);
    ok('요약 실투자금 포함', sum.indexOf('170,220,000원') >= 0);
    ok('요약 말소기준권리 포함', sum.indexOf('2023-05-10') >= 0);
    ok('요약 고지', sum.indexOf('참고용 시뮬레이션') >= 0 && sum.indexOf('법률·세무 자문이 아닙니다') >= 0);
    var cl = A.checklist(c.res);
    ok('체크리스트 항목 10개 이상', cl.length >= 10, cl.length);
    var groups = {};
    cl.forEach(function (x) { groups[x.group] = 1; });
    eq('체크리스트 그룹 3개', Object.keys(groups).length, 3);
    var clt = A.checklistText(c.res);
    ok('체크리스트 텍스트 머리', clt.indexOf('[경매 입찰 전 체크리스트 — AuctionRight Guard]') === 0);
    ok('체크리스트 텍스트 □', clt.indexOf('□') >= 0);
    var c2 = calc('trap-tenant');
    var cl2 = A.checklist(c2.res);
    ok('함정 체크리스트 인수보증금 문구', cl2.map(function (x) { return x.text; }).join(' ').indexOf('인수보증금 190,000,000원') >= 0);
    var sum2 = A.summaryText(c2.input, c2.res, c2.j);
    ok('함정 요약 주의점', sum2.indexOf('주요 지적') >= 0 && sum2.indexOf('190,000,000원을 매수인이 인수') >= 0);
  })();

  /* 프리셋 입력은 매번 새 복사본 */
  (function () {
    var a = A.presetInput('safe-house', TODAY);
    a.property.bidPrice = 1;
    var b = A.presetInput('safe-house', TODAY);
    ok('프리셋 복사본 독립', b.property.bidPrice === 420000000);
  })();
})();
