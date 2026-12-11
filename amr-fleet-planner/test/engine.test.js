/* AMR Fleet Planner 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__amrTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var G = window.AMRG;
  var T = window.__amrTests = [];

  function ok(name, cond, detail) {
    T.push({ name: name, pass: !!cond, detail: detail == null ? '' : String(detail) });
  }
  function close(name, actual, expected, tol) {
    var d = Math.abs(actual - expected);
    ok(name, isFinite(actual) && d <= (tol == null ? 0.01 : tol),
      'actual=' + actual + ' expected=' + expected);
  }
  function eq(name, actual, expected) {
    ok(name, actual === expected, 'actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected));
  }

  ok('엔진 전역 로드', !!G && typeof G.compute === 'function');
  eq('버전', G.VERSION, '1.0.0');

  /* ── 이동 시간 ── */
  close('legTime 등속 구간 포함', G.legTime(100, 2, 1), 52, 0.001);
  close('legTime 가속 제한(짧은 거리)', G.legTime(1, 2, 1), 2, 0.001);
  eq('legTime 거리 0', G.legTime(0, 2, 1), 0);
  close('legTime 가속도 없음', G.legTime(50, 2, 0), 25, 0.001);
  ok('legTime 속도 0은 무한', G.legTime(10, 0, 1) === Infinity);

  /* ── 기본(소형 3PL) 계산 ── */
  var base = G.compute(G.DEFAULTS);
  ok('기본 입력 계산 성공', base.ok);
  close('한 구간 45m 시간', base.values.legSec, 33, 0.001);
  close('임무 주기', base.values.cycleSec, 127.65, 0.01);
  close('대당 시간당 임무', base.values.tasksPerHourPerAmr, 28.2021, 0.001);
  close('대당 시간당 라인', base.values.linesPerHourPerAmr, 225.6169, 0.01);
  close('피크 시간당 라인', base.values.peakLinesPerHour, 2700, 0.001);
  close('피크 시간당 토트', base.values.requiredTasks, 337.5, 0.001);
  eq('피크 기준 대수', base.values.fleetPeak, 15);
  eq('하루 물량 기준 대수', base.values.fleetDaily, 2);
  eq('필요 대수', base.values.fleet, 15);
  close('가동률', base.values.utilization, 79.787, 0.01);
  close('피크 처리 여유', base.values.peakMargin, 25.342, 0.05);
  close('스테이션 처리능력', base.values.stationCapTotes, 392.7273, 0.01);
  close('스테이션 여유', base.values.stationMargin, 16.3636, 0.01);
  eq('충전기 수', base.values.chargers, 3);
  eq('투자비', base.values.capex, 405500000);
  eq('월 인건비 절감', base.values.monthlySaving, 19968000);
  close('회수 기간', base.values.payback, 20.3086, 0.01);
  close('대당 하루 임무', base.values.amrTasksPerDay, 451.2338, 0.05);
  eq('기본 판정', base.level, 'pass');
  eq('기본 판정 문구', base.levelText, '적합');
  ok('피크 처리능력이 수요 이상', base.values.capacityLinesPeak >= base.values.peakLinesPerHour);
  ok('하루 처리능력이 하루 물량 이상', base.values.capacityLinesDay >= base.input.linesPerDay);
  ok('판정 사유 존재', base.issues.length > 0);

  /* ── 민감도 ── */
  eq('민감도 4단계', base.sensitivity.length, 4);
  ok('민감도 대수 단조 증가',
    base.sensitivity[0].fleet <= base.sensitivity[1].fleet &&
    base.sensitivity[1].fleet <= base.sensitivity[2].fleet &&
    base.sensitivity[2].fleet <= base.sensitivity[3].fleet);
  eq('민감도 1배는 기본 거리', base.sensitivity[1].travelM, 45);

  /* ── 조건 변화 ── */
  var slow = {};
  for (var k in G.DEFAULTS) slow[k] = G.DEFAULTS[k];
  slow.speed = 0.8;
  ok('느린 로봇은 대수 증가', G.compute(slow).values.fleet >= base.values.fleet);

  var far = {};
  for (var k2 in G.DEFAULTS) far[k2] = G.DEFAULTS[k2];
  far.travelM = 120;
  ok('먼 거리는 대수 증가', G.compute(far).values.fleet > base.values.fleet);

  var cong = {};
  for (var k3 in G.DEFAULTS) cong[k3] = G.DEFAULTS[k3];
  cong.congestion = 1.6;
  ok('혼잡 계수는 주기 증가', G.compute(cong).values.cycleSec > base.values.cycleSec);

  var lowUtil = {};
  for (var k4 in G.DEFAULTS) lowUtil[k4] = G.DEFAULTS[k4];
  lowUtil.utilTarget = 70;
  ok('목표 가동률 낮추면 대수 증가', G.compute(lowUtil).values.fleet >= base.values.fleet);

  var bigTote = {};
  for (var k5 in G.DEFAULTS) bigTote[k5] = G.DEFAULTS[k5];
  bigTote.linesPerTote = 16;
  ok('토트당 라인 늘면 피크 임무 감소', G.compute(bigTote).values.requiredTasks < base.values.requiredTasks);

  var peaky = {};
  for (var k6 in G.DEFAULTS) peaky[k6] = G.DEFAULTS[k6];
  peaky.peakFactor = 2.4;
  ok('피크 계수는 필요 임무 증가', G.compute(peaky).values.requiredTasks > base.values.requiredTasks);

  /* ── 판정 ── */
  var narrow = {};
  for (var k7 in G.DEFAULTS) narrow[k7] = G.DEFAULTS[k7];
  narrow.stations = 3;
  var narrowRes = G.compute(narrow);
  eq('스테이션 부족은 부적합', narrowRes.level, 'fail');
  ok('스테이션 부족 사유 표시',
    narrowRes.issues.some(function (i) { return i.level === 'fail' && i.title.indexOf('스테이션') >= 0; }));

  var fewStaff = {};
  for (var k8 in G.DEFAULTS) fewStaff[k8] = G.DEFAULTS[k8];
  fewStaff.staffCut = 1;
  eq('회수 기간 길면 주의', G.compute(fewStaff).level, 'warn');

  var jam = {};
  for (var k9 in G.DEFAULTS) jam[k9] = G.DEFAULTS[k9];
  jam.congestion = 1.45;
  ok('혼잡 경고 발생', G.compute(jam).issues.some(function (i) { return i.title.indexOf('혼잡') >= 0; }));

  /* ── 입력 검증 ── */
  var bad = {};
  for (var k10 in G.DEFAULTS) bad[k10] = G.DEFAULTS[k10];
  bad.peakHours = 20;
  bad.runHours = 16;
  var badRes = G.compute(bad);
  eq('피크 시간 초과는 오류', badRes.ok, false);
  ok('오류 문구 존재', badRes.errors.length > 0);

  var tiny = {};
  for (var k11 in G.DEFAULTS) tiny[k11] = G.DEFAULTS[k11];
  tiny.speed = 0;
  tiny.utilTarget = 140;
  var tinyRes = G.compute(tiny);
  ok('최소값 보정 후 계산', tinyRes.ok);
  close('속도 최소값 보정', tinyRes.input.speed, 0.1, 0.0001);
  eq('가동률 상한 보정', tinyRes.input.utilTarget, 100);
  ok('보정 안내 존재', tinyRes.notes.length >= 2);

  var zero = {};
  for (var k12 in G.DEFAULTS) zero[k12] = G.DEFAULTS[k12];
  zero.linesPerDay = 0;
  var zeroRes = G.compute(zero);
  ok('수요 0도 오류 없이 계산', zeroRes.ok);
  eq('수요 0이면 대수 0', zeroRes.values.fleet, 0);

  /* ── 파싱·표기 ── */
  eq('콤마 숫자 파싱', G.num('12,000', 0), 12000);
  eq('단위 붙은 숫자 파싱', G.num('1.5m/s', 0), 1.5);
  eq('빈 값은 기본값', G.num('', 7), 7);
  close('만원 환산', G.manwon(405500000), 40550, 0.001);

  /* ── 프리셋 ── */
  eq('프리셋 4종', G.PRESETS.length, 4);
  ok('프리셋마다 필수 키', G.PRESETS.every(function (p) {
    return G.KEYS.every(function (k) { return typeof p.v[k] === 'number'; });
  }));
  ok('프리셋 4종 모두 계산 성공', G.PRESETS.every(function (p) { return G.compute(p.v).ok; }));
  ok('프리셋 4종 판정 적합', G.PRESETS.every(function (p) { return G.compute(p.v).level === 'pass'; }));
  eq('프리셋 조회', G.preset('cold').id, 'cold');
  eq('없는 프리셋은 기본', G.preset('nope').id, '3pl');

  /* ── 요약문 ── */
  var s = G.summary(base);
  ok('요약문에 판정', s.indexOf('판정: 적합') >= 0);
  ok('요약문에 필요 대수', s.indexOf('필요 AMR: 15대') >= 0);
  ok('요약문에 면책', s.indexOf('계산 보조') >= 0);
  eq('실패 결과 요약은 빈 문자열', G.summary({ ok: false }), '');
})();
