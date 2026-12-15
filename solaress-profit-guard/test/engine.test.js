/* SolarESS Profit Guard 단위 테스트 — QuickJS 또는 Chromium에서 실행
   window.__solarTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var G = window.SOLAR;
  var T = window.__solarTests = [];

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
  function lvl(findings, key) {
    var f = findings.filter(function (x) { return x.key === key; })[0];
    return f ? f.level : 'none';
  }
  function base(extra) {
    var inp = {
      capacityKw: 100, dailyHours: 3, days: 30, curtailPct: 0,
      degradationPct: 0, year: 1, smp: 100, recPrice: 70000, recWeight: 1.0,
      ess: { on: false, capacityKwh: 0, rtePct: 88, cRate: 0.5, cycles: 1, premium: 0, recWeight: 0, omMonthly: 0, insuranceMonthly: 0, chargeSource: 'surplus' },
      fixed: { leaseMonthly: 900000, omMonthly: 0, loanMonthly: 0, inverterMonthly: 0 }
    };
    if (extra) for (var k in extra) if (extra.hasOwnProperty(k)) inp[k] = extra[k];
    return inp;
  }

  /* ── 로드 ── */
  ok('엔진 전역 로드', !!G && typeof G.compute === 'function');
  eq('버전', G.VERSION, '1.0.0');
  eq('프리셋 4종', G.PRESETS.length, 4);
  eq('가중치 빠른선택 3종', G.WEIGHT_PRESETS.length, 3);
  eq('충전 방식 2종', Object.keys(G.CHARGE_SOURCES).length, 2);
  eq('판정 라벨 적정', G.LEVEL_LABEL.ok, '적정');
  eq('판정 라벨 적자', G.LEVEL_LABEL.bad, '적자');
  ok('임계값 존재', G.THRESHOLDS.marginOk > 0 && G.THRESHOLDS.cRateBad === 1);
  eq('없는 충전방식은 잉여전력', G.chargeSource('xx').id, 'surplus');
  eq('없는 프리셋은 첫 번째', G.preset('nope').id, 'roof100');

  /* ── 숫자 도우미 ── */
  eq('쉼표 숫자 변환', G.num('1,200,000'), 1200000);
  eq('빈 값 기본값', G.num('', 7), 7);
  eq('null 기본값', G.num(null, 3), 3);
  eq('숫자 그대로', G.num(42), 42);
  eq('문자 숫자 변환', G.num('3.5'), 3.5);
  eq('숫자 아닌 값 기본값', G.num('abc', 9), 9);
  eq('클램프 상한', G.clamp(9, 0, 5), 5);
  eq('클램프 하한', G.clamp(-3, 0, 5), 0);
  eq('백분율', G.pctOf(25, 200), 12.5);
  eq('분모 0 백분율', G.pctOf(10, 0), 0);
  eq('1000원 단위 반올림', G.roundTo(1141352, 1000), 1141000);
  eq('단위 0은 정수 반올림', G.roundTo(100.6, 0), 101);

  /* ── 열화 계수 ── */
  eq('1년차 열화 없음', G.degradeFactor(0.5, 1), 1);
  close('2년차 열화', G.degradeFactor(0.5, 2), 0.995, 1e-9);
  close('11년차 열화 누적', G.degradeFactor(0.5, 11), Math.pow(0.995, 10), 1e-9);
  close('열화 0이면 계수 1', G.degradeFactor(0, 15), 1, 1e-9);
  close('연차 0은 1년차로', G.degradeFactor(0.5, 0), 1, 1e-9);
  close('열화율 상한 5%', G.degradeFactor(9, 2), 0.95, 1e-9);
  close('음수 열화율은 0', G.degradeFactor(-1, 3), 1, 1e-9);

  /* ── 입력 정규화 ── */
  var n1 = G.normInput({ capacityKw: '100', dailyHours: '3.6', days: '30' });
  eq('문자 설비용량', n1.capacityKw, 100);
  eq('일수 정수화', n1.days, 30);
  eq('ESS 기본 꺼짐', n1.ess.on, false);
  eq('기본 왕복효율', n1.ess.rtePct, 88);
  eq('기본 C-rate', n1.ess.cRate, 0.5);
  eq('기본 충전방식', n1.ess.chargeSource, 'surplus');
  var n2 = G.normInput({ days: 0, curtailPct: -5, degradationPct: 9, year: 0, ess: { on: 1, rtePct: 200, cRate: 9, cycles: 99 } });
  eq('일수 하한 1', n2.days, 1);
  eq('출력제어 하한 0', n2.curtailPct, 0);
  eq('열화율 상한 5', n2.degradationPct, 5);
  eq('연차 하한 1', n2.year, 1);
  eq('효율 상한 100', n2.ess.rtePct, 100);
  eq('C-rate 상한 4', n2.ess.cRate, 4);
  eq('사이클 상한 12', n2.ess.cycles, 12);
  eq('ESS 켜짐 참', n2.ess.on, true);
  var n3 = G.normInput(null);
  eq('null 입력 방어', n3.capacityKw, 0);
  eq('null 입력 일수 기본 30', n3.days, 30);

  /* ── 발전량 공식 ── */
  var c = G.compute(base());
  close('월 발전량 공식', c.gen.genMonthly, 100 * 3 * 30, 0.001);
  close('월 판매전력 = 발전량', c.gen.soldMonthly, c.gen.genMonthly, 1e-9);
  close('연 환산 365일', c.gen.soldAnnual, 100 * 3 * 365, 0.001);
  close('1년차 열화계수', c.gen.degrade, 1, 1e-9);
  var c2 = G.compute(base({ curtailPct: 20 }));
  close('출력제어 20% 발전량 유지', c2.gen.genMonthly, 9000, 0.001);
  close('출력제어 손실량', c2.gen.curtailedMonthly, 1800, 0.001);
  close('출력제어 후 판매량', c2.gen.soldMonthly, 7200, 0.001);
  close('출력제어 연 환산', c2.gen.soldAnnual, 100 * 3 * 365 * 0.8, 0.001);
  var c3 = G.compute(base({ degradationPct: 1, year: 3 }));
  close('3년차 열화 반영', c3.gen.genMonthly, 9000 * 0.99 * 0.99, 0.001);

  /* ── SMP · REC 정산 ── */
  close('SMP 매출', c.revenue.smp, 9000 * 100, 0.001);
  close('REC 발급량', c.rec.issuedMonthly, 9, 1e-9);
  close('REC 매출', c.rec.revenue, 9 * 70000, 0.001);
  close('매출 합계', c.revenue.total, 9000 * 100 + 9 * 70000, 0.001);
  close('연 매출', c.revenue.totalAnnual, c.revenue.total * 12, 0.001);
  close('SMP 매출 비중', c.revenue.shareSmp, 900000 / 1530000 * 100, 0.001);
  close('REC 매출 비중', c.revenue.shareRec, 630000 / 1530000 * 100, 0.001);
  close('ESS 매출 비중 0', c.revenue.shareEss, 0, 1e-9);
  var cW = G.compute(base({ recWeight: 1.5 }));
  close('가중치 1.5 발급량', cW.rec.issuedMonthly, 13.5, 1e-9);
  close('가중치 1.5 REC 매출', cW.revenue.rec, 13.5 * 70000, 0.001);
  var cW0 = G.compute(base({ recWeight: 0 }));
  close('가중치 0 REC 매출', cW0.revenue.rec, 0, 1e-9);

  /* ── 고정비·순수익 ── */
  close('고정비 합계', c.cost.total, 900000, 0.001);
  close('월 순수익', c.profit.monthly, 1530000 - 900000, 0.001);
  close('연 순수익', c.profit.annual, (1530000 - 900000) * 12, 0.001);
  close('수익률', c.profit.marginPct, (630000 / 1530000) * 100, 0.001);
  close('1kW당 월 순수익', c.profit.perKwMonthly, 6300, 0.001);
  close('고정비 비율', c.profit.fixedRatioPct, 900000 / 1530000 * 100, 0.001);
  close('손익분기 달성률', c.bep.attainPct, 1530000 / 900000 * 100, 0.001);

  /* ── 손익분기 역산 ── */
  var be0 = G.compute(base({ fixed: { leaseMonthly: 900000, omMonthly: 0, loanMonthly: 0, inverterMonthly: 0 } }));
  close('본전 규모(SMP만)', be0.profit.monthly, 630000, 0.001);
  var be1 = G.compute(base({ smp: 100, recWeight: 0, fixed: { leaseMonthly: 900000 } }));
  close('REC 없을 때 본전 SMP', be1.bep.smpPrice, 100, 0.001);
  close('REC 없을 때 순수익 0', be1.profit.monthly, 0, 0.001);
  var be2 = G.compute(base({ smp: 0, recPrice: 100000, fixed: { leaseMonthly: 900000 } }));
  close('SMP 0일 때 본전 REC', be2.bep.recPrice, 100000, 0.001);
  close('SMP 0 정산', be2.profit.monthly, 0, 0.001);
  var be3 = G.compute(base({ smp: 29 }));
  close('SMP 29 손익분기 SMP', be3.bep.smpPrice, 30, 0.001);
  ok('SMP 하락 여유 음수', be3.bep.smpHeadroomPct < 0, be3.bep.smpHeadroomPct);
  var be4 = G.compute(base({ smp: 300 }));
  ok('SMP 높으면 하락 여유 큼', be4.bep.smpHeadroomPct > 40, be4.bep.smpHeadroomPct);

  /* ── ESS 기본 동작 ── */
  var e0 = c.ess;
  eq('ESS 꺼짐 충전 0', e0.chargeKwh, 0);
  eq('ESS 꺼짐 방전 0', e0.dischargeKwh, 0);
  eq('ESS 꺼짐 손익 0', e0.profit, 0);
  eq('ESS 꺼짐 비용 0', c.cost.essTotal, 0);
  eq('ESS 꺼짐 매출 0', c.revenue.essArb + c.revenue.essRec, 0);

  var eInput = base({
    capacityKw: 100, dailyHours: 3, days: 30, curtailPct: 30, smp: 100, recPrice: 70000,
    ess: { on: true, capacityKwh: 1000, rtePct: 80, cRate: 0.5, cycles: 1, premium: 50, recWeight: 0.5, omMonthly: 100000, insuranceMonthly: 20000, chargeSource: 'surplus' },
    fixed: { leaseMonthly: 900000 }
  });
  var e1 = G.compute(eInput);
  /* 발전 9,000 → 출력제어 손실 2,700kWh, 잉여로 2,700 충전 → 방전 2,160 */
  close('잉여전력 충전량', e1.ess.chargeKwh, 2700, 0.001);
  close('왕복효율 반영 방전량', e1.ess.dischargeKwh, 2160, 0.001);
  close('효율 손실량', e1.ess.lossKwh, 540, 0.001);
  close('방전 판매단가', e1.ess.peakPrice, 150, 0.001);
  close('ESS 차익 매출', e1.ess.arbRevenue, 2160 * 150, 0.001);
  close('ESS REC 발급', e1.ess.recIssued, 2.16 * 0.5, 1e-9);
  close('ESS REC 매출', e1.ess.recRevenue, 1.08 * 70000, 0.001);
  eq('잉여 충전은 충전단가 0', e1.ess.chargePrice, 0);
  eq('잉여 충전은 충전비용 0', e1.ess.chargeCost, 0);
  close('ESS 순기여', e1.ess.profit, 2160 * 150 + 1.08 * 70000 - 120000, 0.001);
  close('ESS 운영비 반영', e1.cost.essTotal, 120000, 0.001);
  close('ESS 기여 수익 포함 총매출', e1.revenue.total, e1.revenue.smp + e1.revenue.rec + e1.revenue.essArb + e1.revenue.essRec, 0.001);
  eq('잉여 충전 한도 표시', e1.ess.limitedByCurtail, true);
  close('잉여 충전 충족률', e1.ess.fillRatePct, 2700 / (1000 * 30 / 0.8) * 100, 0.001);
  close('충전 가능량', e1.ess.chargeAvailable, 2700, 0.001);

  var e2 = G.compute(base({
    curtailPct: 1,
    ess: { on: true, capacityKwh: 1000, rtePct: 80, cRate: 0.5, cycles: 1, premium: 50, recWeight: 0, omMonthly: 100000, insuranceMonthly: 20000, chargeSource: 'surplus' }
  }));
  close('잉여 부족 시 충전 한도', e2.ess.chargeKwh, 90, 0.001);
  eq('잉여 부족 표시', e2.ess.limitedByCurtail, true);
  close('충전 충족률', e2.ess.fillRatePct, 90 / (1000 * 30 / 0.8) * 100, 0.001);

  var e3 = G.compute(base({
    ess: { on: true, capacityKwh: 1000, rtePct: 80, cRate: 0.5, cycles: 1, premium: 50, recWeight: 0, omMonthly: 0, insuranceMonthly: 0, chargeSource: 'grid' }
  }));
  close('계통 충전량', e3.ess.chargeKwh, 1000 * 30 / 0.8, 0.001);
  close('계통 충전 방전량', e3.ess.dischargeKwh, 30000, 0.001);
  close('계통 충전 단가', e3.ess.chargePrice, 100, 0.001);
  close('계통 충전 비용', e3.ess.chargeCost, (1000 * 30 / 0.8) * 100, 0.001);
  close('계통 충전 차익', e3.ess.profit, 30000 * 150 - 37500 * 100, 0.001);
  close('계통 충전 SMP 순매출 계수', e3.bep.smpCoeff, 9000 + 30000 - 37500, 0.001);

  /* C-rate 제한 */
  var cr1 = G.compute(base({
    ess: { on: true, capacityKwh: 1000, rtePct: 88, cRate: 0.5, cycles: 8, premium: 10, recWeight: 0, omMonthly: 0, insuranceMonthly: 0, chargeSource: 'grid' }
  }));
  close('C-rate 0.5 사이클 상한', cr1.ess.cycleCapByRate, 6, 1e-9);
  close('사이클 상한 적용', cr1.ess.cycles, 6, 1e-9);
  close('방전 출력', cr1.ess.powerKw, 500, 1e-9);
  close('방전 지속시간', cr1.ess.durationH, 2, 1e-9);
  var cr2 = G.compute(base({
    ess: { on: true, capacityKwh: 500, rtePct: 90, cRate: 2, cycles: 2, premium: 10, recWeight: 0, omMonthly: 0, insuranceMonthly: 0, chargeSource: 'grid' }
  }));
  close('C-rate 2 방전 출력', cr2.ess.powerKw, 1000, 1e-9);
  close('C-rate 2 지속시간', cr2.ess.durationH, 0.5, 1e-9);
  close('C-rate 2 요청 사이클 유지', cr2.ess.cycles, 2, 1e-9);

  /* ── 판정 ── */
  var okInp = base({ fixed: { leaseMonthly: 400000 } });
  var jOk = G.judge(G.compute(okInp));
  eq('수익 정상 판정', jOk.level, 'ok');
  var j0 = G.judge(c);
  eq('손익 판정 ok', lvl(j0.findings, 'profit'), 'ok');
  var be1j = G.judge(be1);
  eq('본전이면 주의', be1j.level, 'warn');
  eq('본전 수익률 판정', lvl(be1j.findings, 'profit'), 'warn');
  var loss = G.compute(base({ smp: 20 }));
  var jl = G.judge(loss);
  eq('적자 판정', jl.level, 'bad');
  eq('적자 손익 항목', lvl(jl.findings, 'profit'), 'bad');
  eq('적자 SMP 항목', lvl(jl.findings, 'smp'), 'bad');
  eq('빈 입력은 경고', G.judge(G.compute(null)).level, 'warn');
  eq('빈 입력 손익 안내', lvl(G.judge(G.compute(null)).findings, 'profit'), 'warn');

  /* 출력제어 판정 */
  eq('출력제어 0 정상', lvl(G.judge(G.compute(base({ curtailPct: 0 }))).findings, 'curtail'), 'ok');
  eq('출력제어 5 정상', lvl(G.judge(G.compute(base({ curtailPct: 5 }))).findings, 'curtail'), 'ok');
  eq('출력제어 10 주의', lvl(G.judge(G.compute(base({ curtailPct: 10 }))).findings, 'curtail'), 'warn');
  eq('출력제어 20 경보', lvl(G.judge(G.compute(base({ curtailPct: 20 }))).findings, 'curtail'), 'bad');

  /* C-rate 판정 */
  function crateJudge(rate) {
    return G.judge(G.compute(base({
      ess: { on: true, capacityKwh: 1000, rtePct: 90, cRate: rate, cycles: 1, premium: 40, recWeight: 0, omMonthly: 0, insuranceMonthly: 0, chargeSource: 'grid' }
    })));
  }
  eq('C-rate 0.5 정상', lvl(crateJudge(0.5).findings, 'crate'), 'ok');
  eq('C-rate 0.6 주의', lvl(crateJudge(0.6).findings, 'crate'), 'warn');
  eq('C-rate 1.2 경보', lvl(crateJudge(1.2).findings, 'crate'), 'bad');
  ok('C-rate 경보 문구', crateJudge(1.2).findings.filter(function (f) { return f.key === 'crate'; })[0].text.indexOf('수명') >= 0);

  /* ESS 손익 판정 */
  var essLoss = G.compute(base({
    ess: { on: true, capacityKwh: 1000, rtePct: 60, cRate: 0.5, cycles: 1, premium: 10, recWeight: 0, omMonthly: 300000, insuranceMonthly: 50000, chargeSource: 'grid' }
  }));
  eq('ESS 손실 주의', lvl(G.judge(essLoss).findings, 'essnet'), 'warn');
  ok('ESS 손실 문구', G.judge(essLoss).findings.filter(function (f) { return f.key === 'essnet'; })[0].text.indexOf('손실') >= 0);
  eq('ESS 미연계 항목', lvl(j0.findings, 'ess'), 'ok');
  var offCurtail = G.judge(G.compute(base({ curtailPct: 15 })));
  eq('출력제어 높으면 ESS 권고', lvl(offCurtail.findings, 'ess'), 'warn');
  ok('ESS 충전 부족 경고', lvl(G.judge(e2).findings, 'essfill') === 'warn');

  /* 고정비·금융비 판정 */
  eq('고정비 45% 정상', lvl(j0.findings, 'fixed'), 'ok');
  var fx = G.compute(base({ fixed: { leaseMonthly: 1200000 } }));
  eq('고정비 78% 주의', lvl(G.judge(fx).findings, 'fixed'), 'warn');
  var fx2 = G.compute(base({ fixed: { leaseMonthly: 1600000 } }));
  eq('고정비 104% 경보', lvl(G.judge(fx2).findings, 'fixed'), 'bad');
  var loan = G.compute(base({ fixed: { loanMonthly: 600000 } }));
  eq('원리금 39% 주의', lvl(G.judge(loan).findings, 'fixed'), 'warn');

  /* 1kW당 수익 판정 */
  var perkw = G.compute(base({ fixed: { leaseMonthly: 800000 } }));
  eq('1kW당 7,300원 주의', lvl(G.judge(perkw).findings, 'unit'), 'warn');
  eq('0kW 경고', lvl(G.judge(G.compute(base({ capacityKw: 0 }))).findings, 'unit'), 'warn');

  /* 연차 열화 판정 */
  eq('3년차 정상', lvl(G.judge(c3).findings, 'degrade'), 'ok');
  var old = G.compute(base({ degradationPct: 0.6, year: 19 }));
  eq('19년차 열화 주의', lvl(G.judge(old).findings, 'degrade'), 'warn');
  ok('19년차 열화 문구', G.judge(old).findings.filter(function (f) { return f.key === 'degrade'; })[0].text.indexOf('19년차') >= 0);

  /* REC 판정 */
  eq('가중치 0 경고', lvl(G.judge(cW0).findings, 'rec'), 'warn');
  var recHigh = G.compute(base({ recPrice: 200000 }));
  eq('REC 여유 충분 정상', lvl(G.judge(recHigh).findings, 'rec'), 'ok');
  var recTight = G.compute(base({ smp: 60, recPrice: 43000 }));
  eq('REC 여유 12% 미만 주의', lvl(G.judge(recTight).findings, 'rec'), 'warn');
  var recLow = G.compute(base({ smp: 60, recPrice: 35000 }));
  eq('REC 부족 경보', lvl(G.judge(recLow).findings, 'rec'), 'bad');

  /* 진단 개수·구조 */
  ok('진단 8항목 이상', j0.findings.length >= 8, j0.findings.length);
  ok('진단 항목 레벨', j0.findings.every(function (f) { return ['ok', 'warn', 'bad'].indexOf(f.level) >= 0; }));
  ok('진단 문구 존재', j0.findings.every(function (f) { return f.text && f.text.length > 4; }));
  eq('가장 무거운 레벨', G.judge(G.compute(base({ curtailPct: 25 }))).level, 'bad');

  /* ── 프리셋 ── */
  var p1 = G.compute(G.PRESETS[0].v);
  eq('지붕형 판정 적정', G.judge(p1).level, 'ok');
  close('지붕형 월 판매전력', p1.gen.soldMonthly, 100 * 3.6 * 30 * Math.pow(0.995, 2), 0.01);
  close('지붕형 SMP 매출', p1.revenue.smp, p1.gen.soldMonthly * 128, 0.01);
  close('지붕형 REC 발급', p1.rec.issuedMonthly, p1.gen.soldMonthly / 1000 * 1.5, 1e-9);
  close('지붕형 고정비', p1.cost.total, 320000 + 105000 + 640000 + 72000, 0.001);
  ok('지붕형 ESS 미연계', p1.ess.on === false);
  ok('지붕형 REC 비중 40% 이상', p1.revenue.shareRec > 40, p1.revenue.shareRec);

  var p2 = G.compute(G.PRESETS[1].v);
  eq('부지형 판정 적정', G.judge(p2).level, 'ok');
  eq('부지형 ESS 연계', p2.ess.on, true);
  close('부지형 계통 충전량', p2.ess.chargeKwh, 1000 * 30 / 0.88, 0.5);
  close('부지형 방전량', p2.ess.dischargeKwh, 30000, 0.5);
  close('부지형 ESS 순기여', p2.ess.profit, 30000 * (121 + 62) + 9 * 68000 - (1000 * 30 / 0.88) * 121 - 215000, 1);
  ok('부지형 ESS 순기여 흑자', p2.ess.profit > 0, p2.ess.profit);
  ok('부지형 충전비용 계상', p2.cost.charge > 4000000, p2.cost.charge);

  var p3 = G.compute(G.PRESETS[2].v);
  eq('호남 판정 주의', G.judge(p3).level, 'warn');
  eq('호남 출력제어 주의', lvl(G.judge(p3).findings, 'curtail'), 'warn');
  close('호남 출력제어 손실량', p3.gen.curtailedMonthly, p3.gen.genMonthly * 0.18, 0.01);
  eq('호남 ESS 잉여 충전', p3.ess.chargeSource, 'surplus');
  eq('호남 충전 한도 표시', p3.ess.limitedByCurtail, true);
  ok('호남 ESS 회수량', p3.ess.chargeKwh > 10000, p3.ess.chargeKwh);
  ok('호남 ESS 흑자', p3.ess.profit > 0, p3.ess.profit);

  var p4 = G.compute(G.PRESETS[3].v);
  var j4 = G.judge(p4);
  eq('영세 판정 적자', j4.level, 'bad');
  eq('영세 손익 경보', lvl(j4.findings, 'profit'), 'bad');
  ok('영세 순수익 음수', p4.profit.monthly < 0, p4.profit.monthly);
  ok('영세 손익분기 SMP 높음', p4.bep.smpPrice > p4.inputs.smp, p4.bep.smpPrice);

  /* ── 시나리오 ── */
  var sc1 = G.scenarios(G.PRESETS[1].v);
  ok('시나리오 4개 이상', sc1.length >= 4, sc1.length);
  eq('현재 시나리오 1개', sc1.filter(function (s) { return s.current; }).length, 1);
  ok('첫 시나리오가 현재', sc1[0].current);
  ok('ESS 미연계 시 수익 감소', sc1.filter(function (s) { return s.id === 'ess-off'; })[0].diff < 0);
  ok('SMP 하락 시나리오 존재', sc1.filter(function (s) { return s.id === 'smp-down'; }).length === 1);
  ok('REC 하락 시나리오 존재', sc1.filter(function (s) { return s.id === 'rec-down'; }).length === 1);
  var sc2 = G.scenarios(G.PRESETS[0].v);
  eq('ESS 꺼짐이면 미연계 행 없음', sc2.filter(function (s) { return s.id === 'ess-off'; }).length, 0);
  eq('출력제어 없으면 해소 행 없음', sc2.filter(function (s) { return s.id === 'no-curtail'; }).length, 0);
  ok('현재 대비 차이 0', Math.abs(sc2[0].diff) < 1e-6, sc2[0].diff);
  var sc3 = G.scenarios(G.PRESETS[2].v);
  ok('출력제어 해소 행 존재', sc3.filter(function (s) { return s.id === 'no-curtail'; }).length === 1);
  ok('출력제어 해소 시 수익 증가', sc3.filter(function (s) { return s.id === 'no-curtail'; })[0].diff > 0);
  ok('잉여 충전이면 계통충전 비교', sc3.filter(function (s) { return s.id === 'ess-flip'; })[0].label === 'ESS 계통 충전');

  /* ── 연차별 ── */
  var life = G.lifecycle(G.PRESETS[0].v);
  eq('연차 20행', life.length, 20);
  eq('1년차 열화 1', life[0].degrade, 1);
  close('20년차 열화', life[19].degrade, Math.pow(0.995, 19), 1e-9);
  ok('연차별 발전량 감소', life[19].genMonthly < life[0].genMonthly);
  ok('연차별 순수익 감소', life[19].net < life[0].net);
  ok('연차 행에 수익률', isFinite(life[5].marginPct));

  /* ── 경계·예외 ── */
  var zero = G.compute({ capacityKw: 0, dailyHours: 0, days: 30, smp: 100, recPrice: 70000, recWeight: 1, fixed: {} });
  eq('설비 0 발전량 0', zero.gen.genMonthly, 0);
  eq('설비 0 매출 0', zero.revenue.total, 0);
  eq('설비 0 수익률 0', zero.profit.marginPct, 0);
  var fullCurtail = G.compute(base({ curtailPct: 100 }));
  eq('출력제어 100 판매 0', fullCurtail.gen.soldMonthly, 0);
  eq('출력제어 100 REC 0', fullCurtail.rec.issuedMonthly, 0);
  ok('출력제어 100 적자', fullCurtail.profit.monthly < 0);
  var essNoCap = G.compute(base({
    ess: { on: true, capacityKwh: 0, rtePct: 88, cRate: 0.5, cycles: 1, premium: 50, recWeight: 0, omMonthly: 100000, insuranceMonthly: 0, chargeSource: 'surplus' }
  }));
  eq('ESS 용량 0 충전 0', essNoCap.ess.chargeKwh, 0);
  close('ESS 용량 0 운영비만 손실', essNoCap.ess.profit, -100000, 0.001);
  var noFixed = G.compute(base({ fixed: {} }));
  eq('고정비 없으면 0', noFixed.cost.total, 0);
  eq('고정비 없으면 달성률 100', noFixed.bep.attainPct, 100);
  var rte = G.compute(base({
    ess: { on: true, capacityKwh: 100, rtePct: 10, cRate: 0.5, cycles: 1, premium: 50, recWeight: 0, omMonthly: 0, insuranceMonthly: 0, chargeSource: 'grid' }
  }));
  close('효율 10% 방전량', rte.ess.dischargeKwh, 1000 * 30 * 0.1, 0.001);
  ok('효율 10% 손실 큼', rte.ess.lossKwh > rte.ess.dischargeKwh, rte.ess.lossKwh);

  /* ── 요약 ── */
  var pass = T.filter(function (x) { return x.pass; }).length;
  T.push({ name: '요약', pass: pass === T.length, detail: pass + '/' + T.length });
})();
