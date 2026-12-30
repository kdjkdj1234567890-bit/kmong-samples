/* CareBill Guard 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__cbgTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var M = window.CBG;
  var T = window.__cbgTests = [];
  var TODAY = '2026-12-30';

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
      preset: null, today: TODAY, name: '테스트 청구서', careType: 'hospital', days: 30, decile: 4,
      over120: false, patientClass: 'mid', copay: 532710,
      caregiver: 0, meal: 0, room: 0, supplies: 0, other: 0, annualPaid: 0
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
  eq('YEAR', M.YEAR, 2026);
  eq('SHARE_WARN_PCT', M.SHARE_WARN_PCT, 60);
  eq('COPAY_OVER_RATIO', M.COPAY_OVER_RATIO, 1.15);
  eq('COPAY_UNDER_RATIO', M.COPAY_UNDER_RATIO, 0.85);
  eq('MAX_DAYS', M.MAX_DAYS, 31);
  eq('MIN_DAYS', M.MIN_DAYS, 1);
  eq('DECILE_COUNT', M.DECILE_COUNT, 10);
  eq('HOSPITAL_MEAL_PRICE', M.HOSPITAL_MEAL_PRICE, 5150);
  eq('HOSPITAL_MEAL_COUNT', M.HOSPITAL_MEAL_COUNT, 3);
  eq('HOSPITAL_COPAY_RATE', M.HOSPITAL_COPAY_RATE, 0.20);
  eq('HOSPITAL_OPTION_RATE', M.HOSPITAL_OPTION_RATE, 0.40);
  eq('LTC_COPAY_RATE', M.LTC_COPAY_RATE, 0.20);
  eq('CAPS length 10', M.CAPS.length, 10);
  eq('CAPS 1분위', M.CAPS[0], 900000);
  eq('CAPS 2분위', M.CAPS[1], 1120000);
  eq('CAPS 3분위', M.CAPS[2], 1120000);
  eq('CAPS 4분위', M.CAPS[3], 1730000);
  eq('CAPS 5분위', M.CAPS[4], 1730000);
  eq('CAPS 6분위', M.CAPS[5], 3260000);
  eq('CAPS 7분위', M.CAPS[6], 3260000);
  eq('CAPS 8분위', M.CAPS[7], 4460000);
  eq('CAPS 9분위', M.CAPS[8], 5360000);
  eq('CAPS 10분위', M.CAPS[9], 8430000);
  eq('CAPS_120 1분위', M.CAPS_120[0], 1430000);
  eq('CAPS_120 2분위', M.CAPS_120[1], 1810000);
  eq('CAPS_120 4분위', M.CAPS_120[3], 2450000);
  eq('CAPS_120 6분위', M.CAPS_120[5], 4040000);
  eq('CAPS_120 8분위', M.CAPS_120[7], 5800000);
  eq('CAPS_120 9분위', M.CAPS_120[8], 6980000);
  eq('CAPS_120 10분위', M.CAPS_120[9], 10960000);
  eq('CAPS_2025 1분위', M.CAPS_2025[0], 890000);
  eq('CAPS_2025 10분위', M.CAPS_2025[9], 8260000);
  eq('CAP_BANDS 7단계', M.CAP_BANDS.length, 7);
  eq('CAP_REF_ROWS 7행', M.CAP_REF_ROWS.length, 7);
  eq('ITEM_REF_ROWS 7행', M.ITEM_REF_ROWS.length, 7);
  eq('CARE_TYPES 6종', M.CARE_TYPES.length, 6);
  eq('CLASSES 5종', M.CLASSES.length, 5);
  eq('PRESETS 3종', M.PRESETS.length, 3);
  eq('LTC_REDUCTION 4종', M.LTC_REDUCTION.length, 4);
  eq('ITEM_KEYS 4종', M.ITEM_KEYS.join(','), 'caregiver,meal,room,supplies');
  eq('요양병원 첫 유형', M.CARE_TYPES[0].id, 'hospital');
  eq('장기요양 5등급 마지막', M.CARE_TYPES[5].id, 'ltc5');
  eq('의료최고도 일당', M.CLASSES[0].daily, 71110);
  eq('의료고도 일당', M.CLASSES[1].daily, 61400);
  eq('의료중도 일당', M.CLASSES[2].daily, 50160);
  eq('의료경도 일당', M.CLASSES[3].daily, 48030);
  eq('선택입원군 일당', M.CLASSES[4].daily, 31980);
  eq('선택입원군 본인부담률', M.CLASSES[4].rate, 0.40);
  eq('장기요양 1등급', M.LTC_DAILY[1], 93070);
  eq('장기요양 2등급', M.LTC_DAILY[2], 86340);
  eq('장기요양 3등급', M.LTC_DAILY[3], 81540);
  eq('장기요양 5등급', M.LTC_DAILY[5], 81540);

  /* ── 2. 유틸 ── */
  eq('fmt 1234567', M.fmt(1234567), '1,234,567');
  eq('fmt 0', M.fmt(0), '0');
  eq('fmtDec 42.234', M.fmtDec(42.234, 1), '42.2');
