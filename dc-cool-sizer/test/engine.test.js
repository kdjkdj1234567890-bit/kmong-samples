/* DC Cool Sizer 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__dcTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var G = window.DCCOOL;
  var T = window.__dcTests = [];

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

  ok('엔진 전역 로드', !!G && typeof G.compute === 'function');
  eq('버전', G.VERSION, '1.0.0');
  eq('냉각수 3종', Object.keys(G.FLUIDS).length, 3);
  eq('랙 방식 3종', Object.keys(G.RACK_TYPES).length, 3);
  eq('배관 12종', G.PIPES.length, 12);
  eq('ASHRAE 등급 5종', G.ASHRAE.length, 5);

  /* ── 물성·유량 ── */
  eq('물 cp', G.fluid('water').cp, 4.186);
  eq('글리콜 25 rho', G.fluid('pg25').rho, 1.030);
  eq('없는 유체는 물', G.fluid('xx').id, 'water');
  close('물 100kW 5K 유량', G.flowLpm(100, 5, 'water'), 287.5324, 0.01);
  close('글리콜40 100kW 6K 유량', G.flowLpm(100, 6, 'pg40'), 253.9683, 0.01);
  close('글리콜25 100kW 5K 유량', G.flowLpm(100, 5, 'pg25'), 293.4631, 0.01);
  eq('부하 0 유량 0', G.flowLpm(0, 5, 'water'), 0);
  eq('ΔT 0 유량 0', G.flowLpm(100, 0, 'water'), 0);
  eq('음수 ΔT 유량 0', G.flowLpm(100, -3, 'water'), 0);
  close('ΔT 2배면 유량 절반', G.flowLpm(100, 10, 'water'), G.flowLpm(100, 5, 'water') / 2, 0.001);
  close('유량에서 ΔT 역산', G.deltaTFromFlow(100, 287.5324, 'water'), 5, 0.01);
  eq('유량 0이면 ΔT 0', G.deltaTFromFlow(100, 0, 'water'), 0);

  /* ── 배관·유속 ── */
  close('DN100 유속', G.velocity(690.077878, 100), 1.3993, 0.001);
  close('DN50 유속', G.velocity(690.077878, 50), 5.313, 0.01);
  eq('유량 0이면 유속 0', G.velocity(0, 100), 0);
  eq('호칭경 없으면 최대경', G.pipeId(999), 202.7);
  eq('권장 유속 기준 최소 호칭경', G.minPipeFor(690.077878, 2), 100);
  eq('소유량 최소 호칭경', G.minPipeFor(50, 1.5), 25);
  eq('대유량은 최대 호칭경', G.minPipeFor(30000, 2), 200);
  eq('유량 0이면 최소경', G.minPipeFor(0, 2), 15);

  /* ── 이슬점·등급 ── */
  close('27℃ 45% 이슬점', G.dewPoint(27, 45), 14.0383, 0.01);
  close('30℃ 60% 이슬점', G.dewPoint(30, 60), 21.3699, 0.01);
  close('포화 이슬점은 기온', G.dewPoint(25, 100), 25, 0.01);
  close('습도 1% 이슬점 낮음', G.dewPoint(25, 1), -33.6, 1.5);
  eq('17℃ 이하 W17', G.ashraeClass(17), 'W17');
  eq('18℃ W27', G.ashraeClass(18), 'W27');
  eq('27℃ W27', G.ashraeClass(27), 'W27');
  eq('32℃ W32', G.ashraeClass(32), 'W32');
  eq('40.5℃ W45', G.ashraeClass(40.5), 'W45');
  eq('46℃ 등급 밖', G.ashraeClass(46), 'W45 초과');

  /* ── 랙 합계 ── */
  var rt1 = G.rackTotals([
    { name: 'GPU', count: 8, kW: 40, type: 'dtc' },
    { name: 'NET', count: 2, kW: 8, type: 'air' }
  ]);
  eq('랙 총 대수', rt1.count, 10);
  eq('랙 총 부하', rt1.itKW, 336);
  eq('액체 회수 부하', rt1.liquidKW, 240);
  eq('공랭 잔여 부하', rt1.airKW, 96);
  eq('행 수', rt1.perRack.length, 2);
  eq('D2C 기본 회수율', rt1.perRack[0].capturePct, 75);
  eq('공랭 회수율 0', rt1.perRack[1].capturePct, 0);
  eq('최대 랙 부하', rt1.maxRack, 40);
  eq('최대 랙 이름', rt1.maxName, 'GPU');
  var rt2 = G.rackTotals([{ name: 'i', count: 2, kW: 80, type: 'imm' }]);
  eq('침지 회수율 95', rt2.perRack[0].capturePct, 95);
  close('침지 액체 부하', rt2.liquidKW, 152, 0.001);
  var rt3 = G.rackTotals([{ count: 0, kW: 40, type: 'dtc' }]);
  eq('대수 0 부하 0', rt3.itKW, 0);
  eq('이름 없으면 자동', rt3.perRack[0].name, '랙 1');
  eq('빈 목록', G.rackTotals([]).itKW, 0);
  eq('null 목록', G.rackTotals(null).count, 0);
  var rt4 = G.rackTotals([{ name: 'x', count: '3', kW: '12.5', type: 'air', capture: '30' }]);
  eq('문자열 대수 변환', rt4.count, 3);
  close('문자열 부하 변환', rt4.itKW, 37.5, 0.001);
  eq('사용자 회수율 우선', rt4.perRack[0].capturePct, 30);

  /* ── 냉각탑 물 ── */
  close('증발량 1000kW', G.towerWater(1000, 'wet', 3).evap, 1481.48, 0.5);
  close('블로다운 COC3', G.towerWater(1000, 'wet', 3).blowdown, 740.74, 0.5);
  close('총 물 사용 COC3', G.towerWater(1000, 'wet', 3).total, 2251.85, 1);
  eq('공냉탑 물 0', G.towerWater(1000, 'dry', 3).total, 0);
  close('하이브리드 55%', G.towerWater(1000, 'hybrid', 3).total, 1238.52, 1);
  close('COC 4면 블로다운 감소', G.towerWater(1000, 'wet', 4).total, 2004.94, 3);
  eq('부하 0이면 물 0', G.towerWater(0, 'wet', 3).total, 0);

  /* ── 종합 계산 (AI 학습랙 프리셋) ── */
  var AI = G.PRESETS[0].v;
  var r = G.compute(AI);
  eq('프리셋 IT 부하', r.itKW, 336);
  eq('프리셋 액체 부하', r.liquidKW, 240);
  close('프리셋 액체 비율', r.liquidShare, 71.4286, 0.01);
  close('프리셋 유량', r.flowLpm, 690.078, 0.05);
  close('랙당 평균 유량', r.flowPerRack, 69.008, 0.01);
  eq('CDU 기본 대수', r.cduBase, 1);
  eq('CDU 예비 포함', r.cduCount, 2);
  close('CDU 부하율', r.cduLoadPct, 28.753, 0.01);
  close('냉각 부하', r.coolingLoadKW, 369.6, 0.01);
  close('냉동톤', r.rt, 105.09, 0.05);
  close('기계냉동 전력', r.mechKW, 39.092, 0.01);
  close('자연냉각 전력', r.freeKW, 13.306, 0.01);
  close('펌프 전력', r.pumpKW, 9.6, 0.001);
  close('팬 전력', r.fanKW, 6.72, 0.001);
  close('손실 전력', r.lossKW, 20.16, 0.001);
  close('시설 전력', r.facilityKW, 424.878, 0.05);
  close('PUE', r.pue, 1.2645, 0.0005);
  close('UPS 용량 kVA', r.kva, 424.421, 0.05);
  close('시설 수전 kVA', r.facilityKVA, 447.24, 0.05);
  close('이슬점', r.dewPoint, 14.038, 0.01);
  close('이슬점 여유', r.dewMargin, 17.962, 0.01);
  eq('수온 등급', r.ashrae, 'W32');
  close('유속', r.velocity, 1.3993, 0.001);
  eq('권장 호칭경', r.minDn, 100);
  close('WUE', r.wue, 2.477, 0.005);
  close('물 사용량', r.water.total, 832.28, 0.5);

  /* ── 예비 대수·CDU 세분 ── */
  var r2 = G.compute({ racks: [{ name: 'a', count: 10, kW: 40, type: 'dtc' }], deltaT: 5, cduFlow: 800, cduRedundancy: 2 });
  eq('CDU 기본 2대', r2.cduBase, 2);
  eq('CDU N+2 = 4대', r2.cduCount, 4);
  close('CDU 부하율 4대', r2.cduLoadPct, 26.96, 0.01);
  var r3 = G.compute({ racks: { 0: { name: 'a', count: 1, kW: 10, type: 'air' } }, cduFlow: 500 });
  eq('랙 없으면 CDU 0', r3.cduCount, 0);
  var r4 = G.compute({ racks: [] });
  eq('빈 입력 PUE 0', r4.pue, 0);
  eq('빈 입력 유량 0', r4.flowLpm, 0);
  eq('빈 판정 적합', G.judge(r4).level, 'ok');

  /* ── 판정 ── */
  eq('AI 프리셋 적합', G.judge(r).level, 'ok');
  var jd = G.judge(G.compute({
    racks: [{ name: 'a', count: 2, kW: 55, type: 'air' }], deltaT: 5,
    supplyTemp: 14, roomT: 27, roomRH: 60, dn: 25, targetPUE: 1.1,
    pf: 1, upsMargin: 5, chillerCOP: 3, freeCooling: 0
  }));
  eq('과밀·결로 부적합', jd.level, 'bad');
  ok('결로 부적합 항목', jd.findings.some(function (f) { return f.key === 'dew' && f.level === 'bad'; }));
  ok('랙 밀도 부적합 항목', jd.findings.some(function (f) { return f.key === 'density' && f.level === 'bad'; }));
  ok('회수율 부적합 항목', jd.findings.some(function (f) { return f.key === 'share' && f.level === 'bad'; }));
  ok('PUE 부적합 항목', jd.findings.some(function (f) { return f.key === 'pue' && f.level === 'bad'; }));
  var jv = G.judge(G.compute({
    racks: [{ name: 'a', count: 4, kW: 40, type: 'dtc' }], deltaT: 5,
    supplyTemp: 30, roomT: 27, roomRH: 45, dn: 40, targetPUE: 1.6
  }));
  ok('좁은 배관 유속 부적합', jv.findings.some(function (f) { return f.key === 'vel' && f.level === 'bad'; }));
  var jdt = G.judge(G.compute({
    racks: [{ name: 'a', count: 4, kW: 30, type: 'dtc' }], deltaT: 2,
    supplyTemp: 30, roomT: 27, roomRH: 45, dn: 100, targetPUE: 1.8
  }));
  ok('ΔT 3K 미만 주의', jdt.findings.some(function (f) { return f.key === 'dt' && f.level === 'warn'; }));
  var jdT = G.judge(G.compute({
    racks: [{ name: 'a', count: 4, kW: 30, type: 'dtc' }], deltaT: 9,
    supplyTemp: 30, roomT: 27, roomRH: 45, dn: 100, targetPUE: 1.8
  }));
  ok('ΔT 8K 초과 주의', jdT.findings.some(function (f) { return f.key === 'dt' && f.level === 'warn'; }));
  var jc = G.judge(G.compute({
    racks: [{ name: 'a', count: 2, kW: 5, type: 'air' }], supplyTemp: 47, roomT: 27, roomRH: 30, targetPUE: 2
  }));
  ok('수온 45℃ 초과 부적합', jc.findings.some(function (f) { return f.key === 'class' && f.level === 'bad'; }));
  var jp = G.judge(G.compute({
    racks: [{ name: 'a', count: 2, kW: 3, type: 'air' }], supplyTemp: 20, roomT: 27, roomRH: 30,
    chillerCOP: 2, freeCooling: 0, targetPUE: 1.05
  }));
  ok('PUE 목표 초과 항목', jp.findings.some(function (f) { return f.key === 'pue' && f.level !== 'ok'; }));
  var jw = G.judge(G.compute({
    racks: [{ name: 'a', count: 2, kW: 3, type: 'air' }], supplyTemp: 20, roomT: 27, roomRH: 30,
    coc: 1.2, targetPUE: 3
  }));
  ok('물 사용 과다 주의', jw.findings.some(function (f) { return f.key === 'wue'; }));
  var jdew = G.judge(G.compute({
    racks: [{ name: 'a', count: 1, kW: 5, type: 'dtc' }], supplyTemp: 16, roomT: 27, roomRH: 45, targetPUE: 3
  }));
  ok('이슬점 3℃ 미만 주의', jdew.findings.some(function (f) { return f.key === 'dew' && f.level === 'warn'; }));
  eq('판정 라벨 적합', G.LEVEL_LABEL.ok, '적합');
  eq('판정 라벨 부적합', G.LEVEL_LABEL.bad, '부적합');

  /* ── 민감도 ── */
  var s = G.sensitivity(AI);
  eq('ΔT 민감도 4행', s.length, 4);
  eq('민감도 첫 ΔT', s[0].deltaT, 3);
  ok('ΔT 키우면 유량 감소', s[0].flowLpm > s[1].flowLpm && s[1].flowLpm > s[2].flowLpm);
  ok('ΔT 키우면 유속 감소', s[0].velocity > s[3].velocity);
  var c = G.captureSensitivity(AI);
  eq('회수율 민감도 5행', c.length, 5);
  ok('회수율 키우면 액체 부하 증가', c[0].liquidKW < c[4].liquidKW);
  ok('회수율 키우면 PUE 감소', c[0].pue > c[4].pue);
  ok('회수율 키우면 유량 증가', c[0].flowLpm < c[4].flowLpm);

  /* ── 프리셋 5종 ── */
  eq('프리셋 5종', G.PRESETS.length, 5);
  var lv = G.PRESETS.map(function (p) { return G.judge(G.compute(p.v)).level; });
  ok('프리셋 중 적합 존재', has(lv, 'ok'));
  ok('프리셋 중 부적합 존재', has(lv, 'bad'));
  var lgc = G.compute(G.PRESETS.filter(function (p) { return p.id === 'legacy'; })[0].v);
  eq('공랭 전용 CDU 0대', lgc.cduCount, 0);
  eq('공랭 전용 액체 부하 0', lgc.liquidKW, 0);
  var edg = G.compute(G.PRESETS.filter(function (p) { return p.id === 'edge'; })[0].v);
  eq('공냉탑 WUE 0', edg.wue, 0);
  var hpc = G.compute(G.PRESETS.filter(function (p) { return p.id === 'hpc'; })[0].v);
  ok('침지 프리셋 회수율 85% 이상', hpc.liquidShare > 85);

  /* ── 숫자 도우미 ── */
  eq('쉼표 문자열 숫자', G.num('1,200'), 1200);
  eq('빈 값 기본값', G.num('', 7), 7);
  eq('null 기본값', G.num(null, 3), 3);
  eq('클램프 상한', G.clamp(9, 0, 5), 5);
  eq('클램프 하한', G.clamp(-2, 0, 5), 0);

  var pass = T.filter(function (x) { return x.pass; }).length;
  T.push({ name: '요약', pass: pass === T.length, detail: pass + '/' + T.length });
})();
