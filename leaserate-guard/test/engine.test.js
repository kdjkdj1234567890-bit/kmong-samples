/* LeaseRate Guard 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__lrgTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var M = window.LRG;
  var T = window.__lrgTests = [];
  var TODAY = '2027-01-02';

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
      preset: null, today: TODAY, name: '테스트 건',
      baseDeposit: 100000000, baseRent: 0, newDeposit: 80000000, newRent: 100000,
      baseRate: 3.25, term: '24', termCustom: 24, housing: 'apartment', loanRate: 4.6,
      housePrice: 200000000, seniorDebt: 0, chk1: true, chk2: true, chk3: true, chk4: true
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
  eq('EPS', M.EPS, 1e-9);
  eq('DEFAULT_BASE_RATE', M.DEFAULT_BASE_RATE, 3.25);
  eq('RATE_ADD', M.RATE_ADD, 2);
  eq('RATE_CEILING', M.RATE_CEILING, 10);
  eq('BOK_RATE_ASOF', M.BOK_RATE_ASOF, '2026-11-26');
  eq('BOK_NEXT_MEETING', M.BOK_NEXT_MEETING, '2027-01-14');
  eq('HUG_CONV_RATE', M.HUG_CONV_RATE, 6.5);
  eq('MAX_AMOUNT', M.MAX_AMOUNT, 1e12);
  eq('HOUSING_TYPES 4종', M.HOUSING_TYPES.length, 4);
  eq('TERMS 3종', M.TERMS.length, 3);
  eq('HUG_DEPOSIT_BANDS 4구간', M.HUG_DEPOSIT_BANDS.length, 4);
  eq('HUG_RATIO_BANDS 3구간', M.HUG_RATIO_BANDS.length, 3);
  eq('HUG_RATE_ROWS 8행', M.HUG_RATE_ROWS.length, 8);
  eq('CHECK_ITEMS 4항목', M.CHECK_ITEMS.length, 4);
  eq('PRESETS 3종', M.PRESETS.length, 3);
  eq('아파트 유형', M.housingById('apartment').short, '아파트');
  eq('아파트 HUG 그룹', M.housingById('apartment').hugGroup, 'apt');
  eq('오피스텔 HUG 그룹', M.housingById('officetel').hugGroup, 'other');
  eq('연립 HUG 그룹', M.housingById('row').hugGroup, 'other');
  eq('단독·원룸 HUG 그룹', M.housingById('house').hugGroup, 'other');
  eq('알 수 없는 유형 → 아파트', M.housingById('zzz').id, 'apartment');
  eq('term 12', M.termById('12').months, 12);
  eq('term 24', M.termById('24').months, 24);
  eq('term custom months null', M.termById('custom').months, null);
  eq('term 알 수 없음 → 24', M.termById('zzz').id, '24');
  eq('presetById 없음 → null', M.presetById('zzz'), null);
  eq('HUG apt le1 첫 칸', M.HUG_RATES.apt.le1[0], 0.097);
  eq('HUG apt gt5 마지막 칸', M.HUG_RATES.apt.gt5[2], 0.164);
  eq('HUG other le1 첫 칸', M.HUG_RATES.other.le1[0], 0.111);
  eq('HUG other gt5 마지막 칸', M.HUG_RATES.other.gt5[2], 0.211);
  eq('HF le70', M.HF_RATES.le70, 0.04);
  eq('HF le80', M.HF_RATES.le80, 0.11);
  eq('HF le90', M.HF_RATES.le90, 0.18);
  eq('SGI apt', M.SGI_RATES.apt, 0.229);
  eq('SGI other', M.SGI_RATES.other, 0.260);
  eq('체크 1 전입신고', M.CHECK_ITEMS[0].short, '전입신고');
  eq('체크 2 확정일자', M.CHECK_ITEMS[1].short, '확정일자');
  eq('체크 3 선순위 확인', M.CHECK_ITEMS[2].short, '선순위 확인');
  eq('체크 4 계약서 특약', M.CHECK_ITEMS[3].short, '계약서 특약·영수증');
  eq('프리셋1 id', M.PRESETS[0].id, 'adequate');
  eq('프리셋2 id', M.PRESETS[1].id, 'caution');
  eq('프리셋3 id', M.PRESETS[2].id, 'overcap');

  /* ── 2. 유틸 함수 ── */
  eq('num 숫자', M.num(1234), 1234);
  eq('num 콤마 문자열', M.num('1,234,000'), 1234000);
  eq('num 빈 문자열', M.num(''), 0);
  eq('num null', M.num(null), 0);
  eq('num NaN', M.num(NaN), 0);
  eq('clamp', M.clamp(15, 0, 10), 10);
  eq('round .5', M.round(2.5), 3);
  eq('round1', M.round1(3.256), 3.26);
  eq('round2', M.round2(3.25496), 3.255);
  eq('fmt', M.fmt(1234567), '1,234,567');
  eq('fmtDec', M.fmtDec(1234567.891, 1), '1,234,567.9');
  eq('fmtDec 2', M.fmtDec(59.52, 2), '59.52');
  eq('pctText 정수', M.pctText(4), '4');
  eq('pctText 소수 제거', M.pctText(5.2500), '5.25');
  eq('pctText 소수', M.pctText(4.0833), '4.08');
  eq('pct2', M.pct2(5.25), '5.25%');
  eq('pct2 정수', M.pct2(4), '4.00%');
  eq('signed +', M.signed(150000), '+150,000');
  eq('signed -', M.signed(-150000), '-150,000');
  eq('signed 0', M.signed(0), '0');
  eq('floorWon', M.floorWon(12.9), 12);

  /* ── 3. 입력 정규화 ── */
  eq('normalize 이름 기본값', M.normalize({}).name, '보증금·월세 전환 건');
  eq('normalize 이름 다듬기', M.normalize({ name: '  내 방  ' }).name, '내 방');
  eq('normalize 이름 60자 제한', M.normalize({ name: new Array(100).join('가') }).name.length, 60);
  eq('normalize baseRate 빈값 → 기본', M.normalize({ baseRate: '' }).baseRate, 3.25);
  eq('normalize baseRate null → 기본', M.normalize({ baseRate: null }).baseRate, 3.25);
  eq('normalize baseRate 문자열 공백 → 기본', M.normalize({ baseRate: '   ' }).baseRate, 3.25);
  eq('normalize baseRate 0 → 0', M.normalize({ baseRate: 0 }).baseRate, 0);
  eq('normalize baseRate 음수 → 0', M.normalize({ baseRate: -5 }).baseRate, 0);
  eq('normalize baseRate 25 → 20', M.normalize({ baseRate: 25 }).baseRate, 20);
  eq('normalize baseRate 소수 2자리 반올림', M.normalize({ baseRate: 3.256 }).baseRate, 3.26);
  eq('normalize 음수 금액 → 0', M.normalize({ baseDeposit: -100 }).baseDeposit, 0);
  eq('normalize 금액 반올림', M.normalize({ newDeposit: 1000.6 }).newDeposit, 1001);
  eq('normalize 금액 상한', M.normalize({ newDeposit: 2e12 }).newDeposit, 1e12);
  eq('normalize term 12 → 12개월', M.normalize({ term: '12', termCustom: 40 }).termMonths, 12);
  eq('normalize term 24 → 24개월', M.normalize({ term: '24' }).termMonths, 24);
  eq('normalize term custom → 입력값', M.normalize({ term: 'custom', termCustom: 36 }).termMonths, 36);
  eq('normalize term custom 0 → 36', M.normalize({ term: 'custom', termCustom: 0 }).termMonths, 36);
  eq('normalize term custom 100 → 60', M.normalize({ term: 'custom', termCustom: 100 }).termMonths, 60);
  eq('normalize loanRate 빈값 → null', M.normalize({ loanRate: '' }).loanRate, null);
  eq('normalize loanRate 0 → null', M.normalize({ loanRate: 0 }).loanRate, null);
  eq('normalize loanRate 4.65 유지', M.normalize({ loanRate: 4.65 }).loanRate, 4.65);
  eq('normalize loanRate 99 → 30', M.normalize({ loanRate: 99 }).loanRate, 30);
  eq('normalize 주택 유형 기본', M.normalize({}).housing, 'apartment');
  eq('normalize 체크 불리언', M.normalize({ chk1: 1, chk2: 0 }).chk1, true);
  eq('normalize 체크 불리언 false', M.normalize({ chk2: 0 }).chk2, false);
  eq('presetInput 1 preset id', M.presetInput('adequate').preset, 'adequate');
  eq('presetInput 없음 → 첫 프리셋', M.presetInput('zzz').preset, 'adequate');
  eq('presetInput 복사본 분리', M.presetInput('adequate') !== M.PRESETS[0].input, true);

  /* ── 4. 법정 전환율 상한 ── */
  eq('기본 상한 5.25', comp({}).metrics.capRate, 5.25);
  eq('기본 상한 텍스트', comp({}).metrics.capText, '5.25%');
  eq('기본 capRaw 5.25', comp({}).metrics.capRaw, 5.25);
  eq('기본 한도 미적용', comp({}).metrics.ceilingBound, false);
  eq('기본 공식 문구', comp({}).metrics.capFormula, '3.25% + 2% = 5.25% (10% 한도 이내)');
  eq('기준금리 3.0 → 상한 5.0', comp({ baseRate: 3.0 }).metrics.capRate, 5);
  eq('기준금리 3.0 텍스트', comp({ baseRate: 3.0 }).metrics.capText, '5.00%');
  eq('기준금리 5.0 → 상한 7.0', comp({ baseRate: 5.0 }).metrics.capRate, 7);
  eq('기준금리 7.5 → 상한 9.5', comp({ baseRate: 7.5 }).metrics.capRate, 9.5);
  eq('기준금리 8.0 → 상한 10.0', comp({ baseRate: 8.0 }).metrics.capRate, 10);
  eq('기준금리 8.0 한도 적용', comp({ baseRate: 8.0 }).metrics.ceilingBound, true);
  eq('기준금리 8.0 공식 문구', comp({ baseRate: 8.0 }).metrics.capFormula, '8% + 2% = 10.00% → 10% 한도 적용');
  eq('기준금리 10 → 상한 10', comp({ baseRate: 10 }).metrics.capRate, 10);
  eq('기준금리 8.5 → 상한 10', comp({ baseRate: 8.5 }).metrics.capRate, 10);
  eq('기준금리 8.5 capRaw 10.5', comp({ baseRate: 8.5 }).metrics.capRaw, 10.5);
  eq('기준금리 0 → 상한 2', comp({ baseRate: 0 }).metrics.capRate, 2);
  eq('기준금리 20 → 상한 10', comp({ baseRate: 20 }).metrics.capRate, 10);
  eq('기준금리 빈값 → 상한 5.25', comp({ baseRate: '' }).metrics.capRate, 5.25);
  eq('기준금리 문자열 3.25', comp({ baseRate: '3.25' }).metrics.capRate, 5.25);
  eq('기준금리 사용자 입력 finding', findLevel(comp({ baseRate: 3.0 }).findings, '사용자 입력값'), 'info');

  /* ── 5. 프리셋 1 — 적정 ── */
  var r1 = presetComp('adequate');
  var m1 = r1.metrics, f1 = r1.flags, v1 = r1.verdict;
  eq('P1 판정 good', v1.level, 'good');
  eq('P1 판정 라벨', v1.label, '적정');
  eq('P1 배지', v1.badge, '적정');
  eq('P1 방향 down', m1.direction, 'down');
  eq('P1 전환 여부', f1.isConversion, true);
  eq('P1 제안 전환율 4', m1.proposedRate, 4);
  eq('P1 전환율 텍스트', m1.proposedRateText, '4.00%');
  eq('P1 상한 대비 -1.25%p', m1.rateGap, -1.25);
  eq('P1 상한 대비 텍스트', m1.rateGapText, '-1.25%p');
  eq('P1 초과 아님', f1.overCap, false);
  eq('P1 상한 이하', f1.belowCap, true);
  eq('P1 보증금 차액 -30,000,000', m1.depDelta, -30000000);
  eq('P1 월세 차액 +100,000', m1.monthlyDiff, 100000);
  eq('P1 연 차액 1,200,000', m1.annualDiff, 1200000);
  eq('P1 기간 차액 2,400,000', m1.termDiff, 2400000);
  near('P1 법정 상한 월세 131250', m1.legalMonthly, 131250, 0.01);
  near('P1 법정 최대 보증금 97,142,857', m1.legalDeposit, 97142857.142857, 1);
  eq('P1 초과 월세 0', m1.excessMonthly, 0);
  eq('P1 초과 총액 0', m1.excessTerm, 0);
  eq('P1 계약기간 24', m1.termMonths, 24);
  eq('P1 계약일수 730', m1.termDays, 730);
  eq('P1 대출금리 4.6', m1.loanRate, 4.6);
  eq('P1 대출 연 손익 -180,000', m1.netAnnual, -180000);
  eq('P1 대출 기간 손익 -360,000', m1.netTerm, -360000);
  eq('P1 대출 유리 플래그', f1.loanBetter, true);
  eq('P1 대출 손해 플래그', f1.loanWorse, false);
  eq('P1 총부담 기준 0', m1.totalBase, 0);
  eq('P1 총부담 새 조건 2,400,000', m1.totalNew, 2400000);
  eq('P1 총부담 차액 2,400,000', m1.totalDiff, 2400000);
  eq('P1 대출이자(하향) 0', m1.loanInterestTerm, 0);
  eq('P1 HUG 보증료 199,800', m1.fees.fee, 199800);
  eq('P1 HUG 요율 0.111', m1.fees.rate, 0.111);
  near('P1 HUG 부채비율 66.67', m1.fees.debtRatio, 66.6667, 0.01);
  eq('P1 HUG 비율구간 le70', m1.fees.ratioBandId, 'le70');
  eq('P1 HUG 보증금구간 le1', m1.fees.depositBandId, 'le1');
  eq('P1 HUG 그룹 other', m1.fees.group, 'other');
  eq('P1 HUG 일수 730', m1.fees.days, 730);
  eq('P1 HUG 가입 가능', m1.fees.eligible, true);
  eq('P1 HUG 환산보증금 108,461,538', Math.round(m1.fees.convertedDeposit), 108461538);
  eq('P1 HUG 상한 all', m1.fees.capLevel, 'all');
  eq('P1 HF 참고 72,000', m1.fees.hfFee, 72000);
  near('P1 HF LTV 60', m1.fees.hfLtv, 60, 0.01);
  eq('P1 SGI 참고 468,000', m1.fees.sgiFee, 468000);
  eq('P1 체크 4/4', m1.chkCount, 4);
  ok('P1 판정 문구 상한 포함', v1.title.indexOf('제안 전환율 4.00% ≤ 법정 상한 5.25%') >= 0, v1.title);
  ok('P1 판정 부제 대출 유리', v1.sub.indexOf('연 180,000원 유리') >= 0, v1.sub);
  ok('P1 reasons 상한 칩', v1.reasons.some(function (r) { return r.text.indexOf('법정 상한 5.25%') >= 0; }));
  ok('P1 reasons 전환율 칩 good', v1.reasons.some(function (r) { return r.text === '제안 전환율 4.00%' && r.level === 'good'; }));
  ok('P1 reasons 월세 전환 유리', v1.reasons.some(function (r) { return r.text === '월세 전환 유리'; }));
  ok('P1 reasons 이득 칩', v1.reasons.some(function (r) { return r.text === '대출 대비 연 180,000원 이득'; }));
  ok('P1 reasons HUG 보증료 칩', v1.reasons.some(function (r) { return r.text === 'HUG 보증료 199,800원'; }));
  ok('P1 finding 법정 상한 5.25', hasText(r1.findings, '법정 전월세전환율 상한 = 5.25%'));
  ok('P1 finding 기준금리 3.25', hasText(r1.findings, '기준금리 3.25%'));
  ok('P1 finding 제안 전환율', hasText(r1.findings, '제안 전환율 4.00% — 법정 상한 5.25% 이내'));
  ok('P1 finding 법정 상한 월세 131,250', hasText(r1.findings, '법정 상한 월세 131,250원'));
  ok('P1 finding 여유 31,250', hasText(r1.findings, '월 31,250원 여유'));
  ok('P1 finding 월세 차액', hasText(r1.findings, '월세 차액 +100,000원/월'));
  ok('P1 finding 대출 이득', hasText(r1.findings, '대출금리 4.6% 대비 이득 — 연 180,000원'));
  ok('P1 finding HUG 보증료', hasText(r1.findings, 'HUG 전세반환보증료 예상 199,800원'));
  ok('P1 finding HUG 부채비율', hasText(r1.findings, '부채비율 66.7%'));
  ok('P1 finding HF·SGI', hasText(r1.findings, 'HF 72,000원'));
  ok('P1 finding 체크 4항목', hasText(r1.findings, '계약 전 확인 4항목 모두 확인'));
  ok('P1 finding 기준금리 안내', hasText(r1.findings, '다음 금통위 2027-01-14'));
  ok('P1 finding 면책', hasText(r1.findings, '참고용 계산기'));

  /* ── 6. 프리셋 2 — 주의 ── */
  var r2 = presetComp('caution');
  var m2 = r2.metrics, f2 = r2.flags, v2 = r2.verdict;
  eq('P2 판정 warn', v2.level, 'warn');
  eq('P2 판정 라벨', v2.label, '주의 (기준 미달·대출금리 손해)');
  eq('P2 배지', v2.badge, '주의');
  eq('P2 방향 up', m2.direction, 'up');
  eq('P2 제안 전환율 4.08', m2.proposedRate, 4.08);
  eq('P2 상한 미달', f2.belowCap, true);
  eq('P2 상한 초과 아님', f2.overCap, false);
  eq('P2 보증금 차액 50,000,000', m2.depDelta, 50000000);
  eq('P2 월세 차액 -170,000', m2.monthlyDiff, -170000);
  eq('P2 연 차액 -2,040,000', m2.annualDiff, -2040000);
  eq('P2 기간 차액 -4,080,000', m2.termDiff, -4080000);
  near('P2 기준 보증금 138,857,143', m2.legalDeposit, 138857142.857, 1);
  near('P2 과다 보증금 11,142,857', m2.depositOver, 11142857.143, 1);
  near('P2 기준 월세 131,250', m2.legalMonthly, 131250, 0.01);
  eq('P2 대출 이자 연 2,300,000', m2.addInterestAnnual, 2300000);
  eq('P2 월세 절감 연 2,040,000', m2.rentSavingAnnual, 2040000);
  eq('P2 대출 연 손해 260,000', m2.netAnnual, 260000);
  eq('P2 대출 기간 손해 520,000', m2.netTerm, 520000);
  eq('P2 대출 손해 플래그', f2.loanWorse, true);
  eq('P2 대출이자 기간 4,600,000', m2.loanInterestTerm, 4600000);
  eq('P2 총부담 기준 8,400,000', m2.totalBase, 8400000);
  eq('P2 총부담 새 조건 8,920,000', m2.totalNew, 8920000);
  eq('P2 총부담 차액 520,000', m2.totalDiff, 520000);
  eq('P2 HUG 보증료 306,000', m2.fees.fee, 306000);
  eq('P2 HUG 요율 0.102', m2.fees.rate, 0.102);
  near('P2 HUG 부채비율 59.52', m2.fees.debtRatio, 59.5238, 0.01);
  eq('P2 HUG 구간 le2', m2.fees.depositBandId, 'le2');
  eq('P2 HUG 그룹 apt', m2.fees.group, 'apt');
  eq('P2 HUG 환산보증금 183,230,769', Math.round(m2.fees.convertedDeposit), 183230769);
  eq('P2 HF 참고 120,000', m2.fees.hfFee, 120000);
  eq('P2 SGI 참고 687,000', m2.fees.sgiFee, 687000);
  eq('P2 체크 2/4', m2.chkCount, 2);
  eq('P2 미확인 텍스트', m2.chkUncheckedText, '선순위 확인·계약서 특약·영수증');
  ok('P2 판정 문구', v2.title.indexOf('전환율 4.08% < 법정 기준 5.25%') >= 0, v2.title);
  ok('P2 판정 문구 대출', v2.title.indexOf('대출금리 4.6%보다 낮아 손해') >= 0, v2.title);
  ok('P2 부제 과다보증금', v2.sub.indexOf('11,142,857원 더 냈습니다') >= 0, v2.sub);
  ok('P2 부제 손해', v2.sub.indexOf('연 260,000원 손해') >= 0, v2.sub);
  ok('P2 reasons 기준보증금', v2.reasons.some(function (r) { return r.text === '기준 보증금 138,857,143원 필요'; }));
  ok('P2 reasons 손해 칩', v2.reasons.some(function (r) { return r.text === '대출 대비 연 260,000원 손해'; }));
  ok('P2 finding 미달', hasText(r2.findings, '제안 전환율 4.08% — 법정 기준 5.25% 미달'));
  ok('P2 finding 대출 손해', hasText(r2.findings, '대출금리 4.6% 대비 손해 — 연 260,000원'));
  ok('P2 finding 체크 2/4', hasText(r2.findings, '계약 전 확인 체크리스트 2/4'));
  ok('P2 finding HUG 보증료', hasText(r2.findings, 'HUG 전세반환보증료 예상 306,000원'));

  /* ── 7. 프리셋 3 — 법정 상한 초과 ── */
  var r3 = presetComp('overcap');
  var m3 = r3.metrics, f3 = r3.flags, v3 = r3.verdict;
  eq('P3 판정 bad', v3.level, 'bad');
  eq('P3 판정 라벨', v3.label, '법정 상한 초과');
  eq('P3 배지', v3.badge, '상한 초과');
  eq('P3 방향 down', m3.direction, 'down');
  eq('P3 제안 전환율 6', m3.proposedRate, 6);
  eq('P3 상한 초과 플래그', f3.overCap, true);
  eq('P3 상한 대비 +0.75%p', m3.rateGap, 0.75);
  eq('P3 상한 대비 텍스트', m3.rateGapText, '+0.75%p');
  near('P3 법정 상한 월세 131,250', m3.legalMonthly, 131250, 0.01);
  eq('P3 초과 월세 18,750', m3.excessMonthly, 18750);
  eq('P3 초과 총액 450,000', m3.excessTerm, 450000);
  near('P3 최대 보증금 65,714,286', m3.legalDeposit, 65714285.714, 1);
  eq('P3 대출 유지 이자 1,380,000', m3.avoidedInterestAnnual, 1380000);
  eq('P3 월세 인상 연 1,800,000', m3.rentIncreaseAnnual, 1800000);
  eq('P3 대출 연 손해 420,000', m3.netAnnual, 420000);
  eq('P3 총부담 차액 3,600,000', m3.totalDiff, 3600000);
  eq('P3 HUG 보증료 198,800', m3.fees.fee, 198800);
  eq('P3 HUG 요율 0.142', m3.fees.rate, 0.142);
  near('P3 HUG 부채비율 70.71', m3.fees.debtRatio, 70.7071, 0.01);
  eq('P3 HUG 구간 le80', m3.fees.ratioBandId, 'le80');
  eq('P3 HUG 그룹 other', m3.fees.group, 'other');
  eq('P3 HUG 환산보증금 97,692,308', Math.round(m3.fees.convertedDeposit), 97692308);
  eq('P3 HF 참고 56,000', m3.fees.hfFee, 56000);
  eq('P3 SGI 참고 364,000', m3.fees.sgiFee, 364000);
  eq('P3 체크 1/4', m3.chkCount, 1);
  ok('P3 판정 문구', v3.title.indexOf('제안 전환율 6.00% > 법정 상한 5.25%') >= 0, v3.title);
  ok('P3 부제 초과 월세', v3.sub.indexOf('월 18,750원 많습니다') >= 0, v3.sub);
  ok('P3 부제 제10조', v3.sub.indexOf('제10조') >= 0, v3.sub);
  ok('P3 reasons 초과 칩', v3.reasons.some(function (r) { return r.text === '초과 월 18,750원' && r.level === 'bad'; }));
  ok('P3 reasons 기간 칩', v3.reasons.some(function (r) { return r.text === '기간 초과 450,000원'; }));
  ok('P3 finding 초과', hasText(r3.findings, '제안 전환율 6.00% — 법정 상한 5.25% 초과 (+0.75%p)'));
  ok('P3 finding 초과 월세', hasText(r3.findings, '초과 월세 18,750원/월 — 계약기간 24개월 450,000원'));
  ok('P3 finding 최대 보증금', hasText(r3.findings, '보증금을 65,714,286원 이하로'));
  ok('P3 finding 대출 손해', hasText(r3.findings, '대출금리 4.6% 대비 손해 — 연 420,000원'));

  /* ── 8. 방향 하향(보증금→월세) 경계 ── */
  /* 전세 1억을 전부 월세로: 상한 월세 437,500원 */
  var dA = comp({ baseDeposit: 100000000, baseRent: 0, newDeposit: 0, newRent: 400000, loanRate: '' });
  near('D 전액전환 4.8%', dA.metrics.proposedRate, 4.8, 0.001);
  near('D 전액전환 상한 월세 437,500', dA.metrics.legalMonthly, 437500, 0.01);
  eq('D 전액전환 적정', dA.verdict.level, 'good');
  near('D 전액전환 최대 보증금 8,571,429', dA.metrics.legalDeposit, 8571428.571, 1);
  var dB = comp({ baseDeposit: 100000000, baseRent: 0, newDeposit: 0, newRent: 437500, loanRate: '' });
  near('D 상한 경계 5.25%', dB.metrics.proposedRate, 5.25, 0.001);
  eq('D 상한 경계 적정', dB.verdict.level, 'good');
  eq('D 상한 경계 초과 아님', dB.flags.overCap, false);
  var dC = comp({ baseDeposit: 100000000, baseRent: 0, newDeposit: 0, newRent: 437600 });
  near('D 상한 초과 5.25%+', dC.metrics.proposedRate, 5.25, 0.01);
  eq('D 상한 초과 bad', dC.verdict.level, 'bad');
  eq('D 상한 초과 플래그', dC.flags.overCap, true);
  eq('D 상한 초과 월세 100', Math.round(dC.metrics.excessMonthly), 100);
  eq('D 상한 초과 기간 2,400', Math.round(dC.metrics.excessTerm), 2400);
  eq('D 상한 초과 최대 보증금 0', Math.round(dC.metrics.legalDeposit), 0);
  /* 기존 월세 있는 반전세: 보증금 8,000만+월세 10만 → 보증금 5,000만+월세 20만 */
  var dD = comp({ baseDeposit: 80000000, baseRent: 100000, newDeposit: 50000000, newRent: 200000 });
  near('D 기존월세 전환율 4%', dD.metrics.proposedRate, 4, 0.001);
  near('D 기존월세 상한 월세 231,250', dD.metrics.legalMonthly, 231250, 0.01);
  eq('D 기존월세 적정', dD.verdict.level, 'good');
  eq('D 기존월세 여유 31,250', Math.round(dD.metrics.legalMonthly - dD.metrics.newRent), 31250);
  /* 초과: 보증금 5,000만+월세 250,000 → 상한 231,250 → 초과 18,750 */
  var dE = comp({ baseDeposit: 80000000, baseRent: 100000, newDeposit: 50000000, newRent: 250000 });
  near('D 기존월세 초과 전환율 6%', dE.metrics.proposedRate, 6, 0.001);
  eq('D 기존월세 초과 bad', dE.verdict.level, 'bad');
  eq('D 기존월세 초과 월 18,750', Math.round(dE.metrics.excessMonthly), 18750);
  eq('D 기존월세 초과 기간 450,000', Math.round(dE.metrics.excessTerm), 450000);
  /* 기준금리 3.0% → 상한 5.0% */
  var dF = comp({ baseDeposit: 100000000, baseRent: 0, newDeposit: 80000000, newRent: 100000, baseRate: 3.0 });
  near('D 기준금리 3.0 상한 5.0', dF.metrics.capRate, 5, 0.001);
  near('D 기준금리 3.0 전환율 6%', dF.metrics.proposedRate, 6, 0.001);
  eq('D 기준금리 3.0 초과 bad', dF.verdict.level, 'bad');
  eq('D 기준금리 3.0 초과 월 16,667', Math.round(dF.metrics.excessMonthly), 16667);
  /* 10% 한도: 기준금리 9% → 상한 10%, 전환율 10% 이하 적정 */
  var dG = comp({ baseDeposit: 100000000, baseRent: 0, newDeposit: 50000000, newRent: 200000, baseRate: 9, loanRate: '' });
  near('D 기준금리 9 상한 10%', dG.metrics.capRate, 10, 0.001);
  near('D 전환율 4.8% 적정', dG.metrics.proposedRate, 4.8, 0.001);
  eq('D 기준금리 9 적정', dG.verdict.level, 'good');
  near('D 기준금리 9 상한 월세 416,667', dG.metrics.legalMonthly, 416666.67, 1);
  /* 계약 기간 1년 */
  var dH = comp({ baseDeposit: 100000000, baseRent: 0, newDeposit: 70000000, newRent: 150000, term: '12', housePrice: 200000000 });
  eq('D 1년 계약 개월', dH.metrics.termMonths, 12);
  eq('D 1년 계약 일수', dH.metrics.termDays, 365);
  eq('D 1년 초과 총액 225,000', Math.round(dH.metrics.excessTerm), 225000);
  eq('D 1년 HUG 일수 365', dH.metrics.fees.days, 365);
  eq('D 1년 HUG 보증료 67,900', dH.metrics.fees.fee, 67900);
  /* 사용자 지정 기간 */
  var dI = comp({ baseDeposit: 100000000, baseRent: 0, newDeposit: 70000000, newRent: 150000, term: 'custom', termCustom: 36, housePrice: 200000000 });
  eq('D 사용자 지정 36개월', dI.metrics.termMonths, 36);
  eq('D 사용자 지정 일수 1095', dI.metrics.termDays, 1095);
  eq('D 사용자 지정 초과 총액 675,000', Math.round(dI.metrics.excessTerm), 675000);
  eq('D 사용자 지정 HUG 보증료 203,700', dI.metrics.fees.fee, 203700);

  /* 방향 하향 대출금리 비교 */
  /* 전환율 4.8% (보증금 1억→8,000만, 월세 80,000) */
  var dJ = comp({ baseDeposit: 100000000, baseRent: 0, newDeposit: 80000000, newRent: 80000, loanRate: 4.0 });
  near('D 대출4 전환율 4.8%', dJ.metrics.proposedRate, 4.8, 0.001);
  eq('D 대출 4.0% → 전환율 4.8% 높아 주의', dJ.verdict.level, 'warn');
  eq('D 대출 4.0% 라벨', dJ.verdict.label, '주의 (대출금리 대비 손해)');
  eq('D 대출 4.0% 대출 유지 유리 160,000', dJ.metrics.netAnnual, 160000);
  ok('D 대출 4.0% finding', hasText(dJ.findings, '보증금 유지(대출)가 유리'));
  var dK = comp({ baseDeposit: 100000000, baseRent: 0, newDeposit: 70000000, newRent: 150000, loanRate: 7.0 });
  eq('D 대출 7.0% 이면 상한 초과가 우선 bad', dK.verdict.level, 'bad');
  var dK2 = comp({ baseDeposit: 100000000, baseRent: 0, newDeposit: 80000000, newRent: 80000, loanRate: 7.0 });
  eq('D 대출 7.0% 대출 유지가 손해 → good', dK2.verdict.level, 'good');
  eq('D 대출 7.0% 이득 440,000', dK2.metrics.netAnnual, -440000);
  ok('D 대출 7.0% finding', hasText(dK2.findings, '월세 내는 쪽이 유리'));
  var dL = comp({ baseDeposit: 100000000, baseRent: 0, newDeposit: 80000000, newRent: 80000, loanRate: 5.0 });
  near('D 적정 전환율 4.8%', dL.metrics.proposedRate, 4.8, 0.001);
  eq('D 대출 5.0% → 이득 good', dL.verdict.level, 'good');
  eq('D 대출 5.0% 이득 40,000', dL.metrics.netAnnual, -40000);
  ok('D 대출 5.0% finding', hasText(dL.findings, '월세 내는 쪽이 유리'));
  var dM = comp({ baseDeposit: 100000000, baseRent: 0, newDeposit: 80000000, newRent: 80000, loanRate: 4.8 });
  eq('D 대출 4.8% 동일 → good', dM.verdict.level, 'good');
  eq('D 대출 4.8% 손익 0', dM.metrics.netAnnual, 0);
  ok('D 대출 4.8% finding 동일', hasText(dM.findings, '대출금리 4.8%와 같음'));

  /* ── 9. 방향 상향(월세→보증금) ── */
  /* 전환율 6% > 상한 5.25% → 임차인 유리 good */
  var uA = comp({ baseDeposit: 100000000, baseRent: 300000, newDeposit: 140000000, newRent: 100000, loanRate: 4.0 });
  near('U 전환율 6%', uA.metrics.proposedRate, 6, 0.001);
  eq('U 상한 이상 good', uA.verdict.level, 'good');
  eq('U 라벨', uA.verdict.label, '적정 (기준 이상)');
  ok('U 임차인 유리 문구', uA.verdict.title.indexOf('임차인에게 유리') >= 0, uA.verdict.title);
  eq('U 대출 4% 이득 800,000', uA.metrics.netAnnual, -800000);
  eq('U 증액이자 연 1,600,000', uA.metrics.addInterestAnnual, 1600000);
  eq('U 월세 절감 연 2,400,000', uA.metrics.rentSavingAnnual, 2400000);
  near('U 기준 보증금 145,714,286', uA.metrics.legalDeposit, 145714285.71, 1);
  eq('U 과다 보증금 0', uA.metrics.depositOver, 0);
  /* 전환율 5.25% 정확히 → 적정 */
  var uB = comp({ baseDeposit: 100000000, baseRent: 300000, newDeposit: 150000000, newRent: 81250 });
  near('U 상한 일치 5.25%', uB.metrics.proposedRate, 5.25, 0.001);
  eq('U 상한 일치 good', uB.verdict.level, 'good');
  ok('U 상한 일치 문구', uB.verdict.title.indexOf('법정 기준 5.25%') >= 0, uB.verdict.title);
  /* 전환율 4% < 상한, 대출금리 미입력 → 주의 (기준 미달) */
  var uC = comp({ baseDeposit: 100000000, baseRent: 300000, newDeposit: 160000000, newRent: 100000, loanRate: '' });
  near('U 전환율 4%', uC.metrics.proposedRate, 4, 0.001);
  eq('U 대출 미입력 주의', uC.verdict.level, 'warn');
  eq('U 대출 미입력 라벨', uC.verdict.label, '주의 (법정 기준 미달)');
  eq('U loanSet false', uC.flags.loanSet, false);
  eq('U netAnnual null', uC.metrics.netAnnual, null);
  ok('U finding 대출 미입력', hasText(uC.findings, '대출금리 미입력'));
  near('U 기준 보증금 145,714,286 (4%)', uC.metrics.legalDeposit, 145714285.71, 1);
  near('U 과다 보증금 14,285,714', uC.metrics.depositOver, 14285714.29, 1);
  /* 전환율 4% < 상한, 대출 4.6% → 둘 다 warn */
  var uD = comp({ baseDeposit: 100000000, baseRent: 300000, newDeposit: 160000000, newRent: 100000, loanRate: 4.6 });
  eq('U 둘 다 warn', uD.verdict.label, '주의 (기준 미달·대출금리 손해)');
  /* 전환율 6% > 상한, 대출 7% → 대출금리 손해만 warn */
  var uE = comp({ baseDeposit: 100000000, baseRent: 300000, newDeposit: 140000000, newRent: 100000, loanRate: 7.0 });
  near('U 전환율 6% (대출7)', uE.metrics.proposedRate, 6, 0.001);
  eq('U 대출 7% warn', uE.verdict.level, 'warn');
  eq('U 대출 7% 라벨', uE.verdict.label, '주의 (대출금리 대비 손해)');
  eq('U 대출 7% 손해 400,000', uE.metrics.netAnnual, 400000);
  ok('U 대출 7% finding', hasText(uE.findings, '대출금리 7% 대비 손해 — 연 400,000원'));
  /* 상향 계약기간 총부담: 140M + 100k×24 = 2.4M 월세 + 이자 1.6M×2=3.2M → 5.6M vs 기준 300k×24=7.2M → -1.6M */
  eq('U 총부담 기준 7,200,000', uA.metrics.totalBase, 7200000);
  eq('U 총부담 새 조건 5,600,000', uA.metrics.totalNew, 5600000);
  eq('U 총부담 차액 -1,600,000', uA.metrics.totalDiff, -1600000);
  eq('U 대출이자 기간 3,200,000', uA.metrics.loanInterestTerm, 3200000);

  /* ── 10. 전환 아님·변화 없음 ── */
  var nA = comp({ baseDeposit: 100000000, baseRent: 300000, newDeposit: 100000000, newRent: 300000 });
  eq('N 변화 없음 level', nA.verdict.level, 'none');
  eq('N 변화 없음 label', nA.verdict.label, '변화 없음');
  eq('N changed false', nA.flags.changed, false);
  eq('N isConversion false', nA.flags.isConversion, false);
  ok('N finding 변화 없음', hasText(nA.findings, '기준 조건과 새 조건이 같습니다'));
  var nB = comp({ baseDeposit: 100000000, baseRent: 300000, newDeposit: 100000000, newRent: 350000 });
  eq('N 월세만 변경 level', nB.verdict.level, 'info');
  eq('N 월세만 변경 label', nB.verdict.label, '전환 아님');
  ok('N 월세만 변경 제목', nB.verdict.title.indexOf('월세만 바뀌었습니다') >= 0, nB.verdict.title);
  var nC = comp({ baseDeposit: 100000000, baseRent: 300000, newDeposit: 120000000, newRent: 300000 });
  ok('N 보증금만 변경 제목', nC.verdict.title.indexOf('보증금만 바뀌었습니다') >= 0, nC.verdict.title);
  var nD = comp({ baseDeposit: 100000000, baseRent: 300000, newDeposit: 120000000, newRent: 350000 });
  ok('N 같은 방향 증가', nD.verdict.title.indexOf('같은 방향으로 바뀌었습니다') >= 0, nD.verdict.title);
  eq('N 같은 방향 level', nD.verdict.level, 'info');
  var nE = comp({ baseDeposit: 100000000, baseRent: 300000, newDeposit: 80000000, newRent: 200000 });
  ok('N 같은 방향 감소', nE.verdict.title.indexOf('같은 방향으로 바뀌었습니다') >= 0, nE.verdict.title);
  var nF = comp({ baseDeposit: 0, baseRent: 0, newDeposit: 0, newRent: 0 });
  eq('N 입력 없음 level', nF.verdict.level, 'none');
  eq('N 입력 없음 label', nF.verdict.label, '입력 없음');
  ok('N 입력 없음 finding', hasText(nF.findings, '보증금·월세를 입력하면'));
  eq('N 전환 아님 HUG 미가용', comp({ baseDeposit: 100000000, baseRent: 0, newDeposit: 100000000, newRent: 0 }).metrics.fees.available, true);

  /* ── 11. HUG 24칸 요율표 전수 ── */
  (function () {
    var depByBand = { le1: 90000000, le2: 150000000, le5: 300000000, gt5: 600000000 };
    var ratioByBand = { le70: 60, le80: 75, gt80: 90 };
    M.HUG_RATE_ROWS.forEach(function (row) {
      [0, 1, 2].forEach(function (ri) {
        var dep = depByBand[row.band];
        var hv = dep / (ratioByBand[M.HUG_RATIO_BANDS[ri].id] / 100);
        var price = Math.round(hv / 0.9);
        var fx = M.computeFees({
          termMonths: 24, housing: row.group === 'apt' ? 'apartment' : 'officetel',
          newDeposit: dep, newRent: 0, housePrice: price, seniorDebt: 0
        });
        var name = 'HUG칸 ' + row.bandLabel + ' ' + row.groupLabel + ' ' + M.HUG_RATIO_BANDS[ri].label;
        eq(name + ' 요율', fx.rate, row.rates[ri]);
        eq(name + ' 구간', fx.ratioBandId, M.HUG_RATIO_BANDS[ri].id);
        eq(name + ' 보증금구간', fx.depositBandId, row.band);
        eq(name + ' 그룹', fx.group, row.group);
        eq(name + ' 보증료 산식', fx.fee, Math.round(dep * row.rates[ri] / 100 * 730 / 365));
      });
    });
    /* 부채비율 경계: 정확히 70% → le70 · 80% → le80 · 80% 초과 → gt80 */
    var b70 = M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 100000000, newRent: 0, housePrice: Math.round(100000000 / 0.7 / 0.9), seniorDebt: 0 });
    eq('HUG 부채비율 경계 70% → le70', b70.ratioBandId, 'le70');
    var b80 = M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 100000000, newRent: 0, housePrice: Math.round(100000000 / 0.8 / 0.9), seniorDebt: 0 });
    eq('HUG 부채비율 경계 80% → le80', b80.ratioBandId, 'le80');
    var b81 = M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 100000000, newRent: 0, housePrice: Math.round(100000000 / 0.81 / 0.9), seniorDebt: 0 });
    eq('HUG 부채비율 81% → gt80', b81.ratioBandId, 'gt80');
    /* 보증금 구간 경계 1억·2억·5억 */
    eq('HUG 구간 1억 정확히 → le1', M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 100000000, newRent: 0, housePrice: 400000000, seniorDebt: 0 }).depositBandId, 'le1');
    eq('HUG 구간 1억 초과 → le2', M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 100000001, newRent: 0, housePrice: 400000000, seniorDebt: 0 }).depositBandId, 'le2');
    eq('HUG 구간 2억 정확히 → le2', M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 200000000, newRent: 0, housePrice: 500000000, seniorDebt: 0 }).depositBandId, 'le2');
    eq('HUG 구간 2억 초과 → le5', M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 200000001, newRent: 0, housePrice: 500000000, seniorDebt: 0 }).depositBandId, 'le5');
    eq('HUG 구간 5억 정확히 → le5', M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 500000000, newRent: 0, housePrice: 900000000, seniorDebt: 0 }).depositBandId, 'le5');
    eq('HUG 구간 5억 초과 → gt5', M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 500000001, newRent: 0, housePrice: 900000000, seniorDebt: 0 }).depositBandId, 'gt5');
    /* HUG 126% 규칙: 공시가 1.5억 → 주택가격 2.1억 → 보증금 상한 1.89억 */
    var cap126ok = M.computeFees({ termMonths: 24, housing: 'row', newDeposit: 189000000, newRent: 0, housePrice: 210000000, seniorDebt: 0 });
    eq('HUG 126% 이내', cap126ok.withinLimit, true);
    var cap126no = M.computeFees({ termMonths: 24, housing: 'row', newDeposit: 189000001, newRent: 0, housePrice: 210000000, seniorDebt: 0 });
    eq('HUG 126% 초과', cap126no.withinLimit, false);
    eq('HUG 126% 초과 가입 불가', cap126no.eligible, false);
  })();

  /* ── 12. HUG 요건·할증·월세 환산 ── */
  var fA = M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 300000000, newRent: 0, housePrice: 350000000, seniorDebt: 0 });
  eq('HUG 한도 초과(주택가액 315M < 300M? 이내)', fA.withinLimit, true);
  var fB = M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 320000000, newRent: 0, housePrice: 350000000, seniorDebt: 0 });
  eq('HUG 보증한도 초과', fB.withinLimit, false);
  eq('HUG 보증한도 초과 불가', fB.eligible, false);
  ok('HUG 보증한도 초과 라벨', fB.eligibleLabel.indexOf('보증한도') >= 0, fB.eligibleLabel);
  var fC = M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 100000000, newRent: 0, housePrice: 400000000, seniorDebt: 220000000 });
  eq('HUG 선순위 60% 초과 불가', fC.seniorOk, false);
  ok('HUG 선순위 초과 라벨', fC.eligibleLabel.indexOf('선순위채권') >= 0, fC.eligibleLabel);
  var fD = M.computeFees({ termMonths: 24, housing: 'house', newDeposit: 100000000, newRent: 0, housePrice: 300000000, seniorDebt: 150000000 });
  eq('HUG 선순위 50% 할증', fD.surchargeApplied, true);
  eq('HUG 할증 후 110%', fD.surchargeFee, Math.round(fD.fee * 1.1));
  var fE = M.computeFees({ termMonths: 24, housing: 'house', newDeposit: 100000000, newRent: 0, housePrice: 300000000, seniorDebt: 100000000 });
  eq('HUG 선순위 50% 이하 할증 없음', fE.surchargeApplied, false);
  eq('HUG 할증 없음 금액 동일', fE.surchargeFee, fE.fee);
  var fF = M.computeFees({ termMonths: 24, housing: 'officetel', newDeposit: 450000000, newRent: 0, housePrice: 900000000, seniorDebt: 0 });
  eq('HUG 환산 4.5억 ≤ 5억 → all', fF.capLevel, 'all');
  eq('HUG 4.5억 가입 가능', fF.eligible, true);
  var fG = M.computeFees({ termMonths: 24, housing: 'officetel', newDeposit: 550000000, newRent: 0, housePrice: 1100000000, seniorDebt: 0 });
  eq('HUG 환산 5.5억 → capital', fG.capLevel, 'capital');
  ok('HUG 수도권만 라벨', fG.eligibleLabel.indexOf('수도권만 가능') >= 0, fG.eligibleLabel);
  var fH = M.computeFees({ termMonths: 24, housing: 'officetel', newDeposit: 720000000, newRent: 0, housePrice: 1500000000, seniorDebt: 0 });
  eq('HUG 환산 7.2억 → over', fH.capLevel, 'over');
  eq('HUG 환산 7.2억 불가', fH.eligible, false);
  var fI = M.computeFees({ termMonths: 24, housing: 'house', newDeposit: 300000000, newRent: 1000000, housePrice: 900000000, seniorDebt: 0 });
  eq('HUG 월세 환산 6.5%', Math.round(fI.convertedDeposit), 300000000 + Math.round(1000000 * 12 / 0.065));
  eq('HUG 월세 환산 4.846억 → all', fI.capLevel, 'all');
  var fJ = M.computeFees({ termMonths: 24, housing: 'house', newDeposit: 400000000, newRent: 1000000, housePrice: 1200000000, seniorDebt: 0 });
  eq('HUG 월세 환산 5.846억 → capital', fJ.capLevel, 'capital');
  var fK = M.computeFees({ termMonths: 12, housing: 'house', newDeposit: 300000000, newRent: 1500000, housePrice: 900000000, seniorDebt: 0 });
  eq('HUG 월세 환산 5.769억 → capital', fK.capLevel, 'capital');
  var fL = M.computeFees({ termMonths: 6, housing: 'apartment', newDeposit: 100000000, newRent: 0, housePrice: 300000000, seniorDebt: 0 });
  eq('HUG 6개월 계약 기간 미달', fL.eligible, false);
  ok('HUG 6개월 라벨', fL.eligibleLabel.indexOf('1년 미만') >= 0, fL.eligibleLabel);
  var fM = M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 0, newRent: 500000, housePrice: 0, seniorDebt: 0 });
  eq('HUG 시세·보증금 미입력', fM.available, false);
  ok('HUG 미입력 사유', fM.reason.indexOf('미입력') >= 0, fM.reason);
  var fN = M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 100000000, newRent: 0, housePrice: 0, seniorDebt: 0 });
  eq('HUG 시세만 미입력', fN.available, false);
  ok('HUG 시세 미입력 사유', fN.reason.indexOf('주택 시세 미입력') >= 0, fN.reason);
  var fO = M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 100000000, newRent: 0, housePrice: 300000000, seniorDebt: 0 });
  eq('HUG HF LTV 33.3 → 0.04', fO.hfRate, 0.04);
  eq('HUG HF 보증료', fO.hfFee, Math.round(100000000 * 0.0004 * 2));
  eq('HUG SGI 458,000', fO.sgiFee, 458000);
  var fP = M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 280000000, newRent: 0, housePrice: 300000000, seniorDebt: 0 });
  eq('HF LTV 93% → 대상 아님', fP.hfFee, null);
  ok('HF 대상 아님 라벨', fP.hfRate === null, fP.hfRate);
  var fQ = M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 240000000, newRent: 0, housePrice: 300000000, seniorDebt: 0 });
  eq('HF LTV 80% → 0.11', fQ.hfRate, 0.11);
  var fR = M.computeFees({ termMonths: 24, housing: 'apartment', newDeposit: 270000000, newRent: 0, housePrice: 300000000, seniorDebt: 0 });
  eq('HF LTV 90% → 0.18', fR.hfRate, 0.18);

  /* ── 13. 체크리스트 ── */
  var cA = comp({ chk1: false, chk2: false, chk3: false, chk4: false });
  eq('체크 0/4', cA.metrics.chkCount, 0);
  eq('체크 0/4 텍스트', cA.metrics.chkUncheckedText, '전입신고·확정일자·선순위 확인·계약서 특약·영수증');
  eq('체크 0/4 finding warn', findLevel(cA.findings, '계약 전 확인 체크리스트 0/4'), 'warn');
  ok('체크 reason 칩', cA.verdict.reasons.some(function (r) { return r.text === '계약 전 확인 0/4'; }));
  var cB = comp({ chk1: true, chk2: true, chk3: true, chk4: false });
  eq('체크 3/4', cB.metrics.chkCount, 3);
  eq('체크 3/4 미확인', cB.metrics.chkUncheckedText, '계약서 특약·영수증');
  eq('체크 3/4 finding', findLevel(cB.findings, '계약 전 확인 체크리스트 3/4'), 'warn');
  ok('체크 3/4 항목 텍스트', hasText(cB.findings, '전입신고(대항력) · 확정일자(우선변제권)'));

  /* ── 14. 요약 텍스트 ── */
  var sum1 = M.summaryText(r1);
  ok('summary1 헤더', sum1.indexOf('[LeaseRate Guard] 적정 — 전세 1.2억 → 보증금 9,000만·월세 10만 — 오피스텔 · 24개월') === 0, sum1.slice(0, 120));
  ok('summary1 상한', sum1.indexOf('법정 전환율 상한: 5.25% (3.25% + 2% = 5.25% (10% 한도 이내)) · 기준금리 3.25% (2026-11-26 기준)') >= 0);
  ok('summary1 기준 조건', sum1.indexOf('기준 조건: 보증금 120,000,000원 · 월세 0원') >= 0);
  ok('summary1 새 조건', sum1.indexOf('새 조건: 보증금 90,000,000원 · 월세 100,000원 (-30,000,000원 · 월세 +100,000원)') >= 0);
  ok('summary1 전환율', sum1.indexOf('제안 전환율: 4.00% (법정 상한 5.25% 대비 -1.25%p)') >= 0);
  ok('summary1 법정 상한 월세', sum1.indexOf('법정 상한 월세: 131,250원 · 여유 월 31,250원') >= 0);
  ok('summary1 월세 차액', sum1.indexOf('월세 차액: 월 +100,000원 · 연 +1,200,000원 · 계약기간 24개월 +2,400,000원') >= 0);
  ok('summary1 대출', sum1.indexOf('대출금리 4.6% 대비: 연 180,000원 이득 (24개월 360,000원)') >= 0);
  ok('summary1 HUG', sum1.indexOf('HUG 전세반환보증료 예상: 199,800원 (24개월 · 기타 연 0.111% · 부채비율 66.7% · 1억 원 이하)') >= 0);
  ok('summary1 3사', sum1.indexOf('참고 3사: HUG 199,800원 · HF 72,000원 · SGI 468,000원') >= 0);
  ok('summary1 체크', sum1.indexOf('계약 전 확인: 4/4 (모두 확인)') >= 0);
  ok('summary1 판정', sum1.indexOf('판정: 적정 — 적정 — 제안 전환율 4.00% ≤ 법정 상한 5.25%') >= 0, '');
  ok('summary1 면책', sum1.indexOf('참고용 계산기 — 개별 계약은 공인중개사·변호사 등 전문가에게 확인하세요 (2027-01-02)') >= 0);
  var sum2 = M.summaryText(r2);
  ok('summary2 과다보증금', sum2.indexOf('기준보다 11,142,857원 더 냄') >= 0, '');
  ok('summary2 대출 손해', sum2.indexOf('연 260,000원 손해 (24개월 520,000원)') >= 0);
  ok('summary2 체크 미확인', sum2.indexOf('계약 전 확인: 2/4 (미확인: 선순위 확인·계약서 특약·영수증)') >= 0);
  var sum3 = M.summaryText(r3);
  ok('summary3 초과', sum3.indexOf('초과 월 18,750원 (계약기간 450,000원)') >= 0);
  ok('summary3 판정', sum3.indexOf('판정: 법정 상한 초과 — 법정 상한 초과 — 제안 전환율 6.00% > 법정 상한 5.25%') >= 0);
  eq('summary null', M.summaryText(null), '');
  var sumN = M.summaryText(comp({ baseDeposit: 100000000, baseRent: 0, newDeposit: 100000000, newRent: 100000, loanRate: '' }));
  ok('summary 대출 미입력', sumN.indexOf('대출금리: 미입력') >= 0);

  /* ── 15. CSV ── */
  var csv1 = M.csvText(r1);
  ok('csv 헤더', csv1.indexOf('구분,항목,값,단위/메모') === 0);
  ok('csv CRLF', csv1.indexOf('\r\n') > 0);
  ok('csv 이름', csv1.indexOf('기본,이름,"적정 — 전세 1.2억 → 보증금 9,000만·월세 10만",""') >= 0);
  ok('csv 주택유형', csv1.indexOf('기본,주택 유형,"오피스텔"') >= 0);
  ok('csv 기간', csv1.indexOf('기본,계약 기간,24,"개월 · 730일"') >= 0);
  ok('csv 기준금리', csv1.indexOf('기준금리,한국은행 기준금리,3.25,') >= 0);
  ok('csv 시행령 이율', csv1.indexOf('기준금리,시행령 이율,2,') >= 0);
  ok('csv 상한', csv1.indexOf('기준금리,법정 전환율 상한,5.25,') >= 0);
  ok('csv 기준 보증금', csv1.indexOf('기준조건,보증금,120000000,"원"') >= 0);
  ok('csv 새 보증금', csv1.indexOf('새조건,보증금,90000000,"원 · 기준 대비 -30,000,000원"') >= 0);
  ok('csv 방향', csv1.indexOf('전환,방향,"보증금↓·월세↑ (보증금을 월세로 전환)"') >= 0);
  ok('csv 전환율', csv1.indexOf('전환,제안 전환율,4,"% · 상한 대비 -1.25%p · (100000×12)÷30000000"') >= 0);
  ok('csv 법정 상한 월세', csv1.indexOf('전환,법정 상한 월세,131250,') >= 0);
  ok('csv 법정 적정 보증금', csv1.indexOf('전환,법정 적정 보증금,97142857,') >= 0);
  ok('csv 초과 월세', csv1.indexOf('전환,초과 월세,0,"원/월 · 계약기간 0원"') >= 0);
  ok('csv 월세 차액', csv1.indexOf('차액,월세 차액,100000,"원/월 · 새 조건 − 기준 조건"') >= 0);
  ok('csv 연 차액', csv1.indexOf('차액,연 월세 차액,1200000,"원/년"') >= 0);
  ok('csv 총부담 새', csv1.indexOf('차액,계약기간 총부담 새 조건,2400000,"원 · 월세 합계 + 증액 대출이자"') >= 0);
  ok('csv 대출금리', csv1.indexOf('대출,전세대출 금리,4.6,"% · 연이율"') >= 0);
  ok('csv 대출 손익', csv1.indexOf('대출,대출금리 대비 연 손익,-180000,') >= 0);
  ok('csv HUG 보증료', csv1.indexOf('보증료,HUG 보증료 예상,199800,') >= 0);
  ok('csv HUG 가입', csv1.indexOf('보증료,HUG 가입 가능 여부,"가입 가능 — 한도·선순위·보증금 상한 이내"') >= 0);
  ok('csv HF', csv1.indexOf('보증료,HF 일반전세지킴보증 참고,72000,') >= 0);
  ok('csv SGI', csv1.indexOf('보증료,SGI 전세금보장신용보험 참고,468000,') >= 0);
  ok('csv 체크', csv1.indexOf('체크,계약 전 확인 항목,"4/4","모두 확인"') >= 0);
  ok('csv 판정', csv1.indexOf('판정,판정,"적정","적정 — 제안 전환율 4.00% ≤ 법정 상한 5.25%"') >= 0);
  ok('csv 면책', csv1.indexOf('LeaseRate Guard') >= 0);
  var csv3 = M.csvText(r3);
  ok('csv3 초과 월세', csv3.indexOf('전환,초과 월세,18750,"원/월 · 계약기간 450000원"') >= 0);
  ok('csv3 판정', csv3.indexOf('판정,판정,"법정 상한 초과"') >= 0);
  ok('csv3 체크', csv3.indexOf('체크,계약 전 확인 항목,"1/4",') >= 0);
  var csvN = M.csvText(comp({ baseDeposit: 100000000, baseRent: 0, newDeposit: 100000000, newRent: 0 }));
  ok('csv 전환 아님 방향', csvN.indexOf('전환,방향,"전환 아님"') >= 0);
  eq('csv null', M.csvText(null), '');

  /* ── 16. HUG 미입력 시 ── */
  var noFee = comp({ housePrice: 0 });
  eq('시세 미입력 fees.available false', noFee.metrics.fees.available, false);
  eq('시세 미입력 KPI 없음', noFee.metrics.fees.fee, 0);
  ok('시세 미입력 finding', hasText(noFee.findings, '전세보증금 반환보증료 — 주택 시세 미입력'));
  ok('시세 미입력 summary', M.summaryText(noFee).indexOf('HUG 전세반환보증료: 주택 시세 미입력') >= 0);
})();
