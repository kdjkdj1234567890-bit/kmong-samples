/* FireInspect Guard 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__fireTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var G = window.FIRE;
  var T = window.__fireTests = [];

  function ok(name, cond, detail) {
    T.push({ name: name, pass: !!cond, detail: detail == null ? '' : String(detail) });
  }
  function eq(name, actual, expected) {
    ok(name, actual === expected, 'actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected));
  }
  function close(name, actual, expected, tol) {
    var d = Math.abs(actual - expected);
    ok(name, isFinite(actual) && d <= (tol == null ? 0.01 : tol), 'actual=' + actual + ' expected=' + expected);
  }
  function has(arr, v) { return arr.indexOf(v) >= 0; }
  function presetInput(id, today) {
    var p = G.PRESETS.filter(function (x) { return x.id === id; })[0];
    var v = p.v;
    var inp = {
      checkType: v.checkType, use: v.use, area: v.area, floors: v.floors,
      sprinkler: v.sprinkler, hydrant: v.hydrant,
      inspectDate: G.addDays(today || '2026-12-17', v.inspectOffset),
      inspector: v.inspector, planSubmitted: v.planSubmitted, workCompleted: v.workCompleted,
      sameVendor: v.sameVendor, staffDoc: v.staffDoc,
      rows: v.rows, extras: v.extras, today: today || '2026-12-17'
    };
    return inp;
  }
  function oneRow(key, qty, mode, amount, extra) {
    var r = { key: key, qty: qty, mode: mode, condition: 'normal', amount: amount };
    if (extra) Object.keys(extra).forEach(function (k) { r[k] = extra[k]; });
    return { today: '2026-12-17', inspectDate: '2026-12-14', inspector: 'manager', rows: [r] };
  }

  /* ── 로드 ── */
  ok('엔진 전역 로드', !!G && typeof G.compute === 'function');
  eq('버전', G.VERSION, '1.0.0');
  eq('불량 유형 20종', G.DEFECT_ORDER.length, 20);
  eq('프리셋 4종', G.PRESETS.length, 4);
  eq('점검 구분 2종', Object.keys(G.CHECK_TYPES).length, 2);
  eq('실시 주체 3종', Object.keys(G.INSPECTORS).length, 3);
  eq('건물 용도 6종', Object.keys(G.BUILDING_USES).length, 6);
  eq('중대위반 4종', Object.keys(G.CRITICAL_RULES).length, 4);
  eq('작업 조건 4종', Object.keys(G.CONDITIONS).length, 4);
  eq('판정 라벨 적정', G.LEVEL_LABEL.ok, '적정');
  eq('판정 라벨 과다', G.LEVEL_LABEL.bad, '과다청구 의심');
  eq('판정 라벨 즉시', G.LEVEL_LABEL.urgent, '즉시 시정 필요');
  eq('판정 라벨 저가', G.LEVEL_LABEL.under, '저가·누락 의심');
  var missing = G.DEFECT_ORDER.filter(function (k) { return !G.DEFECTS[k]; });
  eq('카탈로그 키 누락 없음', missing.length, 0);
  var badOpt = G.DEFECT_ORDER.filter(function (k) {
    var d = G.DEFECTS[k];
    var opts = Object.keys(d.options);
    if (!opts.length) return true;
    return opts.some(function (o) { return !(d.options[o].min > 0) || !(d.options[o].max >= d.options[o].min); });
  });
  eq('단가 범위 정합성', badOpt.length, 0);
  eq('중대위반 C1 3종', G.DEFECT_ORDER.filter(function (k) { return G.DEFECTS[k].critical === 'C1'; }).length, 3);
  eq('중대위반 C4 2종', G.DEFECT_ORDER.filter(function (k) { return G.DEFECTS[k].critical === 'C4'; }).length, 2);
  eq('도어클로저는 경미+격상', G.DEFECTS.door_closer.critical === null && G.DEFECTS.door_closer.escalate, 'C4');

  /* ── 숫자 ── */
  eq('쉼표 숫자', G.num('1,200,000'), 1200000);
  eq('빈 값 기본', G.num('', 7), 7);
  eq('null 기본', G.num(null, 3), 3);
  eq('클램프 상한', G.clamp(9, 0, 5), 5);
  eq('1만원 단위 반올림', G.roundTo(1149500, 10000), 1150000);
  eq('단위 0 정수 반올림', G.roundTo(100.6, 0), 101);
  close('백분율', G.pctOf(25, 200), 12.5, 0.0001);
  eq('분모 0 백분율', G.pctOf(10, 0), 0);

  /* ── 날짜 ── */
  eq('ISO 파싱', G.parseISO('2026-12-17').y, 2026);
  eq('잘못된 ISO는 null', G.parseISO('2026-13-40'), null);
  eq('없는 날짜는 null', G.isoToDate('2026-02-30'), null);
  eq('하루 더하기', G.addDays('2026-12-31', 1), '2027-01-01');
  eq('주말 넘기기', G.addBusinessDays('2026-12-18', 1), '2026-12-21');
  eq('공휴일 넘기기', G.addBusinessDays('2026-12-24', 1), '2026-12-28');
  eq('15영업일 뒤', G.addBusinessDays('2026-12-14', 15), '2027-01-06');
  eq('관리업자 10영업일', G.addBusinessDays('2026-12-14', 10), '2026-12-29');
  eq('영업일 차이 양수', G.businessDaysBetween('2026-12-17', '2027-01-06'), 12);
  eq('영업일 차이 음수', G.businessDaysBetween('2027-01-06', '2026-12-17'), -12);
  eq('같은 날 0', G.businessDaysBetween('2026-12-17', '2026-12-17'), 0);
  ok('공휴일 집합', !!G.holidaySet()['2026-12-25']);
  eq('공휴일 빼고 계산(주말만)', G.addBusinessDays('2026-12-24', 1, []), '2026-12-25');

  /* ── 종합정밀 대상 ── */
  eq('5,000㎡+스프링클러 대상', G.precisionTarget({ area: 5000, sprinkler: true, use: 'officetel' }).target, true);
  eq('4,999㎡ 비대상', G.precisionTarget({ area: 4999, sprinkler: true, use: 'officetel' }).target, false);
  eq('스프링클러 없으면 비대상', G.precisionTarget({ area: 8000, sprinkler: false, use: 'factory' }).target, false);
  eq('다중이용 2,000㎡ 대상', G.precisionTarget({ area: 2000, use: 'multiuse' }).target, true);
  eq('공공기관 1,000㎡ 대상', G.precisionTarget({ area: 1000, use: 'public', hydrant: true }).target, true);
  eq('아파트 10층은 비대상', G.precisionTarget({ area: 6000, floors: 10, sprinkler: true, use: 'apartment' }).target, false);
  eq('아파트 11층은 대상', G.precisionTarget({ area: 6000, floors: 11, sprinkler: true, use: 'apartment' }).target, true);
  eq('대상 사유 문구', G.precisionTarget({ area: 6200, sprinkler: true, use: 'factory' }).reasons.length, 1);

  /* ── 행 가격 검증 ── */
  var rAtMax = G.priceRow(G.normRow({ key: 'exit_light', qty: 1, mode: 'replace', amount: 200000 }, 0));
  eq('표준 상한과 같으면 적정', rAtMax.level, 'ok');
  eq('표준 상한 값', rAtMax.stdMax, 200000);
  var rOver = G.priceRow(G.normRow({ key: 'door_closer', qty: 1, mode: 'part', amount: 300000 }, 0));
  eq('상한 1.5배는 과다', rOver.level, 'bad');
  eq('과다 금액', rOver.over, 100000);
  close('과다율', rOver.overPct, 50, 0.01);
  ok('심각 표시', rOver.severe);
  var rWarn = G.priceRow(G.normRow({ key: 'hydrant_valve', qty: 1, mode: 'part', amount: 190000 }, 0));
  eq('상한 약 6% 초과는 주의', rWarn.level, 'warn');
  var rUnder = G.priceRow(G.normRow({ key: 'pump_fail', qty: 1, mode: 'part', amount: 300000 }, 0));
  eq('하한 크게 밑돌면 저가', rUnder.level, 'under');
  var rNoAmount = G.priceRow(G.normRow({ key: 'detector_fault', qty: 2, mode: 'part', amount: 0 }, 0));
  eq('견적 0이면 견적 없음', rNoAmount.level, 'none');
  eq('견적 없음 라벨', rNoAmount.levelLabel, '견적 없음');

  var rUn = G.priceRow(G.normRow({ key: 'exit_light', qty: 12, mode: 'replace', amount: 2400000 }, 0));
  ok('부품 가능한데 전면 교체', rUn.unnecessary);
  eq('전면 교체 차액', rUn.savings, 1560000);
  var rJust = G.priceRow(G.normRow({ key: 'exit_light', qty: 12, mode: 'replace', amount: 2400000, justified: true }, 0));
  ok('교체 사유 체크하면 불필요 아님', !rJust.unnecessary);
  var rNoPart = G.priceRow(G.normRow({ key: 'extinguisher_age', qty: 3, mode: 'replace', amount: 180000 }, 0));
  ok('부품 옵션 없으면 불필요 아님', !rNoPart.unnecessary);
  eq('부품 옵션 없는 항목 적정', rNoPart.level, 'ok');

  var rNight = G.priceRow(G.normRow({ key: 'pump_fail', qty: 1, mode: 'part', amount: 2800000, condition: 'night' }, 0));
  eq('야간 가산 상한', rNight.stdMax, 3000000);
  eq('야간 가산 후 적정', rNight.level, 'ok');
  var rBoth = G.priceRow(G.normRow({ key: 'pump_fail', qty: 1, mode: 'part', amount: 3400000, condition: 'both' }, 0));
  eq('고소+야간 상한', rBoth.stdMax, 3375000);
  eq('고소+야간 초과', rBoth.level, 'warn');

  var rUnit = G.priceRow(G.normRow({ key: 'detector_fault', qty: 4, mode: 'part', unitPrice: 50000 }, 0));
  eq('단가×수량 자동', rUnit.amount, 200000);
  eq('수량 정규화', rUnit.qty, 4);
  var rUnknown = G.normRow({ key: 'nope', qty: 1 }, 0);
  eq('모르는 유형은 기타', rUnknown.key, 'extra_line');
  eq('수량 기본 1', G.normRow({ key: 'exit_light' }, 0).qty, 1);
  eq('모드 보정(부품 없으면 교체)', G.normRow({ key: 'extinguisher_age', mode: 'part' }, 0).mode, 'replace');
  eq('모드 보정(없는 모드)', G.normRow({ key: 'exit_light', mode: 'zzz' }, 0).mode, 'part');

  /* ── 프리셋 계산 ── */
  var shop = G.compute(presetInput('shop'));
  eq('상가 견적 총액', shop.totals.quote, 4480000);
  eq('상가 비교 가능 합계', shop.totals.comparable, 4250000);
  eq('상가 표준 상한', shop.totals.stdMax, 3938000);
  eq('상가 초과액', shop.totals.over, 312000);
  close('상가 초과율', shop.totals.overPct, 7.92, 0.02);
  eq('상가 불필요 교체 2건', shop.totals.unnecessary, 2);
  eq('상가 불필요 차액', shop.totals.unnecessaryAmt, 1760000);
  eq('상가 중대위반 0', shop.totals.critical, 0);
  eq('상가 비교불가 항목 2건', shop.extras.length, 2);
  eq('상가 기타 비용 23만', shop.totals.extras, 230000);
  close('상가 기타 비중', shop.totals.extrasPct, 5.13, 0.02);
  eq('상가 종합정밀 대상 아님', shop.eligibility.precision.target, false);
  eq('상가 점검일', shop.deadline.inspectDate, '2026-12-14');
  eq('상가 제출 기한', shop.deadline.submitPlan, '2027-01-06');
  eq('상가 남은 영업일', shop.deadline.left, 12);
  eq('상가 기한 상태 여유', shop.deadline.status, 'safe');
  eq('상가 관리업자 보고일', shop.deadline.toOwner, '2026-12-29');
  eq('상가 판정', G.judge(shop).level, 'bad');
  eq('상가 과태료 노출 0', shop.fineMax, 0);
  eq('상가 잠재 과태료 600만', shop.potentialMax, 6000000);

  var off = G.compute(presetInput('officetel'));
  eq('오피스텔 견적', off.totals.quote, 870000);
  eq('오피스텔 중대위반 0', off.totals.critical, 0);
  eq('오피스텔 불필요 교체 0', off.totals.unnecessary, 0);
  eq('오피스텔 판정', G.judge(off).level, 'ok');
  eq('오피스텔 종합정밀 대상', off.eligibility.precision.target, true);
  eq('오피스텔 제출 완료', off.deadline.status, 'done');
  eq('오피스텔 과태료 0', off.fineMax, 0);
  eq('오피스텔 교체 없어 완료 10일', off.deadline.completeDays, 10);

  var fac = G.compute(presetInput('factory'));
  eq('공장 견적', fac.totals.quote, 15050000);
  eq('공장 중대위반 3건', fac.totals.critical, 3);
  ok('공장 C1 포함', has(fac.totals.criticalKeys, 'pump_fail'));
  ok('공장 C3 포함', has(fac.totals.criticalKeys, 'pipe_closed'));
  eq('공장 불필요 교체 2건', fac.totals.unnecessary, 2);
  eq('공장 표준 상한', fac.totals.stdMax, 13402500);
  eq('공장 초과율(%)', Math.round(fac.totals.overPct), 10);
  eq('공장 제출 기한 경과', fac.deadline.status, 'overdue');
  ok('공장 경과 영업일 20 이상', fac.deadline.overDueDays >= 20, fac.deadline.overDueDays);
  eq('공장 과태료 노출 600만', fac.fineMax, 6000000);
  eq('공장 과태료 3건(중대위반 포함)', fac.fineApplied, 3);
  eq('공장 교체 포함 완료 20일', fac.deadline.completeDays, 20);
  eq('공장 판정', G.judge(fac).level, 'urgent');
  eq('공장 배치확인서 누락', fac.eligibility.staffDocMissing, true);
  var facJ = G.judge(fac);
  ok('공장 진단에 중대위반', facJ.findings.some(function (f) { return f.key === 'critical'; }));
  ok('공장 진단에 기한 경과', facJ.findings.some(function (f) { return f.key === 'deadline' && f.level === 'urgent'; }));
  ok('공장 진단에 불필요 교체', facJ.findings.some(function (f) { return f.key === 'unnecessary'; }));

  var mod = G.compute(presetInput('model'));
  eq('모범 견적', mod.totals.quote, 910000);
  eq('모범 중대위반 0', mod.totals.critical, 0);
  eq('모범 표준 상한 이내', mod.totals.over <= 0, true);
  eq('모범 판정', G.judge(mod).level, 'ok');
  eq('모범 이행 완료', mod.deadline.workCompleted, true);
  eq('모범 점검 주체 소방안전관리자', mod.inspector.id, 'safety');
  eq('모범 관리업자 보고 없음', mod.deadline.toOwner, null);

  /* ── 대상·자격 판정 ── */
  var mism = G.compute({ today: '2026-12-17', inspectDate: '2026-12-14', checkType: 'operation', use: 'factory',
    area: 6000, sprinkler: true, inspector: 'manager', rows: [{ key: 'exit_light', qty: 1, mode: 'part', amount: 40000 }] });
  eq('종합 대상인데 작동점검', mism.eligibility.typeMismatch, true);
  ok('대상 누락 진단', G.judge(mism).findings.some(function (f) { return f.key === 'type_mismatch'; }));
  var over = G.compute({ today: '2026-12-17', inspectDate: '2026-12-14', checkType: 'precision', use: 'retail',
    area: 400, inspector: 'manager', rows: [{ key: 'exit_light', qty: 1, mode: 'part', amount: 40000 }] });
  eq('대상 아닌데 종합점검', over.eligibility.overspec, true);
  var own = G.compute({ today: '2026-12-17', inspectDate: '2026-12-14', checkType: 'precision', use: 'officetel',
    area: 8400, sprinkler: true, inspector: 'owner', rows: [] });
  eq('관계인 종합점검 자격 위반', own.eligibility.inspectorBad, true);
  ok('자격 위반 진단', G.judge(own).findings.some(function (f) { return f.key === 'inspector' && f.level === 'bad'; }));
  eq('지적사항 없으면 지적 0', own.totals.count, 0);

  /* ── 기한 계산 ── */
  var todayCase = G.compute({ today: '2027-01-06', inspectDate: '2026-12-14', inspector: 'manager',
    rows: [{ key: 'exit_light', qty: 1, mode: 'part', amount: 40000 }] });
  eq('오늘 마감', todayCase.deadline.status, 'today');
  var warnCase = G.compute({ today: '2026-12-30', inspectDate: '2026-12-14', inspector: 'manager',
    rows: [{ key: 'exit_light', qty: 1, mode: 'part', amount: 40000 }] });
  eq('D-4는 주의', warnCase.deadline.status, 'warn');
  var submitted = G.compute({ today: '2027-02-01', inspectDate: '2026-12-14', inspector: 'manager', planSubmitted: true,
    planSubmittedDate: '2026-12-20', workCompleted: false,
    rows: [{ key: 'exit_light', qty: 1, mode: 'part', amount: 40000 }] });
  eq('제출 완료면 기한 무관', submitted.deadline.status, 'done');
  eq('제출일 기준 완료기한', submitted.deadline.completeDue, '2026-12-30');
  eq('완료 보고 기한', submitted.deadline.completionReport, '2027-01-09');
  var lateComp = G.compute({ today: '2027-03-01', inspectDate: '2026-12-14', inspector: 'manager', planSubmitted: true,
    planSubmittedDate: '2026-12-20', workCompleted: false,
    rows: [{ key: 'pump_fail', qty: 1, mode: 'replace', amount: 5000000 }] });
  ok('완료기한 경과 표시', lateComp.deadline.completePassed);
  ok('완료 미이행 진단', G.judge(lateComp).findings.some(function (f) { return f.key === 'completion' && f.level === 'urgent'; }));
  var weekendOnly = G.compute({ today: '2026-12-17', inspectDate: '2026-12-24', inspector: 'manager', holidayMode: 'weekend',
    rows: [{ key: 'exit_light', qty: 1, mode: 'part', amount: 40000 }] });
  eq('주말만 제외 모드', weekendOnly.deadline.submitPlan, '2027-01-14');

  /* ── 진단 메시지 ── */
  var shopF = G.judge(shop).findings;
  ok('상가 진단에 과다', shopF.some(function (f) { return f.key === 'quote_over' && f.level === 'warn'; }));
  ok('상가 진단에 불필요', shopF.some(function (f) { return f.key === 'unnecessary' && f.level === 'bad'; }));
  ok('상가 진단에 같은 업체', shopF.some(function (f) { return f.key === 'same_vendor'; }));
  ok('상가 진단에 기타 비용', shopF.some(function (f) { return f.key === 'extras'; }));
  ok('상가 진단에 기한 여유', shopF.some(function (f) { return f.key === 'deadline' && f.level === 'ok'; }));
  var modF = G.judge(mod).findings;
  ok('모범은 불필요 교체 진단 없음', !modF.some(function (f) { return f.key === 'unnecessary'; }));
  ok('모범은 같은 업체 진단 없음', !modF.some(function (f) { return f.key === 'same_vendor'; }));
  ok('모범은 이행 완료 진단', modF.some(function (f) { return f.key === 'completion' && f.level === 'ok'; }));

  /* ── 과태료 ── */
  eq('과태료 3종', shop.fines.length, 3);
  eq('보고 미제출 상태', shop.fines[0].status, '기한 내 제출 필요');
  eq('중대위반 없으면 해당 없음', shop.fines[2].status, '해당 없음');
  eq('공장 중대위반 미조치', fac.fines[2].status, '조치 전');
  ok('공장 과태료 순위', G.judge(fac).findings.some(function (f) { return f.key === 'fine'; }));
  eq('중대위반 과태료 상한 없음', fac.fines[2].max, null);

  /* ── 시나리오 ── */
  var sc = G.scenarios(presetInput('shop'));
  eq('시나리오 4종', sc.length, 4);
  eq('시나리오 첫째 부품 하한', sc[0].id, 'part_min');
  eq('시나리오 업체 견적', sc[2].total, 4480000);
  ok('부품 하한 < 부품 상한', sc[0].total < sc[1].total, sc[0].total + '/' + sc[1].total);
  ok('업체 견적 < 전면 교체 상한', sc[2].total < sc[3].total, sc[2].total + '/' + sc[3].total);
  eq('업체 견적 차이 0', sc[2].diff, 0);
  var scDiff = sc.map(function (s) { return s.total - s.diff; });
  ok('차이 계산 일관', scDiff.every(function (v) { return v === Math.round(shop.totals.quote); }), scDiff.join(','));

  /* ── 프리셋 정합성 ── */
  G.PRESETS.forEach(function (p) {
    ok('프리셋 ' + p.id + ' 불량키 존재', p.v.rows.every(function (r) { return !!G.DEFECTS[r.key]; }));
    ok('프리셋 ' + p.id + ' 견적 방식 존재', p.v.rows.every(function (r) { return !!G.DEFECTS[r.key].options[r.mode]; }));
    ok('프리셋 ' + p.id + ' 금액 양수', p.v.rows.every(function (r) { return r.amount > 0; }));
    ok('프리셋 ' + p.id + ' 수량 양수', p.v.rows.every(function (r) { return r.qty > 0; }));
  });
  eq('첫 프리셋 상가', G.PRESETS[0].id, 'shop');

  /* ── 기타 ── */
  var onlyExtras = G.compute({ today: '2026-12-17', inspectDate: '2026-12-14', inspector: 'manager',
    rows: [], extras: [{ label: '출장비', amount: 200000 }] });
  eq('행 없으면 견적 없음 0', onlyExtras.totals.count, 0);
  eq('행 없어도 기타 비용 합계', onlyExtras.totals.quote, 200000);
  eq('행 없으면 기타 100%', Math.round(onlyExtras.totals.extrasPct), 100);
  ok('비교 불가 진단', G.judge(onlyExtras).findings.some(function (f) { return f.key === 'quote_over'; }));
  var empty = G.compute({});
  eq('빈 입력도 계산', typeof empty.totals.quote, 'number');
  eq('빈 입력 중대위반 0', empty.totals.critical, 0);
  eq('조건 없는 행은 보통', G.normRow({ key: 'exit_light' }, 0).condition, 'normal');
  eq('합계 정수', shop.totals.quote % 1, 0);
})();
