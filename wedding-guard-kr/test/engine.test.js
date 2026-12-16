/* WeddingGuard KR 단위 테스트 — QuickJS 또는 Chromium에서 실행
   window.__weddingTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var G = window.WEDDING;
  var T = window.__weddingTests = [];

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
  function lvl(list, key) {
    var f = list.filter(function (x) { return x.key === key; })[0];
    return f ? f.level : 'none';
  }
  function find(list, key) {
    return list.filter(function (x) { return x.key === key; })[0];
  }
  function fee(amount, listed) { return { amount: amount, listed: listed !== false }; }
  function base(extra) {
    var inp = {
      price: 3000000, deposit: 300000, dday: 100, elapsedDays: 30,
      accompanied: true, started: false, offsite: false, hall: false, provided: 0,
      fees: {
        source: fee(0), helper: fee(200000), fitting: fee(0),
        upgrade: fee(0), makeup: fee(0), extra: fee(0)
      },
      penalty: { r90: 10, r60: 20, r30: 30, rLast: 50, refundBan: false, delay: false, noTransfer: false }
    };
    if (extra) {
      for (var k in extra) {
        if (!extra.hasOwnProperty(k)) continue;
        if (k === 'fees') {
          for (var f in extra.fees) if (extra.fees.hasOwnProperty(f)) inp.fees[f] = extra.fees[f];
        } else if (k === 'penalty') {
          for (var p in extra.penalty) if (extra.penalty.hasOwnProperty(p)) inp.penalty[p] = extra.penalty[p];
        } else if (k === 'resetFees') {
          inp.fees = { source: fee(0), helper: fee(0), fitting: fee(0), upgrade: fee(0), makeup: fee(0), extra: fee(0) };
        } else {
          inp[k] = extra[k];
        }
      }
    }
    return inp;
  }

  /* ── 로드 ── */
  ok('엔진 전역 로드', !!G && typeof G.compute === 'function');
  eq('버전', G.VERSION, '1.0.0');
  eq('프리셋 4종', G.PRESETS.length, 4);
  eq('추가금 항목 6종', G.FEE_ITEMS.length, 6);
  eq('위약금 구간 4종', G.PENALTY_TIERS.length, 4);
  eq('판정 라벨 적정', G.LEVEL_LABEL.ok, '적정');
  eq('판정 라벨 주의', G.LEVEL_LABEL.warn, '주의');
  eq('판정 라벨 위험', G.LEVEL_LABEL.bad, '위험');
  ok('임계값 존재', G.THRESHOLDS.feeBad === 30 && G.THRESHOLDS.riskBad === 70);
  eq('없는 프리셋은 첫 번째', G.preset('nope').id, 'gangnam');
  ok('기준 라벨 존재', !!G.BASIS_LABEL.dispute && !!G.BASIS_LABEL.model && !!G.BASIS_LABEL.hall);
  ok('추가금 키 순서', G.FEE_ITEMS.map(function (x) { return x.key; }).join(',') === 'source,helper,fitting,upgrade,makeup,extra');

  /* ── 숫자 도우미 ── */
  eq('쉼표 숫자 변환', G.num('1,200,000'), 1200000);
  eq('빈 값 기본값', G.num('', 7), 7);
  eq('null 기본값', G.num(null, 3), 3);
  eq('숫자 그대로', G.num(42), 42);
  eq('문자 소수', G.num('3.5'), 3.5);
  eq('숫자 아닌 값 기본값', G.num('abc', 9), 9);
  eq('클램프 상한', G.clamp(9, 0, 5), 5);
  eq('클램프 하한', G.clamp(-3, 0, 5), 0);
  eq('백분율', G.pctOf(25, 200), 12.5);
  eq('분모 0 백분율', G.pctOf(10, 0), 0);
  eq('천 단위 콤마', G.comma(1234567), '1,234,567');
  eq('음수 콤마', G.comma(-1234567), '-1,234,567');
  eq('원 표기', G.won(4700000), '4,700,000원');
  eq('만 원 표기', G.man(4700000), '470만 원');

  /* ── 입력 정규화 ── */
  var n1 = G.normInput({ price: '4200000', deposit: '420000', dday: '120', elapsedDays: '40' });
  eq('문자 계약가', n1.price, 4200000);
  eq('계약금', n1.deposit, 420000);
  eq('D-day', n1.dday, 120);
  eq('기본 동행', n1.accompanied, true);
  eq('기본 개시 전', n1.started, false);
  eq('기본 박람회 아님', n1.offsite, false);
  eq('기본 예식장 아님', n1.hall, false);
  eq('항목 기본값', n1.fees.source.amount, 0);
  eq('항목 기본 명시 아님', n1.fees.source.listed, false);
  eq('위약금 기본 D-90', n1.penalty.r90, 10);
  eq('위약금 기본 당일', n1.penalty.rLast, 50);
  var n2 = G.normInput({ price: -5, dday: 5000, elapsedDays: -3, provided: -100, penalty: { r90: 300, rLast: -10 }, fees: { source: { amount: -1 } } });
  eq('계약가 하한 0', n2.price, 0);
  eq('D-day 상한 900', n2.dday, 900);
  eq('경과일 하한 0', n2.elapsedDays, 0);
  eq('제공 금액 하한 0', n2.provided, 0);
  eq('비율 상한 100', n2.penalty.r90, 100);
  eq('비율 하한 0', n2.penalty.rLast, 0);
  eq('항목 금액 하한 0', n2.fees.source.amount, 0);
  var n3 = G.normInput(null);
  eq('null 입력 방어', n3.price, 0);
  eq('null 입력 D-day 기본', n3.dday, 120);

  /* ── 위약금 구간 ── */
  var p = { r90: 10, r60: 20, r30: 40, rLast: 70 };
  eq('D-200은 첫 구간', G.penaltyTier(200, p).key, 'd90');
  eq('D-90 경계는 첫 구간', G.penaltyTier(90, p).key, 'd90');
  eq('D-89는 둘째 구간', G.penaltyTier(89, p).key, 'd60');
  eq('D-60 경계는 둘째 구간', G.penaltyTier(60, p).key, 'd60');
  eq('D-59는 셋째 구간', G.penaltyTier(59, p).key, 'd30');
  eq('D-30 경계는 셋째 구간', G.penaltyTier(30, p).key, 'd30');
  eq('D-29는 마지막 구간', G.penaltyTier(29, p).key, 'last');
  eq('D-0은 마지막 구간', G.penaltyTier(0, p).key, 'last');
  eq('구간 비율', G.penaltyTier(45, p).rate, 40);
  eq('구간 라벨', G.penaltyTier(200, p).label, 'D-90 이상');

  /* ── 예식업 기준 ── */
  eq('예식 200일 전 위약금 없음', G.hallRate(200).rate, 0);
  eq('예식 150일 경계 없음', G.hallRate(150).rate, 0);
  eq('예식 149일 10%', G.hallRate(149).rate, 10);
  eq('예식 60일 10%', G.hallRate(60).rate, 10);
  eq('예식 59일 20%', G.hallRate(59).rate, 20);
  eq('예식 30일 20%', G.hallRate(30).rate, 20);
  eq('예식 29일 40%', G.hallRate(29).rate, 40);
  eq('예식 10일 40%', G.hallRate(10).rate, 40);
  eq('예식 9일 50%', G.hallRate(9).rate, 50);
  eq('예식 1일 50%', G.hallRate(1).rate, 50);
  eq('예식 당일 70%', G.hallRate(0).rate, 70);

  /* ── 기본 계산 ── */
  var c = G.compute(base());
  close('추가금 합계', c.money.totalFees, 200000, 1e-9);
  close('실제 총액', c.money.actualTotal, 3200000, 1e-9);
  close('추가금 비중', c.money.feeRatio, 6.25, 1e-9);
  close('계약가 대비 배수', c.money.multiple, 3200000 / 3000000, 1e-9);
  close('계약금 비율', c.money.depositRatio, 10, 1e-9);
  close('남은 현금', c.money.cashToPrepare, 2900000, 1e-9);
  close('명시 합계', c.money.listedTotal, 200000, 1e-9);
  close('미기재 합계', c.money.unlisted, 0, 1e-9);
  eq('항목 6개', c.items.length, 6);
  close('항목 비중', c.items[1].sharePct, 200000 / 3200000 * 100, 1e-9);
  eq('항목 라벨', c.items[1].label, '본식·촬영 헬퍼비');

  /* 계약금은 계약가를 넘지 않는다 */
  var capDep = G.compute(base({ deposit: 5000000 }));
  close('계약금 상한 클램프', capDep.money.deposit, 3000000, 1e-9);
  close('계약금 비율 100%', capDep.money.depositRatio, 100, 1e-9);

  /* 미기재 분리 */
  var un = G.compute(base({ fees: { source: fee(600000, false), helper: fee(200000, true) } }));
  close('미기재 합계', un.money.unlisted, 600000, 1e-9);
  close('명시 합계', un.money.listedTotal, 200000, 1e-9);
  close('미기재 비중', un.money.unlistedRatio, 600000 / 3800000 * 100, 1e-9);

  /* ── 위약금 ── */
  close('업체 위약금 10%', c.penalty.vendor, 300000, 1e-9);
  close('기준 위약금 10%', c.penalty.dispute, 300000, 1e-9);
  close('표준계약서 기준 = 계약금', c.penalty.model, 300000, 1e-9);
  close('초과분 0', c.penalty.excess, 0, 1e-9);
  eq('구간 표시', c.penalty.tier.key, 'd90');
  eq('구간 개수', c.penalty.tiers.length, 4);
  eq('현재 구간 하나', c.penalty.tiers.filter(function (t) { return t.current; }).length, 1);
  close('구간 금액', c.penalty.tiers[2].amount, 900000, 1e-9);
  close('취소 시 정산(업체)', c.penalty.refundVendor, 0, 1e-9);
  close('취소 시 정산(기준)', c.penalty.refundStandard, 0, 1e-9);

  var big = G.compute(base({ penalty: { r90: 100 } }));
  close('100% 위약금', big.penalty.vendor, 3000000, 1e-9);
  close('100% 위약금 초과분', big.penalty.excess, 2700000, 1e-9);
  close('100% 취소 시 추가 납부', big.penalty.refundVendor, -2700000, 1e-9);

  var banIn = G.compute(base({ deposit: 600000, penalty: { r90: 0, refundBan: true } }));
  close('환불불가면 계약금이 하한', banIn.penalty.vendor, 600000, 1e-9);
  var banIn2 = G.compute(base({ deposit: 600000, penalty: { r90: 50, refundBan: true } }));
  close('비율이 더 크면 비율 적용', banIn2.penalty.vendor, 1500000, 1e-9);

  /* 청약철회 */
  var w1 = G.compute(base({ elapsedDays: 7 }));
  eq('7일째는 철회 기간', w1.penalty.inWithdraw, true);
  close('철회 기간 위약금 0', w1.penalty.dispute, 0, 1e-9);
  close('철회 기간 초과분', w1.penalty.excess, 300000, 1e-9);
  eq('남은 철회 일수', w1.penalty.remainingWithdraw, 0);
  var w2 = G.compute(base({ elapsedDays: 8 }));
  eq('8일째는 철회 지남', w2.penalty.inWithdraw, false);
  var w3 = G.compute(base({ elapsedDays: 14, offsite: true }));
  eq('박람회 14일은 철회 기간', w3.penalty.inWithdraw, true);
  eq('박람회 기준 14일', w3.penalty.withdrawDays, 14);
  var w4 = G.compute(base({ elapsedDays: 15, offsite: true }));
  eq('박람회 15일은 지남', w4.penalty.inWithdraw, false);
  eq('일반 기준 7일', G.compute(base()).penalty.withdrawDays, 7);

  /* 개시 후 */
  var st = G.compute(base({ started: true, provided: 900000 }));
  close('개시 후 기준 위약금', st.penalty.dispute, 900000 + 2100000 * 0.1, 1e-9);
  close('개시 후 표준계약서 동일', st.penalty.model, st.penalty.dispute, 1e-9);
  var stCap = G.compute(base({ started: true, provided: 9000000 }));
  close('제공 금액은 계약가 상한', stCap.penalty.dispute, 3000000, 1e-9);

  /* 예식장 기준 */
  var hall = G.compute(base({ hall: true, dday: 100 }));
  close('예식업 기준 10%', hall.penalty.hall, 300000, 1e-9);
  eq('예식업 라벨', hall.penalty.hallLabel.indexOf('10%') > 0, true);
  var hall2 = G.compute(base({ hall: true, dday: 45 }));
  close('예식업 기준 20%', hall2.penalty.hall, 600000, 1e-9);
  var hall3 = G.compute(base({ hall: true, dday: 200 }));
  close('예식업 150일 전 0', hall3.penalty.hall, 0, 1e-9);
  var hall4 = G.compute(base({ hall: true, elapsedDays: 10 }));
  close('예식업 청약철회 15일', hall4.penalty.hall, 0, 1e-9);
  eq('예식장 미포함이면 0', G.compute(base()).penalty.hall, 0);
  close('예식업 초과분', G.compute(base({ hall: true, penalty: { r90: 50 } })).penalty.excessHall, 1500000 - 300000, 1e-9);

  /* ── 리스크 점수 ── */
  close('추가금 점수', c.risk.fee, 6.25 / 60 * 24, 1e-9);
  eq('기본 리스크', c.risk.total, 3);
  eq('기본 판정', c.risk.level, 'ok');
  var noFee = G.compute(base({ resetFees: true }));
  eq('추가금 0 점수', noFee.risk.total, 0);
  var depositBad = G.compute(base({ deposit: 900000 }));
  close('계약금 점수 상한', depositBad.risk.deposit, 14, 1e-9);
  var depWarn = G.compute(base({ deposit: 450000 }));
  close('계약금 15% 점수(동행 상한 초과)', depWarn.risk.deposit, 7 + 5 * 0.8, 1e-9);
  var depInd = G.compute(base({ deposit: 450000, accompanied: false }));
  close('직거래 15% 점수', depInd.risk.deposit, 5 * 0.7, 1e-9);
  var flags = G.compute(base({ resetFees: true, penalty: { refundBan: true, delay: true, noTransfer: true } }));
  eq('독소조항 합산', flags.risk.total, 12 + 6 + 5);
  var heavy = G.compute(base({ resetFees: true, penalty: { r90: 100 } }));
  eq('위약금 점수 상한', heavy.risk.penalty, 22);
  var risky = G.compute(base({ dday: 0, deposit: 2900000, fees: { source: fee(9000000, false), helper: fee(2000000, false) }, penalty: { r90: 100, r60: 100, r30: 100, rLast: 100, refundBan: true, delay: true, noTransfer: true } }));
  var riskyParts = risky.risk.fee + risky.risk.unlisted + risky.risk.deposit + risky.risk.refundban + risky.risk.penalty + risky.risk.delay + risky.risk.transfer;
  eq('리스크 합산·상한', risky.risk.total, Math.round(Math.min(100, riskyParts)));
  ok('리스크 100 이하', risky.risk.total <= 100, risky.risk.total);
  eq('점수 35 미만 적정', G.levelOfScore(34), 'ok');
  eq('점수 35 주의', G.levelOfScore(35), 'warn');
  eq('점수 70 위험', G.levelOfScore(70), 'bad');
  eq('점수 100 위험', G.levelOfScore(100), 'bad');

  /* ── 진단 ── */
  var j = G.judge(c);
  eq('진단 10항목', j.findings.length, 10);
  eq('진단 키 순서', j.findings.map(function (x) { return x.key; }).join(','),
    'fees,unlisted,deposit,refundban,penalty,withdraw,source,helper,delay,transfer');
  eq('기본 판정 적정', j.level, 'ok');
  eq('손익 아닌 항목 없음', j.findings.filter(function (x) { return x.level === 'bad'; }).length, 0);
  eq('추가금 항목 적정', lvl(j.findings, 'fees'), 'ok');
  eq('요구 문구 0건', j.asks.length, 0);
  ok('진단 문구 길이', j.findings.every(function (x) { return x.text.length > 8; }));
  ok('레벨 값', j.findings.every(function (x) { return ['ok', 'warn', 'bad'].indexOf(x.level) >= 0; }));

  var jFee = G.judge(G.compute(base({ fees: { source: fee(1500000, false), helper: fee(500000, false) } })));
  eq('추가금 많으면 위험', lvl(jFee.findings, 'fees'), 'bad');
  eq('미기재 위험', lvl(jFee.findings, 'unlisted'), 'bad');
  eq('미기재 문구에 제8조', find(jFee.findings, 'unlisted').text.indexOf('제8조') > 0, true);
  eq('미기재 요구 문구', find(jFee.findings, 'unlisted').ask.length > 10, true);
  ok('추가금 요구 문구 존재', jFee.asks.length >= 2);

  var jFeeWarn = G.judge(G.compute(base({ fees: { source: fee(360000, true) } })));
  eq('추가금 15% 이상 주의', lvl(jFeeWarn.findings, 'fees'), 'warn');

  var jDep = G.judge(G.compute(base({ deposit: 1200000 })));
  eq('계약금 40% 위험', lvl(jDep.findings, 'deposit'), 'bad');
  eq('계약금 문구에 상한', find(jDep.findings, 'deposit').text.indexOf('상한') > 0, true);
  var jDepW = G.judge(G.compute(base({ deposit: 450000 })));
  eq('계약금 15% 주의', lvl(jDepW.findings, 'deposit'), 'warn');
  var jDepInd = G.judge(G.compute(base({ deposit: 450000, accompanied: false })));
  eq('직거래는 20%까지 적정', lvl(jDepInd.findings, 'deposit'), 'ok');
  eq('직거래 상한 문구', find(jDepInd.findings, 'deposit').text.indexOf('상한') >= 0, true);

  var jBan = G.judge(G.compute(base({ penalty: { refundBan: true } })));
  eq('환불불가 위험', lvl(jBan.findings, 'refundban'), 'bad');
  eq('환불불가 문구', find(jBan.findings, 'refundban').text.indexOf('불공정') > 0, true);

  var jPen = G.judge(G.compute(base({ penalty: { r90: 100 } })));
  eq('위약금 초과 위험', lvl(jPen.findings, 'penalty'), 'bad');
  ok('위약금 문구에 초과', find(jPen.findings, 'penalty').text.indexOf('초과') > 0, find(jPen.findings, 'penalty').text);
  ok('위약금 문구에 D-100', find(jPen.findings, 'penalty').text.indexOf('D-100') > 0);
  var jPenW = G.judge(G.compute(base({ penalty: { r90: 13 } })));
  eq('위약금 소액 차이 주의', lvl(jPenW.findings, 'penalty'), 'warn');

  var jW = G.judge(w1);
  eq('철회 기간 안내', lvl(jW.findings, 'withdraw'), 'ok');
  eq('철회 문구에 남은 일수', find(jW.findings, 'withdraw').text.indexOf('돌려받고') > 0, true);
  var jW2 = G.judge(G.compute(base({ elapsedDays: 12 })));
  eq('철회 막 지나면 주의', lvl(jW2.findings, 'withdraw'), 'warn');
  var jW3 = G.judge(G.compute(base({ elapsedDays: 60 })));
  eq('한참 지나면 안내', lvl(jW3.findings, 'withdraw'), 'ok');

  var jSrc = G.judge(G.compute(base({ fees: { source: fee(800000, false) } })));
  eq('원본비 미기재 위험', lvl(jSrc.findings, 'source'), 'bad');
  eq('원본비 문구', find(jSrc.findings, 'source').text.indexOf('원본') >= 0, true);
  var jSrc2 = G.judge(G.compute(base({ fees: { source: fee(800000, true) } })));
  eq('원본비 기재 주의', lvl(jSrc2.findings, 'source'), 'warn');
  var jHel = G.judge(G.compute(base({ fees: { helper: fee(400000, true) } })));
  eq('헬퍼비 기재 적정', lvl(jHel.findings, 'helper'), 'ok');
  var jHel2 = G.judge(G.compute(base({ fees: { helper: fee(400000, false) } })));
  eq('헬퍼비 미기재 위험', lvl(jHel2.findings, 'helper'), 'bad');

  var jDelay = G.judge(G.compute(base({ penalty: { delay: true, noTransfer: true } })));
  eq('연기 위약금 주의', lvl(jDelay.findings, 'delay'), 'warn');
  eq('양도 금지 주의', lvl(jDelay.findings, 'transfer'), 'warn');
  eq('연기·양도 요구 문구', jDelay.asks.length, 2);

  var jHall = G.judge(G.compute(base({ hall: true, penalty: { r90: 50 } })));
  eq('예식장 포함 진단 11항목', jHall.findings.length, 11);
  eq('예식장 기준 항목', !!find(jHall.findings, 'hall'), true);
  eq('예식장 초과 위험', lvl(jHall.findings, 'hall'), 'bad');
  eq('예식장 미포함이면 항목 없음', !!find(G.judge(c).findings, 'hall'), false);

  /* ── 프리셋 ── */
  var p1 = G.compute(G.PRESETS[0].v), j1 = G.judge(p1);
  eq('강남 판정 적정', j1.level, 'ok');
  close('강남 실제 총액', p1.money.actualTotal, 4700000, 1e-9);
  close('강남 추가금 비중', p1.money.feeRatio, 500000 / 4700000 * 100, 1e-9);
  close('강남 업체 위약금', p1.penalty.vendor, 420000, 1e-9);
  close('강남 기준 위약금', p1.penalty.dispute, 420000, 1e-9);
  eq('강남 초과분 0', p1.penalty.excess, 0);
  eq('강남 리스크', p1.risk.total, 9);
  eq('강남 요구 문구', j1.asks.length, 1);

  var p2 = G.compute(G.PRESETS[1].v), j2 = G.judge(p2);
  eq('박람회 판정 주의', j2.level, 'warn');
  close('박람회 실제 총액', p2.money.actualTotal, 4150000, 1e-9);
  close('박람회 미기재', p2.money.unlisted, 2250000, 1e-9);
  eq('박람회 철회 기간', p2.penalty.inWithdraw, true);
  close('박람회 기준 위약금 0', p2.penalty.dispute, 0, 1e-9);
  close('박람회 업체 위약금', p2.penalty.vendor, 570000, 1e-9);
  close('박람회 계약금 환급액', p2.penalty.refundStandard, 300000, 1e-9);

  var p3 = G.compute(G.PRESETS[2].v), j3 = G.judge(p3);
  eq('하이엔드 판정 위험', j3.level, 'bad');
  close('하이엔드 실제 총액', p3.money.actualTotal, 11250000, 1e-9);
  close('하이엔드 업체 위약금', p3.penalty.vendor, 6200000, 1e-9);
  close('하이엔드 기준 위약금', p3.penalty.dispute, 620000, 1e-9);
  close('하이엔드 초과분', p3.penalty.excess, 5580000, 1e-9);
  eq('하이엔드 리스크', p3.risk.total, 90);
  eq('하이엔드 진단 11항목', j3.findings.length, 11);

  var p4 = G.compute(G.PRESETS[3].v), j4 = G.judge(p4);
  eq('직거래 판정 적정', j4.level, 'ok');
  close('직거래 실제 총액', p4.money.actualTotal, 3000000, 1e-9);
  eq('직거래 리스크', p4.risk.total, 8);

  /* ── 시나리오 ── */
  var sc1 = G.scenarios(G.PRESETS[0].v);
  eq('강남 시나리오 2개', sc1.length, 2);
  eq('첫 시나리오가 현재', sc1[0].id, 'now');
  eq('현재 차이 0', sc1[0].diff, 0);
  eq('강남 표준약관 행', sc1[1].id, 'standard');
  var sc3 = G.scenarios(G.PRESETS[2].v);
  eq('하이엔드 시나리오 5개', sc3.length, 5);
  eq('원본 제외 차이', sc3[1].diff, -1200000);
  eq('업그레이드 상한 차이', sc3[2].diff, -1800000);
  eq('미기재 제외 차이', sc3[3].diff, -2800000);
  eq('표준약관 위약금', sc3[4].penalty, 620000);
  eq('표준약관 판정 적정', sc3[4].level, 'ok');
  ok('표준약관 리스크 감소', sc3[4].risk < sc3[0].risk, sc3[4].risk);
  var sc2 = G.scenarios(G.PRESETS[1].v);
  eq('박람회 시나리오 4개', sc2.length, 4);
  eq('박람회 표준약관 위약금 0', sc2[sc2.length - 1].penalty, 0);

  var empty = G.scenarios(base({ resetFees: true }));
  eq('추가금 없으면 시나리오 2개', empty.length, 2);

  /* ── 경계·예외 ── */
  var zero = G.compute({ price: 0, deposit: 0, dday: 0, fees: {}, penalty: {} });
  eq('계약가 0 총액 0', zero.money.actualTotal, 0);
  eq('계약가 0 비율 0', zero.money.feeRatio, 0);
  eq('계약가 0 배수 0', zero.money.multiple, 0);
  eq('계약가 0 위약금 0', zero.penalty.vendor, 0);
  eq('빈 입력 판정', G.judge(G.compute(null)).level, 'ok');
  eq('빈 입력 진단 10항목', G.judge(G.compute(null)).findings.length, 10);
  var noDep = G.compute(base({ deposit: 0 }));
  eq('계약금 0 위약금', noDep.penalty.vendor, 300000);
  eq('계약금 0 정산', noDep.penalty.refundVendor, -300000);
  var clone = G.cloneInput(base());
  eq('복제 계약가', clone.price, 3000000);
  clone.fees.helper.amount = 1;
  eq('복제는 원본과 분리', base().fees.helper.amount, 200000);

  var degRes = G.compute({ price: 0, deposit: 0, fees: { helper: fee(500000, true) }, penalty: {} });
  var degJudge = G.judge(degRes);
  ok('점수 낮아도 위험 항목이면 주의', degRes.risk.level === 'ok' && degJudge.level === 'warn',
    degRes.risk.level + '→' + degJudge.level);

  var pass = T.filter(function (x) { return x.pass; }).length;
  T.push({ name: '요약', pass: pass === T.length, detail: pass + '/' + T.length });
})();
