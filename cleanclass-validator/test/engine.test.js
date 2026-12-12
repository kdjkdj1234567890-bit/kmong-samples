/* CleanClass Validator 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__cleanTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var G = window.CLEANCLASS;
  var T = window.__cleanTests = [];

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
  function copy(o) {
    var r = {};
    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k];
    return r;
  }

  ok('엔진 전역 로드', !!G && typeof G.compute === 'function');
  eq('버전', G.VERSION, '1.0.0');

  /* ── ISO 14644-1 표 ── */
  eq('ISO 5 ≥0.5µm 한도', G.limitAt(5, 0.5), 3520);
  eq('ISO 5 ≥5.0µm 한도', G.limitAt(5, 5.0), 29);
  eq('ISO 7 ≥0.5µm 한도', G.limitAt(7, 0.5), 352000);
  eq('ISO 7 ≥5.0µm 한도', G.limitAt(7, 5.0), 2930);
  eq('ISO 8 ≥5.0µm 한도', G.limitAt(8, 5.0), 29300);
  eq('ISO 9 ≥0.5µm 한도', G.limitAt(9, 0.5), 35200000);
  eq('ISO 3 ≥5.0µm 한도 없음', G.limitAt(3, 5.0), null);
  eq('ISO 7 ≥0.1µm 한도 없음', G.limitAt(7, 0.1), null);
  eq('없는 등급은 null', G.limitAt(12, 0.5), null);
  eq('한도 표 9등급', Object.keys(G.LIMITS).length, 9);

  /* ── 입력 파싱 ── */
  var p1 = G.parseCounts('1200,3400,5600');
  eq('쉼표 구분 3개', p1.length, 3);
  eq('쉼표 첫 값', p1[0], 1200);
  eq('쉼표 셋째 값', p1[2], 5600);
  var p2 = G.parseCounts('1200 3400\n5600');
  eq('공백·줄바꿈 구분', p2.length, 3);
  var p3 = G.parseCounts('1,200개 3400개');
  eq('단위 문자 섞임 첫 값', p3[0], 1);
  eq('단위 문자 섞임 값 수', p3.length, 3);
  eq('목록 쉼표는 구분', G.parseCounts('2100,1800').length, 2);
  eq('줄바꿈 구분', G.parseCounts('420\n560\n380').length, 3);
  eq('빈 입력', G.parseCounts('').length, 0);
  eq('null 입력', G.parseCounts(null).length, 0);
  var p4 = G.parseCounts([100, '200', 300]);
  eq('배열 입력', p4.length, 3);
  eq('배열 숫자 변환', p4[1], 200);

  /* ── 통계·UCL ── */
  var s0 = G.stats([]);
  eq('표본 0 평균 null', s0.mean, null);
  eq('표본 0 UCL null', s0.ucl, null);
  var s1 = G.stats([1000]);
  eq('표본 1 평균', s1.mean, 1000);
  eq('표본 1 UCL은 평균', s1.ucl, 1000);
  close('표본 평균', G.stats([100, 200, 300]).mean, 200);
  close('표본 표준편차', G.stats([100, 200, 300]).sd, 100);
  var six = G.stats([1, 2, 3, 4, 5, 6]);
  close('n=6 평균', six.mean, 3.5);
  close('n=6 표준편차', six.sd, 1.87083, 0.001);
  close('n=6 UCL t=2.571', six.ucl, 5.46366, 0.001);
  var twelve = G.stats([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  close('n=12 평균', twelve.mean, 6.5);
  close('n=12 UCL 정규 1.645', twelve.ucl, 8.21194, 0.001);
  ok('n=6 UCL이 평균보다 큼', six.ucl > six.mean);
  close('n=16 UCL 계수 적용', G.stats([8, 12, 15, 9, 11, 14, 7, 10, 13, 9, 6, 12, 16, 10, 8, 11]).ucl, 11.868, 0.01);

  /* ── 측정 위치 수 (√면적) ── */
  eq('24㎡ 위치 5곳', G.sampleLocations(24), 5);
  eq('216㎡ 위치 15곳', G.sampleLocations(216), 15);
  eq('1㎡ 최소 2곳', G.sampleLocations(1), 2);
  eq('240㎡ 위치 16곳', G.sampleLocations(240), 16);
  eq('면적 0', G.sampleLocations(0), 0);

  /* ── 등급 판정 ── */
  eq('평균 100개 → ISO 4', G.classFor([100, 100], 0.5), 4);
  eq('5µm 100개 → ISO 6', G.classFor([100], 5.0), 6);
  eq('한도 초과 → 10', G.classFor([99000000], 0.5), 10);
  eq('빈 값 → null', G.classFor([], 0.5), null);
  var cs = G.classFromStats(G.stats([10, 12, 14]), G.stats([1, 2, 3]));
  eq('여러 크기 함께 ISO 3', cs, 3);
  var cs2 = G.classFromStats(G.stats([2000, 2100]), G.stats([100, 120]));
  eq('5µm가 막으면 ISO 6', cs2, 6);
  eq('측정 없으면 null', G.classFromStats(G.stats([]), G.stats([])), null);

  /* ── 무균 충전실 프리셋 ── */
  var base = G.compute(G.DEFAULTS);
  ok('기본 계산 성공', base.ok);
  close('바닥 면적 24', base.values.area, 24);
  close('체적 72', base.values.volume, 72);
  close('총 풍량 18000', base.values.totalFlow, 18000);
  close('ACH 250', base.values.ach, 250);
  close('100:1 회복 1.105분', base.values.recMin, 1.10524, 0.001);
  close('10:1 회복 0.5526분', base.values.rec10, 0.55262, 0.001);
  eq('필요 측정 위치 5곳', base.values.locations, 5);
  close('0.5µm 평균', base.values.s05.mean, 2188.333, 0.01);
  close('0.5µm UCL', base.values.s05.ucl, 2842.16, 1);
  close('5µm 평균', base.values.s5.mean, 13.8333, 0.001);
  eq('달성 등급 ISO 5', base.values.achieved, 5);
  close('차압 15Pa', base.values.dp, 15);
  eq('기본 판정 적합', base.level, 'pass');
  eq('기본 판정 문구', base.levelText, '적합');
  eq('적합 사유 1건', base.issues.length, 1);
  eq('추가 풍량 0', base.values.extraFlow, 0);
  eq('ISO 5 참고 ACH 240', base.values.needAch, 240);
  eq('FFU 1대당 면적', Math.round(base.values.ffuCover * 100) / 100, 1.6);

  /* ── 반도체 포토 프리셋 ── */
  var photo = G.compute(G.preset('photo').v);
  ok('포토 프리셋 계산', photo.ok);
  close('포토 ACH 507.3', photo.values.ach, 507.306, 0.01);
  eq('포토 측정 위치 16', photo.values.locations, 16);
  eq('포토 달성 ISO 3', photo.values.achieved, 3);
  eq('포토 판정 적합', photo.level, 'pass');
  close('포토 5µm UCL', photo.values.s5.ucl, 0.6296, 0.01);

  /* ── 2차전지 프리셋 ── */
  var bat = G.compute(G.preset('battery').v);
  close('2차전지 ACH 37.04', bat.values.ach, 37.037, 0.01);
  eq('2차전지 위치 15', bat.values.locations, 15);
  eq('2차전지 달성 ISO 7', bat.values.achieved, 7);
  eq('2차전지 판정 주의', bat.level, 'warn');
  ok('2차전지 위치 부족 사유', bat.issues.some(function (i) { return i.title.indexOf('측정 위치') >= 0; }));

  /* ── 수술실·식품 프리셋 ── */
  var or = G.compute(G.preset('or').v);
  eq('수술실 판정 적합', or.level, 'pass');
  eq('수술실 달성 ISO 7', or.values.achieved, 7);
  close('수술실 차압 10', or.values.dp, 10);
  var food = G.compute(G.preset('food').v);
  eq('식품 판정 적합', food.level, 'pass');
  eq('식품 달성 ISO 8', food.values.achieved, 8);
  close('식품 ACH 38.1', food.values.ach, 38.095, 0.01);
  eq('프리셋 5종', G.PRESETS.length, 5);
  eq('프리셋 조회', G.preset('or').id, 'or');
  eq('없는 프리셋은 기본', G.preset('zzz').id, 'aseptic');

  /* ── 부적합·주의 판정 ── */
  var low = copy(G.DEFAULTS); low.ffuCount = 3;
  var lowR = G.compute(low);
  ok('풍량 부족 계산', lowR.ok);
  close('풍량 부족 ACH 50', lowR.values.ach, 50);
  eq('풍량 부족 부적합', lowR.level, 'fail');
  ok('풍량 부족 사유', lowR.issues.some(function (i) { return i.title.indexOf('환기') >= 0; }));
  ok('부족분 FFU 계산', lowR.values.extraFfu > 0, lowR.values.extraFfu);
  close('부족 풍량 72*(240-50)', lowR.values.extraFlow, 13680, 1);

  var dusty = copy(G.DEFAULTS); dusty.c05 = '4000,4200,3900,4100,4300,4050';
  var dustR = G.compute(dusty);
  eq('입자 초과 부적합', dustR.level, 'fail');
  ok('입자 초과 사유', dustR.issues.some(function (i) { return i.title.indexOf('입자 한도') >= 0; }));

  var one = copy(G.DEFAULTS); one.c05 = '3500,3600,100,100,100,100';
  var oneR = G.compute(one);
  eq('개별 위치 초과 부적합', oneR.level, 'fail');
  ok('개별 위치 사유', oneR.issues.some(function (i) { return i.title.indexOf('개별 위치') >= 0; }));
  ok('개별 초과인데 UCL은 통과', oneR.values.s05.ucl < 3520, oneR.values.s05.ucl);

  var dp = copy(G.DEFAULTS); dp.dpRoom = 5; dp.dpAdjacent = 0;
  var dpR = G.compute(dp);
  eq('차압 5Pa 부적합', dpR.level, 'fail');
  ok('차압 사유', dpR.issues.some(function (i) { return i.title.indexOf('차압') >= 0; }));

  var rev = copy(G.DEFAULTS); rev.dpRoom = -5; rev.dpAdjacent = 0;
  var revR = G.compute(rev);
  eq('음압 역류 부적합', revR.level, 'fail');
  ok('역류 문구', revR.issues.some(function (i) { return i.detail.indexOf('역류') >= 0; }));

  var dp12 = copy(G.DEFAULTS); dp12.dpRoom = 12; dp12.dpAdjacent = 0;
  eq('ISO 5 차압 12Pa 주의', G.compute(dp12).level, 'warn');

  var dp12b = copy(G.preset('or').v); dp12b.dpRoom = 12; dp12b.dpAdjacent = 0;
  var dp12bR = G.compute(dp12b);
  eq('ISO 7 차압 12Pa는 적합', dp12bR.level, 'pass');

  var noP = copy(G.DEFAULTS); noP.c05 = ''; noP.c5 = '';
  var noPR = G.compute(noP);
  eq('측정값 없으면 판정은 적합', noPR.level, 'pass');
  ok('측정값 없음 안내', noPR.issues.some(function (i) { return i.level === 'info'; }));

  var tight = copy(G.DEFAULTS); tight.c05 = '3400,3450,3350,3500,3420,3480';
  eq('한도 여유 10% 미만 주의', G.compute(tight).level, 'warn');

  /* ── 회복시간 민감도 ── */
  eq('민감도 4단계', base.sensitivity.length, 4);
  ok('민감도 ACH 단조 증가',
    base.sensitivity[0].ach < base.sensitivity[1].ach &&
    base.sensitivity[1].ach < base.sensitivity[2].ach &&
    base.sensitivity[2].ach < base.sensitivity[3].ach);
  ok('민감도 회복시간 단조 감소',
    base.sensitivity[0].recMin > base.sensitivity[1].recMin &&
    base.sensitivity[1].recMin > base.sensitivity[2].recMin);

  /* ── 입력 검증 ── */
  var bad = copy(G.DEFAULTS); bad.w = 0;
  ok('가로 0은 오류', G.compute(bad).ok === false);
  var noFlow = copy(G.DEFAULTS); noFlow.ffuFlow = 0; noFlow.ffuCount = 10;
  ok('풍량 0은 오류', G.compute(noFlow).ok === false);
  var roundIso = copy(G.DEFAULTS); roundIso.targetIso = 5.4;
  eq('목표 등급 반올림', G.compute(roundIso).input.targetIso, 5);
  var over9 = copy(G.DEFAULTS); over9.targetIso = 12;
  eq('목표 등급 상한 9', G.compute(over9).input.targetIso, 9);

  /* ── 요약문 ── */
  var txt = G.summary(base);
  ok('요약에 판정', txt.indexOf('판정: 적합') >= 0, txt.slice(0, 40));
  ok('요약에 ACH', txt.indexOf('250.0 ACH') >= 0);
  ok('요약에 회복시간', txt.indexOf('회복시간') >= 0);
  ok('요약에 차압', txt.indexOf('차압') >= 0);
  ok('요약에 면책', txt.indexOf('ISO 14644-1') >= 0);
  ok('요약에 달성 등급', txt.indexOf('ISO 5') >= 0);
  var lowTxt = G.summary(lowR);
  ok('부족 요약에 추가 FFU', lowTxt.indexOf('FFU') >= 0 && lowTxt.indexOf('추가') >= 0);

  /* ── 숫자 서식 ── */
  eq('천 단위 서식', G.fmt(1234567, 0), '1,234,567');
  eq('소수 서식', G.fmt(1.236, 2), '1.24');
  eq('무한대 표시', G.fmt(Infinity, 1), '—');
  eq('숫자 파싱 쉼표', G.num('18,000', 0), 18000);
  eq('숫자 파싱 실패 대체', G.num('abc', 7), 7);
})();
