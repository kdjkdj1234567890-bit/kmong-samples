/* CAM Bill Guard 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__camTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var G = window.CAM;
  var T = window.__camTests = [];

  function ok(name, cond, detail) {
    T.push({ name: name, pass: !!cond, detail: detail == null ? '' : String(detail) });
  }
  function eq(name, actual, expected) {
    ok(name, actual === expected, 'actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected));
  }
  function close(name, actual, expected, tol) {
    var d = Math.abs(actual - expected);
    ok(name, isFinite(actual) && d <= (tol == null ? 0.01 : tol),
      'actual=' + actual + ' expected=' + expected);
  }
  function has(arr, v) { return arr.indexOf(v) >= 0; }
  function lvl(findings, key) {
    var f = findings.filter(function (x) { return x.key === key; })[0];
    return f ? f.level : 'none';
  }
  function two(areaA, areaB, itemTotal, billedA, billedB, extra) {
    var inp = {
      areaBasis: 'contract',
      items: [{ key: 'general', label: '일반관리비', basis: 'area', total: itemTotal, prev: itemTotal }],
      rooms: [
        { no: '101', ex: areaA, ct: areaA, billed: billedA, prev: billedA, meter: 0 },
        { no: '102', ex: areaB, ct: areaB, billed: billedB, prev: billedB, meter: 0 }
      ]
    };
    if (extra) Object.keys(extra).forEach(function (k) { inp[k] = extra[k]; });
    return inp;
  }

  /* ── 로드 ── */
  ok('엔진 전역 로드', !!G && typeof G.compute === 'function');
  eq('버전', G.VERSION, '1.0.0');
  eq('면적 기준 2종', Object.keys(G.AREA_BASES).length, 2);
  eq('배분 방식 3종', Object.keys(G.ALLOC_BASES).length, 3);
  eq('프리셋 4종', G.PRESETS.length, 4);
  eq('시나리오 4종', G.SCENARIOS.length, 4);
  eq('기본 항목 9종', G.ITEM_CATALOG.length, 9);
  eq('판정 라벨 정상', G.LEVEL_LABEL.ok, '정상');
  eq('판정 라벨 과다', G.LEVEL_LABEL.bad, '과다청구 의심');
  eq('판정 라벨 공실', G.LEVEL_LABEL.mut, '공실');

  /* ── 숫자 도우미 ── */
  eq('쉼표 문자열 숫자', G.num('1,200,000'), 1200000);
  eq('빈 값 기본값', G.num('', 7), 7);
  eq('null 기본값', G.num(null, 3), 3);
  eq('클램프 상한', G.clamp(9, 0, 5), 5);
  eq('10원 단위 반올림', G.roundTo(1141343.05, 10), 1141340);
  eq('100원 단위 반올림', G.roundTo(1141352, 100), 1141400);
  eq('단위 0은 정수 반올림', G.roundTo(100.6, 0), 101);
  close('백분율', G.pctOf(25, 200), 12.5, 0.0001);
  eq('분모 0 백분율', G.pctOf(10, 0), 0);
  eq('없는 면적기준은 계약면적', G.areaBasis('xx').id, 'contract');
  eq('없는 배분방식은 면적', G.allocBasis('xx').id, 'area');

  /* ── 호실 정규화 ── */
  var r1 = G.normRoom({ no: '101', ex: 33, ct: 0 }, 0);
  eq('계약면적 없으면 전용으로', r1.ct, 33);
  var r2 = G.normRoom({ no: '102', ex: 33, ct: 20 }, 0);
  eq('계약 < 전용이면 전용으로', r2.ct, 33);
  var r3 = G.normRoom({ ex: '28.6', ct: '39', billed: '994700', meter: '176000' }, 4);
  eq('문자열 전용 변환', r3.ex, 28.6);
  eq('문자열 고지 변환', r3.billed, 994700);
  eq('호실 번호 자동', r3.no, '105');
  var r4 = G.normRoom({}, 0);
  eq('빈 호실 전용 0', r4.ex, 0);
  eq('빈 호실 공실 아님', r4.vacant, false);
  eq('빈 호실 첫 번호', r4.no, '101');
  var r5 = G.normRoom({ no: 202, billed: -500 }, 0);
  eq('음수 고지 0으로', r5.billed, 0);
  eq('숫자 호실 번호 문자화', r5.no, '202');
  var rooms = G.normRooms([{ ex: 10, ct: 10 }, { ex: 20, ct: 20, vacant: true }]);
  eq('호실 정규화 개수', rooms.length, 2);
  eq('빈 목록', G.normRooms(null).length, 0);

  /* ── 항목 정규화 ── */
  var rr = G.normRooms([{ ex: 10, ct: 10, meter: 1200 }, { ex: 10, ct: 10, meter: 800 }]);
  var it1 = G.normItems([{ key: 'meter', label: '계량', basis: 'meter', total: null }], rr);
  eq('계량 합계 자동 계산', it1[0].total, 2000);
  eq('계량 자동 표시', it1[0].autoTotal, true);
  var it2 = G.normItems([{ key: 'meter', label: '계량', basis: 'meter', total: 1500 }], rr);
  eq('계량 직접 입력 우선', it2[0].total, 1500);
  var it3 = G.normItems([{ label: '항목', total: '300000' }], rr);
  eq('배분 방식 기본 면적', it3[0].basis, 'area');
  eq('항목 합계 문자 변환', it3[0].total, 300000);
  eq('항목 키 자동', it3[0].key, 'item1');
  eq('빈 항목 목록', G.normItems([], rr).length, 0);

  /* ── 안분 행렬 ── */
  var rm = G.normRooms([{ no: 'A', ex: 30, ct: 50, meter: 100 }, { no: 'B', ex: 30, ct: 50, meter: 300 }, { no: 'C', ex: 20, ct: 0, meter: 0, vacant: true }]);
  var w = [50, 50, 20];
  var items2 = G.normItems([
    { key: 'a', label: '면적', basis: 'area', total: 1200000 },
    { key: 'b', label: '정액', basis: 'equal', total: 1200000 },
    { key: 'meter', label: '계량', basis: 'meter' }
  ], G.normRooms([{ no: 'A', ex: 30, ct: 50, meter: 100 }, { no: 'B', ex: 30, ct: 50, meter: 300 }, { no: 'C', ex: 20, ct: 0, meter: 0, vacant: true }]));
  var m = G.allocMatrix(items2, rm, w, {});
  eq('가중치 합', m.totalWeight, 120);
  close('면적 안분 A', m.rows[0][0], 500000, 0.01);
  close('면적 안분 C(공실 포함)', m.rows[0][2], 200000, 0.01);
  close('정액 안분 A', m.rows[1][0], 400000, 0.01);
  close('계량 안분 B', m.rows[2][1], 300, 0.01);
  var me = G.allocMatrix(items2, rm, w, { excludeVacant: true });
  close('공실 제외 면적 A', me.rows[0][0], 600000, 0.01);
  eq('공실 제외 공실 0', me.rows[0][2], 0);
  close('공실 제외 정액 A', me.rows[1][0], 600000, 0.01);
  eq('공실 제외 입점 수', me.occCount, 2);

  /* ── 프리셋1 근린상가: 공식 대조 ── */
  var P1 = G.PRESETS[0].v;
  var c1 = G.compute(P1);
  var areaSum = c1.items.filter(function (i) { return i.basis === 'area'; })
    .reduce(function (a, b) { return a + b.total; }, 0);
  var hvac = c1.items.filter(function (i) { return i.key === 'hvac'; })[0].total;
  var roomN = P1.rooms.length;
  var ctSum = P1.rooms.reduce(function (a, r) { return a + r.ct; }, 0);
  eq('총 부과액 합', c1.totals.itemTotalAll, 10826000);
  eq('면적 가중치 합', c1.totals.areaAll, 536);
  eq('전용면적 합', c1.totals.exclusiveAll, 394.7);
  close('101 적정액 공식 대조', c1.rooms[0].proper, areaSum * 45 / ctSum + hvac / roomN + 214000, 0.01);
  close('202 적정액 공식 대조', c1.rooms[9].proper, areaSum * 67 / ctSum + hvac / roomN + 256000, 0.01);
  close('면적 항목 합계 대조', areaSum, 8076000, 0.01);
  close('적정액 합 = 총 부과액', c1.totals.properAll, c1.totals.itemTotalAll, 0.01);
  close('공실 몫 = 두 공실 적정액', c1.totals.vacShare,
    (areaSum * 45 / ctSum + hvac / roomN) * 2, 0.01);
  eq('공실 2실', c1.totals.countVacant, 2);
  eq('입점 8실', c1.totals.countOccupied, 8);
  close('입주율', c1.totals.occupancyRate, 446 / 536 * 100, 0.01);
  eq('101 판정 과다', c1.rooms[0].level, 'bad');
  eq('공실 판정', c1.rooms[6].level, 'mut');
  close('공실 전가 = 0 아님', c1.totals.vacShift, c1.totals.vacShare, 50);
  close('총 괴리 0에 가까움', c1.totals.diffNet, 0, 100);

  /* ── 프리셋2 지식산업센터 ── */
  var c2 = G.compute(G.PRESETS[1].v);
  eq('지산 공실 0', c2.totals.countVacant, 0);
  eq('지산 판정 주의', G.judge(c2).level, 'warn');
  eq('지산 307 주의', c2.rooms[6].level, 'warn');
  eq('지산 공실전가 없음', c2.totals.vacShift, 0);
  ok('지산 전용률 100% 미만', c2.totals.exclusiveRatio < 80 && c2.totals.exclusiveRatio > 60, c2.totals.exclusiveRatio);
  close('지산 총 괴리 0', c2.totals.diffNet, 0, 1);

  /* ── 프리셋3 오피스텔 정상 ── */
  var c3 = G.compute(G.PRESETS[2].v);
  var j3 = G.judge(c3);
  eq('오피스텔 판정 정상', j3.level, 'ok');
  eq('오피스텔 공실 1실', c3.totals.countVacant, 1);
  eq('오피스텔 전가 없음', c3.totals.vacShift, 0);
  close('오피스텔 관리단 부담 = 공실 몫', c3.totals.vacBorne, c3.totals.vacShare, 100);
  eq('오피스텔 과다 호실 없음', c3.rooms.filter(function (r) { return r.level === 'bad'; }).length, 0);
  eq('오피스텔 합계 정상', lvl(j3.findings, 'total'), 'ok');
  eq('오피스텔 공실 부담 정상', lvl(j3.findings, 'vacancy'), 'ok');
  eq('오피스텔 12실', c3.totals.countAll, 12);

  /* ── 프리셋4 복합상가 ── */
  var c4 = G.compute(G.PRESETS[3].v);
  var j4 = G.judge(c4);
  eq('복합상가 판정 과다', j4.level, 'bad');
  eq('복합상가 합계 초과', lvl(j4.findings, 'total'), 'bad');
  eq('복합상가 급등 경보', lvl(j4.findings, 'spike'), 'bad');
  eq('복합상가 공실 부과 경고', lvl(j4.findings, 'vacantBilled'), 'warn');
  ok('복합상가 공실에 부과됨', c4.totals.vacantBilled > 0, c4.totals.vacantBilled);
  ok('복합상가 전가 의심 존재', c4.totals.vacShift > 0, c4.totals.vacShift);

  /* ── 호실 판정 경계값 ── */
  function judgeOne(billed, properTotal) {
    var c = G.compute({
      items: [{ key: 'g', label: '일반관리비', basis: 'area', total: properTotal, prev: properTotal }],
      rooms: [{ no: '101', ex: 50, ct: 50, billed: billed, prev: billed }]
    });
    return c.rooms[0];
  }
  eq('15% 초과 과다', judgeOne(1150000, 1000000).level, 'bad');
  eq('15% 직전은 주의', judgeOne(1149999, 1000000).level, 'warn');
  eq('5% 초과 주의', judgeOne(1050000, 1000000).level, 'warn');
  eq('4% 정상', judgeOne(1040000, 1000000).level, 'ok');
  eq('금액 미달이면 정상', judgeOne(1019000, 1000000).level, 'ok');
  eq('과소 15% 이상', judgeOne(849000, 1000000).level, 'under');
  eq('소액 차이는 정상', judgeOne(1003000, 1000000).level, 'ok');
  eq('차액 부호', judgeOne(1050000, 1000000).diff, 50000);
  close('차액 비율', judgeOne(1050000, 1000000).diffPct, 5, 0.0001);
  close('㎡당 고지 단가', judgeOne(1050000, 1000000).unitBilled, 21000, 0.01);

  /* ── 공실 부담 전가 ── */
  var vac1 = G.compute(two(50, 50, 1000000, 1000000, 0, { rooms: [
    { no: '101', ex: 50, ct: 50, billed: 1000000, prev: 1000000 },
    { no: '102', ex: 50, ct: 50, vacant: true, billed: 0, prev: 0 }
  ] }));
  close('공실 1실 몫', vac1.totals.vacShare, 500000, 0.01);
  close('전가 시 전가액 = 공실 몫', vac1.totals.vacShift, 500000, 0.01);
  eq('전가 판정 과다', lvl(G.judge(vac1).findings, 'vacancy'), 'bad');
  eq('전가 호실 과다', vac1.rooms[0].level, 'bad');
  var vac2 = G.compute({ rooms: [
    { no: '101', ex: 50, ct: 50, billed: 500000, prev: 500000 },
    { no: '102', ex: 50, ct: 50, vacant: true, billed: 0, prev: 0 }
  ], items: [{ key: 'g', label: '일반관리비', basis: 'area', total: 1000000, prev: 1000000 }] });
  eq('공실 정상 배분 전가 0', vac2.totals.vacShift, 0);
  close('관리단 부담 잔여', vac2.totals.vacBorne, 500000, 0.01);
  eq('공실 정상 판정', lvl(G.judge(vac2).findings, 'vacancy'), 'ok');

  /* ── 합계 괴리 ── */
  var gap = G.compute(two(50, 50, 1000000, 700000, 500000));
  close('괴리 합', gap.totals.diffNet, 200000, 0.01);
  eq('괴리 과다 판정', lvl(G.judge(gap).findings, 'total'), 'bad');
  var gap2 = G.compute(two(50, 50, 1000000, 502000, 502000));
  eq('괴리 소액 정상', lvl(G.judge(gap2).findings, 'total'), 'ok');
  var gap3 = G.compute(two(50, 50, 1000000, 480000, 470000));
  eq('미배분 경고', lvl(G.judge(gap3).findings, 'total'), 'warn');

  /* ── 항목 급등 ── */
  function spike(total, prev) {
    var c = G.compute({
      items: [{ key: 'g', label: '공용전기료', basis: 'area', total: total, prev: prev }],
      rooms: [{ no: '101', ex: 50, ct: 50, billed: total, prev: prev }]
    });
    return c.items[0];
  }
  eq('15% 급등 주의', spike(1150000, 1000000).spikeLevel, 'warn');
  eq('14.9% 정상', spike(1149000, 1000000).spikeLevel, 'ok');
  eq('30% 급등 경보', spike(1300000, 1000000).spikeLevel, 'bad');
  eq('전월 0이면 정상', spike(500000, 0).spikeLevel, 'ok');
  close('증감액', spike(1150000, 1000000).delta, 150000, 0.01);

  /* ── 기준 변경 ── */
  var ct = G.compute(Object.assign({}, P1, { areaBasis: 'contract' }));
  var ex = G.compute(Object.assign({}, P1, { areaBasis: 'exclusive' }));
  eq('기준 라벨', ct.areaBasisLabel, '계약면적(분양면적)');
  eq('전용 기준 라벨', ex.areaBasisLabel, '전용면적');
  close('전용 기준 면적 합', ex.totals.areaAll, 394.7, 0.01);
  ok('기준 바꾸면 101 적정액 달라짐', Math.abs(ct.rooms[0].proper - ex.rooms[0].proper) > 1000,
    ct.rooms[0].proper + '/' + ex.rooms[0].proper);
  var excMode = G.compute(Object.assign({}, P1, { vacancyMode: 'exclude' }));
  ok('공실 제외 모드가 입점 부담을 키움', excMode.rooms[0].proper > ct.rooms[0].proper, excMode.rooms[0].proper);
  eq('공실 제외 모드 공실 적정 0', excMode.rooms[6].proper, 0);

  /* ── 계량 불일치 ── */
  var mg = G.compute({
    items: [{ key: 'meter', label: '전기·수도', basis: 'meter', total: 100000, prev: 100000 }],
    rooms: [{ no: '101', ex: 10, ct: 10, billed: 30000, meter: 30000 }, { no: '102', ex: 10, ct: 10, billed: 50000, meter: 50000 }]
  });
  close('계량 안분 괴리', mg.items[0].allocGap, 20000, 0.01);
  eq('계량 괴리 경고', lvl(G.judge(mg).findings, 'meter'), 'warn');
  var mg0 = G.compute({
    items: [{ key: 'meter', label: '전기·수도', basis: 'meter', total: null }],
    rooms: [{ no: '101', ex: 10, ct: 10, billed: 30000, meter: 30000 }, { no: '102', ex: 10, ct: 10, billed: 50000, meter: 50000 }]
  });
  eq('계량 자동 합계면 괴리 없음', mg0.items[0].allocGap, 0);

  /* 계량 항목이 둘이면 대표 항목만 호실 계량값을 쓴다 (중복 계산 방지) */
  var multi = G.compute({
    items: [
      { key: 'meter', label: '전기·수도', basis: 'meter', total: null },
      { key: 'custom9', label: '추가 계량', basis: 'meter', total: 500000 }
    ],
    rooms: [{ no: '101', ex: 10, ct: 10, billed: 350000, meter: 30000 }, { no: '102', ex: 10, ct: 10, billed: 50000, meter: 50000 }]
  });
  eq('대표 계량 항목 합계', multi.items[0].total, 80000);
  eq('추가 계량 항목 안분 0', multi.items[1].sumAlloc, 0);
  close('추가 계량 괴리', multi.items[1].allocGap, 500000, 0.01);
  eq('추가 계량 괴리 경고', lvl(G.judge(multi).findings, 'meter'), 'warn');

  /* ── 시나리오 ── */
  var sc = G.scenarios(P1);
  eq('시나리오 4행', sc.length, 4);
  eq('현재 시나리오 1개', sc.filter(function (x) { return x.current; }).length, 1);
  ok('현재는 계약·공실포함', sc[0].current);
  ok('공실 제외가 더 큰 부담', sc[1].sampleProper > sc[0].sampleProper, sc[1].sampleProper + '/' + sc[0].sampleProper);
  ok('전용 기준이 다른 값', Math.abs(sc[2].sampleProper - sc[0].sampleProper) > 1000);
  eq('시나리오 첫 호실', sc[0].sampleNo, '101');

  /* ── 경계·예외 ── */
  var empty = G.compute({ rooms: [], items: [] });
  eq('빈 입력 총 부과 0', empty.totals.itemTotalAll, 0);
  eq('빈 입력 ㎡당 0', empty.unit.proper, 0);
  eq('빈 입력 판정 정상', G.judge(empty).level, 'ok');
  var allVac = G.compute({
    items: [{ key: 'g', label: '일반관리비', basis: 'area', total: 1000000, prev: 1000000 }],
    rooms: [{ no: '101', ex: 50, ct: 50, vacant: true, billed: 0 }, { no: '102', ex: 50, ct: 50, vacant: true, billed: 0 }]
  });
  eq('전부 공실 입점 0', allVac.totals.countOccupied, 0);
  close('전부 공실 전가 0', allVac.totals.vacShift, 0, 0.01);
  close('전부 공실 관리단 부담', allVac.totals.vacBorne, 1000000, 0.01);
  var zeroArea = G.compute({
    items: [{ key: 'g', label: '일반관리비', basis: 'area', total: 900000, prev: 900000 }],
    rooms: [{ no: '101', ex: 0, ct: 0, billed: 0 }, { no: '102', ex: 30, ct: 30, billed: 900000 }]
  });
  eq('면적 0 호실 적정 0', zeroArea.rooms[0].proper, 0);
  close('면적 있는 호실 전액', zeroArea.rooms[1].proper, 900000, 0.01);
  var nullIn = G.compute(null);
  eq('null 입력 방어', nullIn.totals.countAll, 0);
  var single = G.compute({
    items: [{ key: 'g', label: '일반관리비', basis: 'equal', total: 300000, prev: 300000 }],
    rooms: [{ no: '101', ex: 20, ct: 20, billed: 300000 }]
  });
  close('정액 1호실 전액', single.rooms[0].proper, 300000, 0.01);
  eq('1호실 정상', single.rooms[0].level, 'ok');

  /* ── 요약 ── */
  var pass = T.filter(function (x) { return x.pass; }).length;
  T.push({ name: '요약', pass: pass === T.length, detail: pass + '/' + T.length });
})();
