/* CCP Lethal Guard 단위 테스트
   Node: node test/engine.test.js
   브라우저: window.__ccpTests 에 결과가 담긴다 (test/run_tests.py가 읽는다) */
(function () {
  'use strict';
  var G = (typeof module === 'object' && module.exports) ? require('../engine.js')
    : (typeof window !== 'undefined' ? window.CCPG : null);
  if (!G) throw new Error('engine.js를 먼저 불러와야 합니다');

  var results = [];
  function test(name, fn) {
    try { fn(); results.push({ name: name, pass: true }); }
    catch (e) { results.push({ name: name, pass: false, detail: String(e && e.message ? e.message : e) }); }
  }
  function eq(a, b, msg) {
    if (typeof a === 'number' && typeof b === 'number') {
      if (!(Math.abs(a - b) < 1e-3)) throw new Error((msg || '') + ' 기대 ' + b + ' 실제 ' + a);
    } else if (a !== b) throw new Error((msg || '') + ' 기대 ' + JSON.stringify(b) + ' 실제 ' + JSON.stringify(a));
  }
  function ok(cond, msg) { if (!cond) throw new Error(msg || '조건 불만족'); }

  var PASS_LOG = '07:00, 22\n07:10, 45\n07:20, 66\n07:30, 76\n07:40, 79\n07:50, 78\n08:00, 76\n08:10, 70\n08:20, 60\n08:35, 52\n08:50, 40\n09:05, 28\n09:20, 21\n09:35, 14\n09:50, 9\n10:05, 6\n10:20, 5\n10:35, 4';
  var SLOW_LOG = '07:00, 20\n07:15, 52\n07:30, 74\n07:40, 78\n07:50, 77\n08:00, 74\n08:15, 68\n08:30, 60\n09:00, 55\n09:30, 48\n10:00, 40\n10:30, 30\n11:00, 22\n11:30, 16\n12:00, 10\n12:30, 6\n13:00, 4';

  /* ── 파싱 ── */
  test('시각(HH:MM) 로그 파싱', function () {
    var p = G.parseLog('07:00, 22\n07:10, 45\n07:20, 66');
    ok(p.ok, '파싱 실패: ' + (p.errors || []).join(','));
    eq(p.rows.length, 3, '측정점');
    eq(p.duration, 20, '소요');
    eq(p.rows[2].temp, 66, '온도');
    eq(p.startClock, '07:00', '시작 시각');
  });

  test('경과분 로그 파싱', function () {
    var p = G.parseLog('0, 20\n10, 30\n25.5, 45');
    ok(p.ok);
    eq(p.duration, 25.5, '소요');
    eq(p.startClock, null, '시작 시각 없음');
  });

  test('머리글 줄은 건너뜀', function () {
    var p = G.parseLog('시간,온도\n0, 20\n10, 30');
    ok(p.ok);
    eq(p.rows.length, 2, '측정점');
  });

  test('온도 기호(℃) 허용', function () {
    var p = G.parseLog('0, 75℃\n10, 80℃');
    ok(p.ok);
    eq(p.rows[0].temp, 75);
  });

  test('숫자 아닌 온도는 오류로 표시', function () {
    var p = G.parseLog('0, 20\n10, 뜨거움');
    ok(!p.ok, '오류여야 함');
    ok(p.errors.length >= 1, '오류 메시지');
  });

  test('한 점만 있으면 오류', function () {
    var p = G.parseLog('0, 20');
    ok(!p.ok);
  });

  test('시간이 뒤로 가면 오류', function () {
    var p = G.parseLog('0, 20\n10, 40\n5, 50');
    ok(!p.ok, '오류여야 함');
  });

  test('자정을 넘는 시각 보정', function () {
    var p = G.parseLog('23:50, 20\n00:10, 60');
    ok(p.ok, '파싱 실패');
    eq(p.duration, 20, '자정 넘김 소요');
  });

  /* ── 기초 지표 ── */
  test('최고·최저 온도', function () {
    var p = G.parseLog('0, 70\n10, 80\n20, 60');
    eq(G.maxTemp(p.rows).temp, 80);
    eq(G.maxTemp(p.rows).t, 10);
    eq(G.minTemp(p.rows).temp, 60);
  });

  test('기준온도 유지 시간 (보간)', function () {
    var p = G.parseLog('0, 70\n10, 80\n20, 80\n30, 70');
    var h = G.holdWindow(p.rows, 75);
    eq(h.reached, true);
    eq(h.in, 5, '진입');
    eq(h.out, 25, '이탈');
    eq(h.minutes, 20, '유지');
  });

  test('기준온도 미달 시 유지 0', function () {
    var p = G.parseLog('0, 50\n10, 60\n20, 50');
    var h = G.holdWindow(p.rows, 75);
    eq(h.reached, false);
    eq(h.minutes, 0);
  });

  /* ── 살균도 ── */
  test('F0: 121.1℃ 10분 = 10분', function () {
    var p = G.parseLog('0, 121.1\n10, 121.1');
    eq(G.lethality(p.rows, 121.1, 10).value, 10);
  });

  test('F0: 111.1℃는 1/10', function () {
    var p = G.parseLog('0, 111.1\n10, 111.1');
    eq(G.lethality(p.rows, 121.1, 10).value, 1);
  });

  test('F0: 참조온도 70℃면 70℃ 5분 = 5', function () {
    var p = G.parseLog('0, 70\n5, 70');
    eq(G.lethality(p.rows, 70, 10).value, 5);
  });

  test('F0: 상승 구간은 사다리꼴 적분', function () {
    var p = G.parseLog('0, 111.1\n10, 121.1');
    // 0.1과 1의 평균 0.55 × 10분
    eq(G.lethality(p.rows, 121.1, 10).value, 5.5);
  });

  /* ── 위험온도대 ── */
  test('위험온도대 체류 계산', function () {
    var p = G.parseLog('0, 60\n60, 60\n120, 5');
    var z = G.zoneMinutes(p.rows, 5, 57);
    eq(z, 60 * (57 - 5) / 55, '체류'); // 56.727... (60→5℃ 구간 60분 중 5~57℃ 부분)
  });

  test('위험온도대 안에만 있으면 전체 시간', function () {
    var p = G.parseLog('0, 30\n30, 40');
    eq(G.zoneMinutes(p.rows, 5, 57), 30);
  });

  /* ── 냉각 ── */
  test('2단 냉각 통과', function () {
    var p = G.parseLog('0, 80\n20, 57\n60, 40\n110, 21\n200, 10\n300, 5');
    var c = G.cooling(p.rows, {});
    eq(c.hotStart, true);
    eq(c.stage1, 90, '1단');
    eq(c.stage2, 190, '2단');
  });

  test('냉각 지연 로그는 1단 초과', function () {
    var p = G.parseLog(SLOW_LOG);
    var c = G.cooling(p.rows, {});
    ok(c.stage1 > 120, '1단 ' + c.stage1);
  });

  test('최고온도가 57℃ 미만이면 냉각 측정 불가', function () {
    var p = G.parseLog('0, 50\n30, 30\n60, 8');
    var c = G.cooling(p.rows, {});
    eq(c.hotStart, false);
    eq(c.stage1, null);
  });

  /* ── 종합 판정 ── */
  test('적합 배치 판정', function () {
    var res = G.evaluate({ parsed: G.parseLog(PASS_LOG), criteria: { targetTemp: 75, holdMin: 1 } });
    ok(res.ok);
    eq(res.verdict, 'pass', '판정: ' + JSON.stringify(res.issues.filter(function (i) { return i.level !== 'ok'; })));
    ok(res.metrics.maxTemp > 78);
    ok(res.metrics.hold > 1);
  });

  test('냉각 지연 배치 부적합', function () {
    var res = G.evaluate({ parsed: G.parseLog(SLOW_LOG), criteria: { targetTemp: 75, holdMin: 1 } });
    eq(res.verdict, 'fail');
    ok(res.issues.some(function (i) { return i.code === 'cool1-slow'; }), 'cool1-slow 없음');
  });

  test('기준온도 미달 부적합', function () {
    var res = G.evaluate({ parsed: G.parseLog('0, 60\n10, 62\n20, 60'), criteria: { targetTemp: 75, holdMin: 1 } });
    eq(res.verdict, 'fail');
    ok(res.issues.some(function (i) { return i.code === 'temp-low'; }));
  });

  test('유지시간 부족 부적합', function () {
    var res = G.evaluate({ parsed: G.parseLog('0, 60\n10, 80\n20, 80\n30, 60'), criteria: { targetTemp: 75, holdMin: 30 } });
    eq(res.verdict, 'fail');
    ok(res.issues.some(function (i) { return i.code === 'hold-short'; }));
  });

  test('F0 하한 미달 부적합', function () {
    var res = G.evaluate({ parsed: G.parseLog('0, 121.1\n2, 121.1'), criteria: { targetTemp: 121.1, holdMin: 0, refTemp: 121.1, z: 10, minF0: 3 } });
    eq(res.verdict, 'fail');
    ok(res.issues.some(function (i) { return i.code === 'f0-short'; }));
  });

  test('측정 간격 경고', function () {
    var res = G.evaluate({ parsed: G.parseLog('0, 80\n60, 80\n120, 5'), criteria: { heat: false } });
    ok(res.issues.some(function (i) { return i.code === 'gap'; }), 'gap 경고 없음');
    eq(res.verdict, 'warn');
  });

  test('냉각만 검증 모드에서는 가열 판정 생략', function () {
    var res = G.evaluate({ parsed: G.parseLog('0, 80\n30, 55\n60, 40\n100, 21\n200, 10\n300, 5'), criteria: { heat: false } });
    ok(res.ok);
    ok(!res.issues.some(function (i) { return i.code === 'temp-low' || i.code === 'hold-short'; }), '가열 판정이 남아 있음');
  });

  test('로그가 비면 판정 불가', function () {
    var res = G.evaluate({ log: '' });
    ok(!res.ok);
    eq(res.verdictLabel, '판정 불가');
  });

  /* ── 표시 ── */
  test('시간 표기', function () {
    eq(G.fmtDur(90), '1시간 30분');
    eq(G.fmtDur(120), '2시간');
    eq(G.fmtDur(0.5), '30초');
    eq(G.fmtDur(5), '5분');
  });

  test('프리셋 5종과 기본값', function () {
    eq(G.PRESETS.length, 5);
    eq(G.DEFAULTS.cool1From, 57);
    eq(G.DEFAULTS.cool2To, 5);
  });

  test('기록지 요약 문장', function () {
    var res = G.evaluate({ parsed: G.parseLog(PASS_LOG), criteria: {} });
    var lines = G.recordLines(res, { product: '닭갈비', batch: 'B-1' });
    ok(lines.length >= 2);
    ok(lines[0].indexOf('B-1') > -1);
  });

  if (typeof module === 'object' && module.exports) {
    var failed = results.filter(function (r) { return !r.pass; });
    results.forEach(function (r) { console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.detail ? ' — ' + r.detail : '')); });
    console.log('\n' + (results.length - failed.length) + '/' + results.length + ' 통과');
    if (failed.length) process.exitCode = 1;
  } else {
    window.__ccpTests = results;
  }
})();
