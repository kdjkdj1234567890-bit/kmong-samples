/* AmbulanceFee Guard 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__afgTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var M = window.AFG;
  var T = window.__afgTests = [];
  var TODAY = '2026-12-31';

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
  function findText(list, sub) {
    for (var i = 0; i < list.length; i++) {
      var s = String(list[i].text) + ' ' + String(list[i].detail || '');
      if (s.indexOf(sub) >= 0) return list[i].text;
    }
    return null;
  }

  function base(extra) {
    var d = {
      preset: null, today: TODAY, name: '테스트 영수증', type: 'general', operator: 'medical', distance: 10,
      departure: '2026-12-28T10:00', holiday: false, waitMin: 0,
      billedBase: 40000, billedExtra: 0, billedSurcharge: 0, billedWait: 0,
      billedVat: 0, billedRoundtrip: 0, billedMedic: 0, billedOther: 0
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
  eq('FREE_KM', M.FREE_KM, 10);
  eq('SURCHARGE_RATE', M.SURCHARGE_RATE, 0.20);
  eq('WARN_RATIO', M.WARN_RATIO, 0.10);
  eq('WAIT_FREE_MIN', M.WAIT_FREE_MIN, 30);
  eq('WAIT_UNIT_MIN', M.WAIT_UNIT_MIN, 10);
  eq('WAIT_UNIT_FEE', M.WAIT_UNIT_FEE, 6000);
  eq('NIGHT_START', M.NIGHT_START, 18);
  eq('NIGHT_END', M.NIGHT_END, 9);
  eq('MAX_DIST', M.MAX_DIST, 500);
  eq('MAX_WAIT', M.MAX_WAIT, 240);
  eq('MAX_MONEY', M.MAX_MONEY, 1000000000);
  eq('DEFAULT_DEPARTURE', M.DEFAULT_DEPARTURE, '2026-12-28T14:30');
  eq('AMB_TYPES 2종', M.AMB_TYPES.length, 2);
  eq('AMB_TYPES general', M.AMB_TYPES[0].id, 'general');
  eq('AMB_TYPES special', M.AMB_TYPES[1].id, 'special');
  eq('AMB_TYPES special short', M.AMB_TYPES[1].short, '특수 구급차');
  eq('OPERATORS 2종', M.OPERATORS.length, 2);
  eq('OPERATORS medical', M.OPERATORS[0].id, 'medical');
  eq('OPERATORS nonprofit', M.OPERATORS[1].id, 'nonprofit');
  eq('OPERATORS medical label', M.OPERATORS[0].label, '의료기관·응급환자이송업자 등 (법 제44조① 1~4호)');
  eq('OPERATORS nonprofit label', M.OPERATORS[1].label, '비영리법인 (법 제44조① 5호)');
  eq('REF_ROWS 6행', M.REF_ROWS.length, 6);
  eq('CHECK_ROWS 6행', M.CHECK_ROWS.length, 6);
  eq('PRESETS 3종', M.PRESETS.length, 3);
  eq('PRESETS fair', M.PRESETS[0].id, 'fair');
  eq('PRESETS caution', M.PRESETS[1].id, 'caution');
  eq('PRESETS over', M.PRESETS[2].id, 'over');
  eq('일반 구급차 medical 기본', M.TARIFFS.general.medical.base, 40000);
  eq('일반 구급차 medical 1km당', M.TARIFFS.general.medical.perKm, 1500);
  eq('일반 구급차 nonprofit 기본', M.TARIFFS.general.nonprofit.base, 26600);
  eq('일반 구급차 nonprofit 1km당', M.TARIFFS.general.nonprofit.perKm, 1000);
  eq('특수 구급차 medical 기본', M.TARIFFS.special.medical.base, 95500);
  eq('특수 구급차 medical 1km당', M.TARIFFS.special.medical.perKm, 2300);
  eq('특수 구급차 nonprofit 기본', M.TARIFFS.special.nonprofit.base, 63600);
  eq('특수 구급차 nonprofit 1km당', M.TARIFFS.special.nonprofit.perKm, 1500);
  eq('tariffFor general/medical', M.tariffFor('general', 'medical').base, 40000);
  eq('tariffFor general/nonprofit', M.tariffFor('general', 'nonprofit').perKm, 1000);
  eq('tariffFor special/medical', M.tariffFor('special', 'medical').base, 95500);
  eq('tariffFor special/nonprofit', M.tariffFor('special', 'nonprofit').base, 63600);
  eq('tariffFor 잘못된 유형 fallback', M.tariffFor('bogus', 'bogus').base, 40000);
  eq('REF_ROWS 일반-medical baseNum', M.REF_ROWS[0].baseNum, 40000);
  eq('REF_ROWS 특수-nonprofit perKmNum', M.REF_ROWS[3].perKmNum, 1500);
  eq('CHECK_ROWS 첫 항목', M.CHECK_ROWS[0].item, '부가세 별도 청구');
  eq('CHECK_ROWS 왕복', M.CHECK_ROWS[1].item, '왕복·공차료 임의 부과');
  eq('CHECK_ROWS 동승료', M.CHECK_ROWS[2].item, '의료인·응급구조사 동승료');
  eq('CHECK_ROWS 할증', M.CHECK_ROWS[3].item, '주간·평일 할증');
  eq('CHECK_ROWS 대기', M.CHECK_ROWS[4].item, '대기요금 과다 단위');
  eq('CHECK_ROWS 기타', M.CHECK_ROWS[5].item, '기타 명목(산소·장비·소모품)');

  /* ── 2. 유틸 ── */
  eq('fmt 1234567', M.fmt(1234567), '1,234,567');
  eq('fmt 0', M.fmt(0), '0');
  eq('fmt -6000', M.fmt(-6000), '-6,000');
  eq('fmtDec 103.571', M.fmtDec(103.571, 1), '103.6');
  eq('fmtDec 1234.56', M.fmtDec(1234.56, 1), '1,234.6');
  eq('pct 0.105', M.pct(0.105, 1), '10.5%');
  eq('signed +', M.signed(6000), '+6,000');
  eq('signed -', M.signed(-6000), '-6,000');
  eq('signed 0', M.signed(0), '0');
  eq('num 콤마', M.num('1,234,567'), 1234567);
  eq('num 원', M.num('95,500원'), 95500);
  eq('num 빈값', M.num(''), 0);
  eq('num 문자', M.num('abc'), 0);
  eq('clamp', M.clamp(40, 1, 31), 31);
  eq('round1 12.34', M.round1(12.34), 12.3);
  eq('round1 12.35', M.round1(12.35), 12.4);
  eq('typeById bogus', M.typeById('bogus').id, 'general');
  eq('operatorById bogus', M.operatorById('bogus').id, 'medical');
  eq('presetById bogus', M.presetById('bogus'), null);

  /* ── 3. 출발 시각 파싱 ── */
  var p1 = M.parseDeparture('2026-12-28T14:30');
  eq('parse ISO', p1.iso, '2026-12-28T14:30');
  eq('parse display 월', p1.display, '2026-12-28 14:30 (월)');
  eq('parse dow 월', p1.dow, 1);
  eq('parse time', p1.time, '14:30');
  eq('parse 공백 구분', M.parseDeparture('2026-12-28 14:30').iso, '2026-12-28T14:30');
  eq('parse 토요일 dow', M.parseDeparture('2026-12-26T09:00').dow, 6);
  eq('parse 일요일 dow', M.parseDeparture('2026-12-27T09:00').dow, 0);
  eq('parse 잘못된 값 null', M.parseDeparture('2026-13-40T99:99'), null);
  eq('parse 빈값 null', M.parseDeparture(''), null);
  eq('parse null', M.parseDeparture(null), null);

  /* ── 4. 할증 구간 판정 ── */
  eq('월 09:00 평일 주간', M.classifyTime('2026-12-28T09:00', false).zone, 'day');
  eq('월 09:00 할증 없음', M.classifyTime('2026-12-28T09:00', false).applies, false);
  eq('월 08:59 평일 야간', M.classifyTime('2026-12-28T08:59', false).zone, 'night');
  eq('월 08:59 할증', M.classifyTime('2026-12-28T08:59', false).applies, true);
  eq('월 00:00 평일 야간', M.classifyTime('2026-12-28T00:00', false).zone, 'night');
  eq('월 17:59 평일 주간', M.classifyTime('2026-12-28T17:59', false).zone, 'day');
  eq('월 18:00 평일 야간', M.classifyTime('2026-12-28T18:00', false).zone, 'night');
  eq('금 23:59 평일 야간', M.classifyTime('2027-01-01T23:59', false).zone, 'night');
  eq('토 10:00 주말', M.classifyTime('2026-12-26T10:00', false).zone, 'weekend');
  eq('토 10:00 라벨', M.classifyTime('2026-12-26T10:00', false).zoneLabel, '토요일 전일 (00:00~24:00) · 20% 할증');
  eq('토 03:00 주말', M.classifyTime('2026-12-26T03:00', false).zone, 'weekend');
  eq('일 10:00 주말', M.classifyTime('2026-12-27T10:00', false).zone, 'weekend');
  eq('일 10:00 라벨', M.classifyTime('2026-12-27T10:00', false).zoneLabel, '일요일 전일 (00:00~24:00) · 20% 할증');
  eq('일 라벨 만료 토 일요일', M.classifyTime('2026-12-26T10:00', false).dowLabel, '토');
  eq('월 공휴일', M.classifyTime('2026-12-28T10:00', true).zone, 'holiday');
  eq('월 공휴일 라벨', M.classifyTime('2026-12-28T10:00', true).zoneLabel, '공휴일 전일 (00:00~24:00) · 20% 할증');
  eq('월 공휴일 할증', M.classifyTime('2026-12-28T10:00', true).applies, true);
  eq('토 공휴일', M.classifyTime('2026-12-26T10:00', true).zoneLabel, '공휴일·주말 전일 (00:00~24:00) · 20% 할증');
  eq('평일 야간 라벨', M.classifyTime('2026-12-29T22:10', false).zoneLabel, '평일 야간 (18:00~다음 날 09:00) · 20% 할증');
  eq('평일 주간 라벨', M.classifyTime('2026-12-28T14:30', false).zoneLabel, '평일 주간 (09:00~18:00) · 할증 없음');
  eq('잘못된 시각 기본값', M.classifyTime('bogus', false).departure, '2026-12-28T14:30');
  eq('잘못된 시각 평일 주간', M.classifyTime('bogus', false).zone, 'day');

  /* ── 5. 대기요금 단위 ── */
  eq('대기 0분', M.waitUnitsFor(0), 0);
  eq('대기 29분', M.waitUnitsFor(29), 0);
  eq('대기 30분', M.waitUnitsFor(30), 0);
  eq('대기 31분', M.waitUnitsFor(31), 1);
  eq('대기 40분', M.waitUnitsFor(40), 1);
  eq('대기 41분', M.waitUnitsFor(41), 2);
  eq('대기 45분', M.waitUnitsFor(45), 2);
  eq('대기 50분', M.waitUnitsFor(50), 2);
  eq('대기 51분', M.waitUnitsFor(51), 3);
  eq('대기 60분', M.waitUnitsFor(60), 3);
  eq('대기 61분', M.waitUnitsFor(61), 4);
  eq('대기 240분', M.waitUnitsFor(240), 21);
  eq('대기 음수', M.waitUnitsFor(-5), 0);

  /* ── 6. 정규화 ── */
  var n1 = M.normalize({});
  eq('normalize 기본 type', n1.type, 'general');
  eq('normalize 기본 operator', n1.operator, 'medical');
  eq('normalize 기본 name', n1.name, '구급차 이송 영수증');
  eq('normalize 기본 departure', n1.departure, '2026-12-28T14:30');
  eq('normalize 잘못된 departure', M.normalize({ departure: 'xxx' }).departure, '2026-12-28T14:30');
  eq('normalize 거리 음수', M.normalize({ distance: -3 }).distance, 0);
  eq('normalize 거리 초과', M.normalize({ distance: 999 }).distance, 500);
  eq('normalize 거리 소수', M.normalize({ distance: 12.34 }).distance, 12.3);
  eq('normalize 대기 음수', M.normalize({ waitMin: -9 }).waitMin, 0);
  eq('normalize 대기 초과', M.normalize({ waitMin: 999 }).waitMin, 240);
  eq('normalize 대기 소수 반올림', M.normalize({ waitMin: 45.6 }).waitMin, 46);
  eq('normalize 금액 음수', M.normalize({ billedBase: -500 }).billedBase, 0);
  eq('normalize 금액 초과', M.normalize({ billedBase: 5e12 }).billedBase, 1000000000);
  eq('normalize 금액 콤마', M.normalize({ billedBase: '95,500' }).billedBase, 95500);
  eq('normalize name 60자', M.normalize({ name: new Array(80).join('가') }).name.length, 60);
  eq('normalize name 공백', M.normalize({ name: '   ' }).name, '구급차 이송 영수증');
  eq('normalize holiday', M.normalize({ holiday: 1 }).holiday, true);
  eq('normalize bogus type', M.normalize({ type: 'xx' }).type, 'general');
  eq('normalize bogus operator', M.normalize({ operator: 'xx' }).operator, 'medical');

  /* ── 7. 법정 기준 계산 ── */
  function legal(extra) { return M.legalFor(M.normalize(base(extra))); }
  var l1 = legal({});
  eq('법정 일반 10km 주간', l1.legalMax, 40000);
  eq('법정 일반 10km base', l1.base, 40000);
  eq('법정 일반 10km extraKm', l1.extraKm, 0);
  eq('법정 일반 10km extraFee', l1.extraFee, 0);
  eq('법정 일반 10km surcharge', l1.surcharge, 0);
  eq('법정 일반 10km waitFee', l1.waitFee, 0);
  eq('법정 일반 10.5km', legal({ distance: 10.5 }).legalMax, 40750);
  eq('법정 일반 10.5km extraKm', legal({ distance: 10.5 }).extraKm, 0.5);
  eq('법정 일반 10.5km extraFee', legal({ distance: 10.5 }).extraFee, 750);
  eq('법정 일반 15km', legal({ distance: 15 }).legalMax, 47500);
  eq('법정 일반 0km', legal({ distance: 0 }).legalMax, 40000);
  eq('법정 일반 8km', legal({ distance: 8 }).legalMax, 40000);
  eq('법정 일반 nonprofit 10km', legal({ operator: 'nonprofit' }).legalMax, 26600);
  eq('법정 일반 nonprofit 25km', legal({ operator: 'nonprofit', distance: 25 }).legalMax, 41600);
  eq('법정 일반 nonprofit 25km extra', legal({ operator: 'nonprofit', distance: 25 }).extraFee, 15000);
  eq('법정 특수 medical 10km', legal({ type: 'special' }).legalMax, 95500);
  eq('법정 특수 medical 25km', legal({ type: 'special', distance: 25 }).legalMax, 130000);
  eq('법정 특수 medical 25km extra', legal({ type: 'special', distance: 25 }).extraFee, 34500);
  eq('법정 특수 medical 15km', legal({ type: 'special', distance: 15 }).legalMax, 107000);
  eq('법정 특수 nonprofit 10km', legal({ type: 'special', operator: 'nonprofit' }).legalMax, 63600);
  eq('법정 특수 nonprofit 30km', legal({ type: 'special', operator: 'nonprofit', distance: 30 }).legalMax, 93600);
  eq('법정 특수 nonprofit 30km extra', legal({ type: 'special', operator: 'nonprofit', distance: 30 }).extraFee, 30000);
  eq('법정 일반 10km 야간(월 22:00)', legal({ departure: '2026-12-28T22:00' }).legalMax, 48000);
  eq('법정 일반 10km 야간 surcharge', legal({ departure: '2026-12-28T22:00' }).surcharge, 8000);
  eq('법정 일반 10km 08:30 야간', legal({ departure: '2026-12-28T08:30' }).legalMax, 48000);
  eq('법정 일반 10km 09:00 주간', legal({ departure: '2026-12-28T09:00' }).legalMax, 40000);
  eq('법정 일반 10km 토요일', legal({ departure: '2026-12-26T10:00' }).legalMax, 48000);
  eq('법정 일반 10km 일요일', legal({ departure: '2026-12-27T10:00' }).legalMax, 48000);
  eq('법정 일반 10km 공휴일', legal({ departure: '2026-12-28T10:00', holiday: true }).legalMax, 48000);
  eq('법정 특수 25km 토요일', legal({ type: 'special', distance: 25, departure: '2026-12-26T10:00' }).legalMax, 156000);
  eq('법정 특수 25km 토요일 surcharge', legal({ type: 'special', distance: 25, departure: '2026-12-26T10:00' }).surcharge, 26000);
  eq('법정 일반 nonprofit 25km 야간', legal({ operator: 'nonprofit', distance: 25, departure: '2026-12-29T22:10' }).legalMax, 49920);
  eq('법정 일반 nonprofit 25km 야간 surcharge', legal({ operator: 'nonprofit', distance: 25, departure: '2026-12-29T22:10' }).surcharge, 8320);
  eq('법정 일반 10km 대기 30분', legal({ waitMin: 30 }).legalMax, 40000);
  eq('법정 일반 10km 대기 31분', legal({ waitMin: 31 }).legalMax, 46000);
  eq('법정 일반 10km 대기 41분', legal({ waitMin: 41 }).legalMax, 52000);
  eq('법정 일반 10km 대기 45분 units', legal({ waitMin: 45 }).waitUnits, 2);
  eq('법정 일반 10km 대기 45분 fee', legal({ waitMin: 45 }).waitFee, 12000);
  eq('법정 일반 10km 대기 51분', legal({ waitMin: 51 }).legalMax, 58000);
  eq('법정 일반 10km 대기 240분', legal({ waitMin: 240 }).legalMax, 166000);
  eq('법정 특수 25km 야간 대기45 (주의 프리셋)', presetComp('caution').metrics.legalMax, 168000);
  eq('법정 특수 15km 주간 (과다 프리셋)', presetComp('over').metrics.legalMax, 107000);

  /* ── 8. 프리셋 ① 적정 ── */
  var rFair = presetComp('fair');
  eq('fair verdict level', rFair.verdict.level, 'ok');
  eq('fair verdict label', rFair.verdict.label, '적정');
  eq('fair title', rFair.verdict.title, '적정 — 법정 상한과 일치');
  eq('fair sub', rFair.verdict.sub, '영수증 청구액 40,000원 vs 법정 상한 40,000원 · 영수증 항목 모두 법정 기준 이내');
  eq('fair legalMax', rFair.metrics.legalMax, 40000);
  eq('fair billedTotal', rFair.metrics.billedTotal, 40000);
  eq('fair excess', rFair.metrics.excess, 0);
  eq('fair billedPct', rFair.metrics.billedPct, 100);
  eq('fair zone', rFair.metrics.zone, 'day');
  eq('fair departureDisplay', rFair.metrics.departureDisplay, '2026-12-28 14:30 (월)');
  eq('fair zoneLabel', rFair.metrics.zoneLabel, '평일 주간 (09:00~18:00) · 할증 없음');
  eq('fair waitUnits', rFair.metrics.waitUnits, 0);
  eq('fair extraKm', rFair.metrics.extraKm, 0);
  eq('fair flags ok', rFair.flags.ok, true);
  eq('fair flags over', rFair.flags.over, false);
  eq('fair reasons 4', rFair.verdict.reasons.length, 4);
  eq('fair reason 1', rFair.verdict.reasons[0].text, '영수증 청구 40,000원 (법정 상한의 100.0%)');
  eq('fair reason 2', rFair.verdict.reasons[1].text, '법정 상한 40,000원 대비 0원');
  eq('fair reason 3', rFair.verdict.reasons[2].text, '평일 주간 — 할증 없음');
  eq('fair reason 4', rFair.verdict.reasons[3].text, '법정 외 항목 없음');
  eq('fair findings 8', rFair.findings.length, 8);
  eq('fair finding 0', rFair.findings[0].text, '적정 — 법정 상한과 일치');
  eq('fair finding 1', rFair.findings[1].text, '기본요금 법정 일치 — 40,000원');
  eq('fair finding 2', rFair.findings[2].text, '10km 이내 — 추가요금 없음');
  eq('fair finding 3', rFair.findings[3].text, '할증 없음 — 평일 주간 (09:00~18:00) · 할증 없음');
  eq('fair finding 4', rFair.findings[4].text, '대기요금 없음 — 대기 20분 (30분 이내)');
  eq('fair finding 5', rFair.findings[5].text, '법정 외 항목 없음 — 부가세·왕복·공차료·동승료·기타 0원');
  eq('fair finding 6', rFair.findings[6].text, '총액 대조 — 청구 40,000원 vs 법정 상한 40,000원 (100.0%)');
  eq('fair finding 7 level', rFair.findings[7].level, 'info');

  /* ── 9. 프리셋 ② 주의 ── */
  var rCau = presetComp('caution');
  eq('caution verdict level', rCau.verdict.level, 'warn');
  eq('caution label', rCau.verdict.label, '주의');
  eq('caution title', rCau.verdict.title, '주의 — 법정 상한보다 6,000원 초과 (3.6%) · 대기요금');
  eq('caution sub', rCau.verdict.sub, '영수증 청구액 174,000원 vs 법정 상한 168,000원 (차액 +6,000원) — 항목별 산정 근거를 운용기관에 확인하세요');
  eq('caution legalMax', rCau.metrics.legalMax, 168000);
  eq('caution billedTotal', rCau.metrics.billedTotal, 174000);
  eq('caution excess', rCau.metrics.excess, 6000);
  eq('caution excessPct', rCau.metrics.excessPct, 3.6);
  eq('caution billedPct', rCau.metrics.billedPct, 103.6);
  eq('caution zone', rCau.metrics.zone, 'night');
  eq('caution surcharge', rCau.metrics.surcharge, 26000);
  eq('caution waitUnits', rCau.metrics.waitUnits, 2);
  eq('caution waitFee', rCau.metrics.waitFee, 12000);
  eq('caution extraFee', rCau.metrics.extraFee, 34500);
  eq('caution excessOverWarn false', rCau.flags.excessOverWarn, false);
  eq('caution waitOver true', rCau.flags.waitOver, true);
  eq('caution reasons 5', rCau.verdict.reasons.length, 5);
  eq('caution reason 할증', rCau.verdict.reasons[2].text, '할증 20% 적용 (평일 야간 (18:00~다음 날 09:00))');
  eq('caution reason 대기', rCau.verdict.reasons[3].text, '대기 45분 → 2단위 · 12,000원');
  eq('caution findings 8', rCau.findings.length, 8);
  eq('caution finding 0', rCau.findings[0].text, '주의 — 법정 상한보다 6,000원 초과 (3.6%)');
  eq('caution finding 3', rCau.findings[3].text, '할증요금 (20%) 법정 일치 — 26,000원');
  eq('caution finding 4', rCau.findings[4].text, '대기요금 과다 — 법정 12,000원 vs 청구 18,000원 (+6,000원)');
  eq('caution finding 5', rCau.findings[5].text, '법정 외 항목 없음 — 부가세·왕복·공차료·동승료·기타 0원');
  eq('caution finding 6', rCau.findings[6].text, '총액 대조 — 청구 174,000원 vs 법정 상한 168,000원 (103.6%)');
  eq('caution finding 6 level', rCau.findings[6].level, 'warn');
  ok('caution finding detail 대기', hasText(rCau.findings, '대기 45분 → 30분 초과 15분 → 2단위 × 6,000원 = 12,000원'));

  /* ── 10. 프리셋 ③ 과다청구 의심 ── */
  var rOver = presetComp('over');
  eq('over verdict level', rOver.verdict.level, 'bad');
  eq('over label', rOver.verdict.label, '과다청구 의심');
  eq('over title', rOver.verdict.title, '과다청구 의심 — 법정 상한보다 112,100원 초과 (104.8%) · 법정 외 항목 부가세·왕복·공차료·동승료 · 주간 할증');
  eq('over sub', rOver.verdict.sub, '영수증 청구액 219,100원 vs 법정 상한 107,000원 · 초과분 112,100원 — 초과 항목의 산정 근거를 운용기관에 요청하고 관할 보건소에 확인하세요');
  eq('over legalMax', rOver.metrics.legalMax, 107000);
  eq('over billedTotal', rOver.metrics.billedTotal, 219100);
  eq('over excess', rOver.metrics.excess, 112100);
  eq('over excessPct', rOver.metrics.excessPct, 104.8);
  eq('over billedPct', rOver.metrics.billedPct, 204.8);
  eq('over forbiddenTotal', rOver.metrics.forbiddenTotal, 90700);
  eq('over forbiddenShort', rOver.metrics.forbiddenShort, '부가세·왕복·공차료·동승료');
  eq('over flags over', rOver.flags.over, true);
  eq('over flags hasVat', rOver.flags.hasVat, true);
  eq('over flags hasRoundtrip', rOver.flags.hasRoundtrip, true);
  eq('over flags hasMedic', rOver.flags.hasMedic, true);
  eq('over flags hasOther', rOver.flags.hasOther, false);
  eq('over flags surchargeDayBilled', rOver.flags.surchargeDayBilled, true);
  eq('over flags surchargeOver', rOver.flags.surchargeOver, true);
  eq('over reasons 4', rOver.verdict.reasons.length, 4);
  eq('over reason 법정외', rOver.verdict.reasons[3].text, '법정 외 항목 부가세·왕복·공차료·동승료 90,700원');
  eq('over findings 10', rOver.findings.length, 10);
  eq('over finding 0', rOver.findings[0].text, '과다청구 의심 — 법정 외 항목 부가세·왕복·공차료·동승료 · 주간 할증 · 법정 상한 10% 초과');
  eq('over finding 1', rOver.findings[1].text, '기본요금 법정 일치 — 95,500원');
  eq('over finding 2', rOver.findings[2].text, '거리 추가요금 법정 일치 — 11,500원');
  eq('over finding 3', rOver.findings[3].text, '평일 주간인데 할증요금 청구 — 21,400원');
  eq('over finding 4', rOver.findings[4].text, '대기요금 없음 — 대기 20분 (30분 이내)');
  eq('over finding 5', rOver.findings[5].text, '부가세 별도 청구 — 10,700원 (법정 이송처치료 외 비용)');
  eq('over finding 6', rOver.findings[6].text, '왕복·공차료 임의 부과 — 50,000원');
  eq('over finding 7', rOver.findings[7].text, '의료인 동승료 청구 — 30,000원 (2026. 8. 14. 폐지)');
  eq('over finding 8', rOver.findings[8].text, '총액 대조 — 청구 219,100원 vs 법정 상한 107,000원 (204.8%)');
  eq('over finding 8 level', rOver.findings[8].level, 'bad');
  ok('over detail vat 면세', hasText(rOver.findings, '부가가치세법 시행령 제35조 제9호'));
  ok('over detail roundtrip', hasText(rOver.findings, '별표 3 비고 1'));
  ok('over detail medic 판결', hasText(rOver.findings, '2013두25856'));

  /* ── 11. 판정 경계 ── */
  var b0 = comp({});
  eq('기본 적정', b0.verdict.level, 'ok');
  eq('기본 title', b0.verdict.title, '적정 — 법정 상한과 일치');
  eq('39,000 적정 이하', comp({ billedBase: 39000 }).verdict.title, '적정 — 법정 상한 이하 (1,000원 여유)');
  eq('39,000 excess', comp({ billedBase: 39000 }).metrics.excess, -1000);
  eq('39,000 billedPct', comp({ billedBase: 39000 }).metrics.billedPct, 97.5);
  eq('44,000 10% 경계 주의', comp({ billedBase: 44000 }).verdict.level, 'warn');
  eq('44,000 title', comp({ billedBase: 44000 }).verdict.title, '주의 — 법정 상한보다 4,000원 초과 (10.0%) · 기본요금');
  eq('44,000 excessPct', comp({ billedBase: 44000 }).metrics.excessPct, 10);
  eq('44,100 10.25% 과다 의심', comp({ billedBase: 44100 }).verdict.level, 'bad');
  eq('44,100 title', comp({ billedBase: 44100 }).verdict.title, '과다청구 의심 — 법정 상한보다 4,100원 초과 (10.3%)');
  eq('48,000 20% 과다 의심', comp({ billedBase: 48000 }).verdict.level, 'bad');
  eq('0원 입력 대기', comp({ billedBase: 0 }).verdict.level, 'none');
  eq('0원 입력 대기 label', comp({ billedBase: 0 }).verdict.label, '입력 대기');
  eq('0원 입력 대기 title', comp({ billedBase: 0 }).verdict.title, '입력 대기 — 영수증 청구 금액을 넣어 주세요');
  eq('0원 findings 1', comp({ billedBase: 0 }).findings.length, 1);
  eq('0원 flags hasInput', comp({ billedBase: 0 }).flags.hasInput, false);
  eq('0원 reasons 0', comp({ billedBase: 0 }).verdict.reasons.length, 0);

  /* 항목별 과다·과소가 상계된 경우 (총액은 상한 이내, 항목 초과) */
  var lo = comp({ distance: 12, billedBase: 42000, billedExtra: 0 });
  eq('항목초과만 legal', lo.metrics.legalMax, 43000);
  eq('항목초과만 total', lo.metrics.billedTotal, 42000);
  eq('항목초과만 excess', lo.metrics.excess, -1000);
  eq('항목초과만 flags lineOver', lo.flags.lineOver, true);
  eq('항목초과만 flags baseOver', lo.flags.baseOver, true);
  eq('항목초과만 level warn', lo.verdict.level, 'warn');
  eq('항목초과만 title', lo.verdict.title, '주의 — 항목별 초과·과소 계상 (기본요금 초과)');
  eq('항목초과만 finding base bad', findLevel(lo.findings, '기본요금 과다'), 'bad');
  ok('항목초과만 finding base text', hasText(lo.findings, '기본요금 과다 — 법정 40,000원 vs 청구 42,000원 (+2,000원)'));
  eq('항목초과만 finding extra info', findLevel(lo.findings, '거리 추가요금 법정 이하'), 'info');

  /* ── 12. 항목별 과다청구 ── */
  var v1 = comp({ billedVat: 4000 });
  eq('부가세 단독 title', v1.verdict.title, '과다청구 의심 — 법정 상한보다 4,000원 초과 (10.0%) · 법정 외 항목 부가세');
  eq('부가세 단독 level', v1.verdict.level, 'bad');
  eq('부가세 단독 flags hasVat', v1.flags.hasVat, true);
  eq('부가세 단독 finding', findLevel(v1.findings, '부가세 별도 청구'), 'bad');
  var v1b = comp({ billedBase: 35000, billedVat: 3500 });
  eq('부가세 + 과소base total', v1b.metrics.billedTotal, 38500);
  eq('부가세 + 과소base excess', v1b.metrics.excess, -1500);
  eq('부가세 + 과소base level bad', v1b.verdict.level, 'bad');
  eq('부가세 + 과소base title', v1b.verdict.title, '과다청구 의심 — 법정 외 항목 부가세 3,500원');
  eq('부가세 + 과소base finding 0', v1b.findings[0].text, '과다청구 의심 — 법정 외 항목 부가세');
  var v2 = comp({ billedRoundtrip: 40000 });
  eq('왕복 level bad', v2.verdict.level, 'bad');
  ok('왕복 title', v2.verdict.title.indexOf('왕복·공차료') >= 0, v2.verdict.title);
  eq('왕복 finding', findLevel(v2.findings, '왕복·공차료 임의 부과'), 'bad');
  var v3 = comp({ billedMedic: 15000 });
  eq('동승료 level bad', v3.verdict.level, 'bad');
  ok('동승료 title', v3.verdict.title.indexOf('동승료') >= 0, v3.verdict.title);
  eq('동승료 finding', findLevel(v3.findings, '의료인 동승료 청구'), 'bad');
  var v4 = comp({ billedOther: 5000 });
  eq('기타 level bad', v4.verdict.level, 'bad');
  ok('기타 title', v4.verdict.title.indexOf('기타 명목') >= 0, v4.verdict.title);
  eq('기타 finding', findLevel(v4.findings, '기타 명목 별도 청구'), 'bad');
  eq('기타 forbiddenShort', v4.metrics.forbiddenShort, '기타 명목');
  var v5 = comp({ distance: 10, departure: '2026-12-28T11:00', billedSurcharge: 8000 });
  eq('주간 할증 level bad', v5.verdict.level, 'bad');
  eq('주간 할증 flag', v5.flags.surchargeDayBilled, true);
  eq('주간 할증 finding', findLevel(v5.findings, '평일 주간인데 할증요금 청구'), 'bad');
  ok('주간 할증 finding text', hasText(v5.findings, '평일 주간인데 할증요금 청구 — 8,000원'));
  var v6 = comp({ waitMin: 20, billedWait: 6000 });
  eq('대기 30분이내 청구 flag', v6.flags.waitChargedWithinFree, true);
  eq('대기 30분이내 청구 finding', findLevel(v6.findings, '30분까지는 대기요금 없음'), 'bad');
  ok('대기 30분이내 title', v6.verdict.level === 'bad', v6.verdict.level);

  /* ── 13. 구급차 유형·운용 주체·거리 전환 ── */
  var t1 = comp({ type: 'special', distance: 15, billedBase: 95500, billedExtra: 11500 });
  eq('특수 15km 적정 legal', t1.metrics.legalMax, 107000);
  eq('특수 15km 적정 level', t1.verdict.level, 'ok');
  var t2 = comp({ type: 'special', operator: 'nonprofit', distance: 15, billedBase: 63600, billedExtra: 7500 });
  eq('특수 nonprofit 15km legal', t2.metrics.legalMax, 71100);
  eq('특수 nonprofit 15km level', t2.verdict.level, 'ok');
  eq('특수 nonprofit base', t2.metrics.base, 63600);
  eq('특수 nonprofit perKm', t2.metrics.perKm, 1500);
  var t3 = comp({ operator: 'nonprofit', distance: 15, billedBase: 26600, billedExtra: 5000 });
  eq('일반 nonprofit 15km legal', t3.metrics.legalMax, 31600);
  eq('일반 nonprofit 15km level', t3.verdict.level, 'ok');
  var t4 = comp({ distance: 10, billedBase: 40000, billedExtra: 1500 });
  eq('10km 이내 추가요금 청구 bad', t4.verdict.level, 'bad');
  eq('10km 이내 추가요금 finding', findLevel(t4.findings, '10km 이내인데 추가요금 청구'), 'bad');
  eq('10km 이내 추가요금 flag', t4.flags.extraBilledWithinFree, true);
  eq('10km 이내 추가요금 title', t4.verdict.title, '과다청구 의심 — 법정 상한보다 1,500원 초과 (3.8%) · 10km 이내 추가요금');
  var t5 = comp({ distance: 8, billedBase: 40000, billedExtra: 0 });
  eq('8km level ok', t5.verdict.level, 'ok');
  var t6 = comp({ distance: 10.5, billedBase: 40000, billedExtra: 750 });
  eq('10.5km level ok', t6.verdict.level, 'ok');
  eq('10.5km legal', t6.metrics.legalMax, 40750);

  /* 할증 적용 시 할증 미청구(과소)는 info */
  var s1 = comp({ departure: '2026-12-26T10:00', billedBase: 40000, billedSurcharge: 0 });
  eq('토요일 할증 미청구 total', s1.metrics.billedTotal, 40000);
  eq('토요일 할증 미청구 legal', s1.metrics.legalMax, 48000);
  eq('토요일 할증 미청구 level', s1.verdict.level, 'ok');
  eq('토요일 할증 미청구 finding info', findLevel(s1.findings, '할증요금 (20%) 법정 이하'), 'info');
  ok('토요일 할증 finding text', hasText(s1.findings, '토요일 전일 — 시간대와 관계없이 20% 할증'));
  var s2 = comp({ departure: '2026-12-26T10:00', billedBase: 40000, billedSurcharge: 8000 });
  eq('토요일 할증 청구 적정', s2.verdict.level, 'ok');
  eq('토요일 할증 청구 legal', s2.metrics.legalMax, 48000);
  eq('토요일 할증 finding ok', findLevel(s2.findings, '할증요금 (20%) 법정 일치'), 'ok');
  var s3 = comp({ departure: '2026-12-28T10:00', holiday: true, billedBase: 40000, billedSurcharge: 8000 });
  eq('공휴일 할증 적정', s3.verdict.level, 'ok');
  eq('공휴일 zone', s3.metrics.zone, 'holiday');
  ok('공휴일 detail', hasText(s3.findings, '공휴일 전일 — 시간대와 관계없이 20% 할증'));
  var s4 = comp({ departure: '2026-12-29T22:10', type: 'special', distance: 25, waitMin: 45, billedBase: 95500, billedExtra: 34500, billedSurcharge: 26000, billedWait: 12000 });
  eq('야간 대기 정확 → 적정', s4.verdict.level, 'ok');
  eq('야간 대기 정확 legal', s4.metrics.legalMax, 168000);
  eq('야간 대기 정확 level title', s4.verdict.title, '적정 — 법정 상한과 일치');

  /* ── 14. 요약·CSV ── */
  var sm = M.summaryText(rFair);
  ok('summary 머리', sm.indexOf('[AmbulanceFee Guard] 일반 구급차 8km 주간 (적정) — 일반 구급차 · 의료기관·민간 이송업 · 8km · 평일 주간 (09:00~18:00) · 할증 없음') === 0, sm.split('\n')[0]);
  ok('summary 출발', sm.indexOf('출발: 2026-12-28 14:30 (월) · 대기 20분 → 대기요금 0단위') >= 0);
  ok('summary 법정', sm.indexOf('법정 상한: 40,000원 (기본 40,000 + 거리 추가 0 [0km×1,500원] + 할증 0 + 대기 0)') >= 0);
  ok('summary 청구', sm.indexOf('영수증 청구: 40,000원 (기본 40,000 + 추가 0 + 할증 0 + 대기 0 + 부가세 0 + 왕복·공차 0 + 동승료 0 + 기타 0)') >= 0);
  ok('summary 판정', sm.indexOf('차액: 0원 (법정 상한의 100.0%) → 판정: 적정 — 법정 상한과 일치') >= 0);
  ok('summary 법정외 없음', sm.indexOf('법정 외 의심 항목: 없음') >= 0);
  ok('summary 근거', sm.indexOf('응급의료에 관한 법률 시행규칙 별표 3 (2026. 7. 13. 개정 · 2026. 8. 14. 시행)') >= 0);
  ok('summary 면책', sm.indexOf('참고용 시뮬레이션 — 실제 분쟁 시 관할 보건소·응급의료포털 확인 (2026-12-31)') >= 0);
  var smO = M.summaryText(rOver);
  ok('summary 과다 법정외', smO.indexOf('법정 외 의심 항목: 부가세·왕복·공차료·동승료 합계 90,700원') >= 0, smO);
  ok('summary 과다 차액', smO.indexOf('차액: +112,100원 (법정 상한의 204.8%)') >= 0);
  var csv = M.csvText(rFair);
  ok('csv 헤더', csv.indexOf('구분,항목,값,단위/메모') === 0);
  ok('csv 이름', csv.indexOf('기본,이름,"일반 구급차 8km 주간 (적정)",""') >= 0);
  ok('csv 유형', csv.indexOf('기본,구급차 유형,"일반 구급차","일반 구급차"') >= 0);
  ok('csv 출발', csv.indexOf('기본,출발 시각,"2026-12-28 14:30 (월)","평일 주간 (09:00~18:00) · 할증 없음"') >= 0);
  ok('csv 법정 상한', csv.indexOf('법정,법정 상한,40000,"원 · 기본 + 추가 + 할증 + 대기"') >= 0);
  ok('csv 청구액', csv.indexOf('청구,영수증 청구액,40000,"원"') >= 0);
  ok('csv 차액', csv.indexOf('판정,차액,0,"원 · 청구 − 법정 상한"') >= 0);
  ok('csv 비율', csv.indexOf('판정,법정 상한 대비,100,"%"') >= 0);
  ok('csv 판정', csv.indexOf('판정,판정,"적정","적정 — 법정 상한과 일치"') >= 0);
  ok('csv 면책', csv.indexOf('참고용 시뮬레이션 — 의료·법률 자문 아님 · 실제 분쟁 시 관할 보건소·응급의료포털 확인') >= 0);
  var csvO = M.csvText(rOver);
  ok('csv 과다 부가세', csvO.indexOf('청구,부가세 별도,10700,') >= 0);
  ok('csv 과다 동승료', csvO.indexOf('청구,의료인 동승료,30000,') >= 0);
  ok('csv 과다 차액', csvO.indexOf('판정,차액,112100,') >= 0);

  /* ── 15. presetInput ── */
  eq('presetInput fair type', M.presetInput('fair').type, 'general');
  eq('presetInput caution distance', M.presetInput('caution').distance, 25);
  eq('presetInput over billedMedic', M.presetInput('over').billedMedic, 30000);
  eq('presetInput bogus fallback', M.presetInput('bogus').preset, 'fair');
})();
