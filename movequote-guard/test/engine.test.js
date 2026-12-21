/* MoveQuote Guard 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__mqgTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var M = window.MQG;
  var T = window.__mqgTests = [];
  var TODAY = '2026-12-21';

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
  function has(arr, v) { return arr.indexOf(v) >= 0; }
  function findKey(j, key) {
    for (var i = 0; i < j.findings.length; i++) if (j.findings[i].key === key) return j.findings[i];
    return null;
  }
  function base(extra) {
    var x = {
      preset: null, today: TODAY,
      moveType: 'general', date: '2026-12-22', distanceKm: 0, sonlessManual: false, quote: 0,
      items: {}, origin: { method: 'ladder', floor: 1 }, dest: { method: 'ladder', floor: 1 }, specials: {}
    };
    if (extra) {
      Object.keys(extra).forEach(function (k) { x[k] = extra[k]; });
    }
    return x;
  }

  /* ── 1. 유틸 ── */
  eq('num 숫자 문자열', M.num('1,234,000'), 1234000);
  eq('num 원·층 제거', M.num('15층 12,000원'), 1512000);
  eq('num null 0', M.num(null), 0);
  eq('num 공백 0', M.num('  '), 0);
  eq('num 문자 0', M.num('abc'), 0);
  eq('fmt 1000', M.fmt(1000), '1,000');
  eq('fmt 0', M.fmt(0), '0');
  eq('fmt 음수', M.fmt(-1234567), '-1,234,567');
  eq('fmt 소수 반올림', M.fmt(1234.6), '1,235');
  eq('signed 양수', M.signed(5000), '+5,000');
  eq('signed 음수', M.signed(-5000), '-5,000');
  eq('signed 0', M.signed(0), '0');
  eq('pct 기본', M.pct(0.1234), '12.3%');
  eq('pct 0자리', M.pct(0.35, 0), '35%');
  eq('pct null', M.pct(null), '—');
  eq('roundTo 1000 내림', M.roundTo(293400, 1000), 293000);
  eq('roundTo 1000 올림', M.roundTo(374900, 1000), 375000);
  eq('round2 소수', M.round2(12.575), 12.58);
  eq('round2 0.165', M.round2(0.165 * 6), 0.99);
  eq('parseISO 유효', M.dateToISO(M.parseISO('2026-12-21')), '2026-12-21');
  eq('parseISO 무효', M.parseISO('2026-02-30'), null);
  eq('validISO 무효 빈값', M.validISO('2026-13-01'), '');
  eq('validISO 유효', M.validISO('2026-12-21'), '2026-12-21');
  eq('addDays +7', M.addDays('2026-12-21', 7), '2026-12-28');
  eq('dateLabel 2026-12-27', M.dateLabel('2026-12-27'), '2026-12-27 (일)');
  eq('dateLabel 2026-12-21', M.dateLabel('2026-12-21'), '2026-12-21 (월)');
  eq('dateLabel 무효', M.dateLabel(''), '날짜 없음');

  /* ── 2. 품목·차량·운임표 ── */
  eq('품목 수 29', M.ITEMS.length, 29);
  eq('품목 카테고리 3종', M.ITEM_CAT_ORDER.length, 3);
  var ids = {}; var uniq = true;
  M.ITEMS.forEach(function (it) { if (ids[it.id]) uniq = false; ids[it.id] = true; });
  ok('품목 id 중복 없음', uniq);
  ok('품목 cbm 모두 양수', M.ITEMS.every(function (it) { return it.cbm > 0; }));
  ok('품목 카테고리 유효', M.ITEMS.every(function (it) { return !!M.ITEM_CATS[it.cat]; }));
  eq('칠대 원룸 싱글 침대 1.4', M.ITEM_MAP['bed-single'].cbm, 1.4);
  eq('이사 박스 0.165', M.ITEM_MAP.box.cbm, 0.165);
  eq('퀸 침대 2.2', M.ITEM_MAP['bed-queen'].cbm, 2.2);
  eq('차량 5종', M.TRUCKS.length, 5);
  eq('1톤 용량 6', M.TRUCK_MAP.t1.capacity, 6);
  eq('1톤×2 용량 12', M.TRUCK_MAP.t1x2.capacity, 12);
  eq('2.5톤 용량 14', M.TRUCK_MAP.t25.capacity, 14);
  eq('5톤 용량 27', M.TRUCK_MAP.t5.capacity, 27);
  eq('5톤+1톤 용량 33', M.TRUCK_MAP.t5p1.capacity, 33);
  ok('차량 용량 오름차순', M.TRUCKS[0].capacity < M.TRUCKS[1].capacity && M.TRUCKS[1].capacity < M.TRUCKS[2].capacity && M.TRUCKS[2].capacity < M.TRUCKS[3].capacity && M.TRUCKS[3].capacity < M.TRUCKS[4].capacity);
  ok('운임표 모든 차량×형태 존재', M.TRUCKS.every(function (t) {
    return ['general', 'semi', 'full'].every(function (m) { return M.PACKAGE[t.id][m] > 0; });
  }));
  eq('1톤 일반 120,000', M.PACKAGE.t1.general, 120000);
  eq('1톤 포장 500,000', M.PACKAGE.t1.full, 500000);
  eq('2.5톤 반포장 800,000', M.PACKAGE.t25.semi, 800000);
  eq('5톤 포장 1,300,000', M.PACKAGE.t5.full, 1300000);
  eq('이사 형태 3종', M.MOVE_TYPE_ORDER.length, 3);
  eq('작업 방식 3종', M.MOVE_METHOD_ORDER.length, 3);
  eq('특수품목 5종', M.SPECIALS.length, 5);
  eq('피아노 150,000', M.SPECIAL_MAP.piano.fee, 150000);
  eq('대형 냉장고 50,000', M.SPECIAL_MAP.bigFridge.fee, 50000);
  eq('안마의자 80,000', M.SPECIAL_MAP.massage.fee, 80000);
  eq('시스템행거 60,000', M.SPECIAL_MAP.hanger.fee, 60000);
  eq('벽걸이 TV 50,000', M.SPECIAL_MAP.wallTv.fee, 50000);
  eq('특수품목 합계 390,000', M.SPECIALS.reduce(function (s, x) { return s + x.fee; }, 0), 390000);

  /* ── 3. 차량 판정 ── */
  eq('pickTruck 0 → 1톤', M.pickTruck(0).index, 0);
  eq('pickTruck 6 → 1톤', M.pickTruck(6).index, 0);
  eq('pickTruck 6.01 → 1톤×2', M.pickTruck(6.01).index, 1);
  eq('pickTruck 12 → 1톤×2', M.pickTruck(12).index, 1);
  eq('pickTruck 12.01 → 2.5톤', M.pickTruck(12.01).index, 2);
  eq('pickTruck 14 → 2.5톤', M.pickTruck(14).index, 2);
  eq('pickTruck 14.01 → 5톤', M.pickTruck(14.01).index, 3);
  eq('pickTruck 27 → 5톤', M.pickTruck(27).index, 3);
  eq('pickTruck 27.01 → 5톤+1톤', M.pickTruck(27.01).index, 4);
  eq('pickTruck 33 → 5톤+1톤', M.pickTruck(33).index, 4);
  eq('pickTruck 33.01 → 초과', M.pickTruck(33.01).overflow, true);
  eq('pickTruck 33.01 index 마지막', M.pickTruck(33.01).index, 4);
  eq('pickTruck 33 초과 아님', M.pickTruck(33).overflow, false);

  /* ── 4. 사다리차·엘리베이터·계단 ── */
  eq('사다리 1층 0', M.ladderFee(1), 0);
  eq('사다리 2층 150,000', M.ladderFee(2), 150000);
  eq('사다리 5층 150,000', M.ladderFee(5), 150000);
  eq('사다리 6층 160,000', M.ladderFee(6), 160000);
  eq('사다리 7층 160,000', M.ladderFee(7), 160000);
  eq('사다리 8층 170,000', M.ladderFee(8), 170000);
  eq('사다리 10층 180,000', M.ladderFee(10), 180000);
  eq('사다리 12층 190,000', M.ladderFee(12), 190000);
  eq('사다리 14층 200,000', M.ladderFee(14), 200000);
  eq('사다리 15층 210,000', M.ladderFee(15), 210000);
  eq('사다리 16층 220,000', M.ladderFee(16), 220000);
  eq('사다리 17층 230,000', M.ladderFee(17), 230000);
  eq('사다리 18층 250,000', M.ladderFee(18), 250000);
  eq('사다리 19층 260,000', M.ladderFee(19), 260000);
  eq('사다리 20층 280,000', M.ladderFee(20), 280000);
  eq('사다리 21층 310,000', M.ladderFee(21), 310000);
  eq('사다리 22층 340,000', M.ladderFee(22), 340000);
  eq('사다리 23층 370,000', M.ladderFee(23), 370000);
  eq('사다리 24층 400,000', M.ladderFee(24), 400000);
  eq('사다리 25층 500,000', M.ladderFee(25), 500000);
  eq('사다리 26층 600,000', M.ladderFee(26), 600000);
  eq('사다리 27층 700,000', M.ladderFee(27), 700000);
  eq('사다리 40층 700,000', M.ladderFee(40), 700000);
  eq('사다리 규격 4층', M.ladderSize(4), '1톤 25m');
  eq('사다리 규격 10층', M.ladderSize(10), '2.5톤 38m');
  eq('사다리 규격 15층', M.ladderSize(15), '3.5톤 45m');
  eq('사다리 규격 20층', M.ladderSize(20), '5톤 64m');
  eq('사다리 규격 26층', M.ladderSize(26), '5톤 이상·협의');
  eq('양중비 5층 0', M.elevatorHoistFee(5), 0);
  eq('양중비 6층 50,000', M.elevatorHoistFee(6), 50000);
  eq('양중비 10층 50,000', M.elevatorHoistFee(10), 50000);
  eq('양중비 11층 100,000', M.elevatorHoistFee(11), 100000);
  eq('양중비 15층 100,000', M.elevatorHoistFee(15), 100000);
  eq('양중비 16층 150,000', M.elevatorHoistFee(16), 150000);
  eq('양중비 20층 150,000', M.elevatorHoistFee(20), 150000);
  eq('양중비 21층 200,000', M.elevatorHoistFee(21), 200000);
  eq('양중비 25층 200,000', M.elevatorHoistFee(25), 200000);
  eq('양중비 26층 250,000', M.elevatorHoistFee(26), 250000);
  eq('계단 1층 0', M.stairsFee(1), 0);
  eq('계단 2층 30,000', M.stairsFee(2), 30000);
  eq('계단 3층 60,000', M.stairsFee(3), 60000);
  eq('계단 5층 120,000', M.stairsFee(5), 120000);
  eq('계단 10층 270,000', M.stairsFee(10), 270000);
  eq('엘리베이터 사용료 1톤 50,000', M.ELEV_BASE.t1, 50000);
  eq('엘리베이터 사용료 5톤 100,000', M.ELEV_BASE.t5, 100000);

  var lf1 = M.locationFee({ method: 'ladder', floor: 4 }, 't1');
  eq('1층 작업비 0', M.locationFee({ method: 'elevator', floor: 1 }, 't5').fee, 0);
  eq('1층 작업비 0 (계단)', M.locationFee({ method: 'stairs', floor: 1 }, 't5').fee, 0);
  eq('사다리 4층 비용', lf1.fee, 150000);
  ok('사다리 4층 규칙 문구', lf1.rule.indexOf('1톤 25m') >= 0, lf1.rule);
  var lf2 = M.locationFee({ method: 'elevator', floor: 12 }, 't25');
  eq('엘리베이터 12층 2.5톤 180,000', lf2.fee, 180000);
  eq('엘리베이터 12층 base 80,000', lf2.base, 80000);
  eq('엘리베이터 12층 hoist 100,000', lf2.hoist, 100000);
  var lf3 = M.locationFee({ method: 'elevator', floor: 3 }, 't1');
  eq('엘리베이터 3층 1톤 50,000', lf3.fee, 50000);
  eq('엘리베이터 3층 hoist 0', lf3.hoist, 0);
  var lf4 = M.locationFee({ method: 'stairs', floor: 4 }, 't1');
  eq('계단 4층 90,000', lf4.fee, 90000);
  ok('계단 5층 이상 안내', M.locationFee({ method: 'stairs', floor: 5 }, 't1').note.indexOf('5층 이상') >= 0);
  ok('사다리 25층 안내', M.locationFee({ method: 'ladder', floor: 25 }, 't5').note.indexOf('25층') >= 0);
  ok('사다리 27층 협의 안내', M.locationFee({ method: 'ladder', floor: 30 }, 't5').note.indexOf('협의') >= 0);
  eq('locationFee 잘못된 방식 → ladder', M.locationFee({ method: 'zzz', floor: 3 }, 't1').method, 'ladder');
  eq('locationFee 층수 최소 1', M.locationFee({ method: 'ladder', floor: 0 }, 't1').floor, 1);
  eq('locationFee 층수 최대 60', M.locationFee({ method: 'ladder', floor: 999 }, 't1').floor, 60);

  /* ── 5. 거리 할증 ── */
  var d10 = M.distanceCalc(10, 't1');
  eq('거리 10km 이내 0', d10.fee, 0);
  eq('거리 10km 초과 0', d10.extraKm, 0);
  var d12 = M.distanceCalc(12, 't1');
  eq('거리 12km 1톤 6,000', d12.fee, 6000);
  eq('거리 12km 초과 2km', d12.extraKm, 2);
  eq('거리 12km 단가 3,000', d12.rate, 3000);
  eq('거리 38km 5톤 140,000', M.distanceCalc(38, 't5').fee, 140000);
  eq('거리 12km 2.5톤 8,000', M.distanceCalc(12, 't25').fee, 8000);
  eq('거리 12km 1톤×2 12,000', M.distanceCalc(12, 't1x2').fee, 12000);
  eq('거리 12km 5톤+1톤 16,000', M.distanceCalc(12, 't5p1').fee, 16000);
  eq('거리 0km 0', M.distanceCalc(0, 't5').fee, 0);
  eq('거리 100km 장거리 표시', M.distanceCalc(100, 't5').long, true);
  eq('거리 99km 장거리 아님', M.distanceCalc(99, 't5').long, false);

  /* ── 6. 날짜 할증·손없는 날 ── */
  eq('손없는 날 표 136일', M.SONLESS_DAY_COUNT, 136);
  eq('2026 손없는 날 68일', M.SONLESS_DAYS['2026'].length, 68);
  eq('2027 손없는 날 68일', M.SONLESS_DAYS['2027'].length, 68);
  ok('2026-12-27 손없는 날', M.isSonless('2026-12-27'));
  ok('2026-12-28 손없는 날', M.isSonless('2026-12-28'));
  ok('2026-12-22 손없는 날 아님', !M.isSonless('2026-12-22'));
  ok('2027-01-06 손없는 날', M.isSonless('2027-01-06'));
  ok('2026-07-04 손없는 날', M.isSonless('2026-07-04'));

  var diA = M.dateInfo('2026-12-27', false);
  eq('12/27 일요일 weekend', diA.weekend, true);
  eq('12/27 손없는날', diA.sonless, true);
  eq('12/27 월말', diA.monthEnd, true);
  near('12/27 할증 35%', diA.rate, 0.35);
  eq('12/27 할증 항목 3개', diA.parts.length, 3);
  eq('12/27 요일 라벨', diA.weekdayKo, '일');

  var diB = M.dateInfo('2026-12-22', false);
  eq('12/22 평일 할증 0', diB.rate, 0);
  eq('12/22 할증 항목 0', diB.parts.length, 0);
  eq('12/22 화요일', diB.weekdayKo, '화');

  var diC = M.dateInfo('2026-12-28', false);
  eq('12/28 월요일 weekend 아님', diC.weekend, false);
  eq('12/28 손없는날', diC.sonless, true);
  eq('12/28 월말', diC.monthEnd, true);
  near('12/28 할증 25%', diC.rate, 0.25);

  var diD = M.dateInfo('2026-12-25', false);
  eq('12/25 월말 시작', diD.monthEnd, true);
  eq('12/25 손없는날 아님', diD.sonless, false);
  near('12/25 할증 5%', diD.rate, 0.05);

  var diE = M.dateInfo('2026-12-24', false);
  eq('12/24 월말 아님', diE.monthEnd, false);
  eq('12/24 할증 0', diE.rate, 0);

  var diF = M.dateInfo('2026-12-19', false);
  eq('12/19 토요일 weekend', diF.weekend, true);
  eq('12/19 손없는날 아님', diF.sonless, false);
  near('12/19 주말 10%', diF.rate, 0.10);

  var diG = M.dateInfo('2026-12-22', true);
  eq('손없는날 직접 지정', diG.sonless, true);
  eq('손없는날 직접 지정은 표에 없음', diG.sonlessTable, false);
  near('손없는날 직접 지정 20%', diG.rate, 0.20);

  var diH = M.dateInfo('', false);
  eq('날짜 없음 valid false', diH.valid, false);
  eq('날짜 없음 할증 0', diH.rate, 0);
  var diI = M.dateInfo('2026-02-30', false);
  eq('잘못된 날짜 valid false', diI.valid, false);

  /* ── 7. normalize ── */
  var n1 = M.normalize({});
  eq('normalize 기본 moveType', n1.moveType, 'general');
  eq('normalize 기본 origin.floor', n1.origin.floor, 1);
  eq('normalize 잘못된 moveType → general', M.normalize({ moveType: 'xxx' }).moveType, 'general');
  eq('normalize 층수 clamp 하한', M.normalize({ origin: { floor: -5 } }).origin.floor, 1);
  eq('normalize 층수 clamp 상한', M.normalize({ dest: { floor: 500 } }).dest.floor, 60);
  eq('normalize 품목 수량 정수', M.normalize({ items: { box: 3.7 } }).items.box, 4);
  eq('normalize 품목 수량 음수 0', M.normalize({ items: { box: -2 } }).items.box, undefined);
  eq('normalize 모르는 품목 무시', Object.keys(M.normalize({ items: { zzz: 3 } }).items).length, 0);
  eq('normalize 견적 음수 0', M.normalize({ quote: -100 }).quote, 0);
  eq('normalize 거리 999 상한', M.normalize({ distanceKm: 5000 }).distanceKm, 999);
  eq('normalize 특수품목 허용만', Object.keys(M.normalize({ specials: { piano: true, zzz: true } }).specials).length, 1);
  eq('normalize 날짜 잘못 → 빈 문자열', M.normalize({ date: '2026-99-99' }).date, '');

  /* ── 8. 프리셋 1~3 계산 ── */
  var p1in = M.presetInput('one-room', TODAY);
  var p1 = M.compute(p1in);
  var j1 = M.judge(p1);
  near('프리셋1 CBM 5.49', p1.cbm, 5.49, 1e-9);
  eq('프리셋1 차량 1톤 용달', p1.truck.id, 't1');
  near('프리셋1 적재율 91.5%', p1.truck.loadPct, 5.49 / 6);
  eq('프리셋1 품목 8종', p1.items.length, 8);
  eq('프리셋1 총 수량 13', p1.itemCount, 13);
  eq('프리셋1 기본 운임 120,000', p1.base, 120000);
  eq('프리셋1 출발 150,000', p1.origin.fee, 150000);
  eq('프리셋1 도착 50,000', p1.dest.fee, 50000);
  eq('프리셋1 거리 6,000', p1.distance.fee, 6000);
  eq('프리셋1 날짜 할증 0', p1.dateSurcharge, 0);
  eq('프리셋1 표준 견적 326,000', p1.expected, 326000);
  eq('프리셋1 하한 293,000', p1.range.low, 293000);
  eq('프리셋1 상한 375,000', p1.range.high, 375000);
  eq('프리셋1 과다 기준 450,000', p1.range.warnHigh, 450000);
  eq('프리셋1 견적 판정 ok', p1.quote.level, 'ok');
  eq('프리셋1 견적 차이 24,000', p1.quote.diff, 24000);
  eq('프리셋1 판정 라벨 적정', j1.label, '적정');
  eq('프리셋1 판정 level ok', j1.level, 'ok');
  ok('프리셋1 판정 제목 금액', j1.title.indexOf('350,000') >= 0 && j1.title.indexOf('적정') >= 0, j1.title);
  ok('프리셋1 적재 finding', findKey(j1, 'load') && findKey(j1, 'load').text.indexOf('91.5%') >= 0, findKey(j1, 'load') && findKey(j1, 'load').text);
  ok('프리셋1 평일 finding', findKey(j1, 'date') && findKey(j1, 'date').text.indexOf('날짜 할증 없음') >= 0);
  ok('프리셋1 거리 finding', findKey(j1, 'distance') && findKey(j1, 'distance').text.indexOf('6,000') >= 0);
  ok('프리셋1 사다리 finding', findKey(j1, '출발-ladder') && findKey(j1, '출발-ladder').text.indexOf('4층') >= 0);
  ok('프리셋1 엘리베이터 finding', findKey(j1, '도착-elev') && findKey(j1, '도착-elev').text.indexOf('3층') >= 0);

  var p2in = M.presetInput('two-room', TODAY);
  var p2 = M.compute(p2in);
  var j2 = M.judge(p2);
  near('프리셋2 CBM 12.58', p2.cbm, 12.58, 1e-9);
  eq('프리셋2 차량 2.5톤', p2.truck.id, 't25');
  near('프리셋2 적재율 89.8%', p2.truck.loadPct, 12.575 / 14, 1e-3);
  eq('프리셋2 기본 운임 800,000', p2.base, 800000);
  eq('프리셋2 출발 130,000', p2.origin.fee, 130000);
  eq('프리셋2 도착 180,000', p2.dest.fee, 180000);
  eq('프리셋2 특수품목 50,000', p2.specialTotal, 50000);
  eq('프리셋2 특수품목 1개', p2.specials.length, 1);
  eq('프리셋2 거리 0', p2.distance.fee, 0);
  near('프리셋2 날짜 할증률 35%', p2.dateInfo.rate, 0.35);
  eq('프리셋2 날짜 할증 280,000', p2.dateSurcharge, 280000);
  eq('프리셋2 소계 1,160,000', p2.subtotal, 1160000);
  eq('프리셋2 표준 견적 1,440,000', p2.expected, 1440000);
  eq('프리셋2 하한 1,296,000', p2.range.low, 1296000);
  eq('프리셋2 상한 1,656,000', p2.range.high, 1656000);
  eq('프리셋2 과다 기준 1,987,000', p2.range.warnHigh, 1987000);
  eq('프리셋2 견적 판정 warn', p2.quote.level, 'warn');
  eq('프리셋2 견적 차이 410,000', p2.quote.diff, 410000);
  eq('프리셋2 판정 라벨 주의', j2.label, '주의');
  eq('프리셋2 판정 level warn', j2.level, 'warn');
  ok('프리셋2 판정 제목 상한 초과', j2.title.indexOf('194,000') >= 0, j2.title);
  ok('프리셋2 판정 부제 협의', j2.sub.indexOf('추가금 협의 필요') >= 0, j2.sub);
  ok('프리셋2 날짜 finding', findKey(j2, 'date') && findKey(j2, 'date').text.indexOf('35%') >= 0 && findKey(j2, 'date').text.indexOf('280,000') >= 0);
  ok('프리셋2 벽걸이 finding', findKey(j2, 'sp-wallTv') && findKey(j2, 'sp-wallTv').text.indexOf('50,000') >= 0);

  var p3in = M.presetInput('thirty-pyeong', TODAY);
  var p3 = M.compute(p3in);
  var j3 = M.judge(p3);
  near('프리셋3 CBM 25.36', p3.cbm, 25.36, 1e-9);
  eq('프리셋3 차량 5톤', p3.truck.id, 't5');
  near('프리셋3 적재율 93.9%', p3.truck.loadPct, 25.355 / 27, 1e-3);
  eq('프리셋3 기본 운임 1,300,000', p3.base, 1300000);
  eq('프리셋3 출발 210,000', p3.origin.fee, 210000);
  eq('프리셋3 도착 190,000', p3.dest.fee, 190000);
  eq('프리셋3 거리 140,000', p3.distance.fee, 140000);
  eq('프리셋3 특수품목 4종', p3.specials.length, 4);
  eq('프리셋3 특수품목 240,000', p3.specialTotal, 240000);
  near('프리셋3 날짜 할증률 25%', p3.dateInfo.rate, 0.25);
  eq('프리셋3 날짜 할증 360,000', p3.dateSurcharge, 360000);
  eq('프리셋3 소계 2,080,000', p3.subtotal, 2080000);
  eq('프리셋3 표준 견적 2,440,000', p3.expected, 2440000);
  eq('프리셋3 하한 2,196,000', p3.range.low, 2196000);
  eq('프리셋3 상한 2,806,000', p3.range.high, 2806000);
  eq('프리셋3 과다 기준 3,367,000', p3.range.warnHigh, 3367000);
  eq('프리셋3 견적 판정 bad', p3.quote.level, 'bad');
  eq('프리셋3 견적 차이 1,460,000', p3.quote.diff, 1460000);
  eq('프리셋3 판정 라벨 과다청구 의심', j3.label, '과다청구 의심');
  eq('프리셋3 판정 level bad', j3.level, 'bad');
  ok('프리셋3 판정 제목 상한 차액', j3.title.indexOf('1,094,000') >= 0, j3.title);
  ok('프리셋3 판정 부제', j3.sub.indexOf('과다청구 의심') >= 0, j3.sub);
  ok('프리셋3 거리 finding', findKey(j3, 'distance') && findKey(j3, 'distance').text.indexOf('28km') >= 0);
  ok('프리셋3 대형 냉장고 finding', !!findKey(j3, 'sp-bigFridge'));
  ok('프리셋3 안마의자 finding', !!findKey(j3, 'sp-massage'));
  ok('프리셋3 시스템행거 finding', !!findKey(j3, 'sp-hanger'));

  eq('프리셋 3종', M.PRESETS.length, 3);
  eq('presetById two-room', M.presetById('two-room').label, '투룸 2.5톤 반포장');
  eq('presetById 없음 null', M.presetById('zzz'), null);
  var pc = M.presetInput('one-room', TODAY);
  pc.items.box = 99;
  eq('presetInput 깊은 복사 원본 불변', M.presetById('one-room').data.items.box, 6);
  eq('presetInput preset id', pc.preset, 'one-room');
  eq('presetInput today', pc.today, TODAY);

  /* ── 9. 견적 판정 경계 ── */
  function qCase(quote, extra) {
    var inp = base(extra || {});
    inp.quote = quote;
    inp.items = { box: 10 }; /* 1.65 CBM → 1톤, 기본 120,000 */
    var res = M.compute(inp);
    return { res: res, j: M.judge(res) };
  }
  var qNone = qCase(0);
  eq('견적 미입력 level none', qNone.res.quote.level, 'none');
  eq('견적 미입력 라벨', qNone.j.label, '견적 미입력');
  eq('견적 미입력 판정 level none', qNone.j.level, 'none');
  ok('견적 미입력 표준 범위 제목', qNone.j.title.indexOf('108,000') >= 0 && qNone.j.title.indexOf('138,000') >= 0, qNone.j.title);

  var qLow = qCase(100000); /* expected 120,000 → low 108,000, high 138,000 */
  eq('경계 표준 120,000', qLow.res.expected, 120000);
  eq('경계 하한 108,000', qLow.res.range.low, 108000);
  eq('경계 상한 138,000', qLow.res.range.high, 138000);
  eq('경계 과다 166,000', qLow.res.range.warnHigh, 166000);
  eq('하한 미만 75.6% → ok', qLow.res.quote.level, 'ok');
  ok('하한 미만 ok 제목', qLow.j.title.indexOf('표준 하한보다') >= 0, qLow.j.title);

  var qWithin = qCase(120000);
  eq('표준 금액 → ok', qWithin.res.quote.level, 'ok');
  eq('표준 금액 판정 라벨 적정', qWithin.j.label, '적정');

  var qAtHigh = qCase(138000);
  eq('상한 정확히 → ok', qAtHigh.res.quote.level, 'ok');
  var qOverHigh = qCase(139000);
  eq('상한 초과 → warn', qOverHigh.res.quote.level, 'warn');
  eq('상한 초과 라벨 주의', qOverHigh.j.label, '주의');
  ok('상한 초과 부제 협의', qOverHigh.j.sub.indexOf('추가금 협의 필요') >= 0, qOverHigh.j.sub);
  var qAtWarnHigh = qCase(166000);
  eq('과다 기준 정확히 → warn', qAtWarnHigh.res.quote.level, 'warn');
  var qOverWarnHigh = qCase(166001);
  eq('과다 기준 초과 → bad', qOverWarnHigh.res.quote.level, 'bad');
  eq('과다 기준 초과 라벨', qOverWarnHigh.j.label, '과다청구 의심');
  eq('과다 기준 초과 level bad', qOverWarnHigh.j.level, 'bad');

  var qLowball = qCase(75000); /* 108,000 * 0.7 = 75,600 */
  eq('하한 70% 미만 → warn', qLowball.res.quote.level, 'warn');
  ok('저가 함정 제목', qLowball.j.title.indexOf('70% 미만') >= 0, qLowball.j.title);
  ok('저가 함정 finding', findKey(qLowball.j, 'quote').text.indexOf('저가 함정') >= 0);
  var qLowballEdge = qCase(75600);
  eq('하한 70% 정확히 → ok', qLowballEdge.res.quote.level, 'ok');

  var qNeg = qCase(-500);
  eq('견적 음수 → 미입력 처리', qNeg.res.quote.entered, false);

  /* ── 10. 커스텀 계산 ── */
  var c1 = M.compute(base({ items: {}, moveType: 'general' }));
  eq('빈 짐 CBM 0', c1.cbm, 0);
  eq('빈 짐 적재율 0', c1.truck.loadPct, 0);
  eq('빈 짐 1톤 기본', c1.truck.id, 't1');
  eq('빈 짐 기본 운임 120,000', c1.expected, 120000);
  ok('빈 짐 경고 finding', findKey(M.judge(c1), 'load').level === 'warn');

  var c2 = M.compute(base({ items: { box: 36 } })); /* 5.94 CBM */
  near('박스 36개 5.94 CBM', c2.cbm, 5.94);
  eq('박스 36개 1톤', c2.truck.id, 't1');
  eq('적재율 99% 경고', findKey(M.judge(c2), 'load').level, 'warn');

  var c3 = M.compute(base({ items: { box: 37 } })); /* 6.105 → 1톤×2 */
  eq('박스 37개 1톤×2', c3.truck.id, 't1x2');
  eq('박스 37개 기본 운임 220,000', c3.base, 220000);
  near('박스 37개 적재율 50.9%', c3.truck.loadPct, 6.105 / 12, 1e-3);
  eq('적재율 55% 미만 info', findKey(M.judge(c3), 'load').level, 'info');

  var c4 = M.compute(base({ items: { 'bed-queen': 15 } })); /* 33.0 CBM */
  near('퀸 침대 15개 33 CBM', c4.cbm, 33);
  eq('33 CBM 5톤+1톤', c4.truck.id, 't5p1');
  eq('33 CBM 초과 아님', c4.truck.overflow, false);
  var c5 = M.compute(base({ items: { 'bed-queen': 16 } })); /* 35.2 CBM */
  eq('퀸 침대 16개 초과', c5.truck.overflow, true);
  eq('초과 시 5톤+1톤 유지', c5.truck.id, 't5p1');
  eq('초과 시 judge bad', findKey(M.judge(c5), 'load').level, 'bad');
  var c5b = M.compute(base({ items: { box: 99 } })); /* 16.335 → 5톤 */
  near('박스 99개 16.34 CBM', c5b.cbm, 16.34, 1e-9);
  eq('박스 99개 5톤', c5b.truck.id, 't5');

  var c6 = M.compute(base({ moveType: 'semi', items: { 'bed-queen': 6 } })); /* 13.2 → 2.5톤 */
  eq('침대 6개 13.2 CBM 2.5톤', c6.truck.id, 't25');
  eq('2.5톤 반포장 800,000', c6.base, 800000);

  var c7 = M.compute(base({ items: { box: 10 }, specials: { bigFridge: true, piano: true, massage: true, hanger: true, wallTv: true } }));
  eq('특수품목 5종 합계 390,000', c7.specialTotal, 390000);
  eq('특수품목 5종 표준 510,000', c7.expected, 120000 + 390000);
  ok('피아노 finding warn', findKey(M.judge(c7), 'sp-piano').level === 'warn');

  var c8 = M.compute(base({ items: { box: 10 }, date: '2026-12-27', distanceKm: 12 }));
  near('날짜 35% + 거리 6,000', c8.dateSurcharge, (120000 + 6000) * 0.35);
  eq('날짜+거리 표준', c8.expected, 120000 + 6000 + 44100);

  var c9 = M.compute(base({ items: { box: 10 }, date: '2026-12-22', sonlessManual: true }));
  eq('손없는날 수동 20%', c9.dateSurcharge, 24000);
  eq('손없는날 수동 표준 144,000', c9.expected, 144000);

  var c10 = M.compute(base({ items: { box: 10 }, origin: { method: 'stairs', floor: 6 }, dest: { method: 'elevator', floor: 20 } }));
  eq('계단 6층 150,000', c10.origin.fee, 150000);
  eq('엘리베이터 20층 1톤 50,000+150,000', c10.dest.fee, 200000);
  eq('작업 합계 350,000', c10.workTotal, 350000);
  ok('계단 6층 finding warn', findKey(M.judge(c10), '출발-stairs').level === 'warn');
  ok('엘리베이터 20층 finding info', findKey(M.judge(c10), '도착-elev').level === 'info');

  var c11 = M.compute(base({ items: { box: 10 }, origin: { method: 'ladder', floor: 25 } }));
  eq('사다리 25층 500,000', c11.origin.fee, 500000);
  ok('사다리 25층 finding warn', findKey(M.judge(c11), '출발-ladder').level === 'warn');

  var c12 = M.compute(base({ items: { box: 10 }, dest: { method: 'stairs', floor: 3 } }));
  eq('계단 3층 60,000', c12.dest.fee, 60000);
  ok('계단 3층 finding info', findKey(M.judge(c12), '도착-stairs').level === 'info');

  var c13 = M.compute(base({ items: { box: 10 }, distanceKm: 120 }));
  eq('장거리 120km 1톤 330,000', c13.distance.fee, 330000);
  ok('장거리 finding warn', findKey(M.judge(c13), 'distance').level === 'warn');
  ok('장거리 finding 문구', findKey(M.judge(c13), 'distance').text.indexOf('장거리') >= 0);

  var c14 = M.compute(base({ items: { box: 10 }, moveType: 'full' }));
  eq('1톤 포장 500,000', c14.base, 500000);

  /* ── 11. 체크리스트 ── */
  var cl1 = M.checklist(p1);
  var groups1 = {};
  cl1.forEach(function (c) { groups1[c.group] = true; });
  eq('체크리스트 그룹 5개', Object.keys(groups1).length, 5);
  ok('체크리스트 항목 15개 이상', cl1.length >= 15, cl1.length);
  ok('체크리스트 그룹명 계약 전', !!groups1['계약 전 — 업체·견적 확인']);
  ok('체크리스트 그룹명 계약서', !!groups1['견적서·계약서']);
  ok('체크리스트 그룹명 당일', !!groups1['당일 현장']);
  ok('체크리스트 그룹명 사고', !!groups1['사고·배상']);
  ok('체크리스트 그룹명 최종', !!groups1['최종 확인']);
  var clTxt1 = cl1.map(function (c) { return c.text; }).join(' | ');
  ok('체크리스트 특약 문구 항목', clTxt1.indexOf('표준약관 제8조') >= 0);
  ok('체크리스트 계약금 10%', clTxt1.indexOf('10%') >= 0);
  ok('체크리스트 사다리 재세팅 항목', clTxt1.indexOf('재세팅') >= 0);
  ok('체크리스트 평일엔 날짜 할증 항목 없음', clTxt1.indexOf('날짜 할증') < 0);

  var cl2 = M.checklist(p2);
  var clTxt2 = cl2.map(function (c) { return c.text; }).join(' | ');
  ok('체크리스트 프리셋2 날짜 할증 반영', clTxt2.indexOf('날짜 할증 35%') >= 0);
  ok('체크리스트 프리셋2 엘리베이터 항목', clTxt2.indexOf('엘리베이터 사용료') >= 0);
  ok('체크리스트 프리셋2 벽걸이 항목', clTxt2.indexOf('벽걸이 TV 추가금 50,000원') >= 0);
  ok('체크리스트 프리셋2 협상 문구', clTxt2.indexOf('협상 문구') >= 0 && clTxt2.indexOf('1,656,000') >= 0);

  var cl3 = M.checklist(M.compute(base({ items: { box: 10 }, origin: { method: 'stairs', floor: 4 } })));
  var clTxt3 = cl3.map(function (c) { return c.text; }).join(' | ');
  ok('체크리스트 계단 항목', clTxt3.indexOf('계단 작업 층수') >= 0);

  var clTxtAll = M.checklistText(p1);
  ok('체크리스트 텍스트 헤더', clTxtAll.indexOf('[MoveQuote Guard]') === 0, clTxtAll.slice(0, 40));
  ok('체크리스트 텍스트 체크박스', clTxtAll.indexOf('□') >= 0);
  ok('체크리스트 텍스트 참고용 고지', clTxtAll.indexOf('표준약관') >= 0);
  ok('체크리스트 텍스트 줄 수', clTxtAll.split('\n').length >= cl1.length);

  /* ── 12. 계약서 특약 문구 ── */
  var cl2txt = M.clauseText(p2);
  ok('특약 헤더', cl2txt.indexOf('[이사 계약서 특약 문구 — MoveQuote Guard]') === 0);
  ok('특약 총 운임 견적 금액', cl2txt.indexOf('1,850,000원') >= 0);
  ok('특약 제8조 제2항', cl2txt.indexOf('표준약관 제8조 제2항') >= 0);
  ok('특약 제8조 제3항', cl2txt.indexOf('표준약관 제8조 제3항') >= 0);
  ok('특약 제6조', cl2txt.indexOf('표준약관 제6조') >= 0);
  ok('특약 제9조', cl2txt.indexOf('표준약관 제9조') >= 0);
  ok('특약 제14조·제19조', cl2txt.indexOf('표준약관 제14조·제19조') >= 0);
  ok('특약 차량 톤수', cl2txt.indexOf('2.5톤') >= 0);
  ok('특약 이사 형태', cl2txt.indexOf('반포장이사') >= 0);
  ok('특약 특수품목', cl2txt.indexOf('벽걸이 TV') >= 0);
  ok('특약 작업 조건', cl2txt.indexOf('출발지 엘리베이터 8층') >= 0 && cl2txt.indexOf('도착지 엘리베이터 12층') >= 0);
  ok('특약 날짜 할증', cl2txt.indexOf('손없는날 +20%') >= 0);
  ok('특약 표준 범위', cl2txt.indexOf('1,296,000~1,656,000') >= 0);

  var cl3txt = M.clauseText(p3);
  ok('특약 프리셋3 특수품목 4종', cl3txt.indexOf('대형 냉장고·안마의자·시스템행거·벽걸이 TV') >= 0, cl3txt.slice(0, 300));
  ok('특약 프리셋3 거리', cl3txt.indexOf('38km') >= 0);

  var clNoQuote = M.clauseText(p1);
  /* p1은 견적 350,000 있음 */
  ok('특약 프리셋1 견적 350,000', clNoQuote.indexOf('350,000원') >= 0);
  var p1noq = M.compute(base({ items: { box: 10 } }));
  var clNoQuote2 = M.clauseText(p1noq);
  ok('특약 견적 미입력 시 상한 기재', clNoQuote2.indexOf('138,000원') >= 0 && clNoQuote2.indexOf('표준 견적 108,000~138,000원 범위') >= 0, clNoQuote2.slice(0, 200));

  /* ── 13. 요약·CSV ── */
  var sm2 = M.summaryText(p2in, p2, j2);
  ok('요약 헤더', sm2.indexOf('[이사 견적 요약 — MoveQuote Guard]') === 0);
  ok('요약 이사 형태', sm2.indexOf('반포장이사') >= 0);
  ok('요약 CBM', sm2.indexOf('12.58 CBM') >= 0);
  ok('요약 차량', sm2.indexOf('2.5톤') >= 0);
  ok('요약 표준 견적', sm2.indexOf('1,440,000') >= 0);
  ok('요약 하한~상한', sm2.indexOf('1,296,000~1,656,000') >= 0);
  ok('요약 업체 견적', sm2.indexOf('1,850,000') >= 0);
  ok('요약 판정', sm2.indexOf('주의') >= 0 && sm2.indexOf('194,000') >= 0);
  ok('요약 참고용 고지', sm2.indexOf('참고용 시뮬레이션') >= 0);

  var csv2 = M.csvText(p2);
  var lines2 = csv2.split('\n');
  eq('CSV 헤더', lines2[0], '구분,항목,수량,단가(원),금액(원),비고');
  ok('CSV 품목 행 수', lines2.filter(function (l) { return l.indexOf('짐,') === 0; }).length === p2.items.length, p2.items.length);
  ok('CSV 차량 행', csv2.indexOf('차량,권장 2.5톤') >= 0);
  ok('CSV 기본 운임 행', csv2.indexOf('기본 운임 (반포장이사 · 2.5톤)') >= 0);
  ok('CSV 출발지 행', csv2.indexOf('출발지 엘리베이터 8층') >= 0);
  ok('CSV 도착지 행', csv2.indexOf('도착지 엘리베이터 12층') >= 0);
  ok('CSV 특수품목 행', csv2.indexOf('특수품목 — 벽걸이 TV 해체·설치') >= 0);
  ok('CSV 날짜 할증 행', csv2.indexOf('날짜 할증 (손없는날 +20% · 주말 +10% · 월말 +5%)') >= 0);
  ok('CSV 합계 행', csv2.indexOf('합계,표준 견적,1,,1440000') >= 0, lines2[lines2.length - 3]);
  ok('CSV 판정 행', csv2.indexOf('판정,업체 견적,1,,1850000') >= 0);
  ok('CSV 판정 라벨', csv2.indexOf('주의 — 업체 견적 1,850,000원') >= 0);
  ok('CSV 차이 행', csv2.indexOf('410000') >= 0 && csv2.indexOf('28.5%') >= 0);
  var csv1 = M.csvText(p1);
  ok('CSV 프리셋1 판정 적정', csv1.indexOf('적정 — 업체 견적 350,000원') >= 0);
  ok('CSV 프리셋1 날짜 할증 없음 표기', csv1.indexOf('날짜 할증,') >= 0 && csv1.indexOf('0,') >= 0);

})();
