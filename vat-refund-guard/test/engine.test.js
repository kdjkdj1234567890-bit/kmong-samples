/* VatRefund Guard 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__vatTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var V = window.VRG;
  var T = window.__vatTests = [];
  var TODAY = '2026-12-19';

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
  function findKey(j, key) {
    for (var i = 0; i < j.findings.length; i++) if (j.findings[i].key === key) return j.findings[i];
    return null;
  }
  function base(extra) {
    var x = {
      preset: null, today: TODAY,
      profile: { vatType: 'general', industry: 'food', carType: 'compact' },
      settings: { period: '2-2', filed: false, fraud: false, tableStatus: 'ok', smallBiz: false },
      purchases: []
    };
    if (extra) {
      if (extra.profile) Object.keys(extra.profile).forEach(function (k) { x.profile[k] = extra.profile[k]; });
      if (extra.settings) Object.keys(extra.settings).forEach(function (k) { x.settings[k] = extra.settings[k]; });
      if (extra.purchases) x.purchases = extra.purchases;
      if (extra.today) x.today = extra.today;
    }
    return x;
  }
  function one(p, extra) {
    var o = base(extra);
    o.purchases = [p];
    var res = V.compute(o);
    return { res: res, it: res.items[0], j: V.judge(res), t: res.totals };
  }
  function preset(id, today) { return V.presetInput(id, today || TODAY); }
  function calc(id) {
    var inp = preset(id);
    var res = V.compute(inp);
    return { inp: inp, res: res, j: V.judge(res), t: res.totals };
  }
  function texts(it) { return it.reasons.map(function (r) { return r.text; }).join(' | '); }

  /* ══ 1. 로드·상수 ══ */
  ok('엔진 전역 로드', !!V && typeof V.compute === 'function');
  eq('버전', V.VERSION, '1.0.0');
  eq('증빙유형 5종', Object.keys(V.EVIDENCE).length, 5);
  eq('지출구분 8종', Object.keys(V.CATEGORIES).length, 8);
  eq('거래처 유형 3종', Object.keys(V.SELLERS).length, 3);
  eq('업종 4종', Object.keys(V.INDUSTRIES).length, 4);
  eq('차량 유형 4종', Object.keys(V.CARS).length, 4);
  eq('과세기간 4종', Object.keys(V.PERIODS).length, 4);
  eq('프리셋 5종', V.PRESETS.length, 5);
  var pids = V.PRESETS.map(function (p) { return p.id; });
  eq('프리셋 id 고유', pids.filter(function (v, i) { return pids.indexOf(v) === i; }).length, 5);
  eq('증빙불비 2%', V.RATE.EVIDENCE_PENALTY, 0.02);
  eq('3만 원 기준', V.RATE.EVIDENCE_LIMIT, 30000);
  eq('합계표 불성실 0.5%', V.RATE.TABLE_PENALTY, 0.005);
  eq('과소신고 10%', V.RATE.UNDER_REPORT, 0.10);
  eq('부정행위 40%', V.RATE.UNDER_REPORT_FRAUD, 0.40);
  eq('납부지연 1일 0.022%', V.RATE.LATE_DAILY, 0.00022);
  eq('간이과세 공제 0.5%', V.RATE.SIMPLE_CREDIT, 0.005);
  eq('간이 세금계산서 기준 4,800만', V.RATE.SIMPLE_ELIGIBLE, 48000000);
  eq('일반과세 전환 기준 1억 400만', V.RATE.SIMPLE_THRESHOLD, 104000000);
  eq('판정 라벨 불공제 적발', V.LEVEL_LABEL.bad, '불공제 적발');
  eq('간이 판정 라벨 공제 상실', V.LEVEL_LABEL_SIMPLE.bad, '공제 상실');
  eq('증빙 라벨', V.EVIDENCE.invoice.label, '전자세금계산서');
  eq('지출구분 라벨', V.CATEGORIES.entertain.label, '접대비');

  /* ══ 2. 유틸 ══ */
  eq('fmt 천단위', V.fmt(1234567), '1,234,567');
  eq('fmt 0', V.fmt(0), '0');
  eq('fmt 음수', V.fmt(-5000), '-5,000');
  eq('signed 양수', V.signed(500), '+500');
  eq('signed 음수', V.signed(-500), '−500');
  eq('signed 0', V.signed(0), '0');
  eq('num 콤마·원 제거', V.num('1,000원'), 1000);
  eq('addDays 연말', V.addDays('2026-12-31', 1), '2027-01-01');
  eq('addDays 음수', V.addDays('2026-01-01', -1), '2025-12-31');
  eq('daysBetween 55일', V.daysBetween('2026-10-25', '2026-12-19'), 55);
  eq('기한 1기 예정', V.periodDue('1-1', TODAY), '2026-04-25');
  eq('기한 1기 확정', V.periodDue('1-2', TODAY), '2026-07-25');
  eq('기한 2기 예정', V.periodDue('2-1', TODAY), '2026-10-25');
  eq('기한 2기 확정', V.periodDue('2-2', TODAY), '2027-01-25');
  eq('기간 라벨 2기 확정', V.periodLabel('2-2', TODAY), '2026년 2기 확정 (10~12월)');
  eq('parseISO 없는 날짜', V.parseISO('2026-02-30'), null);
  ok('parseISO 정상', V.parseISO('2026-12-19') instanceof Date);

  /* ══ 3. 프리셋 1 — IT 프리랜서 ══ */
  var p1 = calc('it-freelance');
  eq('P1 모드 일반과세', p1.res.mode, 'general');
  eq('P1 매입 8건', p1.t.count, 8);
  eq('P1 공급가액 합계', p1.t.supply, 2640000);
  eq('P1 부가세 합계', p1.t.vat, 264000);
  eq('P1 공제 가능 부가세', p1.t.credit, 156000);
  eq('P1 매입세액 공제', p1.t.deductibleVat, 156000);
  eq('P1 의제매입세액 0', p1.t.deemedVat, 0);
  eq('P1 불공제 적발', p1.t.deniedVat, 108000);
  eq('P1 불공제 건수', p1.t.deniedCount, 5);
  eq('P1 증빙불비 가산세', p1.t.evidencePenalty, 1760);
  eq('P1 합계표 가산세 0', p1.t.tablePenalty, 0);
  eq('P1 과소신고율 10%', p1.t.underRate, 0.10);
  eq('P1 과소신고 가산세', p1.t.underPenalty, 10800);
  eq('P1 납부지연 일수 55', p1.t.lateDays, 55);
  eq('P1 납부지연 가산세', p1.t.latePenalty, 1307);
  eq('P1 총 가산세(방어액)', p1.t.totalPenalty, 13867);
  eq('P1 판정 단계 bad', p1.j.level, 'bad');
  eq('P1 판정 라벨', p1.j.label, '불공제 적발');
  ok('P1 판정 제목 금액', p1.j.title.indexOf('108,000') >= 0, p1.j.title);
  ok('P1 합계 검증 일치', p1.res.check.ok === true);
  eq('P1 매입세액 합 = 공제+불공제', p1.t.deductibleVat + p1.t.deniedVat, p1.t.vat);
  eq('P1 접대비 그룹', p1.t.deniedGroups.entertain.amount, 30000);
  eq('P1 접대비 건수', p1.t.deniedGroups.entertain.count, 1);
  eq('P1 차량 그룹', p1.t.deniedGroups.car.amount, 50000);
  eq('P1 차량 건수', p1.t.deniedGroups.car.count, 2);
  eq('P1 증빙 그룹', p1.t.deniedGroups.evidence.amount, 8000);
  eq('P1 간이매입 그룹', p1.t.deniedGroups.seller.amount, 20000);
  eq('P1 3번 접대비 불공제', p1.res.items[2].deniedVat, 30000);
  eq('P1 3번 그룹 entertain', p1.res.items[2].denyGroup, 'entertain');
  ok('P1 3번 사유 제39조①6호', texts(p1.res.items[2]).indexOf('제39조 제1항 제6호') >= 0);
  eq('P1 4번 차량 불공제', p1.res.items[3].deniedVat, 20000);
  ok('P1 4번 사유 제39조①5호', texts(p1.res.items[3]).indexOf('제39조 제1항 제5호') >= 0);
  eq('P1 5번 차량 불공제', p1.res.items[4].deniedVat, 30000);
  eq('P1 6번 간이영수증 불공제', p1.res.items[5].deniedVat, 8000);
  eq('P1 6번 증빙불비 1,760', p1.res.items[5].evidencePenalty, 1760);
  ok('P1 6번 사유 81조의6', texts(p1.res.items[5]).indexOf('제81조의6') >= 0);
  eq('P1 7번 간이발급면제 불공제', p1.res.items[6].deniedVat, 20000);
  eq('P1 7번 그룹 seller', p1.res.items[6].denyGroup, 'seller');
  ok('P1 7번 사유 제36조', texts(p1.res.items[6]).indexOf('제36조 제1항 제2호') >= 0);
  eq('P1 1번 카드 공제', p1.res.items[0].credit, 50000);
  eq('P1 8번 현금영수증 공제', p1.res.items[7].credit, 6000);
  eq('P1 1번 항목번호', p1.res.items[0].idx, 1);
  ok('P1 발견 entertain', !!findKey(p1.j, 'entertain') && findKey(p1.j, 'entertain').amount === 30000);
  ok('P1 발견 car', !!findKey(p1.j, 'car') && findKey(p1.j, 'car').amount === 50000);
  ok('P1 발견 seller', !!findKey(p1.j, 'seller') && findKey(p1.j, 'seller').amount === 20000);
  ok('P1 발견 evidence', !!findKey(p1.j, 'evidence') && findKey(p1.j, 'evidence').amount === 8000);
  ok('P1 발견 evidence_penalty', !!findKey(p1.j, 'evidence_penalty') && findKey(p1.j, 'evidence_penalty').amount === 1760);
  ok('P1 발견 underreport 10%', findKey(p1.j, 'underreport').text.indexOf('10%') >= 0);
  ok('P1 발견 late 55일', findKey(p1.j, 'late').text.indexOf('55일') >= 0);
  ok('P1 발견 denied 요약', findKey(p1.j, 'denied').amount === 108000);
  var c1 = V.checklist(p1.res);
  var c1t = c1.map(function (x) { return x.text; }).join('\n');
  ok('P1 체크리스트 접대비', c1t.indexOf('접대비') >= 0);
  ok('P1 체크리스트 증빙불비', c1t.indexOf('증빙불비') >= 0);
  ok('P1 체크리스트 최종 확인', c1t.indexOf('홈택스 신고서') >= 0);
  ok('P1 체크리스트 수정신고 감면', c1t.indexOf('수정신고') >= 0);
  var s1 = V.summaryText(p1.inp, p1.res, p1.j);
  ok('P1 요약 VatRefund Guard', s1.indexOf('VatRefund Guard') >= 0);
  ok('P1 요약 판정', s1.indexOf('불공제 적발') >= 0);
  ok('P1 요약 참고용 고지', s1.indexOf('참고용') >= 0 && s1.indexOf('세무사') >= 0);
  var cl1 = V.checklistText(p1.res);
  ok('P1 체크리스트 텍스트 □', cl1.indexOf('□') >= 0 && cl1.indexOf('최종 확인') >= 0);

  /* ══ 4. 프리셋 2 — 카페·음식점 ══ */
  var p2 = calc('cafe');
  eq('P2 매입 10건', p2.t.count, 10);
  eq('P2 공급가액 합계', p2.t.supply, 4790000);
  eq('P2 부가세 합계', p2.t.vat, 279000);
  eq('P2 공제 가능 부가세', p2.t.credit, 425137);
  eq('P2 매입세액 공제', p2.t.deductibleVat, 260000);
  eq('P2 의제매입세액', p2.t.deemedVat, 165137);
  eq('P2 1번 의제 123,853', p2.res.items[0].deemedVat, 123853);
  eq('P2 2번 의제 41,284', p2.res.items[1].deemedVat, 41284);
  ok('P2 1번 9/109 사유', texts(p2.res.items[0]).indexOf('9/109') >= 0);
  eq('P2 불공제 19,000', p2.t.deniedVat, 19000);
  eq('P2 불공제 건수 2', p2.t.deniedCount, 2);
  eq('P2 증빙불비 880', p2.t.evidencePenalty, 880);
  eq('P2 과소신고 1,900', p2.t.underPenalty, 1900);
  eq('P2 납부지연 0', p2.t.latePenalty, 0);
  eq('P2 총 가산세 2,780', p2.t.totalPenalty, 2780);
  eq('P2 판정 bad', p2.j.level, 'bad');
  eq('P2 화물차 주유 공제', p2.res.items[8].credit, 20000);
  ok('P2 화물차 사유', texts(p2.res.items[8]).indexOf('화물자동차') >= 0);
  eq('P2 식대 공제', p2.res.items[9].credit, 10000);
  ok('P2 발견 farm_deemed', findKey(p2.j, 'farm_deemed').amount === 165137);
  ok('P2 합계 검증 일치', p2.res.check.ok === true);
  eq('P2 차량 없음 아님', p2.res.profile.carType, 'commercial');

  /* ══ 5. 프리셋 3 — 쇼핑몰 ══ */
  var p3 = calc('shop');
  eq('P3 매입 8건', p3.t.count, 8);
  eq('P3 공급가액', p3.t.supply, 5950000);
  eq('P3 부가세', p3.t.vat, 595000);
  eq('P3 공제 가능', p3.t.credit, 170000);
  eq('P3 불공제', p3.t.deniedVat, 425000);
  eq('P3 불공제 건수', p3.t.deniedCount, 5);
  eq('P3 합계표 가산세', p3.t.tablePenalty, 19500);
  eq('P3 세금계산서 공급가액', p3.t.invoiceSupply, 3900000);
  eq('P3 과소신고 가산세', p3.t.underPenalty, 42500);
  eq('P3 총 가산세', p3.t.totalPenalty, 62000);
  eq('P3 판정 bad', p3.j.level, 'bad');
  eq('P3 표 그룹 350,000', p3.t.deniedGroups.table.amount, 350000);
  eq('P3 표 그룹 2건', p3.t.deniedGroups.table.count, 2);
  eq('P3 1번 그룹 table', p3.res.items[0].denyGroup, 'table');
  ok('P3 1번 사유 제39조①1호', texts(p3.res.items[0]).indexOf('제39조 제1항 제1호') >= 0);
  ok('P3 발견 table_penalty', findKey(p3.j, 'table_penalty').amount === 19500);
  eq('P3 간이매입 40,000', p3.t.deniedGroups.seller.amount, 40000);
  eq('P3 접대비 20,000', p3.t.deniedGroups.entertain.amount, 20000);
  eq('P3 차량 15,000', p3.t.deniedGroups.car.amount, 15000);
  ok('P3 합계 검증 일치', p3.res.check.ok === true);

  /* ══ 6. 프리셋 4 — 에스테틱 정상 ══ */
  var p4 = calc('clinic-clean');
  eq('P4 매입 7건', p4.t.count, 7);
  eq('P4 공급가액', p4.t.supply, 4050000);
  eq('P4 부가세', p4.t.vat, 405000);
  eq('P4 공제 가능', p4.t.credit, 405000);
  eq('P4 불공제 0', p4.t.deniedVat, 0);
  eq('P4 총 가산세 0', p4.t.totalPenalty, 0);
  eq('P4 판정 ok', p4.j.level, 'ok');
  eq('P4 라벨 공제 정상', p4.j.label, '공제 정상');
  ok('P4 발견 clean', !!findKey(p4.j, 'clean'));
  eq('P4 경차 주유 공제', p4.res.items[4].credit, 10000);
  ok('P4 경차 사유', texts(p4.res.items[4]).indexOf('경형자동차') >= 0);
  ok('P4 발견 clinic', !!findKey(p4.j, 'clinic'));
  var c4 = V.checklist(p4.res).map(function (x) { return x.text; }).join('\n');
  ok('P4 체크리스트 공통매입세액 안분', c4.indexOf('공통매입세액') >= 0);

  /* ══ 7. 프리셋 5 — 간이과세 카페 ══ */
  var p5 = calc('simple-cafe');
  eq('P5 모드 simple', p5.res.mode, 'simple');
  eq('P5 매입 6건', p5.t.count, 6);
  eq('P5 공급가액', p5.t.supply, 2250000);
  eq('P5 부가세', p5.t.vat, 125000);
  eq('P5 공제 가능', p5.t.credit, 6050);
  eq('P5 의제매입세액 0', p5.t.deemedVat, 0);
  eq('P5 1번 농산물 공제 0', p5.res.items[0].credit, 0);
  eq('P5 1번 간이 배제 warn', p5.res.items[0].level, 'warn');
  eq('P5 2번 원두 2,200', p5.res.items[1].credit, 2200);
  eq('P5 3번 임차료 2,750', p5.res.items[2].credit, 2750);
  eq('P5 4번 컵 1,100', p5.res.items[3].credit, 1100);
  eq('P5 5번 간이영수증 상실 275', p5.res.items[4].deniedVat, 275);
  eq('P5 5번 증빙불비 1,100', p5.res.items[4].evidencePenalty, 1100);
  eq('P5 6번 접대비 상실 550', p5.res.items[5].deniedVat, 550);
  eq('P5 공제 상실 합계 825', p5.t.deniedVat, 825);
  eq('P5 상실 건수 2', p5.t.deniedCount, 2);
  eq('P5 과소신고 83', p5.t.underPenalty, 83);
  eq('P5 총 가산세 1,183', p5.t.totalPenalty, 1183);
  eq('P5 판정 bad', p5.j.level, 'bad');
  eq('P5 라벨 공제 상실', p5.j.label, '공제 상실');
  ok('P5 발견 simple_mode', findKey(p5.j, 'simple_mode').text.indexOf('0.5%') >= 0);
  ok('P5 발견 farm_excluded', !!findKey(p5.j, 'farm_excluded'));

  /* ══ 8. 규칙별 커스텀 ══ */
  var a = one({ name: 'x', supply: 300000, vat: 30000, evidence: 'invoice', category: 'entertain', seller: 'general' });
  eq('접대비 세금계산서 불공제', a.t.deniedVat, 30000);
  eq('접대비 판정 bad', a.j.level, 'bad');

  var ae = one({ name: 'x', supply: 300000, vat: 30000, evidence: 'simple', category: 'entertain', seller: 'general' });
  eq('접대비+간이영수증 불공제 30,000', ae.t.deniedVat, 30000);
  eq('접대비+간이영수증 증빙불비 6,600', ae.t.evidencePenalty, Math.round(330000 * 0.02));
  eq('접대비+간이영수증 그룹 우선 entertain', ae.it.denyGroup, 'entertain');

  var carCompact = one({ name: 'x', supply: 100000, vat: 10000, evidence: 'card', category: 'car', seller: 'general' }, { profile: { carType: 'compact' } });
  eq('경차 공제', carCompact.t.credit, 10000);
  eq('경차 불공제 0', carCompact.t.deniedVat, 0);
  var carComm = one({ name: 'x', supply: 100000, vat: 10000, evidence: 'card', category: 'car', seller: 'general' }, { profile: { carType: 'commercial' } });
  eq('화물차 공제', carComm.t.credit, 10000);
  var carPass = one({ name: 'x', supply: 100000, vat: 10000, evidence: 'card', category: 'car', seller: 'general' }, { profile: { carType: 'passenger' } });
  eq('승용차 불공제', carPass.t.deniedVat, 10000);
  var carNone = one({ name: 'x', supply: 100000, vat: 10000, evidence: 'card', category: 'car', seller: 'general' }, { profile: { carType: 'none' } });
  eq('차량 없음 차량비 불공제', carNone.t.deniedVat, 10000);
  ok('차량 없음 사유', texts(carNone.it).indexOf('차량 보유 유형이 없음') >= 0);

  var stax = one({ name: 'x', supply: 1000000, vat: 100000, evidence: 'invoice', category: 'other', seller: 'simple_tax' });
  eq('간이 발급의무 세금계산서 공제', stax.t.credit, 100000);
  var sexcInv = one({ name: 'x', supply: 1000000, vat: 100000, evidence: 'invoice', category: 'other', seller: 'simple_exempt' });
  eq('간이 발급면제 세금계산서 불공제', sexcInv.t.deniedVat, 100000);
  var sexcCard = one({ name: 'x', supply: 100000, vat: 10000, evidence: 'card', category: 'other', seller: 'simple_exempt' });
  eq('간이 발급면제 카드 불공제', sexcCard.t.deniedVat, 10000);
  ok('간이 발급면제 카드 사유 제46조', texts(sexcCard.it).indexOf('제46조 제3항') >= 0);
  var sexcCash = one({ name: 'x', supply: 100000, vat: 10000, evidence: 'cash', category: 'other', seller: 'simple_exempt' });
  eq('간이 발급면제 현금영수증 불공제', sexcCash.t.deniedVat, 10000);

  var lim = one({ name: 'x', supply: 27272, vat: 2728, evidence: 'simple', category: 'supplies', seller: 'general' });
  eq('간이영수증 공급대가 30,000 이하 증빙불비 0', lim.t.evidencePenalty, 0);
  eq('간이영수증 30,000 이하도 불공제', lim.t.deniedVat, 2728);
  var over = one({ name: 'x', supply: 27274, vat: 2727, evidence: 'simple', category: 'supplies', seller: 'general' });
  eq('간이영수증 공급대가 30,001 증빙불비 600', over.t.evidencePenalty, 600);

  var sb = one({ name: 'x', supply: 80000, vat: 8000, evidence: 'simple', category: 'supplies', seller: 'general' }, { settings: { smallBiz: true } });
  eq('소규모사업자 증빙불비 0', sb.t.evidencePenalty, 0);
  ok('소규모사업자 발견', !!findKey(sb.j, 'smallbiz'));
  ok('소규모사업자 면제 사유', texts(sb.it).indexOf('면제') >= 0);

  var cardOnlyMissingTable = one({ name: 'x', supply: 500000, vat: 50000, evidence: 'card', category: 'other', seller: 'general' }, { settings: { tableStatus: 'missing' } });
  eq('카드만 있으면 합계표 가산세 0', cardOnlyMissingTable.t.tablePenalty, 0);
  eq('카드만 있으면 합계표 불공제 없음', cardOnlyMissingTable.t.deniedVat, 0);
  eq('카드만 있으면 판정 ok', cardOnlyMissingTable.j.level, 'ok');

  var invMissingTable = one({ name: 'x', supply: 1000000, vat: 100000, evidence: 'invoice', category: 'other', seller: 'general' }, { settings: { tableStatus: 'missing' } });
  eq('합계표 누락 세금계산서 불공제', invMissingTable.t.deniedVat, 100000);
  eq('합계표 누락 가산세 5,000', invMissingTable.t.tablePenalty, 5000);
  eq('합계표 누락 과소신고 10,000', invMissingTable.t.underPenalty, 10000);
  eq('합계표 누락 총 가산세 15,000', invMissingTable.t.totalPenalty, 15000);

  var fr = V.compute(Object.assign({}, p1.inp, { settings: Object.assign({}, p1.inp.settings, { fraud: true }) }));
  var fj = V.judge(fr);
  eq('부정행위 과소신고율 40%', fr.totals.underRate, 0.40);
  eq('부정행위 과소신고 43,200', fr.totals.underPenalty, 43200);
  eq('부정행위 판정 urgent', fj.level, 'urgent');
  eq('부정행위 라벨', fj.label, '부당공제 고위험');
  ok('부정행위 발견 fraud', !!findKey(fj, 'fraud'));
  eq('부정행위 총 가산세', fr.totals.totalPenalty, 1760 + 43200 + 1307);

  var noFile = calc('it-freelance');
  noFile.inp.settings.filed = false;
  var nfRes = V.compute(noFile.inp);
  eq('신고 전이면 납부지연 0', nfRes.totals.latePenalty, 0);
  eq('신고 전이면 납부지연 일수 0', nfRes.totals.lateDays, 0);
  ok('신고 전 발견 prefiling', !!findKey(V.judge(nfRes), 'prefiling'));

  var filedFuture = V.compute(Object.assign({}, p1.inp, { settings: Object.assign({}, p1.inp.settings, { period: '2-2', filed: true }) }));
  eq('기한 전 신고는 납부지연 0', filedFuture.totals.lateDays, 0);
  var filedOld = V.compute(Object.assign({}, p1.inp, { settings: Object.assign({}, p1.inp.settings, { period: '1-1', filed: true }) }));
  eq('1기 예정 기한 후 경과일', filedOld.totals.lateDays, V.daysBetween('2026-04-25', TODAY));
  ok('1기 예정 경과일 > 200', filedOld.totals.lateDays > 200, filedOld.totals.lateDays);

  var farmIt = one({ name: '채소', supply: 500000, vat: 0, evidence: 'card', category: 'farm', seller: 'general' }, { profile: { industry: 'it' } });
  eq('IT업종 농산물 의제 0', farmIt.t.deemedVat, 0);
  eq('IT업종 농산물 항목 warn', farmIt.it.level, 'warn');
  eq('IT업종 농산물 판정 warn', farmIt.j.level, 'warn');
  ok('IT업종 농산물 발견 farm_excluded', !!findKey(farmIt.j, 'farm_excluded'));

  var farmSimpleEv = one({ name: '채소', supply: 500000, vat: 0, evidence: 'simple', category: 'farm', seller: 'general' }, { profile: { industry: 'food' } });
  eq('농산물 간이영수증 의제 0', farmSimpleEv.t.deemedVat, 0);
  ok('농산물 간이영수증 사유', texts(farmSimpleEv.it).indexOf('적격증빙') >= 0);
  eq('농산물 간이영수증 증빙불비 10,000', farmSimpleEv.t.evidencePenalty, 10000);

  var farmSimpleUser = one({ name: '채소', supply: 500000, vat: 0, evidence: 'card', category: 'farm', seller: 'general' }, { profile: { industry: 'food', vatType: 'simple' } });
  eq('간이과세자 농산물 의제 0', farmSimpleUser.t.deemedVat, 0);
  ok('간이과세자 농산물 사유', texts(farmSimpleUser.it).indexOf('간이과세자는 의제매입세액 공제 배제') >= 0);

  var autoVat = one({ name: 'x', supply: 100000, vat: null, evidence: 'invoice', category: 'other', seller: 'general' });
  eq('부가세 자동 10%', autoVat.res.items[0].vat, 10000);
  var autoFarm = one({ name: 'x', supply: 100000, vat: null, evidence: 'card', category: 'farm', seller: 'general' });
  eq('농산물 부가세 자동 0', autoFarm.res.items[0].vat, 0);

  var norm = V.normalize({});
  eq('기본 과세유형 일반', norm.profile.vatType, 'general');
  eq('기본 업종 food', norm.profile.industry, 'food');
  eq('기본 차량 none', norm.profile.carType, 'none');
  eq('기본 과세기간 2-2', norm.settings.period, '2-2');
  eq('기본 프리셋 null', norm.preset, null);

  var cp = preset('it-freelance');
  cp.purchases[0].supply = 1;
  cp.profile.vatType = 'simple';
  var cp2 = preset('it-freelance');
  eq('프리셋 입력 복사본 불변', cp2.purchases[0].supply, 500000);
  eq('프리셋 입력 과세유형 불변', cp2.profile.vatType, 'general');
  eq('없는 프리셋 null', V.presetInput('nope', TODAY), null);

  var empty = V.compute(base({}));
  var emptyJ = V.judge(empty);
  eq('빈 매입 공제 0', empty.totals.credit, 0);
  eq('빈 매입 판정 ok', emptyJ.level, 'ok');
  ok('빈 매입 clean 발견', !!findKey(emptyJ, 'clean'));

  /* ══ 9. CSV ══ */
  var cs = V.parseCSV(V.CSV_SAMPLE);
  eq('CSV 샘플 5건', cs.count, 5);
  eq('CSV 샘플 오류 0', cs.errors.length, 0);
  eq('CSV 헤더 6열', V.CSV_HEADER.length, 6);
  eq('CSV 1행 증빙 invoice', cs.rows[0].evidence, 'invoice');
  eq('CSV 1행 지출 other', cs.rows[0].category, 'other');
  eq('CSV 2행 접대비', cs.rows[1].category, 'entertain');
  eq('CSV 2행 카드', cs.rows[1].evidence, 'card');
  eq('CSV 3행 차량', cs.rows[2].category, 'car');
  eq('CSV 4행 농산물·부가세 0', cs.rows[3].category + '/' + cs.rows[3].vat, 'farm/0');
  eq('CSV 5행 간이영수증', cs.rows[4].evidence, 'simple');
  eq('CSV 1행 이름', cs.rows[0].name, '○○스튜디오 로고 디자인');

  var csTab = V.parseCSV('거래처\t공급가액\t부가세\t증빙유형\t지출구분\t거래처유형\n○○마트\t100000\t10000\t카드\t비품\t일반');
  eq('CSV 탭 구분 1건', csTab.count, 1);
  eq('CSV 별칭 카드→card', csTab.rows[0].evidence, 'card');
  eq('CSV 별칭 비품→supplies', csTab.rows[0].category, 'supplies');

  var csBlankVat = V.parseCSV('이름,공급가액,부가세\n○○샵,100000,');
  eq('CSV 부가세 공란 null', csBlankVat.rows[0].vat, null);
  var csBlankRes = V.compute(base({ purchases: csBlankVat.rows }));
  eq('CSV 부가세 공란 자동 10%', csBlankRes.items[0].vat, 10000);

  var csBad = V.parseCSV('이름,공급가액\n○○샵,abc\n○○샵2,100000,10000,세금계산서,기타,일반');
  eq('CSV 잘못된 금액 오류 1', csBad.errors.length, 1);
  eq('CSV 잘못된 금액 건너뛰고 1건', csBad.count, 1);

  var csWarn = V.parseCSV('○○샵,100000,10000,알수없음,모름,모름');
  eq('CSV 미지 증빙 경고', csWarn.warnings.length >= 1, true);
  eq('CSV 미지 증빙 기본 invoice', csWarn.rows[0].evidence, 'invoice');
  eq('CSV 미지 지출 기본 other', csWarn.rows[0].category, 'other');
  eq('CSV 미지 거래처 기본 general', csWarn.rows[0].seller, 'general');

  var ct = V.csvText(p1.res);
  var ctLines = ct.split('\n');
  eq('CSV 내보내기 헤더', ctLines[0], V.CSV_HEADER.join(','));
  eq('CSV 내보내기 줄 수', ctLines.length, 1 + p1.res.items.length);
  ok('CSV 내보내기 접대비', ct.indexOf('접대비') >= 0);
  ok('CSV 내보내기 숫자 원형', ct.indexOf('300000,30000') >= 0);
  var rt = V.parseCSV(ct);
  eq('CSV 왕복 건수', rt.count, 8);
  eq('CSV 왕복 1행 이름', rt.rows[0].name, p1.res.items[0].name);
  eq('CSV 왕복 1행 증빙', rt.rows[0].evidence, 'card');
  eq('CSV 왕복 오류 0', rt.errors.length, 0);
  var ct2 = V.csvDetailText(p2.res);
  ok('CSV 상세 판정 헤더', ct2.indexOf('판정') >= 0 && ct2.indexOf('불공제액') >= 0);
  ok('CSV 상세 2행 면세농산물', ct2.indexOf('면세농산물') >= 0);
  ok('CSV 상세 사유 포함', ct2.indexOf('제39조 제1항 제6호') >= 0);

})();
