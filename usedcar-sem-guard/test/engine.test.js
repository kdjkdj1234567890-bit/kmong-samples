/* UsedCar SEM Guard 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__usgTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var G = window.USG;
  var T = window.__usgTests = [];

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
  function lvl(findings, key) {
    var f = findings.filter(function (x) { return x.key === key; })[0];
    return f ? f.level : 'none';
  }
  function txt(findings, key) {
    var f = findings.filter(function (x) { return x.key === key; })[0];
    return f ? f.text : '';
  }
  /* 간단 입력 헬퍼 */
  function mk(o) {
    var base = {
      car: { name: '테스트', price: 1000, market: 1100, year: 2018, km: 80000, fuel: 'gasoline' },
      sem: {}, fees: {}
    };
    var out = { car: Object.assign({}, base.car, o.car || {}), sem: o.sem || {}, fees: o.fees || {} };
    if (o.thresholds) out.thresholds = o.thresholds;
    return out;
  }

  /* ── 로드 ── */
  ok('엔진 전역 로드', !!G && typeof G.compute === 'function');
  eq('버전', G.VERSION, '1.0.0');
  eq('연료 4종', Object.keys(G.FUELS).length, 4);
  eq('엔진 누유 4단계', Object.keys(G.ENG_STAGES).length, 4);
  eq('변속기 누유 3단계', Object.keys(G.TRS_STAGES).length, 3);
  eq('골격 3상태', Object.keys(G.FRAME_STATES).length, 3);
  eq('침수 3상태', Object.keys(G.FLOOD_STATES).length, 3);
  eq('계기판 3상태', Object.keys(G.ODO_STATES).length, 3);
  eq('프리셋 4종', G.PRESETS.length, 4);
  eq('판정 라벨 적정', G.LEVEL_LABEL.ok, '적정');
  eq('판정 라벨 주의', G.LEVEL_LABEL.warn, '주의');
  eq('판정 라벨 위험', G.LEVEL_LABEL.bad, '위험');

  /* ── 숫자·포맷 도우미 ── */
  eq('쉼표 문자열 숫자', G.num('1,200,000'), 1200000);
  eq('빈 값 기본값', G.num('', 7), 7);
  eq('null 기본값', G.num(null, 3), 3);
  eq('만원 → 원', G.man(1830), 18300000);
  eq('만원 소수 → 원', G.man('12.5'), 125000);
  eq('클램프 상한', G.clamp(9, 0, 5), 5);
  eq('10원 단위 반올림', G.roundTo(1141343.05, 10), 1141340);
  close('백분율', G.pctOf(50, 1880), 2.6595, 0.001);
  eq('분모 0 백분율', G.pctOf(10, 0), 0);
  eq('금액 포맷', G.nf(1234567), '1,234,567');
  eq('음수 포맷', G.nf(-50000), '−50,000');
  eq('만원 문구', G.manTxt(3680000), '368만원');
  eq('퍼센트 문구 +', G.pctTxt(9.34), '+9.3%');
  eq('퍼센트 문구 −', G.pctTxt(-1.6), '−1.6%');
  eq('퍼센트 0', G.pctTxt(0), '0.0%');

  /* ── 차령 ── */
  eq('차령 계산', G.carAge(2020, 2026), 6);
  eq('같은 해 차령', G.carAge(2026, 2026), 0);
  eq('연식 없으면 0', G.carAge(0, 2026), 0);
  eq('미래 연식은 0', G.carAge(2030, 2026), 0);

  /* ── 입력 정규화 ── */
  var n1 = G.norm(mk({ car: { price: '1,830', market: '1880', year: '20', km: '51,000' }, sem: { panelWeld: '2' }, fees: { sellFee: '20' } }));
  eq('표시가 문자열 변환', n1.car.price, 18300000);
  eq('연식 두 자리 보정', n1.car.year, 2020);
  eq('주행거리 문자 변환', n1.car.km, 51000);
  eq('판금 수 문자 변환', n1.sem.panelWeld, 2);
  eq('매도비 문자 변환', n1.fees.sellFee, 200000);
  var n2 = G.norm(mk({ car: { price: -100, year: 1800 }, sem: { panelWeld: -3, engLeak: 'zzz', frame: 'zzz' }, fees: { brokerFee: -5 } }));
  eq('음수 가격 0', n2.car.price, 0);
  eq('범위 밖 연식은 그대로 두고 차령 0', n2.car.year, 1800);
  eq('음수 판금 0', n2.sem.panelWeld, 0);
  eq('없는 누유 단계는 없음', n2.sem.engLeak, 'none');
  eq('없는 골격 상태는 없음', n2.sem.frame, 'none');
  eq('음수 수수료 0', n2.fees.brokerFee, 0);
  eq('빈 입력 방어', G.norm(null).car.price, 0);
  eq('연료 기본값', G.norm({}).car.fuel, 'gasoline');

  /* ── 시세 괴리 ── */
  var g0 = G.gapOf({ price: 18300000, market: 18800000 }, G.THRESHOLDS);
  close('괴리 금액', g0.amount, 500000, 0.5);
  close('괴리율', g0.pct, 2.6595, 0.001);
  eq('2.7% 차이는 적정', g0.level, 'ok');
  eq('시세 10% 아래는 주의', G.gapOf({ price: 9000000, market: 10000000 }, G.THRESHOLDS).level, 'warn');
  eq('시세 20% 아래는 주의', G.gapOf({ price: 7900000, market: 10000000 }, G.THRESHOLDS).level, 'warn');
  eq('시세 20% 아래 방향', G.gapOf({ price: 7900000, market: 10000000 }, G.THRESHOLDS).dir, 'low');
  eq('시세 35% 아래는 위험', G.gapOf({ price: 6400000, market: 10000000 }, G.THRESHOLDS).level, 'bad');
  eq('시세 35% 아래 방향', G.gapOf({ price: 6400000, market: 10000000 }, G.THRESHOLDS).dir, 'bait');
  eq('시세보다 15% 비싸면 주의', G.gapOf({ price: 11500000, market: 10000000 }, G.THRESHOLDS).level, 'warn');
  eq('시세보다 25% 비싸면 위험', G.gapOf({ price: 12500000, market: 10000000 }, G.THRESHOLDS).level, 'bad');
  eq('시세 0이면 미확인', G.gapOf({ price: 10000000, market: 0 }, G.THRESHOLDS).level, 'na');

  /* ── 정비 추정 ── */
  var rp = G.repairItems({ engLeak: 'mist', trsLeak: 'mist', panelWeld: 2, panelSwap: 1, coolLeak: true, steerLeak: true, corrosion: 1, flood: 'suspect', odo: 'suspect' });
  eq('정비 항목 수', rp.length, 9);
  eq('엔진 미세누유 25만', rp[0].amount, 250000);
  eq('변속기 미세누유 18만', rp[1].amount, 180000);
  eq('냉각수 누수 25만', rp[2].amount, 250000);
  eq('스티어링 누수 30만', rp[3].amount, 300000);
  eq('판금 2패널 40만', rp[4].amount, 400000);
  eq('교환 1패널 32만', rp[5].amount, 320000);
  eq('부식 정밀점검 40만', rp[6].amount, 400000);
  eq('침수 정밀점검 55만', rp[7].amount, 550000);
  eq('정비 항목 합계 280만', rp.reduce(function (a, b) { return a + b.amount; }, 0), 2800000);
  eq('누유 없으면 정비 0', G.repairItems({ engLeak: 'none', trsLeak: 'none' }).length, 0);
  eq('엔진 흘러내림 150만', G.repairItems({ engLeak: 'flow' })[0].amount, 1500000);

  /* ── 잔존가치 손실 ── */
  var ls1 = G.lossOf({ market: 10000000 }, { frame: 'none', flood: 'none', odo: 'normal' });
  eq('손실 없음', ls1.rate, 0);
  var ls2 = G.lossOf({ market: 10000000 }, { frame: 'replace', flood: 'none', odo: 'normal' });
  eq('골격 교환 28%', ls2.rate, 28);
  eq('골격 교환 손실액', ls2.amount, 2800000);
  var ls3 = G.lossOf({ market: 10000000 }, { frame: 'repair', flood: 'suspect', odo: 'suspect' });
  eq('손실 합산', ls3.rate, 12 + 20 + 10);
  var ls4 = G.lossOf({ market: 10000000 }, { frame: 'replace', flood: 'history', totalLoss: true, rental: true, odo: 'tampered' });
  eq('손실률 상한 80%', ls4.rate, 80);
  eq('침수 이력 손실 부품', G.lossOf({ market: 10000000 }, { flood: 'history' }).parts[0].key, 'flood');

  /* ── 이전등록비 ── */
  var rg = G.regOf({ price: 10000000 }, { regFee: 0 }, G.THRESHOLDS);
  eq('취득세 7%', rg.acqTax, 700000);
  eq('등록 실비 5만', rg.etc, 50000);
  eq('자동 추정 합계', rg.estimate, 750000);
  eq('자동이면 입력 아님', rg.entered, false);
  eq('자동값 사용', rg.used, 750000);
  var rg2 = G.regOf({ price: 10000000 }, { regFee: 300000 }, G.THRESHOLDS);
  eq('입력값 우선', rg2.used, 300000);
  eq('입력 표시', rg2.entered, true);
  eq('과소 차액', rg2.gap, -450000);
  close('과소 비율', rg2.underPct, 60, 0.01);
  eq('가격 0이면 추정 0', G.regOf({ price: 0 }, { regFee: 0 }, G.THRESHOLDS).estimate, 0);

  /* ── 수수료 상한 ── */
  var cm1 = G.commissionOf({ price: 10000000 }, { sellFee: 200000, brokerFee: 100000 }, G.THRESHOLDS);
  eq('수수료 합', cm1.sum, 300000);
  eq('상한(차량가 3%)', cm1.cap, 300000);
  eq('상한 이내', cm1.over, 0);
  eq('상한 이내 판정', cm1.level, 'ok');
  var cm2 = G.commissionOf({ price: 20000000 }, { sellFee: 400000, brokerFee: 200000 }, G.THRESHOLDS);
  eq('상한 60만', cm2.cap, 600000);
  var cm3 = G.commissionOf({ price: 6900000 }, { sellFee: 800000, brokerFee: 1300000 }, G.THRESHOLDS);
  eq('소액 차량 최소 상한 30만', cm3.cap, 300000);
  eq('초과액 180만', cm3.over, 1800000);
  eq('초과 위험', cm3.level, 'bad');
  var cm4 = G.commissionOf({ price: 11500000 }, { sellFee: 600000 }, G.THRESHOLDS);
  eq('주의 수준 초과', cm4.level, 'warn');

  /* ── 프리셋① 적정 ── */
  var p1 = G.PRESETS[0].v, c1 = G.compute(p1), j1 = G.judge(c1);
  eq('① 판정 적정', j1.level, 'ok');
  eq('① 안전점수 100', j1.score, 100);
  eq('① 시세 괴리 적정', lvl(j1.findings, 'gap'), 'ok');
  eq('① 외판 없음', lvl(j1.findings, 'panel'), 'ok');
  eq('① 누유 없음', lvl(j1.findings, 'leak'), 'ok');
  eq('① 정비 0', c1.repairSum, 0);
  eq('① 부대비용 합계', c1.fees.total, 1531000);
  eq('① 이전등록비 자동', c1.reg.used, 1331000);
  eq('① 총 인수비용', c1.total.acquire, 19831000);
  eq('① 세금 제외 원가', c1.total.netOfTax, 18500000);
  eq('① 세금 제외 시세 대비', c1.total.vsMarket, -300000);
  eq('① 손실 0', c1.loss.amount, 0);
  eq('① 연식 2020', c1.car.year, 2020);
  eq('① 연평균 주행', Math.round(c1.car.kmPerYear), 8500);
  eq('① 주행 판정 적정', lvl(j1.findings, 'mileage'), 'ok');
  eq('① 체크리스트 최소 5개', G.checklist(c1).length >= 5, true);
  eq('① 질의 최소 2개', G.questions(c1).length >= 2, true);

  /* ── 프리셋② 미세누유·판금·매도비 ── */
  var p2 = G.PRESETS[1].v, c2 = G.compute(p2), j2 = G.judge(c2);
  eq('② 판정 주의', j2.level, 'warn');
  eq('② 안전점수 70', j2.score, 70);
  eq('② 정비 합계 83만', c2.repairSum, 830000);
  eq('② 정비 항목 3건', c2.repairs.length, 3);
  eq('② 누유 주의', lvl(j2.findings, 'leak'), 'warn');
  eq('② 외판 주의', lvl(j2.findings, 'panel'), 'warn');
  eq('② 수수료 주의', lvl(j2.findings, 'fees'), 'warn');
  eq('② 수수료 초과 25.5만', c2.commission.over, 255000);
  eq('② 총 인수비용', c2.total.acquire, 13785000);
  eq('② 리콜 주의', lvl(j2.findings, 'recall'), 'warn');
  ok('② 체크리스트가 늘어남', G.checklist(c2).length > G.checklist(c1).length,
    G.checklist(c2).length + '/' + G.checklist(c1).length);
  ok('② 질의에 수수료 문구', G.questions(c2).join(' ').indexOf('알선수수료') >= 0);

  /* ── 프리셋③ 침수 의심·면책 특약 ── */
  var p3 = G.PRESETS[2].v, c3 = G.compute(p3), j3 = G.judge(c3);
  eq('③ 판정 위험', j3.level, 'bad');
  ok('③ 점수 60 미만', j3.score < 60, j3.score);
  eq('③ 침수 위험', lvl(j3.findings, 'flood'), 'bad');
  eq('③ 부식 위험', lvl(j3.findings, 'corrosion'), 'bad');
  eq('③ 면책 특약 위험', lvl(j3.findings, 'asIs'), 'bad');
  eq('③ 정비 위험', lvl(j3.findings, 'repair'), 'bad');
  eq('③ 골격 주의', lvl(j3.findings, 'frame'), 'warn');
  eq('③ 정비 합계 277만', c3.repairSum, 2770000);
  eq('③ 잔존가치 손실 368만', c3.loss.amount, 3680000);
  eq('③ 시세 대비 실질 부담 위험', lvl(j3.findings, 'premium'), 'bad');
  eq('③ 총 인수비용', c3.total.acquire, 13243000);
  ok('③ 체크리스트에 침수 항목', G.checklist(c3).some(function (x) { return x.text.indexOf('안전벨트') >= 0; }));
  ok('③ 질의에 침수 문구', G.questions(c3).join(' ').indexOf('침수 이력 조회') >= 0);
  eq('③ 보험 사고이력 주의', lvl(j3.findings, 'claims'), 'warn');
  ok('③ 질의에 보험 이력 문구', G.questions(c3).join(' ').indexOf('보험 사고이력') >= 0);
  ok('③ 진단 문구에 침수', txt(j3.findings, 'flood').indexOf('침수') >= 0);

  /* ── 프리셋④ 허위 저가 미끼 ── */
  var p4 = G.PRESETS[3].v, c4 = G.compute(p4), j4 = G.judge(c4);
  eq('④ 판정 위험', j4.level, 'bad');
  ok('④ 점수 40 미만', j4.score < 40, j4.score);
  eq('④ 시세 괴리 위험', lvl(j4.findings, 'gap'), 'bad');
  eq('④ 수수료 위험', lvl(j4.findings, 'fees'), 'bad');
  eq('④ 수수료 초과 180만', c4.commission.over, 1800000);
  eq('④ 보증료 위험', lvl(j4.findings, 'warranty'), 'bad');
  eq('④ 계기판 주의', lvl(j4.findings, 'odo'), 'warn');
  eq('④ 면책 위험', lvl(j4.findings, 'asIs'), 'bad');
  eq('④ 총 인수비용', c4.total.acquire, 11333000);
  ok('④ 총 인수비용이 시세보다 비쌈', c4.total.acquire > c4.car.market, c4.total.acquire + '/' + c4.car.market);
  ok('④ 진단 문구에 미끼', txt(j4.findings, 'gap').indexOf('미끼') >= 0);

  /* ── 판정 경계: 점수 구간 ── */
  function gradeOf(o) { return G.judge(G.compute(mk(o))).level; }
  eq('무결점 입력은 적정', gradeOf({}), 'ok');
  eq('골격 교환은 위험', gradeOf({ sem: { frame: 'replace' } }), 'bad');
  eq('골격 수정은 주의', gradeOf({ sem: { frame: 'repair' } }), 'warn');
  eq('침수 이력은 위험', gradeOf({ sem: { flood: 'history' } }), 'bad');
  eq('침수 의심은 위험', gradeOf({ sem: { flood: 'suspect' } }), 'bad');
  eq('전손은 위험', gradeOf({ sem: { totalLoss: true } }), 'bad');
  eq('계기판 조작 확인은 위험', gradeOf({ sem: { odo: 'tampered' } }), 'bad');
  eq('렌트 이력은 주의', gradeOf({ sem: { rental: true } }), 'warn');
  eq('기록부 미제시는 위험', gradeOf({ sem: { missing: true } }), 'bad');
  eq('엔진 흘러내림은 위험', gradeOf({ sem: { engLeak: 'flow' } }), 'bad');
  eq('엔진 방울누유는 주의', gradeOf({ sem: { engLeak: 'drip' } }), 'warn');
  eq('엔진 미세누유는 주의', gradeOf({ sem: { engLeak: 'mist' } }), 'warn');
  eq('냉각수 누수만은 주의', gradeOf({ sem: { coolLeak: true } }), 'warn');
  eq('판금 1패널은 주의', gradeOf({ sem: { panelWeld: 1 } }), 'warn');
  eq('교환 2패널은 위험', gradeOf({ sem: { panelSwap: 2 } }), 'bad');
  eq('부식 2곳은 위험', gradeOf({ sem: { corrosion: 2 } }), 'bad');
  eq('부식 1곳은 주의', gradeOf({ sem: { corrosion: 1 } }), 'warn');
  eq('리콜 1건은 주의', gradeOf({ sem: { recall: 1 } }), 'warn');
  eq('면책 특약만은 주의', gradeOf({ fees: { asIs: true } }), 'warn');
  eq('면책 + 침수는 위험', gradeOf({ sem: { flood: 'suspect' }, fees: { asIs: true } }), 'bad');
  eq('시세 미입력은 주의', gradeOf({ car: { market: 0 } }), 'warn');
  eq('가격 미입력은 주의', gradeOf({ car: { price: 0, market: 0 } }), 'warn');
  eq('시세 대비 10% 비싸면 주의', gradeOf({ car: { price: 1210, market: 1100 } }), 'warn');

  /* ── 주행 패턴 ── */
  eq('연 3만km 이상은 위험', lvl(G.judge(G.compute(mk({ car: { year: 2018, km: 250000 } }))).findings, 'mileage'), 'bad');
  eq('연 2만km 이상은 주의', lvl(G.judge(G.compute(mk({ car: { year: 2018, km: 170000 } }))).findings, 'mileage'), 'warn');
  eq('연 5천km 미만은 재확인', lvl(G.judge(G.compute(mk({ car: { year: 2012, km: 20000 } }))).findings, 'mileage'), 'warn');
  eq('주행 0이면 판정 없음', lvl(G.judge(G.compute(mk({ car: { km: 0 } }))).findings, 'mileage'), 'none');

  /* ── 이전등록비 과소신고 ── */
  var under = G.judge(G.compute(mk({ fees: { regFee: 30 } })));
  eq('등록비 과소는 주의', lvl(under.findings, 'reg'), 'warn');
  ok('과소 문구에 취득세', txt(under.findings, 'reg').indexOf('취득세') >= 0);
  var over = G.judge(G.compute(mk({ fees: { regFee: 400 } })));
  eq('등록비 과다는 주의', lvl(over.findings, 'reg'), 'warn');
  var autoReg = G.judge(G.compute(mk({ fees: { regFee: 0 } })));
  eq('자동 추정이면 지적 없음', lvl(autoReg.findings, 'reg'), 'none');

  /* ── 진단 항목 순서·총건수 ── */
  ok('진단 항목 10건 이상', j1.findings.length >= 10, j1.findings.length);
  ok('위험 항목이 앞에', (function () {
    var lv = j3.findings.map(function (f) { return f.level; });
    var firstBad = lv.indexOf('bad'), lastOk = lv.lastIndexOf('ok');
    return firstBad < 0 || lastOk < 0 || firstBad < lastOk;
  })());
  ok('진단 키 중복 없음', (function () {
    var seen = {}, dup = false;
    j2.findings.forEach(function (f) { if (seen[f.key]) dup = true; seen[f.key] = 1; });
    return !dup;
  })());

  /* ── 요약 문구 ── */
  var sm = G.summary(c4, j4);
  ok('요약에 판정', sm.indexOf('위험') >= 0);
  ok('요약에 차량명', sm.indexOf('아반떼') >= 0);
  ok('요약에 총 인수비용', sm.indexOf('실제 총 인수비용') >= 0);
  ok('요약 줄 수 6 이상', sm.split('\n').length >= 6);

  /* ── 체크리스트·질의 ── */
  var cl0 = G.checklist(c1), cl3 = G.checklist(c3);
  ok('체크리스트는 항상 5개 이상', cl0.length >= 5);
  ok('침수 매물 체크리스트가 더 많음', cl3.length > cl0.length, cl3.length + '/' + cl0.length);
  ok('체크리스트에 차대번호', cl0.some(function (x) { return x.text.indexOf('차대번호') >= 0; }));
  ok('질의에 기록부 요구', G.questions(c1).join(' ').indexOf('성능·상태점검기록부') >= 0);
  ok('질의는 항상 2개 이상', G.questions(c1).length >= 2);
  ok('미제시면 질의에 발급 요구', G.questions(G.compute(mk({ sem: { missing: true } }))).join(' ').indexOf('발급') >= 0);

  /* ── 경계·예외 ── */
  var empty = G.compute(null), je = G.judge(empty);
  eq('null 입력 총액 0', empty.total.acquire, 0);
  eq('null 입력 행 9개', empty.rows.length, 9);
  eq('null 입력 성능행 14개', empty.semRows.length, 14);
  eq('null 입력 판정 주의', je.level, 'warn');
  var one = G.compute({ car: { price: 1000, market: 1000, year: 2026, km: 0 }, sem: {}, fees: {} });
  eq('연식 2026 차령 0', one.car.age, 0);
  eq('차령 0이면 연주행 = 주행', one.car.kmPerYear, 0);
  var big = G.compute({ car: { price: 30000, market: 32000, year: 2024, km: 1000 }, sem: {}, fees: {} });
  ok('고가 차량도 계산', big.total.acquire > 300000000, big.total.acquire);
  eq('고가 차량 취득세', big.reg.acqTax, 21000000);
  var th = G.compute({ car: { price: 1000, market: 1000 }, sem: {}, fees: {}, thresholds: { feePct: 1, feeMin: 0 } });
  eq('임계값 덮어쓰기', th.commission.cap, 100000);
  eq('행 첫 항목은 차량 대금', c1.rows[0].key, 'price');
  eq('행 총액 표시', c1.rows.filter(function (r) { return r.total; })[0].amount, c1.total.acquire);
  eq('성능행 키 순서', c1.semRows[0].key, 'eng');
  eq('성능행 14개', c1.semRows.length, 14);

  /* ── 요약 ── */
  var pass = T.filter(function (x) { return x.pass; }).length;
  T.push({ name: '요약', pass: pass === T.length, detail: pass + '/' + T.length });
})();