eq('fmtDec 42.26', M.fmtDec(42.26, 1), '42.3');
  eq('fmtDec 1234.5', M.fmtDec(1234.56, 1), '1,234.6');
  eq('pct 0.422', M.pct(0.422, 1), '42.2%');
  eq('signed +', M.signed(92710), '+92,710');
  eq('signed -', M.signed(-34000), '-34,000');
  eq('signed 0', M.signed(0), '0');
  eq('num 콤마', M.num('1,234,567'), 1234567);
  eq('num 원', M.num('532,710원'), 532710);
  eq('num 빈값', M.num(''), 0);
  eq('num 문자', M.num('abc'), 0);
  eq('clamp', M.clamp(40, 1, 31), 31);
  eq('round1', M.round1(42.25), 42.3);

  /* ── 3. 소득분위·상한액 ── */
  eq('capForDecile 1', M.capForDecile(1, false), 900000);
  eq('capForDecile 3', M.capForDecile(3, false), 1120000);
  eq('capForDecile 5', M.capForDecile(5, false), 1730000);
  eq('capForDecile 7', M.capForDecile(7, false), 3260000);
  eq('capForDecile 10', M.capForDecile(10, false), 8430000);
  eq('capForDecile 120일 1', M.capForDecile(1, true), 1430000);
  eq('capForDecile 120일 10', M.capForDecile(10, true), 10960000);
  eq('capForDecile 0 → 1분위', M.capForDecile(0, false), 900000);
  eq('capForDecile 99 → 10분위', M.capForDecile(99, false), 8430000);
  eq('bandForDecile 1', M.bandForDecile(1).label, '1분위');
  eq('bandForDecile 3', M.bandForDecile(3).label, '2~3분위');
  eq('bandForDecile 4', M.bandForDecile(4).label, '4~5분위');
  eq('bandForDecile 8', M.bandForDecile(8).label, '8분위');
  eq('bandForDecile 10', M.bandForDecile(10).label, '10분위');
  eq('decileLabel 1', M.decileLabel(1), '1분위 (1분위 · 2026 상한 900,000원 · 120일 초과 1,430,000원)');
  eq('decileLabel 10', M.decileLabel(10), '10분위 (10분위 · 2026 상한 8,430,000원 · 120일 초과 10,960,000원)');
  ok('decileOptionLabel 4', M.decileOptionLabel(4) === '4분위 — 일반 1,730,000원 / 요양병원 120일 초과 2,450,000원', M.decileOptionLabel(4));

  /* ── 4. 급여 기준치 (2026 수가) ── */
  var r1 = M.copayReference({ careType: 'hospital', patientClass: 'top', days: 30 });
  eq('최고도 30일 기준치', r1.expected, 658410);
  eq('최고도 진료비 부분', r1.treatment, 426660);
  eq('최고도 식대 부분', r1.meal, 231750);
  var r2 = M.copayReference({ careType: 'hospital', patientClass: 'high', days: 30 });
  eq('고도 30일 기준치', r2.expected, 600150);
  var r3 = M.copayReference({ careType: 'hospital', patientClass: 'mid', days: 30 });
  eq('중도 30일 기준치', r3.expected, 532710);
  var r4 = M.copayReference({ careType: 'hospital', patientClass: 'low', days: 30 });
  eq('경도 30일 기준치', r4.expected, 519930);
  var r5 = M.copayReference({ careType: 'hospital', patientClass: 'option', days: 30 });
  eq('선택입원군 30일 기준치', r5.expected, 615510);
  eq('선택입원군 진료비 40%', r5.treatment, 383760);
  var r6 = M.copayReference({ careType: 'hospital', patientClass: 'mid', days: 31 });
  eq('중도 31일 진료비', r6.treatment, 310992);
  eq('중도 31일 식대', r6.meal, 239475);
  eq('중도 31일 기준치', r6.expected, 550467);
  var r7 = M.copayReference({ careType: 'hospital', patientClass: 'mid', days: 1 });
  eq('중도 1일 진료비', r7.treatment, 10032);
  eq('중도 1일 식대', r7.meal, 7725);
  var l1 = M.copayReference({ careType: 'ltc1', days: 30 });
  eq('장기요양 1등급 30일', l1.expected, 558420);
  var l3 = M.copayReference({ careType: 'ltc3', days: 30 });
  eq('장기요양 3등급 30일', l3.expected, 489240);
  var l5 = M.copayReference({ careType: 'ltc5', days: 31 });
  eq('장기요양 5등급 31일', l5.expected, 505548);
  eq('장기요양 기준치 식대 0', l3.meal, 0);
  eq('장기요양 kind', l3.kind, 'ltc');
  eq('요양병원 kind', r3.kind, 'hospital');

  /* ── 5. 항목별 판정 경계 ── */
  function judge(amount, days, item, isH) { return M.judgeItemAmount(amount, days, item, isH); }
  eq('간병비 0 → 해당 없음', judge(0, 30, 'caregiver', true).level, 'none');
  eq('간병비 일 37,000 적정', judge(1110000, 30, 'caregiver', true).level, 'ok');
  eq('간병비 일 37,010 주의', judge(1110300, 30, 'caregiver', true).level, 'warn');
  eq('간병비 일 74,000 주의', judge(2220000, 30, 'caregiver', true).level, 'warn');
  eq('간병비 일 74,010 과다', judge(2220300, 30, 'caregiver', true).level, 'bad');
  eq('간병비 일당 계산', judge(1200000, 30, 'caregiver', true).daily, 40000);
  eq('간병비 과다 초과분', judge(2220300, 30, 'caregiver', true).excess, 300);
  eq('간병비 과다 비율', judge(2700000, 30, 'caregiver', true).overPct, 121.6);
  eq('식대 27,000 적정', judge(810000, 30, 'meal', true).level, 'ok');
  eq('식대 27,010 주의', judge(810300, 30, 'meal', true).level, 'warn');
  eq('식대 36,000 주의', judge(1080000, 30, 'meal', true).level, 'warn');
  eq('식대 36,010 과다', judge(1080300, 30, 'meal', true).level, 'bad');
  eq('상급병실 40,000 적정', judge(1200000, 30, 'room', true).level, 'ok');
  eq('상급병실 40,010 주의', judge(1200300, 30, 'room', true).level, 'warn');
  eq('상급병실 80,000 주의', judge(2400000, 30, 'room', true).level, 'warn');
  eq('상급병실 80,010 과다', judge(2400300, 30, 'room', true).level, 'bad');
  eq('소모품 8,000 적정', judge(240000, 30, 'supplies', true).level, 'ok');
  eq('소모품 8,010 주의', judge(240300, 30, 'supplies', true).level, 'warn');
  eq('소모품 12,000 주의', judge(360000, 30, 'supplies', true).level, 'warn');
  eq('소모품 12,010 과다', judge(360300, 30, 'supplies', true).level, 'bad');
  eq('요양원 간병비 0 없음', judge(0, 30, 'caregiver', false).level, 'none');
  eq('요양원 간병비 10,000 주의', judge(300000, 30, 'caregiver', false).level, 'warn');
  eq('요양원 간병비 10,010 과다', judge(300300, 30, 'caregiver', false).level, 'bad');
  eq('요양원 식사재료비 10,500 적정', judge(315000, 30, 'meal', false).level, 'ok');
  eq('요양원 식사재료비 10,510 주의', judge(315300, 30, 'meal', false).level, 'warn');
  eq('요양원 식사재료비 12,900 주의', judge(387000, 30, 'meal', false).level, 'warn');
  eq('요양원 식사재료비 12,910 과다', judge(387300, 30, 'meal', false).level, 'bad');
  eq('요양원 상급침실 6,667 적정', judge(200010, 30, 'room', false).level, 'ok');
  eq('요양원 상급침실 6,670 주의', judge(200100, 30, 'room', false).level, 'warn');
  eq('요양원 상급침실 20,000 주의', judge(600000, 30, 'room', false).level, 'warn');
  eq('요양원 상급침실 20,010 과다', judge(600300, 30, 'room', false).level, 'bad');
  ok('간병비 판정 라벨', judge(2700000, 30, 'caregiver', true).label === '과다', judge(2700000, 30, 'caregiver', true).label);
  ok('간병비 적정 라벨', judge(600000, 30, 'caregiver', true).label === '적정');
  ok('간병비 주의 라벨', judge(1200000, 30, 'caregiver', true).label === '주의');
  ok('없음 라벨', judge(0, 30, 'meal', true).label === '해당 없음');
  ok('기준 문구 간병', judge(1, 30, 'caregiver', true).ref.indexOf('공동간병') >= 0);
  ok('기준 출처 간병', judge(1, 30, 'caregiver', true).src.indexOf('실태조사') >= 0);
  ok('기준 출처 상급병실', judge(1, 30, 'room', true).src.indexOf('심사평가원') >= 0);
  ok('기준 출처 요양원 식대', judge(1, 30, 'meal', false).src.indexOf('장기요양기관') >= 0);
  near('bandsFor 병원', M.bandsFor('room', true).okMax, 40000);
  near('bandsFor 시설', M.bandsFor('room', false).okMax, 6667);

  /* ── 6. 입력 정규화 ── */
  var n1 = M.normalize({ days: 0 });
  eq('일수 0 → 30', n1.days, 30);
  var n2 = M.normalize({ days: 45 });
  eq('일수 45 → 31', n2.days, 31);
  var n3 = M.normalize({ days: -3 });
  eq('일수 -3 → 1', n3.days, 1);
  var n4 = M.normalize({ days: 15 });
  eq('일수 15 유지', n4.days, 15);
  var n5 = M.normalize({ decile: 0 });
  eq('분위 0 → 4', n5.decile, 4);
  var n6 = M.normalize({ decile: 11 });
  eq('분위 11 → 10', n6.decile, 10);
  var n7 = M.normalize({ careType: 'zzz' });
  eq('유형 오류 → 요양병원', n7.careType, 'hospital');
  var n8 = M.normalize({ patientClass: 'zzz' });
  eq('환자군 오류 → 의료중도', n8.patientClass, 'mid');
  var n9 = M.normalize({ copay: -5000 });
  eq('금액 음수 → 0', n9.copay, 0);
  var n10 = M.normalize({ copay: 1e12 });
  eq('금액 상한', n10.copay, M.MAX_MONEY);
  var n11 = M.normalize({ name: '   ' });
  eq('이름 공백 → 기본', n11.name, '요양 청구서');
  var n12 = M.normalize({ name: '가'.repeat(80) });
  eq('이름 60자 제한', n12.name.length, 60);
  var n13 = M.normalize({ careType: 'ltc2', over120: true });
  eq('요양시설은 120일 초과 해제', n13.over120, false);
  var n14 = M.normalize({ careType: 'hospital', over120: true });
  eq('요양병원 120일 초과 유지', n14.over120, true);
  var n15 = M.normalize({ copay: '구백' });
  eq('금액 문자 → 0', n15.copay, 0);

  /* ── 7. 프리셋 ① 적정 (장기요양 3등급) ── */
  var p1 = M.presetInput('fair');
  eq('프리셋1 유형', p1.careType, 'ltc3');
  eq('프리셋1 일수', p1.days, 30);
  eq('프리셋1 급여', p1.copay, 489240);
  eq('프리셋1 식대', p1.meal, 207000);
  eq('프리셋1 기저귀', p1.supplies, 150000);
  eq('프리셋1 간병비', p1.caregiver, 0);
  var p1r = presetComp('fair');
  eq('프리셋1 판정', p1r.verdict.label, '적정');
  eq('프리셋1 비급여 합계', p1r.metrics.nonBenefit, 357000);
  eq('프리셋1 총액', p1r.metrics.total, 846240);
  eq('프리셋1 비중', p1r.metrics.sharePct, 42.2);
  eq('프리셋1 일당 비급여', p1r.metrics.perDayNonBenefit, 11900);
  eq('프리셋1 기준치', p1r.metrics.copayRef, 489240);
  eq('프리셋1 급여 비율', p1r.metrics.copayRatioPct, 100);
  eq('프리셋1 연간 합산', p1r.metrics.eligibleAnnual, 1500000);
  eq('프리셋1 상한액', p1r.metrics.cap, 1730000);
  eq('프리셋1 상한 사용률', p1r.metrics.capUsagePct, 86.7);
  eq('프리셋1 환급', p1r.metrics.refund, 0);
  eq('프리셋1 실질 부담', p1r.metrics.finalBurden, 846240);
  eq('프리셋1 간병 판정', p1r.metrics.items.caregiver.level, 'none');
  eq('프리셋1 식대 판정', p1r.metrics.items.meal.level, 'ok');
  eq('프리셋1 기저귀 판정', p1r.metrics.items.supplies.level, 'ok');
  eq('프리셋1 과다 없음', p1r.flags.over, false);
  eq('프리셋1 주의 없음', p1r.flags.warn, false);
  ok('프리셋1 제목', p1r.verdict.title === '적정 — 비급여 비중 42.2%', p1r.verdict.title);
  ok('프리셋1 부제', p1r.verdict.sub.indexOf('월 청구액 846,240원 (급여 489,240원 + 비급여 357,000원)') >= 0, p1r.verdict.sub);

  /* ── 8. 프리셋 ② 주의 (요양병원 공동간병) ── */
  var p2 = M.presetInput('caution');
  eq('프리셋2 유형', p2.careType, 'hospital');
  eq('프리셋2 120일 초과', p2.over120, true);
  var p2r = presetComp('caution');
  eq('프리셋2 판정', p2r.verdict.label, '주의');
  eq('프리셋2 총액', p2r.metrics.total, 2022710);
  eq('프리셋2 급여', p2r.metrics.copay, 532710);
  eq('프리셋2 비급여', p2r.metrics.nonBenefit, 1490000);
  eq('프리셋2 비중', p2r.metrics.sharePct, 73.7);
  eq('프리셋2 간병 주의', p2r.metrics.items.caregiver.level, 'warn');
  eq('프리셋2 120일 상한', p2r.metrics.cap, 4040000);
  eq('프리셋2 일반 상한', p2r.metrics.capBase, 3260000);
  eq('프리셋2 연간 합산', p2r.metrics.eligibleAnnual, 4132710);
  eq('프리셋2 환급', p2r.metrics.refund, 92710);
  eq('프리셋2 실질 부담', p2r.metrics.finalBurden, 1930000);
  ok('프리셋2 제목', p2r.verdict.title.indexOf('간병비 주의') >= 0 && p2r.verdict.title.indexOf('비급여 비중 73.7%') >= 0, p2r.verdict.title);
  eq('프리셋2 120일 적용', p2r.flags.over120Applied, true);
  ok('프리셋2 120일 진단', hasText(p2r.findings, '요양병원 120일 초과 입원 — 2026 상한액 상향 적용'));

  /* ── 9. 프리셋 ③ 과다청구 의심 ── */
  var p3r = presetComp('over');
  eq('프리셋3 판정', p3r.verdict.label, '과다청구 의심');
  eq('프리셋3 과다 개수', p3r.flags.badCount, 4);
  eq('프리셋3 총액', p3r.metrics.total, 8250150);
  eq('프리셋3 비중', p3r.metrics.sharePct, 92.7);
  eq('프리셋3 간병 과다', p3r.metrics.items.caregiver.level, 'bad');
  eq('프리셋3 식대 과다', p3r.metrics.items.meal.level, 'bad');
  eq('프리셋3 병실 과다', p3r.metrics.items.room.level, 'bad');
  eq('프리셋3 소모품 과다', p3r.metrics.items.supplies.level, 'bad');
  eq('프리셋3 간병 초과분', p3r.metrics.items.caregiver.excess, 480000);
  eq('프리셋3 식대 초과분', p3r.metrics.items.meal.excess, 120000);
  eq('프리셋3 병실 초과분', p3r.metrics.items.room.excess, 600000);
  eq('프리셋3 소모품 초과분', p3r.metrics.items.supplies.excess, 90000);
  eq('프리셋3 환급', p3r.metrics.refund, 870150);
  eq('프리셋3 실질 부담', p3r.metrics.finalBurden, 7380000);
  ok('프리셋3 제목', p3r.verdict.title === '과다청구 의심 — 과다 항목 4개 (간병비·식대·상급병실·기저귀)', p3r.verdict.title);
  ok('프리셋3 상급병실 누수 진단', hasText(p3r.findings, '상급병실료 누수 점검'));
  ok('프리셋3 소모품 누수 진단', hasText(p3r.findings, '비급여 소모품 누수 점검'));
  ok('프리셋3 간병 과다 진단', findLevel(p3r.findings, '간병비 과다') === 'bad', findLevel(p3r.findings, '간병비 과다'));

  /* ── 10. 판정 규칙 ── */
  var a1 = comp({ copay: 532710, caregiver: 0, meal: 0, room: 0, supplies: 0, other: 0 });
  eq('급여만 있으면 적정', a1.verdict.label, '적정');
  eq('급여만 비중 0', a1.metrics.sharePct, 0);
  var a2 = comp({ copay: 0, caregiver: 300000, meal: 0 });
  eq('급여 0 비중 100% 주의', a2.verdict.label, '주의');
  eq('급여 0 비중 100', a2.metrics.sharePct, 100);
  var a3 = comp({ copay: 0, caregiver: 0 });
  eq('전부 0 → 입력 대기', a3.verdict.label, '입력 대기');
  eq('입력 대기 제목', a3.verdict.title, '입력 대기 — 청구서 금액을 넣어 주세요');
  eq('입력 대기 이유 0', a3.verdict.reasons.length, 0);
  var a4 = comp({ copay: 700000 });
  eq('급여 15% 초과 주의', a4.verdict.label, '주의');
  eq('급여 131.4%', a4.metrics.copayRatioPct, 131.4);
  var a5 = comp({ copay: 600000 });
  eq('급여 112.6% 적정(15% 이내)', a5.verdict.label, '적정');
  eq('급여 112.6 비율', a5.metrics.copayRatioPct, 112.6);
  var a6 = comp({ copay: 400000 });
  eq('급여 75.1% 적정', a6.verdict.label, '적정');
  eq('급여 과소 flag', a6.flags.copayUnder, true);
  ok('급여 과소 진단 info', findLevel(a6.findings, '급여 본인부담금이 2026 기준치보다') === 'info', findLevel(a6.findings, '급여 본인부담금이 2026 기준치보다'));
  var a7 = comp({ copay: 700000 });
  ok('급여 초과 진단 warn', findLevel(a7.findings, '급여 본인부담금이 2026 기준치보다') === 'warn');
  var a8 = comp({ meal: 600000, copay: 800000 });
  eq('비중 42.9 + 급여 과다 → 주의', a8.verdict.label, '주의');
  var a9 = comp({ supplies: 400000 });
  eq('소모품 과다 → 과다청구', a9.verdict.label, '과다청구 의심');
  eq('소모품 과다 비중', a9.metrics.sharePct, 42.9);

  /* ── 11. 상한제 계산 ── */
  var c1 = comp({ decile: 1, annualPaid: 2000000 });
  eq('1분위 상한', c1.metrics.cap, 900000);
  eq('1분위 환급', c1.metrics.refund, 1632710);
  eq('1분위 실질 부담', c1.metrics.finalBurden, 0);
  var c2 = comp({ decile: 10, annualPaid: 3000000 });
  eq('10분위 상한', c2.metrics.cap, 8430000);
  eq('10분위 환급 0', c2.metrics.refund, 0);
  eq('10분위 사용률', c2.metrics.capUsagePct, 41.9);
  var c3 = comp({ decile: 4, over120: true, annualPaid: 2000000 });
  eq('120일 초과 상한', c3.metrics.cap, 2450000);
  eq('120일 초과 합산', c3.metrics.eligibleAnnual, 2532710);
  eq('120일 초과 환급', c3.metrics.refund, 82710);
  var c4 = comp({ careType: 'ltc3', decile: 2, annualPaid: 1500000 });
  eq('요양시설 합산은 누적만', c4.metrics.eligibleAnnual, 1500000);
  eq('요양시설 상한', c4.metrics.cap, 1120000);
  eq('요양시설 환급', c4.metrics.refund, 380000);
  ok('요양시설 상한제 제외 진단', hasText(c4.findings, '장기요양 시설급여 본인부담은 건강보험 본인부담상한제 합산 제외'));
  var c5 = comp({ decile: 6, annualPaid: 0, copay: 0, caregiver: 1000000 });
  eq('합산 0이면 환급 0', c5.metrics.refund, 0);
  eq('합산 0 상한 사용률', c5.metrics.capUsagePct, 0);

  /* ── 12. 진단 문구 ── */
  var d1 = comp({ caregiver: 1200000, supplies: 240000, other: 50000 });
  ok('간병 진단 포함', hasText(d1.findings, '간병비 점검 — 월 1,200,000원'));
  ok('기타 비급여 진단', hasText(d1.findings, '기타 비급여 50,000원'));
  ok('비급여 합산 제외 진단', hasText(d1.findings, '본인부담상한제 합산 제외'));
  ok('60% 기준 진단', hasText(d1.findings, '비급여 비중'));
  ok('실질 최종 부담 진단', hasText(d1.findings, '실질 최종 부담액'));
  var d2 = comp({ careType: 'ltc3', caregiver: 300000 });
  ok('요양원 간병 진단', hasText(d2.findings, '요양원 돌봄(요양보호사)은 장기요양 시설급여에 포함'));
  var d3 = comp({ meal: 1500000 });
  ok('식대 중복 확인 진단', hasText(d3.findings, '식대 비급여 점검'));
  var d4 = comp({});
  ok('간병 0 요양병원 안내', hasText(d4.findings, '간병비 없음'));
  ok('환급 없음 진단', hasText(d4.findings, '본인부담상한제 예상 환급 없음'));
  var d5 = comp({ decile: 10, annualPaid: 9000000 });
  ok('환급 발생 진단', hasText(d5.findings, '본인부담상한제 예상 환급액 1,102,710원'));
  ok('상한제 참고 문구', hasText(d5.findings, '1분위 90만 ~ 10분위 843만 원'));

  /* ── 13. 요약·CSV ── */
  var r = presetComp('over');
  var sum = M.summaryText(r);
  ok('요약 머리', sum.indexOf('[CareBill Guard] 요양병원 1인실 고액 청구 (과다청구 의심) — 요양병원 입원 · 30일 · 4분위') === 0, sum.slice(0, 80));
  ok('요약 총액', sum.indexOf('월 총청구액: 8,250,150원 (급여 본인부담 600,150원 + 비급여 7,650,000원 · 비급여 비중 92.7%') >= 0);
  ok('요약 비급여 내역', sum.indexOf('비급여: 간병비 2,700,000원 · 식대 1,200,000원 · 상급병실료 3,000,000원 · 기저귀·위생소모품 450,000원 · 기타 300,000원') >= 0);
  ok('요약 항목 판정', sum.indexOf('항목 판정: 간병비 과다(일 90,000원) · 식대 과다(일 40,000원)') >= 0, sum);
  ok('요약 상한제', sum.indexOf('본인부담상한제: 연간 합산 급여 2,600,150원 · 2026 상한액 1,730,000원 (4~5분위) → 예상 환급 870,150원') >= 0, sum);
  ok('요약 판정', sum.indexOf('판정: 과다청구 의심 —') >= 0);
  ok('요약 면책', sum.indexOf('참고용 시뮬레이션') >= 0);
  var csv = M.csvText(r);
  var lines = csv.split('\r\n');
  eq('CSV 헤더', lines[0], '구분,항목,값,단위/메모');
  ok('CSV 이름 행', csv.indexOf('기본,이름,"요양병원 1인실 고액 청구 (과다청구 의심)"') >= 0, csv.slice(0, 120));
  ok('CSV 총액 행', csv.indexOf('청구,월 총청구액,8250150,') >= 0);
  ok('CSV 비중 행', csv.indexOf('청구,비급여 비중,92.7,') >= 0);
  ok('CSV 상한 행', csv.indexOf('상한제,2026 본인부담상한액,1730000,') >= 0);
  ok('CSV 환급 행', csv.indexOf('상한제,예상 환급액,870150,') >= 0);
  ok('CSV 간병 초과분', csv.indexOf('비급여,간병비 상한 초과분,480000,') >= 0);
  ok('CSV 면책', csv.indexOf('참고용 시뮬레이션') >= 0);
  eq('요약 빈 결과', M.summaryText(null), '');
  eq('CSV 빈 결과', M.csvText(null), '');

  /* ── 14. 경계·조합 ── */
  var e1 = comp({ days: 1, copay: 10032 });
  eq('1일 기준치', e1.metrics.copayRef, 17757);
  eq('1일 판정', e1.verdict.label, '적정');
  var e2 = comp({ days: 31, copay: 550467 });
  eq('31일 기준치', e2.metrics.copayRef, 550467);
  var e3 = comp({ careType: 'hospital', patientClass: 'option', copay: 615510 });
  eq('선택입원군 기준치', e3.metrics.copayRef, 615510);
  eq('선택입원군 라벨', e3.metrics.patientClass, '선택입원군');
  eq('선택입원군 비율', e3.metrics.copayRatioPct, 100);
  var e4 = comp({ careType: 'ltc1', copay: 558420 });
  eq('1등급 기준치', e4.metrics.copayRef, 558420);
  eq('1등급 라벨', e4.metrics.grade, 1);
  var e5 = comp({ careType: 'ltc3', copay: 489240, meal: 315000, room: 200010 });
  eq('요양원 3항목', e5.metrics.nonBenefit, 515010);
  eq('요양원 항목 모두 적정', e5.flags.badCount + e5.flags.warnCount, 0);
  var e6 = comp({ other: 1000000 });
  eq('기타는 판정 제외', e6.flags.badCount, 0);
  eq('기타 포함 총액', e6.metrics.total, 1532710);
  eq('기타 포함 비중', e6.metrics.sharePct, 65.2);
  eq('기타 포함 판정 주의', e6.verdict.label, '주의');
  var e7 = comp({ name: '어머니 12월분' });
  eq('이름 유지', e7.metrics.name, '어머니 12월분');
  eq('오늘 날짜', e7.metrics.today, TODAY);
  var e8 = comp({ decile: 8, over120: true });
  eq('8분위 120일', e8.metrics.cap, 5800000);
  ok('8분위 라벨', e8.metrics.bandLabel === '8분위', e8.metrics.bandLabel);
  var e9 = comp({ careType: 'ltc5', over120: true });
  eq('요양시설 120일 무시', e9.flags.over120Applied, false);
  eq('요양시설 상한 기본', e9.metrics.cap, 1730000);

  /* ── 15. findings 정렬·구조 ── */
  var f3 = presetComp('over');
  ok('findings 10건 이상', f3.findings.length >= 10, f3.findings.length);
  ok('findings 레벨 표준', f3.findings.every(function (x) { return ['ok', 'warn', 'bad', 'info'].indexOf(x.level) >= 0; }));
  ok('findings 금액 문구', f3.findings.some(function (x) { return x.amountText && x.amountText.indexOf('원') >= 0; }));
  var f0 = presetComp('fair');
  ok('적정 findings 첫 항목 ok', f0.findings[0].level === 'ok', f0.findings[0].level);
})();
