/* GymRefund Guard 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__gymTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var G = window.GYM;
  var T = window.__gymTests = [];
  var TODAY = '2026-12-18';

  function ok(name, cond, detail) {
    T.push({ name: name, pass: !!cond, detail: detail == null ? '' : String(detail) });
  }
  function eq(name, actual, expected) {
    ok(name, actual === expected, 'actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected));
  }
  function near(name, actual, expected, tol) {
    var d = Math.abs(actual - expected);
    ok(name, isFinite(actual) && d <= (tol == null ? 1 : tol), 'actual=' + actual + ' expected=' + expected);
  }
  function has(arr, v) { return arr.indexOf(v) >= 0; }
  function input(extra) {
    var base = {
      type: 'pt', reason: 'consumer', total: 360000, price: 0,
      startDate: '2026-08-01', endDate: '', cancelDate: '2026-12-10',
      totalCount: 24, usedCount: 6, holdDays: 0, bonusDays: 0,
      centerRefund: 234000, centerPenaltyPct: 10, centerPriceBasis: false,
      centerGoods: 0, centerFee: 0, centerHoldIncluded: false, centerBonusExcluded: false,
      refundPaid: true, transferOnly: false, transferFee: 0, transferCost: 0,
      goods: [], today: TODAY
    };
    if (extra) Object.keys(extra).forEach(function (k) { base[k] = extra[k]; });
    return base;
  }
  function preset(id) { return G.presetInput(id, TODAY); }
  function judgeOf(inp) { var r = G.compute(inp); return { res: r, j: G.judge(r) }; }

  /* ── 로드 ── */
  ok('엔진 전역 로드', !!G && typeof G.compute === 'function');
  eq('버전', G.VERSION, '1.0.0');
  eq('계약 유형 3종', Object.keys(G.TYPES).length, 3);
  eq('해지 사유 2종', Object.keys(G.REASONS).length, 2);
  eq('프리셋 5종', G.PRESETS.length, 5);
  eq('위약금 상한 10%', G.PENALTY_CAP, 0.10);
  eq('지연배상금 15%', G.DELAY_RATE, 0.15);
  eq('위약금 상한 라벨', G.LEVEL_LABEL.bad, '과다 공제 의심');
  var ids = G.PRESETS.map(function (p) { return p.id; });
  eq('프리셋 id 고유', ids.filter(function (v, i) { return ids.indexOf(v) === i; }).length, 5);

  /* ── 날짜 유틸 ── */
  eq('날짜 더하기', G.addDays('2026-12-31', 1), '2027-01-01');
  eq('음수 날짜', G.addDays('2026-01-01', -1), '2025-12-31');
  eq('포함 일수', G.daysInclusive('2026-01-01', '2026-01-31'), 31);
  eq('일수 차', G.daysBetween('2026-01-01', '2026-03-01'), 59);
  eq('영업일 3일(금요일 기준)', G.addBusinessDays('2026-12-18', 3), '2026-12-23');
  eq('영업일 공휴일 건너뜀', G.addBusinessDays('2026-12-23', 3), '2026-12-29');
  eq('잘못된 날짜', G.parseISO('2026-02-30'), null);

  /* ── 기간제 기본 산식 ── */
  var r1 = G.compute(input({
    type: 'membership', total: 600000, startDate: '2026-05-23', endDate: '2026-11-22',
    cancelDate: '2026-06-13', totalCount: 0, usedCount: 0, centerRefund: 468000,
    centerPenaltyPct: 10, price: 0
  }));
  eq('기간제 계약일수', r1.contractDays, 184);
  eq('기간제 이용일수', r1.usedDays, 22);
  near('기간제 실이용 대금', r1.legalUsed, 71739, 2);
  eq('기간제 위약금 상한', r1.penaltyCap, 60000);
  near('기간제 정당 환불', r1.legalRefund, 468261, 2);
  near('기간제 차액', r1.diff, 261, 2);
  eq('기간제 이용 표시', r1.usedText, '22일 / 184일');

  /* ── 횟수제 기본 산식 ── */
  var r2 = G.compute(input({ total: 2200000, totalCount: 40, usedCount: 12, centerRefund: 1000000, centerPenaltyPct: 10 }));
  eq('횟수제 실이용 대금', r2.legalUsed, 660000);
  eq('횟수제 위약금', r2.penaltyCap, 220000);
  eq('횟수제 정당 환불', r2.legalRefund, 1320000);
  eq('횟수제 차액', r2.diff, 320000);

  /* ── 정가 기준 차감 ── */
  var r3 = judgeOf(input({ total: 2400000, price: 4500000, totalCount: 30, usedCount: 5, centerPriceBasis: true }));
  eq('정가 차감 실이용 대금', r3.res.centerUsed, 750000);
  eq('정가 차감 법정 실이용', r3.res.legalUsed, 400000);
  eq('정가 차감 기여분', r3.res.attribution.price, 350000);
  eq('정가 차감 판정', r3.j.level, 'bad');
  ok('정가 차감 지적', r3.j.findings.some(function (f) { return f.key === 'price_basis'; }));

  /* ── 위약금 초과 ── */
  var r4 = judgeOf(input({ total: 500000, totalCount: 10, usedCount: 2, centerPenaltyPct: 20 }));
  eq('위약금 20% 공제액', r4.res.centerPenalty, 100000);
  eq('위약금 초과분', r4.res.attribution.penalty, 50000);
  ok('위약금 초과 지적', r4.j.findings.some(function (f) { return f.key === 'penalty_over'; }));

  /* ── 사은품 ── */
  var r5 = G.compute(input({
    total: 1200000, totalCount: 20, usedCount: 5, centerGoods: 170000, centerPenaltyPct: 10,
    goods: [
      { label: '운동복', amount: 40000, used: true, listed: true },
      { label: '락커', amount: 30000, used: false, listed: true },
      { label: 'OT', amount: 100000, used: true, listed: false }
    ]
  }));
  eq('사은품 법정 공제', r5.legalGoods, 40000);
  eq('사은품 초과분', r5.attribution.goods, 130000);
  eq('사은품 비고', r5.goods[2].note, '계약서에 가액 없음 — 공제 불가');

  /* ── 카드수수료 ── */
  var r6 = judgeOf(input({ centerFee: 120000, centerRefund: 1000000 }));
  eq('카드수수료 기여분', r6.res.attribution.fee, 120000);
  ok('카드수수료 지적', r6.j.findings.some(function (f) { return f.key === 'fee_deduct'; }));

  /* ── 휴회·덤 기간 ── */
  var r7 = G.compute(input({
    type: 'membership', total: 1200000, startDate: '2026-06-01', endDate: '2027-05-31',
    cancelDate: '2026-11-30', holdDays: 20, totalCount: 0, usedCount: 0,
    centerHoldIncluded: true, centerPenaltyPct: 10
  }));
  eq('휴회 반영 이용일수', r7.usedDays, 163);
  near('휴회 산입 기여분', r7.attribution.hold, 1200000 / 365 * 20, 2);
  var r8 = G.compute(input({
    type: 'membership', total: 1200000, price: 0, startDate: '2026-06-01', endDate: '2027-07-31',
    bonusDays: 61, cancelDate: '2026-11-30', totalCount: 0, usedCount: 0,
    centerBonusExcluded: true, centerPenaltyPct: 10
  }));
  ok('덤 기간 제외 기여분', r8.attribution.bonus > 0, r8.attribution.bonus);

  /* ── 산정 근거 없는 공제 ── */
  var r9 = G.compute(input({ total: 1000000, totalCount: 20, usedCount: 4, centerRefund: 500000, centerPenaltyPct: 10 }));
  eq('센터 자체 산정액', r9.centerComposed, 700000);
  eq('근거 없는 공제', r9.unexplained, 200000);

  /* ── 지연배상금 ── */
  var r10 = G.compute(input({ total: 1000000, totalCount: 20, usedCount: 4, centerRefund: 0, centerPenaltyPct: 0, cancelDate: '2026-11-20', refundPaid: false, today: '2026-12-18' }));
  ok('지연 기한 계산', r10.delay.dueDate === '2026-11-25', r10.delay.dueDate);
  eq('지연 일수', r10.delay.days, 23);
  ok('지연배상금 계산', r10.delay.amount > 6000 && r10.delay.amount < 7000, r10.delay.amount);
  var r11 = G.compute(input({ centerRefund: 0, centerPenaltyPct: 0, cancelDate: '2026-12-17', refundPaid: false, today: '2026-12-18' }));
  eq('3영업일 이내면 지연 없음', r11.delay.amount, 0);

  /* ── 차액 분해 합계 ── */
  eq('분해 합계 = 차액', r3.res.checkSum, r3.res.diff);
  var pr = preset('composite');
  var cr = G.compute(pr);
  eq('복합 분해 합계 = 차액', cr.checkSum, cr.diff);
  eq('복합 총액', cr.total, 1620000);
  ok('복합 구성 2개', cr.components.length === 2);
  eq('복합 휴회 산입', cr.centerFlags.holdIncluded, true);

  /* ── 사업자 귀책 ── */
  var r12 = G.compute(input({ reason: 'center', total: 1000000, totalCount: 20, usedCount: 5, centerRefund: 700000, centerPenaltyPct: 10, goods: [{ label: '운동복', amount: 50000, used: true, listed: true }] }));
  eq('귀책 배상 가산', r12.legalRefund, 850000);
  eq('귀책 사은품 공제 없음', r12.legalGoods, 0);

  /* ── 프리셋 값 ── */
  var p1 = G.compute(preset('pt-price'));
  eq('프리셋 PT 정당 환불', p1.legalRefund, 1760000);
  eq('프리셋 PT 실이용', p1.legalUsed, 400000);
  eq('프리셋 PT 위약금', p1.penaltyCap, 240000);
  eq('프리셋 PT 센터 제시', p1.claimed, 1140000);
  eq('프리셋 PT 차액', p1.diff, 620000);
  eq('프리셋 PT 정가 차액', p1.attribution.price, 350000);
  eq('프리셋 PT 위약금 초과', p1.attribution.penalty, 240000);
  eq('프리셋 PT 사은품 초과', p1.attribution.goods, 30000);
  eq('프리셋 PT 분해 합계', p1.checkSum, 620000);

  var p2 = G.compute(preset('gym-refuse'));
  eq('프리셋 헬스 이용일수', p2.usedDays, 61);
  eq('프리셋 헬스 계약일수', p2.contractDays, 365);
  near('프리셋 헬스 정당 환불', p2.legalRefund, 288021, 2);
  eq('프리셋 헬스 제시', p2.claimed, 0);
  eq('프리셋 헬스 판정', G.judge(p2).level, 'urgent');

  var p3 = G.compute(preset('composite'));
  near('프리셋 복합 정당 환불', p3.legalRefund, 867180, 3);
  eq('프리셋 복합 카드수수료', p3.attribution.fee, 162000);
  eq('프리셋 복합 위약금 초과', p3.attribution.penalty, 324000);
  eq('프리셋 복합 판정', G.judge(p3).level, 'bad');

  var p4 = G.compute(preset('transfer'));
  near('프리셋 양도 정당 환불', p4.legalRefund, 484932, 3);
  eq('프리셋 양도 수수료 초과', p4.transfer.over, 200000);
  eq('프리셋 양도 판정', G.judge(p4).level, 'urgent');
  ok('양도 수수료 지적', G.judge(p4).findings.some(function (f) { return f.key === 'transfer_fee'; }));

  var p5 = G.compute(preset('fair'));
  eq('프리셋 적정 정당 환불', p5.legalRefund, 234000);
  eq('프리셋 적정 제시', p5.claimed, 234000);
  eq('프리셋 적정 차액', p5.diff, 0);
  eq('프리셋 적정 판정', G.judge(p5).level, 'ok');
  ok('적정 판정에 지적 없음', G.judge(p5).findings.every(function (f) { return f.level === 'ok'; }));

  /* ── 프리셋 날짜가 오늘 기준인지 ── */
  eq('프리셋 해지일', preset('pt-price').cancelDate, '2026-12-04');
  eq('프리셋 시작일', preset('pt-price').startDate, '2026-09-11');

  /* ── 문구 ── */
  var j1 = G.judge(p1);
  var req = G.requestText(preset('pt-price'), p1, j1);
  ok('요청문에 결제금액', req.indexOf('2,400,000') >= 0, req.slice(0, 60));
  ok('요청문에 정당 환불액', req.indexOf('1,760,000') >= 0);
  ok('요청문에 법 조문', req.indexOf('방문판매법 제31조') >= 0);
  ok('요청문에 정가 차감 지적', req.indexOf('정가 기준 차감') >= 0);
  var nt = G.noticeText(preset('pt-price'), p1, j1);
  ok('내용증명에 수신', nt.indexOf('수신:') >= 0);
  ok('내용증명에 요구액', nt.indexOf('1,760,000') >= 0);
  ok('내용증명에 소비자원 절차', nt.indexOf('한국소비자원 피해구제') >= 0);
  var rep = G.consumerReportText(preset('gym-refuse'), p2, G.judge(p2));
  ok('소비자원 요약에 요구 금액', rep.indexOf('요구 금액') >= 0);
  var sum = G.summaryText(preset('pt-price'), p1, j1);
  ok('요약에 판정', sum.indexOf('과다 공제 의심') >= 0);

  /* ── 빈 입력 안전성 ── */
  var e = G.compute({});
  eq('빈 입력 총액', e.total, 0);
  eq('빈 입력 환불', e.legalRefund, 0);
  eq('빈 입력 판정', G.judge(e).level, 'ok');
  var z = G.compute({ type: 'pt', total: 0, totalCount: 0, usedCount: 5 });
  eq('0으로 나누기 방어', z.legalUsed, 0);

  /* ── 경계 ── */
  var b1 = G.compute(input({ total: 100000, totalCount: 10, usedCount: 15 }));
  eq('이용횟수 초과 방어', b1.usedCount, 10);
  eq('전부 이용 시 환불 0', b1.legalRefund, 0);
  var b2 = G.compute(input({ total: 100000, totalCount: 10, usedCount: 10, centerRefund: 0 }));
  eq('전부 이용 판정 ok', G.judge(b2).level, 'ok');
})();
