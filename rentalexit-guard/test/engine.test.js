/* RentalExit Guard 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__regTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var M = window.REG;
  var T = window.__regTests = [];
  var TODAY = '2026-12-26';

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
  function findKey(list, key) {
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }
  function keysOf(list) { return list.map(function (x) { return x.key; }); }
  function opt(res, id) {
    for (var i = 0; i < res.options.length; i++) if (res.options[i].id === id) return res.options[i];
    return null;
  }
  function baseInput(extra) {
    var d = {
      preset: null, today: TODAY, contractName: '테스트 렌탈', product: 'water',
      termMonths: 60, usedMonths: 30, monthlyFee: 40000, regularFee: 50000,
      signupFee: 0, removeFee: 30000, unpaidFee: 0, refundAmount: 0,
      penaltyMode: 'discountReturn', penaltyRatePct: 100, fixedPenalty: 0, capPct: 10,
      quotedPenalty: 0,
      buyoutPrice: 400000, buyoutMonthly: 10000, buyoutResidual: 0,
      newMonthly: 45000, newSignupFee: 100000,
      discountAnnualPct: 0, activeOption: 'buy'
    };
    if (extra) Object.keys(extra).forEach(function (k) { d[k] = extra[k]; });
    return d;
  }
  function comp(extra) { return M.compute(baseInput(extra)); }

  /* ── 1. 유틸·상수 ── */
  eq('VERSION', M.VERSION, '1.0.0');
  eq('WARN_OVER_RATE', M.WARN_OVER_RATE, 0.10);
  eq('TOL_ABS', M.TOL_ABS, 1);
  eq('SIMILAR_RATE', M.SIMILAR_RATE, 0.05);
  eq('MAX_SLOTS', M.MAX_SLOTS, 8);
  eq('MAX_TERM_MONTHS', M.MAX_TERM_MONTHS, 120);
  eq('MAX_RATE_PCT', M.MAX_RATE_PCT, 100);
  eq('MAX_DISCOUNT_PCT', M.MAX_DISCOUNT_PCT, 50);
  eq('DEFAULT_CAP_PCT', M.DEFAULT_CAP_PCT, 10);
  eq('DEFAULT_RATE_PCT', M.DEFAULT_RATE_PCT, 100);
  eq('프리셋 3종', M.PRESETS.length, 3);
  eq('PRODUCTS 6종', M.PRODUCTS.length, 6);
  eq('PENALTY_MODES 4종', M.PENALTY_MODES.length, 4);
  eq('OPTIONS 3종', M.OPTIONS.length, 3);
  eq('productLabel water', M.productLabel('water'), '정수기');
  eq('productLabel bidet', M.productLabel('bidet'), '비데');
  eq('productLabel air', M.productLabel('air'), '공기청정기');
  eq('productLabel mattress', M.productLabel('mattress'), '매트리스');
  eq('productLabel massage', M.productLabel('massage'), '안마의자');
  eq('productLabel other', M.productLabel('other'), '기타');
  eq('productLabel unknown', M.productLabel('nope'), 'nope');
  eq('penaltyModeLabel discountReturn', M.penaltyModeLabel('discountReturn'), '할인반환금 (월 할인액 × 사용개월 × 반환율)');
  eq('penaltyModeShort discountReturn', M.penaltyModeShort('discountReturn'), '할인반환금');
  eq('penaltyModeShort remainingPct', M.penaltyModeShort('remainingPct'), '잔여 약정률');
  eq('penaltyModeShort fixed', M.penaltyModeShort('fixed'), '정액');
  eq('penaltyModeShort none', M.penaltyModeShort('none'), '면제');
  eq('penaltyModeLabel unknown', M.penaltyModeLabel('nope'), 'nope');
  eq('penaltyModeShort unknown', M.penaltyModeShort('nope'), 'nope');
  eq('optionLabel keep', M.optionLabel('keep'), '유지 (계속 렌탈)');
  eq('optionLabel buy', M.optionLabel('buy'), '해지 + 자가구매');
  eq('optionLabel renew', M.optionLabel('renew'), '해지 + 신규렌탈');
  eq('optionLabel unknown', M.optionLabel('nope'), 'nope');
  eq('OPTION_MAP buy short', M.OPTION_MAP.buy.short, '해지+자가구매');
  eq('OPTION_MAP renew short', M.OPTION_MAP.renew.short, '해지+신규렌탈');
  eq('OPTION_MAP keep short', M.OPTION_MAP.keep.short, '유지');
  eq('presetById unknown null', M.presetById('nope'), null);
  eq('presetInput unknown null', M.presetInput('nope'), null);
  eq('preset id 1', M.PRESETS[0].id, 'water-purifier-ok');
  eq('preset id 2', M.PRESETS[1].id, 'bidet-warn');
  eq('preset id 3', M.PRESETS[2].id, 'mattress-over');
  eq('preset label 1', M.PRESETS[0].label, '정수기 5년 약정 (적정)');
  eq('preset label 2', M.PRESETS[1].label, '비데 3년 약정 (주의)');
  eq('preset label 3', M.PRESETS[2].label, '매트리스 5년 약정 (과다청구 의심)');

  eq('num 문자열', M.num('1234'), 1234);
  eq('num 콤마', M.num('1,234'), 1234);
  eq('num 공백·문자', M.num(' 12a3 '), 123);
  eq('num 빈값', M.num(''), 0);
  eq('num null', M.num(null), 0);
  eq('num NaN', M.num(NaN), 0);
  eq('num Infinity', M.num(Infinity), 0);
  eq('num 소수', M.num('12.5'), 12.5);
  eq('max0 음수', M.max0(-5), 0);
  eq('max0 문자열', M.max0('7'), 7);
  eq('clamp 하한', M.clamp(-1, 0, 10), 0);
  eq('clamp 상한', M.clamp(99, 0, 10), 10);
  eq('round 반올림', M.round(2.5), 3);
  eq('round 음수 반올림', M.round(-2.5), -3);
  eq('round1', M.round1(10181.818), 10181.8);
  eq('round2', M.round2(4.625), 4.63);
  eq('fmt 천단위', M.fmt(1234567), '1,234,567');
  eq('fmt 음수', M.fmt(-320350), '-320,350');
  eq('fmtDec', M.fmtDec(14693.75, 1), '14,693.8');
  eq('fmtDec 0자리', M.fmtDec(100, 0), '100');
  eq('signed 양수', M.signed(34200), '+34,200');
  eq('signed 음수', M.signed(-320350), '-320,350');
  eq('signed 0', M.signed(0), '0');
  eq('pct', M.pct(0.3070647), '30.7%');
  eq('pct 음수', M.pct(-0.0995757), '-10.0%');
  eq('pct null', M.pct(null), '—');
  eq('pct 2자리', M.pct(0.0590858, 2), '5.91%');
  ok('todayISO 형식', /^\d{4}-\d{2}-\d{2}$/.test(M.todayISO()), M.todayISO());
  eq('csvCell 일반', M.csvCell('정수기'), '정수기');
  eq('csvCell 콤마', M.csvCell('7,100원'), '"7,100원"');
  eq('csvCell 따옴표', M.csvCell('a"b'), '"a""b"');
  eq('csvCell 줄바꿈', M.csvCell('a\nb'), '"a\nb"');
  eq('csvCell null', M.csvCell(null), '');
  eq('pvAnnuity 할인 0', M.pvAnnuity(10000, 12, 0), 120000);
  eq('pvAnnuity 기간 0', M.pvAnnuity(10000, 0, 0.004), 0);
  eq('pvAnnuity 월 0', M.pvAnnuity(0, 12, 0.004), 0);
  near('pvAnnuity 6% 30개월', M.pvAnnuity(40000, 30, Math.pow(1.06, 1 / 12) - 1), 40000 * (1 - Math.pow(1.06, -30 / 12)) / (Math.pow(1.06, 1 / 12) - 1), 1e-6);
  ok('pvAnnuity 할인 < 단순합', M.pvAnnuity(40000, 30, Math.pow(1.06, 1 / 12) - 1) < 1200000);

  /* ── 2. 프리셋 1 — 정수기 (적정) ── */
  var p1 = M.compute(M.presetInput('water-purifier-ok'));
  eq('P1 판정 라벨', p1.verdict.label, '적정');
  eq('P1 판정 레벨', p1.verdict.level, 'ok');
  eq('P1 제목', p1.verdict.title, '해지+자가구매 유리 · 117,600원 절감 (9.8%)');
  eq('P1 부제', p1.verdict.sub, '유지 1,197,000원 vs 해지+자가구매 1,079,400원 · 청구 위약금 239,400원 (기준값) · 잔여 30개월');
  eq('P1 사유 칩 4개', p1.verdict.reasons.length, 4);
  ok('P1 사유 전부 ok', p1.verdict.reasons.every(function (r) { return r.level === 'ok'; }));
  eq('P1 사유1', p1.verdict.reasons[0].text, '청구 위약금 미입력 — 계약서 산식 기준 239,400원으로 계산');
  eq('P1 사유2', p1.verdict.reasons[1].text, '위약금 상한 적용 — 기준 300,000원 → 상한 239,400원');
  eq('P1 사유3', p1.verdict.reasons[2].text, '해지+자가구매 1,079,400원 — 유지 1,197,000원 대비 117,600원 (9.8%) 절감');
  eq('P1 사유4', p1.verdict.reasons[3].text, '잔여 30개월 ≥ 손익분기 26개월 — 해지 유리');
  eq('P1 잔여 개월', p1.metrics.remainingMonths, 30);
  eq('P1 총 약정금액', p1.metrics.totalContract, 2394000);
  eq('P1 남은 약정액', p1.metrics.remainContract, 1197000);
  eq('P1 누적 납부액', p1.metrics.paidToDate, 1197000);
  eq('P1 월 할인액', p1.metrics.discountMonthly, 10000);
  eq('P1 상한', p1.metrics.capAmount, 239400);
  eq('P1 기준 위약금 산식값', p1.metrics.penaltyRaw, 300000);
  eq('P1 기준 위약금', p1.metrics.penalty, 239400);
  eq('P1 상한 적용 플래그', p1.metrics.penaltyCapped, true);
  eq('P1 청구 미입력 플래그', p1.flags.quoteEntered, false);
  eq('P1 청구 위약금', p1.metrics.quotedPenalty, 239400);
  eq('P1 차액', p1.metrics.excess, 0);
  eq('P1 해지 총비용', p1.metrics.exitCost, 269400);
  eq('P1 유지 비용', p1.metrics.keepCost, 1197000);
  eq('P1 자가구매 비용', p1.metrics.buyCost, 1079400);
  eq('P1 신규렌탈 비용', p1.metrics.renewCost, 1629400);
  eq('P1 절감액', p1.metrics.savings, 117600);
  near('P1 절감률', p1.metrics.savingsRate, 0.0982456, 1e-5);
  eq('P1 손익분기 위약금(자가구매)', p1.metrics.bePenaltyBuy, 357000);
  eq('P1 손익분기 위약금(신규렌탈)', p1.metrics.bePenaltyRenew, -193000);
  eq('P1 손익분기 위약금', p1.metrics.bePenalty, 357000);
  eq('P1 손익분기 잔여(자가구매)', p1.metrics.beRemainBuy, 26);
  eq('P1 손익분기 잔여(신규렌탈)', p1.metrics.beRemainRenew, null);
  eq('P1 손익분기 잔여', p1.metrics.beRemainMonths, 26);
  eq('P1 최저 옵션', p1.metrics.bestOption, 'buy');
  eq('P1 최저 비용', p1.metrics.bestCost, 1079400);
  eq('P1 활성 옵션', p1.metrics.activeOption, 'buy');
  eq('P1 활성 총비용', p1.metrics.activeTotalCost, 1079400);
  eq('P1 활성 유지대비', p1.metrics.activeDiffVsKeep, -117600);
  eq('P1 위약금 부담률(총)', Math.round(p1.metrics.penaltyBurdenTotal * 1000) / 1000, 0.1);
  eq('P1 위약금 부담률(남은)', Math.round(p1.metrics.penaltyBurdenRemain * 1000) / 1000, 0.2);
  eq('P1 옵션 keep 비용', opt(p1, 'keep').totalCost, 1197000);
  eq('P1 옵션 keep 차액', opt(p1, 'keep').diffVsKeep, 0);
  eq('P1 옵션 buy 최저', opt(p1, 'buy').isBest, true);
  eq('P1 옵션 buy 순위', opt(p1, 'buy').rank, 1);
  eq('P1 옵션 keep 순위', opt(p1, 'keep').rank, 2);
  eq('P1 옵션 renew 순위', opt(p1, 'renew').rank, 3);
  eq('P1 옵션 buy 월환산', opt(p1, 'buy').monthlyEquivalent, 1079400 / 30);
  eq('P1 옵션 buy 손익분기 위약금', opt(p1, 'buy').bePenalty, 357000);
  eq('P1 옵션 keep 손익분기 null', opt(p1, 'keep').bePenalty, null);
  eq('P1 옵션 buy 조각 4개', opt(p1, 'buy').segments.length, 4);
  eq('P1 옵션 buy 조각 합 = 총비용', Math.round(opt(p1, 'buy').segments.reduce(function (s, x) { return s + x.val; }, 0)), 1079400);
  eq('P1 옵션 buy 조각1 키', opt(p1, 'buy').segments[0].key, 'penalty');
  eq('P1 옵션 buy 조각1 금액', opt(p1, 'buy').segments[0].val, 239400);
  eq('P1 옵션 buy 조각2 금액', opt(p1, 'buy').segments[1].val, 30000);
  eq('P1 옵션 buy 조각3 금액', opt(p1, 'buy').segments[2].val, 450000);
  eq('P1 옵션 buy 조각4 금액', opt(p1, 'buy').segments[3].val, 360000);
  eq('P1 옵션 renew 조각 4개', opt(p1, 'renew').segments.length, 4);
  eq('P1 옵션 keep 조각 1개', opt(p1, 'keep').segments.length, 1);
  eq('P1 옵션 keep 조각 합', opt(p1, 'keep').segments[0].val, 1197000);
  eq('P1 진단에 기준 위약금 문구', !!findText(p1.findings, '회사 고지 위약금이 비어 있어'), true);
  eq('P1 진단에 상한 문구', !!findText(p1.findings, '상한 239,400원에서 잘렸습니다'), true);
  eq('P1 진단에 할인반환금 산식', !!findText(p1.findings, '월 할인액 10,000원 × 사용 30개월 × 반환율 100% = 300,000원'), true);
  eq('P1 진단에 절감 문구', !!findText(p1.findings, '최저 비용은 해지+자가구매 1,079,400원'), true);
  eq('P1 진단에 손익분기 잔여', !!findText(p1.findings, '손익분기 잔여 개월 26개월'), true);
  eq('P1 진단에 손익분기 위약금', !!findText(p1.findings, '손익분기 위약금(자가구매) 357,000원'), true);
  eq('P1 진단에 신규렌탈 손익분기', !!findText(p1.findings, '손익분기 위약금(신규렌탈) -193,000원'), true);
  eq('P1 경고 없음', p1.warnings.length, 0);

  /* ── 3. 프리셋 2 — 비데 (주의) ── */
  var p2 = M.compute(M.presetInput('bidet-warn'));
  eq('P2 판정 라벨', p2.verdict.label, '주의');
  eq('P2 판정 레벨', p2.verdict.level, 'warn');
  eq('P2 제목', p2.verdict.title, '청구 위약금 84,800원 · 기준보다 +4,800원 (+6.0%) 높음');
  eq('P2 부제', p2.verdict.sub, '계약서 산식 기준 위약금 80,000원 (할인반환금) — 내역을 확인하세요 · 최저 비용 해지+자가구매 494,800원');
  eq('P2 사유 칩 3개', p2.verdict.reasons.length, 3);
  eq('P2 사유1 레벨', p2.verdict.reasons[0].level, 'warn');
  eq('P2 사유1', p2.verdict.reasons[0].text, '청구 위약금 84,800원 — 기준보다 +4,800원 (+6.0%) 높음');
  eq('P2 사유2', p2.verdict.reasons[1].text, '해지+자가구매 494,800원 — 유지 598,000원 대비 103,200원 (17.3%) 절감');
  eq('P2 사유3', p2.verdict.reasons[2].text, '잔여 20개월 ≥ 손익분기 17개월 — 해지 유리');
  eq('P2 기준 위약금', p2.metrics.penalty, 80000);
  eq('P2 상한', p2.metrics.capAmount, 107640);
  eq('P2 상한 미적용', p2.metrics.penaltyCapped, false);
  eq('P2 청구 위약금', p2.metrics.quotedPenalty, 84800);
  eq('P2 차액', p2.metrics.excess, 4800);
  near('P2 초과율', p2.metrics.excessRate, 0.06, 1e-9);
  eq('P2 초과 플래그', p2.flags.overWarn, true);
  eq('P2 과다 플래그', p2.flags.overBad, false);
  eq('P2 해지 총비용', p2.metrics.exitCost, 114800);
  eq('P2 유지 비용', p2.metrics.keepCost, 598000);
  eq('P2 자가구매 비용', p2.metrics.buyCost, 494800);
  eq('P2 신규렌탈 비용', p2.metrics.renewCost, 834800);
  eq('P2 절감액', p2.metrics.savings, 103200);
  near('P2 절감률', p2.metrics.savingsRate, 0.172575, 1e-5);
  eq('P2 손익분기 위약금(자가구매)', p2.metrics.bePenaltyBuy, 188000);
  eq('P2 손익분기 잔여', p2.metrics.beRemainBuy, 17);
  eq('P2 진단에 상한 초과 없음', findText(p2.findings, '초과했습니다'), null);
  eq('P2 진단에 기준보다 높음', !!findText(p2.findings, '청구 위약금 84,800원이 기준 80,000원보다 4,800원 (6.0%) 높습니다'), true);

  /* ── 4. 프리셋 3 — 매트리스 (과다청구 의심) ── */
  var p3 = M.compute(M.presetInput('mattress-over'));
  eq('P3 판정 라벨', p3.verdict.label, '과다청구 의심');
  eq('P3 판정 레벨', p3.verdict.level, 'bad');
  eq('P3 제목', p3.verdict.title, '청구 위약금 250,000원 · 기준 대비 +180,000원 (+257.1%)');
  eq('P3 부제', p3.verdict.sub, '계약서 산식 기준 위약금 70,000원 (할인반환금) — 청구 내역을 다시 확인하세요 · 최저 비용 해지+자가구매 1,290,000원');
  eq('P3 사유 칩 3개', p3.verdict.reasons.length, 3);
  eq('P3 사유1 레벨', p3.verdict.reasons[0].level, 'bad');
  eq('P3 사유1', p3.verdict.reasons[0].text, '청구 위약금 250,000원 — 기준 70,000원보다 +180,000원 (+257.1%) 높음');
  eq('P3 사유2', p3.verdict.reasons[1].text, '해지+자가구매 1,290,000원 — 유지 3,127,000원 대비 1,837,000원 (58.7%) 절감');
  eq('P3 기준 위약금', p3.metrics.penalty, 70000);
  eq('P3 상한', p3.metrics.capAmount, 354000);
  eq('P3 상한 미적용', p3.metrics.penaltyCapped, false);
  eq('P3 청구 위약금', p3.metrics.quotedPenalty, 250000);
  eq('P3 차액', p3.metrics.excess, 180000);
  near('P3 초과율', p3.metrics.excessRate, 180000 / 70000, 1e-9);
  eq('P3 해지 총비용', p3.metrics.exitCost, 300000);
  eq('P3 유지 비용', p3.metrics.keepCost, 3127000);
  eq('P3 자가구매 비용', p3.metrics.buyCost, 1290000);
  eq('P3 신규렌탈 비용', p3.metrics.renewCost, 3736000);
  eq('P3 절감액', p3.metrics.savings, 1837000);
  eq('P3 손익분기 위약금(자가구매)', p3.metrics.bePenaltyBuy, 2087000);
  eq('P3 손익분기 잔여', p3.metrics.beRemainBuy, 22);
  eq('P3 옵션 buy 조각 3개(월 유지비 0)', opt(p3, 'buy').segments.length, 3);
  eq('P3 진단에 과다 문구', !!findText(p3.findings, '청구 위약금 250,000원이 계약서 산식 기준 70,000원보다 180,000원 (257.1%) 높습니다'), true);
  eq('P3 진단에 부담률', !!findText(p3.findings, '총 약정금액 3,540,000원의 7.1%'), true);

  /* ── 5. normalize ── */
  var n0 = M.normalize({});
  eq('normalize 기본 term', n0.termMonths, 0);
  eq('normalize 기본 used', n0.usedMonths, 0);
  eq('normalize 기본 product', n0.product, 'water');
  eq('normalize 기본 penaltyMode', n0.penaltyMode, 'discountReturn');
  eq('normalize 기본 penaltyRatePct', n0.penaltyRatePct, 100);
  eq('normalize 기본 capPct', n0.capPct, 10);
  eq('normalize 기본 discountAnnualPct', n0.discountAnnualPct, 0);
  eq('normalize 기본 activeOption', n0.activeOption, 'keep');
  eq('normalize 기본 contractName', n0.contractName, '');
  eq('normalize 기본 monthlyFee', n0.monthlyFee, 0);
  eq('normalize 기본 quotedPenalty', n0.quotedPenalty, 0);
  var n1 = M.normalize({ termMonths: 36.6, usedMonths: 12.4 });
  eq('normalize term 반올림', n1.termMonths, 37);
  eq('normalize used 반올림', n1.usedMonths, 12);
  var n2 = M.normalize({ termMonths: 36, usedMonths: 50 });
  eq('normalize used > term 보정', n2.usedMonths, 36);
  var n3 = M.normalize({ termMonths: 999 });
  eq('normalize term 상한 보정', n3.termMonths, 120);
  var n4 = M.normalize({ termMonths: -5, usedMonths: -3 });
  eq('normalize term 음수', n4.termMonths, 0);
  eq('normalize used 음수', n4.usedMonths, 0);
  eq('normalize rate 150 보정', M.normalize({ penaltyRatePct: 150 }).penaltyRatePct, 100);
  eq('normalize rate 음수 보정', M.normalize({ penaltyRatePct: -4 }).penaltyRatePct, 0);
  eq('normalize rate 빈값 기본', M.normalize({ penaltyRatePct: '' }).penaltyRatePct, 100);
  eq('normalize cap 150 보정', M.normalize({ capPct: 150 }).capPct, 100);
  eq('normalize cap 빈값 기본', M.normalize({ capPct: '' }).capPct, 10);
  eq('normalize cap 0 유지', M.normalize({ capPct: 0 }).capPct, 0);
  eq('normalize 연 할인율 상한', M.normalize({ discountAnnualPct: 99 }).discountAnnualPct, 50);
  eq('normalize 연 할인율 음수', M.normalize({ discountAnnualPct: -1 }).discountAnnualPct, 0);
  eq('normalize 잘못된 penaltyMode', M.normalize({ penaltyMode: 'zzz' }).penaltyMode, 'discountReturn');
  eq('normalize 잘못된 activeOption', M.normalize({ activeOption: 'zzz' }).activeOption, 'keep');
  eq('normalize 잘못된 product', M.normalize({ product: 'zzz' }).product, 'water');
  eq('normalize contractName trim', M.normalize({ contractName: '  정수기  ' }).contractName, '정수기');
  eq('normalize 음수 금액', M.normalize({ monthlyFee: -100, removeFee: -5 }).monthlyFee, 0);
  eq('normalize removeFee 음수', M.normalize({ removeFee: -5 }).removeFee, 0);
  eq('normalize today 유지', M.normalize({ today: TODAY }).today, TODAY);
  var nin = M.normalize(M.presetInput('water-purifier-ok'));
  eq('presetInput normalized', nin.termMonths, 60);
  eq('presetInput preset id', nin.preset, 'water-purifier-ok');

  /* ── 6. 입력 보정 경고 ── */
  var w1 = comp({ termMonths: -1 }).warnings;
  ok('경고 term-negative', !!w1.filter(function (w) { return w.key === 'term-negative'; }).length);
  ok('경고 term-clamp', !!comp({ termMonths: 500 }).warnings.filter(function (w) { return w.key === 'term-clamp'; }).length);
  ok('경고 used-negative', !!comp({ usedMonths: -2 }).warnings.filter(function (w) { return w.key === 'used-negative'; }).length);
  ok('경고 used-clamp', !!comp({ usedMonths: 99 }).warnings.filter(function (w) { return w.key === 'used-clamp'; }).length);
  ok('경고 monthly-negative', !!comp({ monthlyFee: -10 }).warnings.filter(function (w) { return w.key === 'monthly-negative'; }).length);
  ok('경고 regular-negative', !!comp({ regularFee: -10 }).warnings.filter(function (w) { return w.key === 'regular-negative'; }).length);
  ok('경고 signup-negative', !!comp({ signupFee: -10 }).warnings.filter(function (w) { return w.key === 'signup-negative'; }).length);
  ok('경고 remove-negative', !!comp({ removeFee: -10 }).warnings.filter(function (w) { return w.key === 'remove-negative'; }).length);
  ok('경고 unpaid-negative', !!comp({ unpaidFee: -10 }).warnings.filter(function (w) { return w.key === 'unpaid-negative'; }).length);
  ok('경고 refund-negative', !!comp({ refundAmount: -10 }).warnings.filter(function (w) { return w.key === 'refund-negative'; }).length);
  ok('경고 rate-under', !!comp({ penaltyRatePct: -1 }).warnings.filter(function (w) { return w.key === 'rate-under'; }).length);
  ok('경고 rate-clamp', !!comp({ penaltyRatePct: 101 }).warnings.filter(function (w) { return w.key === 'rate-clamp'; }).length);
  ok('경고 fixed-negative', !!comp({ fixedPenalty: -1 }).warnings.filter(function (w) { return w.key === 'fixed-negative'; }).length);
  ok('경고 cap-under', !!comp({ capPct: -1 }).warnings.filter(function (w) { return w.key === 'cap-under'; }).length);
  ok('경고 cap-clamp', !!comp({ capPct: 101 }).warnings.filter(function (w) { return w.key === 'cap-clamp'; }).length);
  ok('경고 quoted-negative', !!comp({ quotedPenalty: -1 }).warnings.filter(function (w) { return w.key === 'quoted-negative'; }).length);
  ok('경고 buyout-negative', !!comp({ buyoutPrice: -1 }).warnings.filter(function (w) { return w.key === 'buyout-negative'; }).length);
  ok('경고 upkeep-negative', !!comp({ buyoutMonthly: -1 }).warnings.filter(function (w) { return w.key === 'upkeep-negative'; }).length);
  ok('경고 residual-negative', !!comp({ buyoutResidual: -1 }).warnings.filter(function (w) { return w.key === 'residual-negative'; }).length);
  ok('경고 newmonthly-negative', !!comp({ newMonthly: -1 }).warnings.filter(function (w) { return w.key === 'newmonthly-negative'; }).length);
  ok('경고 newsignup-negative', !!comp({ newSignupFee: -1 }).warnings.filter(function (w) { return w.key === 'newsignup-negative'; }).length);
  ok('경고 disc-under', !!comp({ discountAnnualPct: -1 }).warnings.filter(function (w) { return w.key === 'disc-under'; }).length);
  ok('경고 disc-clamp', !!comp({ discountAnnualPct: 51 }).warnings.filter(function (w) { return w.key === 'disc-clamp'; }).length);
  eq('정상 입력 경고 0', comp({}).warnings.length, 0);
  eq('경고 text used-clamp', comp({ usedMonths: 99 }).warnings.filter(function (w) { return w.key === 'used-clamp'; })[0].text, '사용 기간이 약정 기간을 넘어 약정 기간 60개월로 보정했습니다');
  eq('경고가 진단 첫 줄', comp({ removeFee: -1 }).findings[0].detail, '입력값 보정');

  /* ── 7. 기준 위약금 산정 방식 ── */
  var r1 = comp({}); /* discountReturn */
  eq('할인반환금 산식', r1.metrics.penaltyRaw, 300000);
  var r2 = comp({ penaltyMode: 'remainingPct', penaltyRatePct: 20 });
  eq('잔여 약정률 산식 (1,200,000 × 20%)', r2.metrics.penaltyRaw, 240000);
  eq('잔여 약정률 상한 이내', r2.metrics.penalty, 240000);
  eq('잔여 약정률 상한 미적용', r2.metrics.penaltyCapped, false);
  var r2b = comp({ penaltyMode: 'remainingPct', penaltyRatePct: 50 });
  eq('잔여 약정률 산식 600,000', r2b.metrics.penaltyRaw, 600000);
  eq('잔여 약정률 상한 240,000', r2b.metrics.penalty, 240000);
  eq('잔여 약정률 상한 적용', r2b.metrics.penaltyCapped, true);
  var r3 = comp({ penaltyMode: 'fixed', fixedPenalty: 150000 });
  eq('정액 위약금', r3.metrics.penaltyRaw, 150000);
  eq('정액 위약금 상한 이내', r3.metrics.penalty, 150000);
  eq('정액 위약금 상한 초과 산식', comp({ penaltyMode: 'fixed', fixedPenalty: 400000 }).metrics.penalty, 240000);
  var r4 = comp({ penaltyMode: 'none' });
  eq('면제 위약금 0', r4.metrics.penalty, 0);
  eq('면제 해지 총비용 = 철거비', r4.metrics.exitCost, 30000);
  eq('면제 진단 문구', !!findText(r4.findings, '위약금 없음(면제)으로 설정'), true);
  eq('정액 진단 문구', !!findText(r3.findings, '계약서 정액 위약금 150,000원'), true);
  eq('잔여 약정률 진단 문구', !!findText(r2.findings, '남은 약정액 1,200,000원 × 위약금률 20% = 240,000원'), true);
  eq('할인반환금 반환율 50%', comp({ penaltyRatePct: 50 }).metrics.penaltyRaw, 150000);
  eq('할인반환금 반환율 30%', comp({ penaltyRatePct: 30 }).metrics.penaltyRaw, 90000);
  var nodisc = comp({ regularFee: 40000 });
  eq('정상가 = 약정가 → 할인반환금 0', nodisc.metrics.penaltyRaw, 0);
  eq('정상가 = 약정가 경고', nodisc.flags.hasDiscount, false);
  eq('정상가 = 약정가 사유 칩', !!findKey(nodisc.verdict.reasons, 'no-discount'), true);
  eq('정상가 = 약정가 진단', !!findText(nodisc.findings, '정상가가 월 렌탈료와 같아 월 할인액이 0원입니다'), true);
  var nodisc2 = comp({ regularFee: 0 });
  eq('정상가 0 → 할인 0', nodisc2.metrics.discountMonthly, 0);
  eq('정상가 < 약정가 → 할인 0', comp({ regularFee: 30000 }).metrics.discountMonthly, 0);

  /* ── 8. 상한(cap) ── */
  var c0 = comp({ capPct: 0 });
  eq('상한 0% → 상한 없음 penalty', c0.metrics.penalty, 300000);
  eq('상한 0% → capped false', c0.metrics.penaltyCapped, false);
  eq('상한 0% hasCap false', c0.metrics.hasCap, false);
  eq('상한 0% capAmount 0', c0.metrics.capAmount, 0);
  eq('상한 0% 진단 상한 없음', !!findText(c0.findings, '상한 없음'), true);
  var c100 = comp({ capPct: 100 });
  eq('상한 100% → 상한 = 총 약정금액', c100.metrics.capAmount, 2400000);
  eq('상한 100% → penalty = 산식값', c100.metrics.penalty, 300000);
  eq('상한 5% → 120,000', comp({ capPct: 5 }).metrics.penalty, 120000);
  eq('상한 5% → capped', comp({ capPct: 5 }).metrics.penaltyCapped, true);
  eq('상한 20% → 480,000 (산식 이하)', comp({ capPct: 20 }).metrics.penalty, 300000);
  eq('상한 20% → capped false', comp({ capPct: 20 }).metrics.penaltyCapped, false);
  eq('상한 12.5% → 300,000', comp({ capPct: 12.5 }).metrics.penalty, 300000);
  eq('상한 12.4% → 잘림', comp({ capPct: 12.4 }).metrics.penalty < 300000, true);

  /* ── 9. 청구 위약금 대조 (경계값) ── */
  var q0 = comp({ quotedPenalty: 100000, penaltyMode: 'fixed', fixedPenalty: 100000, capPct: 0 });
  eq('청구 = 기준 → 일치', q0.metrics.excess, 0);
  eq('청구 = 기준 → overWarn false', q0.flags.overWarn, false);
  eq('청구 = 기준 → overBad false', q0.flags.overBad, false);
  eq('청구 = 기준 → 사유 quote-match', !!findKey(q0.verdict.reasons, 'quote-match'), true);
  eq('청구 = 기준 → 제목 적정', q0.verdict.label, '적정');
  var q1 = comp({ quotedPenalty: 100001, penaltyMode: 'fixed', fixedPenalty: 100000, capPct: 0 });
  eq('청구 = 기준 +1원 → 허용', q1.flags.over, false);
  eq('청구 = 기준 +1원 → 주의 아님', q1.flags.overWarn, false);
  var q2 = comp({ quotedPenalty: 100010, penaltyMode: 'fixed', fixedPenalty: 100000, capPct: 0 });
  eq('청구 = 기준 +10원 → 주의', q2.flags.overWarn, true);
  eq('청구 = 기준 +10원 → 레벨 warn', q2.verdict.level, 'warn');
  eq('청구 = 기준 +10원 → 라벨 주의', q2.verdict.label, '주의');
  eq('청구 = 기준 +10원 → 사유 키', q2.verdict.reasons[0].key, 'overcharge-warn');
  var q3 = comp({ quotedPenalty: 110000, penaltyMode: 'fixed', fixedPenalty: 100000, capPct: 0 });
  eq('청구 = 기준 × 110% → 주의(과다 아님)', q3.flags.overBad, false);
  eq('청구 = 기준 × 110% → overWarn', q3.flags.overWarn, true);
  var q4 = comp({ quotedPenalty: 110002, penaltyMode: 'fixed', fixedPenalty: 100000, capPct: 0 });
  eq('청구 = 기준 × 110% + 2원 → 과다', q4.flags.overBad, true);
  eq('청구 = 기준 × 110% + 2원 → 레벨 bad', q4.verdict.level, 'bad');
  eq('청구 = 기준 × 110% + 2원 → 라벨', q4.verdict.label, '과다청구 의심');
  eq('청구 = 기준 × 110% + 2원 → 사유 키', q4.verdict.reasons[0].key, 'overcharge');
  var q4b = comp({ quotedPenalty: 110001, penaltyMode: 'fixed', fixedPenalty: 100000, capPct: 0 });
  eq('청구 = 기준 × 110% + 1원 → 허용(주의)', q4b.flags.overBad, false);
  eq('청구 = 기준 × 110% + 1원 → overWarn', q4b.flags.overWarn, true);
  var q5 = comp({ penaltyMode: 'fixed', fixedPenalty: 0, capPct: 0, quotedPenalty: 2 });
  eq('기준 0원 + 청구 2원 → 과다', q5.flags.overBad, true);
  var q5b = comp({ penaltyMode: 'fixed', fixedPenalty: 0, capPct: 0, quotedPenalty: 1 });
  eq('기준 0원 + 청구 1원 → 허용', q5b.flags.overBad, false);
  var q6 = comp({ quotedPenalty: 101000 }); /* 기준 240,000(상한) → 청구가 더 작음 */
  eq('청구 < 기준 → over 없음', q6.flags.over, false);
  eq('청구 < 기준 → excess 음수', q6.metrics.excess, -139000);
  eq('청구 < 기준 → verdict 적정', q6.verdict.label, '적정');
  /* 상한 초과 */
  var q7 = comp({ quotedPenalty: 240002 }); /* 기준 위약금 240,000 (상한) */
  eq('청구 > 상한 → 과다', q7.flags.overCap, true);
  eq('청구 > 상한 → 과다 플래그', q7.flags.overBad, true);
  eq('청구 > 상한 → 사유 cap-exceed', !!findKey(q7.verdict.reasons, 'cap-exceed'), true);
  eq('청구 > 상한 → 진단 문구', !!findText(q7.findings, '위약금 상한(총 약정금액의 10% = 240,000원)을 2원 초과했습니다'), true);
  var q8 = comp({ quotedPenalty: 240001, penaltyMode: 'fixed', fixedPenalty: 100000, capPct: 0 });
  eq('상한 없음 + 청구 240,001 → overCap false', q8.flags.overCap, false);
  eq('상한 없음 + 청구 240,001 → 과다(110% 초과)', q8.flags.overBad, true);
  /* 남은 약정액 초과 */
  var q9 = comp({ penaltyMode: 'fixed', fixedPenalty: 100000, capPct: 0, quotedPenalty: 1200002 });
  eq('청구 > 남은 약정액 → 과다', q9.flags.overRemain, true);
  eq('청구 > 남은 약정액 → 사유', !!findKey(q9.verdict.reasons, 'remain-exceed'), true);
  eq('청구 > 남은 약정액 → 진단', !!findText(q9.findings, '남은 약정액 1,200,000원보다 큽니다'), true);
  eq('청구 = 남은 약정액 + 1원 → 초과 아님', comp({ penaltyMode: 'fixed', fixedPenalty: 100000, capPct: 0, quotedPenalty: 1200001 }).flags.overRemain, false);
  eq('청구 = 남은 약정액 → 초과 아님', comp({ penaltyMode: 'fixed', fixedPenalty: 100000, capPct: 0, quotedPenalty: 1200000 }).flags.overRemain, false);

  /* ── 10. 해지 총비용·환급·미납 ── */
  eq('해지 총비용 기본', comp({}).metrics.exitCost, 270000);
  eq('미납 포함', comp({ unpaidFee: 40000 }).metrics.exitCost, 310000);
  eq('환급 차감', comp({ refundAmount: 50000 }).metrics.exitCost, 220000);
  eq('철거비 0', comp({ removeFee: 0 }).metrics.exitCost, 240000);
  eq('환급 > 비용 → 음수', comp({ refundAmount: 500000 }).metrics.exitCost, -230000);
  var rf = comp({ refundAmount: 50000 });
  eq('환급 후 자가구매 총비용', rf.metrics.buyCost, 920000);
  eq('환급 후 조각 합 = 총비용', Math.round(opt(rf, 'buy').segments.reduce(function (s, x) { return s + x.val; }, 0)), 920000);
  eq('환급은 위약금 조각에서 먼저 차감', opt(rf, 'buy').segments[0].val, 190000);
  var rf2 = comp({ refundAmount: 260000 });
  eq('환급이 위약금 초과 → 위약금 조각 제외', opt(rf2, 'buy').segments[0].key, 'remove');
  eq('환급이 위약금 초과 → 철거 조각 차감', opt(rf2, 'buy').segments[0].val, 10000);
  eq('미납 진단 제외 문구', !!findText(comp({}).findings, '해지 총비용 270,000원 = 위약금 240,000 + 철거·수거 30,000 + 미납 0'), true);
  eq('환급 진단 문구', !!findText(rf.findings, '− 환급 50,000'), true);

  /* ── 11. NPV 할인율·잔존가치 ── */
  var nd = comp({ discountAnnualPct: 6 });
  ok('연 6% → 월 할인율 > 0', nd.metrics.monthlyDiscountRate > 0 && nd.metrics.monthlyDiscountRate < 0.006);
  near('연 6% 월 할인율', nd.metrics.monthlyDiscountRate, Math.pow(1.06, 1 / 12) - 1, 1e-12);
  near('연 6% 유지 비용 = 연금현가', nd.metrics.keepCost, M.pvAnnuity(40000, 30, Math.pow(1.06, 1 / 12) - 1), 1e-6);
  ok('연 6% 유지 비용 < 1,200,000', nd.metrics.keepCost < 1200000);
  near('연 6% 자가구매 비용', nd.metrics.buyCost, 270000 + 400000 + M.pvAnnuity(10000, 30, Math.pow(1.06, 1 / 12) - 1), 1e-6);
  near('연 6% 신규렌탈 비용', nd.metrics.renewCost, 270000 + 100000 + M.pvAnnuity(45000, 30, Math.pow(1.06, 1 / 12) - 1), 1e-6);
  eq('연 6% 진단 문구', !!findText(nd.findings, '연 할인율 6.0% 적용'), true);
  var resv = comp({ buyoutResidual: 100000 });
  eq('잔존가치 PV(할인 0) = 100,000', resv.metrics.residualPV, 100000);
  eq('기기 실부담 = 300,000', resv.metrics.netDeviceCost, 300000);
  eq('잔존가치 반영 자가구매 비용', resv.metrics.buyCost, 270000 + 300000 + 300000);
  eq('잔존가치 반영 손익분기 위약금', resv.metrics.bePenaltyBuy, 1200000 - 30000 - 300000 - 300000);
  var resvBig = comp({ buyoutResidual: 900000 });
  eq('잔존가치 > 구매가 → 실부담 0', resvBig.metrics.netDeviceCost, 0);
  eq('잔존가치 할인 반영 PV < 100,000', comp({ buyoutResidual: 100000, discountAnnualPct: 6 }).metrics.residualPV < 100000, true);

  /* ── 12. 옵션 3종·손익분기 ── */
  var o1 = comp({});
  eq('옵션 3개', o1.options.length, 3);
  eq('옵션 순서', o1.options.map(function (o) { return o.id; }).join(','), 'keep,buy,renew');
  eq('최저 옵션 buy', o1.metrics.bestOption, 'buy');
  eq('최저 옵션 라벨', o1.metrics.bestOptionLabel, '해지 + 자가구매');
  eq('최저 옵션 숏라벨', o1.metrics.bestOptionShort, '해지+자가구매');
  eq('최저 해지안 buy', o1.metrics.bestExitOption, 'buy');
  eq('최저 해지안 비용', o1.metrics.bestExitCost, 970000);
  eq('절감액', o1.metrics.savings, 230000);
  near('절감률', o1.metrics.savingsRate, 230000 / 1200000, 1e-9);
  eq('buy diffVsKeep', opt(o1, 'buy').diffVsKeep, -230000);
  eq('renew diffVsKeep', opt(o1, 'renew').diffVsKeep, 520000);
  eq('buy savingsVsKeep', opt(o1, 'buy').savingsVsKeep, 230000);
  eq('buy isBest', opt(o1, 'buy').isBest, true);
  eq('keep isBest false', opt(o1, 'keep').isBest, false);
  eq('renew isBest false', opt(o1, 'renew').isBest, false);
  eq('buy rank 1', opt(o1, 'buy').rank, 1);
  eq('keep rank 2', opt(o1, 'keep').rank, 2);
  eq('renew rank 3', opt(o1, 'renew').rank, 3);
  eq('buy 월환산', opt(o1, 'buy').monthlyEquivalent, 970000 / 30);
  eq('keep 월환산', opt(o1, 'keep').monthlyEquivalent, 40000);
  eq('buy 손익분기 위약금', opt(o1, 'buy').bePenalty, 470000);
  eq('renew 손익분기 위약금', opt(o1, 'renew').bePenalty, -280000);
  eq('keep 손익분기 null', opt(o1, 'keep').bePenalty, null);
  eq('손익분기 위약금(자가구매)', o1.metrics.bePenaltyBuy, 470000);
  eq('손익분기 위약금(신규렌탈)', o1.metrics.bePenaltyRenew, -280000);
  eq('손익분기 위약금 max', o1.metrics.bePenalty, 470000);
  eq('손익분기 잔여(자가구매)', o1.metrics.beRemainBuy, 23);
  eq('손익분기 잔여(신규렌탈) null', o1.metrics.beRemainRenew, null);
  eq('손익분기 잔여 min', o1.metrics.beRemainMonths, 23);
  eq('옵션 buy 총비용 = 조각합', Math.round(opt(o1, 'buy').segments.reduce(function (s, x) { return s + x.val; }, 0)), 970000);
  eq('옵션 renew 총비용 = 조각합', Math.round(opt(o1, 'renew').segments.reduce(function (s, x) { return s + x.val; }, 0)), 1720000);
  eq('옵션 keep 총비용 = 조각합', Math.round(opt(o1, 'keep').segments.reduce(function (s, x) { return s + x.val; }, 0)), 1200000);
  eq('옵션 renew 조각 키', opt(o1, 'renew').segments.map(function (s) { return s.key; }).join(','), 'penalty,remove,signup,rental');

  /* 유지가 최저인 경우 — 후반부 */
  var late = comp({ usedMonths: 55, monthlyFee: 40000 }); /* R=5, 위약금 240,000 상한? raw=10,000*55=550,000→240,000 */
  eq('후반부 잔여 5개월', late.metrics.remainingMonths, 5);
  eq('후반부 keepCost 200,000', late.metrics.keepCost, 200000);
  eq('후반부 keepBest', late.flags.keepBest, true);
  eq('후반부 verdict 라벨', late.verdict.label, '적정');
  eq('후반부 title', late.verdict.title, '유지가 최저 비용 · 200,000원');
  eq('후반부 reasons keep-best', !!findKey(late.verdict.reasons, 'keep-best'), true);
  eq('후반부 진단 keep 문구', !!findText(late.findings, '유지가 최저 비용 200,000원'), true);
  eq('후반부 bestOption keep', late.metrics.bestOption, 'keep');
  eq('후반부 savings 0', late.metrics.savings, 0);

  /* 차이 미미(similar) — 후반부 경계: R=20, 위약금 상한 없음 */
  var sim = comp({ usedMonths: 40, termMonths: 60, capPct: 0, penaltyMode: 'fixed', fixedPenalty: 0, buyoutPrice: 700000, buyoutMonthly: 10000, removeFee: 0 });
  /* R=20, keep=800,000, buy=700,000+200,000=900,000 → keep best */
  eq('similar 시나리오 keep best', sim.flags.keepBest, true);
  var sim2 = comp({ usedMonths: 40, termMonths: 60, capPct: 0, penaltyMode: 'fixed', fixedPenalty: 0, buyoutPrice: 620000, buyoutMonthly: 10000, removeFee: 0 });
  /* R=20, keep=800,000, buy=620,000+200,000=820,000 → keep best */
  eq('sim2 keep 800,000', sim2.metrics.keepCost, 800000);
  var sim3 = comp({ usedMonths: 40, termMonths: 60, capPct: 0, penaltyMode: 'fixed', fixedPenalty: 0, buyoutPrice: 600000, buyoutMonthly: 10000, removeFee: 0 });
  /* keep=800,000, buy=600,000+200,000=800,000 → tie → keep */
  eq('tie → keep 우선', sim3.flags.keepBest, true);
  eq('tie 절감 0', sim3.metrics.savings, 0);
  var sim4 = comp({ usedMonths: 40, termMonths: 60, capPct: 0, penaltyMode: 'fixed', fixedPenalty: 0, buyoutPrice: 590000, buyoutMonthly: 10000, removeFee: 0 });
  /* keep=800,000, buy=790,000 → savings 10,000 = 1.25% < 5% → similar */
  eq('similar 절감 10,000', sim4.metrics.savings, 10000);
  eq('similar 플래그', sim4.flags.similar, true);
  eq('similar verdict 라벨', sim4.verdict.label, '주의');
  eq('similar verdict 레벨', sim4.verdict.level, 'warn');
  eq('similar title', sim4.verdict.title, '해지+자가구매 유리하나 차이 10,000원 (1.3%) — 비슷함');
  eq('similar reasons similar', !!findKey(sim4.verdict.reasons, 'similar'), true);
  eq('similar 진단', !!findText(sim4.findings, '차이가 5% 미만입니다'), true);
  var sim5 = comp({ usedMonths: 40, termMonths: 60, capPct: 0, penaltyMode: 'fixed', fixedPenalty: 0, buyoutPrice: 550000, buyoutMonthly: 10000, removeFee: 0 });
  /* keep=800,000, buy=750,000 → savings 50,000 = 6.25% ≥ 5% → ok */
  eq('5% 이상 → savingsClear', sim5.flags.savingsClear, true);
  eq('5% 이상 → verdict ok', sim5.verdict.label, '적정');

  /* 손익분기 잔여 경계 — 월 할인액 0, 정액 위약금 100,000, 철거 0, 자가구매 500,000, 유지비 0 */
  var beEdge = comp({ usedMonths: 50, termMonths: 60, monthlyFee: 40000, regularFee: 40000, penaltyMode: 'fixed', fixedPenalty: 100000, capPct: 0, removeFee: 0, buyoutPrice: 500000, buyoutMonthly: 0, newMonthly: 50000, newSignupFee: 0 });
  /* R=10: keep=400,000, buy=600,000 → keep; beRemainBuy: (100,000+500,000)/40,000 = 15 → 15개월 */
  eq('beRemainBuy 15', beEdge.metrics.beRemainBuy, 15);
  eq('beRemainRenew null', beEdge.metrics.beRemainRenew, null);
  eq('beRemainMonths 15', beEdge.metrics.beRemainMonths, 15);
  eq('beRemain 짧음 경고 없음(keepBest)', !!findKey(beEdge.verdict.reasons, 'be-months'), false);
  var beEdge2 = comp({ usedMonths: 40, termMonths: 60, monthlyFee: 40000, regularFee: 40000, penaltyMode: 'fixed', fixedPenalty: 100000, capPct: 0, removeFee: 0, buyoutPrice: 500000, buyoutMonthly: 0, newMonthly: 50000, newSignupFee: 0 });
  /* R=20: keep=800,000, buy=600,000 → buy best; beRemain 15 ≤ 20 → ok chip */
  eq('beRemain 15 (R=20)', beEdge2.metrics.beRemainBuy, 15);
  eq('be-months 칩', !!findKey(beEdge2.verdict.reasons, 'be-months'), true);
  eq('be-months 텍스트', findKey(beEdge2.verdict.reasons, 'be-months').text, '잔여 20개월 ≥ 손익분기 15개월 — 해지 유리');
  /* be-months-short: R=10인데 강제로 아직 buy가 최저가 되는 경우 — 위약금 0, 자가구매가 싼 경우 */
  var shortCase = comp({ usedMonths: 50, termMonths: 60, monthlyFee: 40000, regularFee: 40000, penaltyMode: 'none', capPct: 0, removeFee: 0, buyoutPrice: 300000, buyoutMonthly: 40000 });
  /* R=10: keep=400,000, buy=300,000+400,000=700,000 → keep */
  eq('shortCase keep', shortCase.flags.keepBest, true);
  var shortCase2 = comp({ usedMonths: 50, termMonths: 60, monthlyFee: 40000, regularFee: 40000, penaltyMode: 'none', capPct: 0, removeFee: 0, buyoutPrice: 100000, buyoutMonthly: 20000, newMonthly: 50000, newSignupFee: 0 });
  /* R=10: keep=400,000, buy=100,000+200,000=300,000 → buy best, savings 100,000(25%); beRemainBuy: 100,000/(20,000)=5 → 5 ≤ 10 → be-months */
  eq('shortCase2 savings', shortCase2.metrics.savings, 100000);
  eq('shortCase2 beRemain', shortCase2.metrics.beRemainBuy, 5);
  eq('shortCase2 be-months 칩', !!findKey(shortCase2.verdict.reasons, 'be-months'), true);

  /* 활성 옵션 전환 */
  var act = comp({ activeOption: 'keep' });
  eq('활성 옵션 keep', act.metrics.activeOption, 'keep');
  eq('활성 옵션 keep 라벨', act.metrics.activeOptionLabel, '유지 (계속 렌탈)');
  eq('활성 옵션 keep 총비용', act.metrics.activeTotalCost, 1200000);
  eq('활성 옵션 keep 손익분기 = max', act.metrics.activeBePenalty, 470000);
  eq('활성 옵션 keep 세그먼트 1개', act.metrics.activeSegments.length, 1);
  var act2 = comp({ activeOption: 'renew' });
  eq('활성 옵션 renew 총비용', act2.metrics.activeTotalCost, 1720000);
  eq('활성 옵션 renew 유지대비', act2.metrics.activeDiffVsKeep, 520000);
  eq('활성 옵션 renew 손익분기', act2.metrics.activeBePenalty, -280000);
  eq('활성 옵션 renew 세그먼트', act2.metrics.activeSegments.map(function (s) { return s.key; }).join(','), 'penalty,remove,signup,rental');

  /* ── 13. 판정 입력 대기 ── */
  var v0 = comp({ termMonths: 0 });
  eq('term 0 → 입력 대기 레벨', v0.verdict.level, 'none');
  eq('term 0 → 라벨', v0.verdict.label, '입력 대기');
  eq('term 0 → 제목', v0.verdict.title, '약정 기간을 입력하세요');
  eq('term 0 → 사유 0', v0.verdict.reasons.length, 0);
  eq('term 0 → 진단 info', findBy(v0), true);
  function findBy(res) { return !!findText(res.findings, '약정 기간(개월)을 입력하면'); }
  var v0b = comp({ monthlyFee: 0 });
  eq('월 렌탈료 0 → 입력 대기', v0b.verdict.label, '입력 대기');
  eq('월 렌탈료 0 → 제목', v0b.verdict.title, '월 렌탈료를 입력하세요');
  eq('월 렌탈료 0 → 진단', !!findText(v0b.findings, '월 렌탈료(약정가)를 입력하면'), true);
  eq('term 0 → 최저 옵션 keep', v0.metrics.bestOption, 'keep');

  /* 약정 만료 */
  var exp = comp({ usedMonths: 60, penaltyMode: 'discountReturn' });
  eq('만료 잔여 0', exp.metrics.remainingMonths, 0);
  eq('만료 keepCost 0', exp.metrics.keepCost, 0);
  eq('만료 기준 위약금 = 상한(240,000)', exp.metrics.penalty, 240000);
  eq('만료 expired 플래그', exp.flags.expired, true);
  eq('만료 사유 칩', !!findKey(exp.verdict.reasons, 'expired'), true);
  eq('만료 진단', !!findText(exp.findings, '약정이 만료됐습니다'), true);
  var exp2 = comp({ usedMonths: 60, penaltyMode: 'none', removeFee: 0, buyoutPrice: 0, buyoutMonthly: 0 });
  eq('만료 + 면제 → 해지 총비용 0', exp2.metrics.exitCost, 0);
  eq('만료 + 면제 → 유지 0, buy 0 tie → keep', exp2.metrics.bestOption, 'keep');

  /* ── 14. 판정 사유 키 조합 ── */
  var vr1 = comp({});
  eq('ok 사유 키', keysOf(vr1.verdict.reasons).join(','), 'quote-assumed,cap-applied,savings,be-months');
  var vr2 = comp({ quotedPenalty: 240000 }); /* 기준과 일치 */
  eq('match 사유 키', keysOf(vr2.verdict.reasons).join(','), 'quote-match,cap-applied,savings,be-months');
  eq('match 사유 text', vr2.verdict.reasons[0].text, '청구 위약금 240,000원 — 기준 240,000원과 일치');
  var vr3 = comp({ quotedPenalty: 300000 }); /* 상한 초과 */
  eq('상한 초과 사유 키', keysOf(vr3.verdict.reasons).join(','), 'overcharge,cap-exceed,cap-applied,savings,be-months');
  eq('상한 초과 사유 text', vr3.verdict.reasons[1].text, '위약금 상한 240,000원(총 약정금액의 10%) 초과 — 60,000원 초과');
  var vr4 = comp({ quotedPenalty: 250000 });
  eq('상한 초과 2 (250,000)', !!findKey(vr4.verdict.reasons, 'cap-exceed'), true);
  eq('250,000 초과=10,000', findKey(vr4.verdict.reasons, 'cap-exceed').text, '위약금 상한 240,000원(총 약정금액의 10%) 초과 — 10,000원 초과');
  eq('240,002 초과=2', findKey(comp({ quotedPenalty: 240002 }).verdict.reasons, 'cap-exceed').text, '위약금 상한 240,000원(총 약정금액의 10%) 초과 — 2원 초과');
  eq('240,001 은 1원 허용 → cap-exceed 없음', findKey(comp({ quotedPenalty: 240001 }).verdict.reasons, 'cap-exceed'), null);
  eq('240,001 원 → verdict ok', comp({ quotedPenalty: 240001 }).verdict.label, '적정');
  eq('250,000 초과율', comp({ quotedPenalty: 250000 }).verdict.title, '청구 위약금 250,000원 · 기준 대비 +10,000원 (+4.2%)');
  eq('250,000 레벨 bad', comp({ quotedPenalty: 250000 }).verdict.level, 'bad');

  /* ── 15. 요약·CSV ── */
  var s1 = M.summaryText(p1);
  ok('요약 머리', s1.indexOf('[렌탈 중도해지 위약금·손익분기 요약 — RentalExit Guard]') === 0, s1.slice(0, 60));
  ok('요약 계약 줄', s1.indexOf('계약: 정수기 5년 약정 (정수기) · 약정 60개월 중 30개월 사용 · 잔여 30개월') >= 0);
  ok('요약 월 렌탈료 줄', s1.indexOf('월 렌탈료 39,900원 (정상가 49,900원 · 월 할인 10,000원)') >= 0);
  ok('요약 기준 위약금 줄', s1.indexOf('기준 위약금 239,400원 (할인반환금 · 상한 239,400원 적용) · 청구 위약금 239,400원 (기준값 사용)') >= 0);
  ok('요약 해지 총비용 줄', s1.indexOf('해지 총비용 269,400원 = 위약금 239,400 + 철거·수거 30,000 + 미납 0') >= 0);
  ok('요약 옵션 ★최저', s1.indexOf('- 해지 + 자가구매: 1,079,400원 (유지 대비 -117,600원) · 월 환산 35,980원 ★최저 · 손익분기 위약금 357,000원') >= 0);
  ok('요약 손익분기 줄', s1.indexOf('손익분기 — 위약금 357,000원 이하이면 해지+자가구매 유리 · 신규렌탈 0원이어도 불리 · 잔여 26개월 이상이면 해지 유리') >= 0);
  ok('요약 판정 줄', s1.indexOf('[판정] 적정 — 해지+자가구매 유리 · 117,600원 절감 (9.8%)') >= 0);
  ok('요약 참고 문구', s1.indexOf('※ 참고용 시뮬레이션') >= 0);
  var c1 = M.csvText(p1);
  ok('CSV 머리', c1.indexOf('구분,항목,금액(원),비율/기간,메모') === 0);
  ok('CSV 계약 줄', c1.indexOf('계약,정수기 5년 약정,,약정 60개월 · 사용 30개월 · 잔여 30개월,품목 정수기') >= 0);
  ok('CSV 기준 위약금 줄', c1.indexOf('위약금,기준 위약금(산식),300000,') >= 0);
  ok('CSV 상한 적용 줄', c1.indexOf('위약금,기준 위약금(상한 적용),239400,상한 적용,') >= 0);
  ok('CSV 청구 줄', c1.indexOf('위약금,청구 위약금,239400,미입력 — 기준값 사용,') >= 0);
  ok('CSV 해지 총비용 줄', c1.indexOf('위약금,해지 총비용,269400,위약금 + 철거·미납 − 환급,') >= 0);
  ok('CSV 옵션 최저', c1.indexOf('옵션,해지 + 자가구매 ★최저,1079400,"유지 대비 -117,600원","월 환산 35,980원 · 손익분기 위약금 357,000원"') >= 0);
  ok('CSV 판정 줄', c1.indexOf('판정,종합,,적정,') >= 0);
  ok('CSV 안내 줄', c1.indexOf('안내,참고용,,,') >= 0);
  var c3 = M.csvText(p3);
  ok('CSV P3 청구 차액', c3.indexOf('위약금,청구 위약금,250000,"기준 대비 +180,000원",') >= 0);
  ok('CSV P3 판정', c3.indexOf('판정,종합,,과다청구 의심,') >= 0);

  /* ── 16. 기타 경계 ── */
  var z = M.compute({ today: TODAY, termMonths: 60, usedMonths: 30, monthlyFee: 40000, activeOption: 'buy' });
  eq('최소 입력 → 위약금 0 (정상가 0)', z.metrics.penaltyRaw, 0);
  eq('최소 입력 → 청구 0', z.metrics.quotedPenalty, 0);
  eq('최소 입력 → 입력 대기', z.verdict.level, 'none');
  eq('최소 입력 → 입력 대기 라벨', z.verdict.label, '입력 대기');
  eq('최소 입력 → 제목', z.verdict.title, '자가구매·신규렌탈 비용을 입력하세요');
  eq('최소 입력 → hasExitTerms false', z.flags.hasExitTerms, false);
  eq('최소 입력 → 진단 안내', !!findText(z.findings, '자가구매 기기값·월 유지비 또는 신규 렌탈료를 입력하면'), true);
  var zr = comp({ newMonthly: 5000, newSignupFee: 0 });
  eq('신규렌탈 5,000원 → 최저 renew', zr.metrics.bestOption, 'renew');
  eq('신규렌탈 5,000원 → 비용 420,000', zr.metrics.renewCost, 420000);
  eq('신규렌탈 5,000원 → 절감 780,000', zr.metrics.savings, 780000);
  near('신규렌탈 5,000원 → 절감률 65%', zr.metrics.savingsRate, 0.65, 1e-9);
  eq('신규렌탈 5,000원 → title', zr.verdict.title, '해지+신규렌탈 유리 · 780,000원 절감 (65.0%)');
  eq('신규렌탈 손익분기 위약금 1,020,000', zr.metrics.bePenaltyRenew, 1020000);
  eq('신규렌탈 손익분기 위약금 max', zr.metrics.bePenalty, 1020000);
  eq('신규렌탈 beRemain 8', zr.metrics.beRemainRenew, 8);
  eq('신규렌탈 손익분기 잔여 min 8', zr.metrics.beRemainMonths, 8);
  eq('handled term 1개월', M.compute({ today: TODAY, termMonths: 1, usedMonths: 0, monthlyFee: 10000, buyoutPrice: 5000 }).metrics.remainingMonths, 1);
  eq('term 1개월 penalty 0', M.compute({ today: TODAY, termMonths: 1, usedMonths: 0, monthlyFee: 10000, buyoutPrice: 5000 }).metrics.penalty, 0);
  var noPen = comp({ penaltyMode: 'none', quotedPenalty: 50000 });
  eq('면제인데 청구 50,000 → 과다', noPen.verdict.label, '과다청구 의심');
  eq('면제인데 청구 50,000 → 제목', noPen.verdict.title, '청구 위약금 50,000원 · 기준 대비 +50,000원');
  eq('excessRate null(기준 0)', noPen.metrics.excessRate, null);
  eq('면제인데 청구 50,000 → 초과 칩', !!findKey(noPen.verdict.reasons, 'overcharge'), true);
  var prod = comp({ product: 'air', contractName: '' });
  eq('품목 air 라벨', prod.metrics.productLabel, '공기청정기');
  eq('계약명 비면 title은 옵션', prod.metrics.contractName, '');
  eq('모르는 품목 → water', comp({ product: 'zzz' }).metrics.productLabel, '정수기');
})();
