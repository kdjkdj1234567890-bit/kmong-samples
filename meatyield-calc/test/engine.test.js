/* MeatYield Calc 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__mycTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var M = window.MYC;
  var T = window.__mycTests = [];
  var TODAY = '2026-12-24';

  function ok(name, cond, detail) {
    T.push({ name: name, pass: !!cond, detail: detail == null ? '' : String(detail) });
  }
  function eq(name, actual, expected) {
    ok(name, actual === expected, 'actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected));
  }
  function near(name, actual, expected, tol) {
    var d = Math.abs(actual - expected);
    ok(name, isFinite(actual) && d <= (tol == null ? 1e-6 : tol), 'actual=' + actual + ' expected=' + expected);
  }
  function findText(findings, sub) {
    for (var i = 0; i < findings.length; i++) {
      if (String(findings[i].text).indexOf(sub) >= 0 || String(findings[i].detail || '').indexOf(sub) >= 0) return findings[i];
    }
    return null;
  }
  function findKey(list, key) {
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }
  function keysOf(list) { return list.map(function (x) { return x.key; }); }
  function simpleInput(extra) {
    var d = {
      preset: null, today: TODAY, species: 'pork', carcassKg: 100, pricePerKg: 1000, extraCost: 0,
      targetMarginPct: 20, targetLossPct: 20,
      parts: [
        { name: '판매A', kind: 'sale', yieldPct: 100, pricePerKg: 1250 },
        { name: '로스A', kind: 'loss', yieldPct: 0, pricePerKg: 0 }
      ]
    };
    if (extra) Object.keys(extra).forEach(function (k) { d[k] = extra[k]; });
    return d;
  }
  function withParts(parts) { return simpleInput({ parts: parts }); }

  /* ── 1. 유틸·상수 ── */
  eq('VERSION', M.VERSION, '1.0.0');
  eq('YIELD_TOL', M.YIELD_TOL, 0.05);
  eq('DEFAULT_TARGET_MARGIN', M.DEFAULT_TARGET_MARGIN, 28);
  eq('DEFAULT_TARGET_LOSS', M.DEFAULT_TARGET_LOSS, 20);
  eq('프리셋 3종', M.PRESETS.length, 3);
  eq('SPECIES 5종', M.SPECIES.length, 5);
  eq('PART_KINDS 2종', M.PART_KINDS.length, 2);
  eq('PART_KIND_MAP sale', M.PART_KIND_MAP.sale, '판매');
  eq('PART_KIND_MAP loss', M.PART_KIND_MAP.loss, '로스');
  ok('SPECIES id 5종', ['pork', 'hanwoo', 'hanwoo-half', 'import-pork', 'partial'].every(function (id) { return !!M.speciesById(id); }));
  eq('speciesById unknown null', M.speciesById('nope'), null);
  eq('speciesLabel pork', M.speciesLabel('pork'), '한돈 지육 (1마리 80~95kg)');
  eq('num 문자열', M.num('1234'), 1234);
  eq('num 콤마', M.num('1,234'), 1234);
  eq('num 공백·문자', M.num(' 12a3 '), 123);
  eq('num 빈값', M.num(''), 0);
  eq('num null', M.num(null), 0);
  eq('num NaN', M.num(NaN), 0);
  eq('num Infinity', M.num(Infinity), 0);
  eq('max0 음수', M.max0(-5), 0);
  eq('max0 문자열', M.max0('7'), 7);
  eq('clamp 하한', M.clamp(-1, 0, 10), 0);
  eq('clamp 상한', M.clamp(99, 0, 10), 10);
  eq('round 반올림', M.round(2.5), 3);
  eq('round1', M.round1(10181.818), 10181.8);
  eq('round2', M.round2(4.625), 4.63);
  eq('round3', M.round3(1.0004), 1);
  eq('fmt 천단위', M.fmt(1234567), '1,234,567');
  eq('fmt 음수', M.fmt(-320350), '-320,350');
  eq('fmtDec', M.fmtDec(14693.75, 1), '14,693.8');
  eq('fmtDec 0자리', M.fmtDec(100, 0), '100');
  eq('signed 양수', M.signed(34200), '+34,200');
  eq('signed 음수', M.signed(-320350), '-320,350');
  eq('signed 0', M.signed(0), '0');
  eq('pct', M.pct(0.3070647), '30.7%');
  eq('pct 음수', M.pct(-0.0995757), '-10.0%');
  eq('pct null', M.pct(null), '—');
  ok('todayISO 형식', /^\d{4}-\d{2}-\d{2}$/.test(M.todayISO()), M.todayISO());
  eq('csvCell 일반', M.csvCell('삼겹살'), '삼겹살');
  eq('csvCell 콤마', M.csvCell('7,100원'), '"7,100원"');
  eq('csvCell 따옴표', M.csvCell('a"b'), '"a""b"');
  eq('csvCell 줄바꿈', M.csvCell('a\nb'), '"a\nb"');

  /* ── 2. 프리셋 1 — 한돈 지육 · 적정 ── */
  var P1 = M.presetInput('pork-ok');
  var R1 = M.compute(P1);
  var m1 = R1.metrics, v1 = R1.verdict;
  eq('P1 preset', P1.preset, 'pork-ok');
  eq('P1 species', P1.species, 'pork');
  eq('P1 carcassKg', P1.carcassKg, 88);
  eq('P1 pricePerKg', P1.pricePerKg, 7100);
  eq('P1 extraCost', P1.extraCost, 92000);
  eq('P1 targetMarginPct', P1.targetMarginPct, 28);
  eq('P1 targetLossPct', P1.targetLossPct, 20);
  eq('P1 parts 10행', P1.parts.length, 10);
  eq('P1 판매 행 8개', P1.parts.filter(function (p) { return p.kind === 'sale'; }).length, 8);
  eq('P1 로스 행 2개', P1.parts.filter(function (p) { return p.kind === 'loss'; }).length, 2);
  eq('P1 warnings 0', R1.warnings.length, 0);
  eq('P1 verdict level', v1.level, 'ok');
  eq('P1 verdict label', v1.label, '적정');
  eq('P1 verdict title', v1.title, '실마진율 30.7% · 목표 28.0% 이상 달성');
  eq('P1 verdict sub', v1.sub, '실수익 +317,640원 · 로스율 20.0%(목표 20.0% 이내) · 수율 합계 100.0%');
  eq('P1 reasons 3건', v1.reasons.length, 3);
  ok('P1 reasons margin-ok', !!findKey(v1.reasons, 'margin-ok'));
  ok('P1 reasons loss-ok', !!findKey(v1.reasons, 'loss-ok'));
  ok('P1 reasons yield-ok', !!findKey(v1.reasons, 'yield-ok'));
  eq('P1 지육 원가', m1.carcassCost, 624800);
  eq('P1 부대비용', m1.extraCost, 92000);
  eq('P1 총 사입 원가', m1.totalCost, 716800);
  eq('P1 예상 총 매출', m1.totalRevenue, 1034440);
  eq('P1 실수익', m1.profit, 317640);
  near('P1 실마진율', m1.marginRate, 317640 / 1034440, 1e-12);
  near('P1 가중평균 판매가', m1.weightedAvgPrice, 14693.75, 1e-6);
  near('P1 판매 정육 중량', m1.totalSaleWeight, 70.4, 1e-9);
  near('P1 로스 중량', m1.totalLossWeight, 17.6, 1e-9);
  near('P1 수율 합계', m1.yieldSum, 100, 1e-9);
  near('P1 판매 수율', m1.saleYieldPct, 80, 1e-9);
  near('P1 로스 수율', m1.lossYieldPct, 20, 1e-9);
  near('P1 로스율', m1.lossRate, 0.2, 1e-12);
  near('P1 로스 원가', m1.lossCost, 143360, 1e-6);
  near('P1 kg당 손익분기', m1.costPerSaleKg, 716800 / 70.4, 1e-9);
  near('P1 kg당 목표 단가', m1.targetPricePerKg, (716800 / 70.4) / 0.72, 1e-9);
  near('P1 목표 도달 매출', m1.targetRevenue, 716800 / 0.72, 1e-6);
  near('P1 목표 대비 매출 여유', m1.revenueGapToTarget, 1034440 - 716800 / 0.72, 1e-6);
  eq('P1 목표 단가 미달 부위 수', m1.belowTargetCount, 4);
  eq('P1 topPart', m1.topPart && m1.topPart.name, '삼겹살');
  eq('P1 secondPart', m1.secondPart && m1.secondPart.name, '목살');
  ok('P1 flags yieldSumOk', R1.flags.yieldSumOk === true);
  ok('P1 flags lossOver false', R1.flags.lossOver === false);
  ok('P1 flags marginBelow false', R1.flags.marginBelow === false);
  ok('P1 flags deficit false', R1.flags.deficit === false);
  ok('P1 flags zeroPriceCount 0', R1.flags.zeroPriceCount === 0);

  var p1exp = [
    ['삼겹살', 9.68, 24000, 232320, true], ['목살', 8.36, 20000, 167200, true],
    ['앞다리', 10.56, 12000, 126720, false], ['뒷다리', 14.08, 10000, 140800, false],
    ['돈갈비', 7.04, 14000, 98560, false], ['등심', 3.52, 16000, 56320, true],
    ['사태·족발', 12.32, 9000, 110880, false], ['항정·갈매기살', 4.84, 21000, 101640, true]
  ];
  p1exp.forEach(function (e, i) {
    var p = R1.parts[i];
    eq('P1 part' + i + ' 이름', p.name, e[0]);
    eq('P1 part' + i + ' kind', p.kind, 'sale');
    near('P1 part' + i + ' 중량', p.weightKg, e[1], 1e-9);
    eq('P1 part' + i + ' 단가', p.pricePerKg, e[2]);
    eq('P1 part' + i + ' 매출', p.revenue, e[3]);
    eq('P1 part' + i + ' 목표 충족', p.meetsTarget, e[4]);
    near('P1 part' + i + ' 손익분기', p.breakEvenPrice, 716800 / 70.4, 1e-6);
    near('P1 part' + i + ' 목표 단가', p.targetPrice, (716800 / 70.4) / 0.72, 1e-6);
    near('P1 part' + i + ' 가격차', p.priceGap, e[2] - (716800 / 70.4) / 0.72, 1e-6);
  });
  near('P1 part0 배분원가', R1.parts[0].costAllocated, 98560, 1e-6);
  near('P1 part0 부위이익', R1.parts[0].partProfit, 232320 - 98560, 1e-6);
  near('P1 part0 매출비중', R1.parts[0].revenueShare, 232320 / 1034440, 1e-12);
  eq('P1 로스0 이름', R1.parts[8].name, '뼈·비계·근막');
  eq('P1 로스0 kindLabel', R1.parts[8].kindLabel, '로스');
  near('P1 로스0 중량', R1.parts[8].weightKg, 13.2, 1e-9);
  eq('P1 로스0 매출 0', R1.parts[8].revenue, 0);
  near('P1 로스0 원가', R1.parts[8].lossCost, 107520, 1e-6);
  eq('P1 로스1 이름', R1.parts[9].name, '드립·폐기 로스');
  near('P1 로스1 중량', R1.parts[9].weightKg, 4.4, 1e-9);
  near('P1 로스1 원가', R1.parts[9].lossCost, 35840, 1e-6);
  eq('P1 sale parts 배분원가 합', Math.round(R1.parts.filter(function (p) { return p.kind === 'sale'; }).reduce(function (a, p) { return a + p.costAllocated; }, 0)), 716800);
  near('P1 배분원가 합 정밀', R1.parts.filter(function (p) { return p.kind === 'sale'; }).reduce(function (a, p) { return a + p.costAllocated; }, 0), 716800, 1e-6);
  near('P1 로스원가 합', R1.parts.filter(function (p) { return p.kind === 'loss'; }).reduce(function (a, p) { return a + p.lossCost; }, 0), 143360, 1e-6);
  near('P1 매출비중 합', R1.parts.filter(function (p) { return p.kind === 'sale'; }).reduce(function (a, p) { return a + p.revenueShare; }, 0), 1, 1e-12);

  eq('P1 findings 8건', R1.findings.length, 8);
  eq('P1 findings levels', R1.findings.map(function (f) { return f.level; }).join(','), 'ok,ok,ok,ok,warn,info,info,info');
  ok('P1 f0 텍스트', !!findText(R1.findings, '실마진율 30.7% — 목표 28.0% 이상 달성 (+2.7%p)'));
  ok('P1 f1 텍스트', !!findText(R1.findings, '비식용 로스율 20.0% — 목표 20.0% 이내'));
  ok('P1 f1 상세', !!findText(R1.findings, '뼈·비계·근막 13.2kg(15.0%) + 드립·폐기 로스 4.4kg(5.0%) · 로스 원가 143,360원'));
  ok('P1 f2 텍스트', !!findText(R1.findings, '수율 합계 100.0% — 판매 80.0% + 로스 20.0%'));
  ok('P1 f3 텍스트', !!findText(R1.findings, '가중평균 판매가 14,694원/kg — kg당 목표 단가 14,141원/kg보다 552원 높음'));
  ok('P1 f4 텍스트', !!findText(R1.findings, '목표 단가 미달 부위 4개 — 앞다리, 뒷다리, 돈갈비 외 1개'));
  ok('P1 f4 합계', !!findText(R1.findings, '합계 11,566원/kg 부족'));
  ok('P1 f5 텍스트', !!findText(R1.findings, '매출 기여 1위 삼겹살 — 232,320원 (22.5%)'));
  ok('P1 f6 텍스트', !!findText(R1.findings, '로스에 묻히는 원가 143,360원 — 총 사입 원가의 20.0%'));
  ok('P1 f6 상세', !!findText(R1.findings, '로스 1%p를 줄이면 원가 약 7,168원 절감'));
  ok('P1 f7 텍스트', !!findText(R1.findings, '목표 마진 28.0% 도달 매출 995,556원 — 현재 매출 1,034,440원 (+38,884원)'));
  eq('P1 미달 finding 금액', findText(R1.findings, '목표 단가 미달 부위').amountText, '-11,566원');

  var s1 = M.summaryText(R1);
  ok('P1 요약 헤더', s1.indexOf('[정육 발골 수율·마진 요약 — MeatYield Calc]') === 0);
  ok('P1 요약 축종', s1.indexOf('축종: 한돈 지육 (1마리 80~95kg) · 지육 88.0kg · kg당 사입가 7,100원') >= 0);
  ok('P1 요약 원가', s1.indexOf('총 사입 원가: 716,800원 (지육 624,800원 + 부대비용 92,000원)') >= 0);
  ok('P1 요약 매출', s1.indexOf('예상 총 매출: 1,034,440원 · 판매 정육 70.4kg · 가중평균 14,694원/kg') >= 0);
  ok('P1 요약 실수익', s1.indexOf('실수익: +317,640원 · 실마진율 30.7% (목표 28.0%)') >= 0);
  ok('P1 요약 로스·수율', s1.indexOf('비식용 로스율: 20.0% (목표 20.0% 이내) · 수율 합계 100.0% (판매 80.0% + 로스 20.0%)') >= 0);
  ok('P1 요약 손익분기', s1.indexOf('kg당 손익분기: 10,182원 · 목표 마진 반영 단가: 14,141원') >= 0);
  ok('P1 요약 부위별 삼겹살', s1.indexOf('- 삼겹살: 수율 11.0% · 9.68kg · 24,000원/kg · 매출 232,320원 (22.5%) · 손익분기 10,182원 · 목표 단가 14,141원 ✓ +9,859원') >= 0);
  ok('P1 요약 부위별 앞다리 미달', s1.indexOf('- 앞다리: 수율 12.0% · 10.56kg · 12,000원/kg · 매출 126,720원 (12.3%)') >= 0 && s1.indexOf('✗ -2,141원') >= 0);
  ok('P1 요약 로스 줄', s1.indexOf('- [로스] 뼈·비계·근막: 수율 15.0% · 13.20kg · 로스 원가 107,520원') >= 0);
  ok('P1 요약 판정', s1.indexOf('[판정] 적정 — 실마진율 30.7% · 목표 28.0% 이상 달성') >= 0);
  ok('P1 요약 참고 안내', s1.indexOf('※ 참고용 시뮬레이션 — 일반 정육 발골 참고 수율 기반이며 실제 수율·단가는 등급·지육·거래처에 따라 달라집니다') >= 0);

  var c1 = M.csvText(R1);
  var c1lines = c1.split('\n');
  eq('P1 CSV 23행', c1lines.length, 23);
  eq('P1 CSV 헤더', c1lines[0], '구분,항목,수율(%),중량(kg),단가(원),금액(원),비고');
  ok('P1 CSV 지육 행', c1.indexOf('지육,한돈 지육 (1마리 80~95kg),100,88,7100,624800,"kg당 사입가 7,100원"') >= 0);
  ok('P1 CSV 부대비용 행', c1.indexOf('부대비용,도축·운송·포장·인건비,,,,92000,합계') >= 0);
  ok('P1 CSV 삼겹살 행', c1.indexOf('판매,삼겹살,11,9.68,24000,232320,"매출 비중 22.5% · 손익분기 10,182원/kg · 목표 14,141원/kg · 목표 충족"') >= 0);
  ok('P1 CSV 앞다리 미달 행', c1.indexOf('판매,앞다리,12,10.56,12000,126720,"매출 비중 12.3% · 손익분기 10,182원/kg · 목표 14,141원/kg · 목표 미달 -2,141"') >= 0);
  ok('P1 CSV 로스 행', c1.indexOf('로스,뼈·비계·근막,15,13.2,0,0,"비식용 · 로스 원가 107,520원"') >= 0);
  ok('P1 CSV 총 사입 원가 행', c1.indexOf('합계,총 사입 원가,,,,716800,"지육 624,800 + 부대비용 92,000"') >= 0);
  ok('P1 CSV 매출 행', c1.indexOf('합계,예상 총 매출,80,70.4,,1034440,"가중평균 14,694원/kg"') >= 0);
  ok('P1 CSV 실수익 행', c1.indexOf('결과,실수익,,,,317640,실마진율 30.7% · 목표 28.0%') >= 0);
  ok('P1 CSV 실마진율 행', c1.indexOf('결과,실마진율,,,,30.7,% · 목표 28.0%') >= 0);
  ok('P1 CSV 로스율 행', c1.indexOf('결과,비식용 로스율,,,,20.0,% · 목표 20.0% 이내') >= 0);
  ok('P1 CSV 수율합계 행', c1.indexOf('결과,수율 합계,,,,100,% · 판매 80% + 로스 20%') >= 0);
  ok('P1 CSV 손익분기 행', c1.indexOf('결과,kg당 손익분기,,,,10181.8,총 사입 원가 ÷ 판매 정육 70.4kg') >= 0);
  ok('P1 CSV 목표단가 행', c1.indexOf('결과,kg당 목표 단가,,,,14141.4,목표 마진 28.0% 반영') >= 0);
  ok('P1 CSV 판정 행', c1.indexOf('판정,종합,,,,,"적정 — 실마진율 30.7% · 목표 28.0% 이상 달성 · 실수익 +317,640원 · 로스율 20.0%(목표 20.0% 이내) · 수율 합계 100.0%"') >= 0);
  ok('P1 CSV 안내 행', c1.indexOf('안내,참고용,,,,,일반 정육 발골 참고 수율 기반 시뮬레이션') >= 0);
  eq('P1 CSV 판매 행 수', c1lines.filter(function (l) { return l.indexOf('판매,') === 0; }).length, 8);
  eq('P1 CSV 로스 행 수', c1lines.filter(function (l) { return l.indexOf('로스,') === 0; }).length, 2);

  /* ── 3. 프리셋 2 — 한돈 지육 · 주의 ── */
  var P2 = M.presetInput('pork-warn');
  var R2 = M.compute(P2);
  var m2 = R2.metrics, v2 = R2.verdict;
  eq('P2 preset', P2.preset, 'pork-warn');
  eq('P2 carcassKg', P2.carcassKg, 84);
  eq('P2 pricePerKg', P2.pricePerKg, 7300);
  eq('P2 extraCost', P2.extraCost, 96000);
  eq('P2 parts 10행', P2.parts.length, 10);
  eq('P2 verdict level', v2.level, 'warn');
  eq('P2 verdict label', v2.label, '주의');
  eq('P2 verdict title', v2.title, '실마진율 4.6% · 목표 28.0% 미달');
  eq('P2 verdict sub', v2.sub, '실수익 +34,200원 · 로스율 25.0%(목표 20.0% 초과) · 목표 도달 매출 대비 -241,600원');
  eq('P2 reasons keys', keysOf(v2.reasons).join(','), 'margin-below,loss-over');
  eq('P2 reason margin level', v2.reasons[0].level, 'warn');
  ok('P2 reason margin text', v2.reasons[0].text.indexOf('실마진율 4.6% — 목표 28.0%보다 23.4%p 낮음 (박리)') >= 0);
  ok('P2 reason loss text', v2.reasons[1].text.indexOf('비식용 로스율 25.0% — 목표 20.0% 초과 (5.0%p)') >= 0);
  eq('P2 지육 원가', m2.carcassCost, 613200);
  eq('P2 총 사입 원가', m2.totalCost, 709200);
  eq('P2 예상 총 매출', m2.totalRevenue, 743400);
  eq('P2 실수익', m2.profit, 34200);
  near('P2 실마진율', m2.marginRate, 34200 / 743400, 1e-12);
  near('P2 가중평균 판매가', m2.weightedAvgPrice, 11800, 1e-9);
  near('P2 판매 정육', m2.totalSaleWeight, 63, 1e-9);
  near('P2 로스 중량', m2.totalLossWeight, 21, 1e-9);
  near('P2 로스율', m2.lossRate, 0.25, 1e-12);
  near('P2 로스 원가', m2.lossCost, 177300, 1e-6);
  near('P2 kg당 손익분기', m2.costPerSaleKg, 709200 / 63, 1e-9);
  near('P2 kg당 목표 단가', m2.targetPricePerKg, (709200 / 63) / 0.72, 1e-9);
  near('P2 목표 도달 매출', m2.targetRevenue, 985000, 1e-6);
  near('P2 목표 대비 매출', m2.revenueGapToTarget, 743400 - 985000, 1e-6);
  eq('P2 미달 부위 수', m2.belowTargetCount, 5);
  ok('P2 flags yieldSumOk', R2.flags.yieldSumOk === true);
  ok('P2 flags lossOver', R2.flags.lossOver === true);
  ok('P2 flags marginBelow', R2.flags.marginBelow === true);
  ok('P2 flags deficit false', R2.flags.deficit === false);

  var p2exp = [
    ['삼겹살', 8.4, 19000, 159600], ['목살', 8.4, 16000, 134400], ['앞다리', 10.08, 9500, 95760], ['뒷다리', 13.44, 8000, 107520],
    ['돈갈비', 6.72, 11000, 73920], ['등심', 3.36, 12500, 42000], ['사태·족발', 8.4, 7500, 63000], ['항정·갈매기살', 4.2, 16000, 67200]
  ];
  p2exp.forEach(function (e, i) {
    var p = R2.parts[i];
    eq('P2 part' + i + ' 이름', p.name, e[0]);
    near('P2 part' + i + ' 중량', p.weightKg, e[1], 1e-9);
    eq('P2 part' + i + ' 단가', p.pricePerKg, e[2]);
    eq('P2 part' + i + ' 매출', p.revenue, e[3]);
  });
  near('P2 part0 배분원가', R2.parts[0].costAllocated, 709200 * 8.4 / 63, 1e-6);
  near('P2 로스0 중량', R2.parts[8].weightKg, 14.28, 1e-9);
  near('P2 로스1 중량', R2.parts[9].weightKg, 6.72, 1e-9);
  near('P2 로스0 원가', R2.parts[8].lossCost, 709200 * 0.17, 1e-6);
  near('P2 로스1 원가', R2.parts[9].lossCost, 709200 * 0.08, 1e-6);

  eq('P2 findings 8건', R2.findings.length, 8);
  eq('P2 findings levels', R2.findings.map(function (f) { return f.level; }).join(','), 'warn,warn,ok,warn,warn,info,info,info');
  ok('P2 f0 박리', !!findText(R2.findings, '실마진율 4.6% — 목표 28.0%보다 23.4%p 낮음 (박리)'));
  ok('P2 f1 로스', !!findText(R2.findings, '비식용 로스율 25.0% — 목표 20.0% 초과 (5.0%p)'));
  ok('P2 f2 수율', !!findText(R2.findings, '수율 합계 100.0% — 판매 75.0% + 로스 25.0%'));
  ok('P2 f3 가중평균', !!findText(R2.findings, '가중평균 판매가 11,800원/kg — kg당 목표 단가 15,635원/kg보다 3,835원 낮음'));
  ok('P2 f4 미달', !!findText(R2.findings, '목표 단가 미달 부위 5개 — 앞다리, 뒷다리, 돈갈비 외 2개'));
  ok('P2 f5 기여', !!findText(R2.findings, '매출 기여 1위 삼겹살 — 159,600원 (21.5%)'));
  ok('P2 f6 로스원가', !!findText(R2.findings, '로스에 묻히는 원가 177,300원 — 총 사입 원가의 25.0%'));
  eq('P2 로스 finding 금액', findText(R2.findings, '비식용 로스율 25.0%').amountText, '+5.0%p');

  var s2 = M.summaryText(R2);
  ok('P2 요약 실수익', s2.indexOf('실수익: +34,200원 · 실마진율 4.6% (목표 28.0%)') >= 0);
  ok('P2 요약 박리', s2.indexOf('(박리)') >= 0);
  ok('P2 요약 판정', s2.indexOf('[판정] 주의 — 실마진율 4.6% · 목표 28.0% 미달') >= 0);
  var c2 = M.csvText(R2);
  ok('P2 CSV 실수익', c2.indexOf('결과,실수익,,,,34200,실마진율 4.6% · 목표 28.0%') >= 0);
  ok('P2 CSV 로스 초과', c2.indexOf('결과,비식용 로스율,,,,25.0,% · 목표 20.0% 초과') >= 0);
  ok('P2 CSV 판정', c2.indexOf('판정,종합,,,,,"주의 — 실마진율 4.6% · 목표 28.0% 미달') >= 0);

  /* ── 4. 프리셋 3 — 한우 반마리 · 적자 위험 ── */
  var P3 = M.presetInput('hanwoo-half-bad');
  var R3 = M.compute(P3);
  var m3 = R3.metrics, v3 = R3.verdict;
  eq('P3 preset', P3.preset, 'hanwoo-half-bad');
  eq('P3 species', P3.species, 'hanwoo-half');
  eq('P3 carcassKg', P3.carcassKg, 185);
  eq('P3 parts 12행', P3.parts.length, 12);
  eq('P3 판매 행 10개', P3.parts.filter(function (p) { return p.kind === 'sale'; }).length, 10);
  eq('P3 verdict level', v3.level, 'bad');
  eq('P3 verdict label', v3.label, '적자 위험');
  eq('P3 verdict title', v3.title, '실수익 -320,350원 · 실마진율 -10.0%');
  eq('P3 verdict sub', v3.sub, '총 사입 원가 3,537,500원 > 예상 매출 3,217,150원 · 로스율 30.0%(목표 25.0% 초과) · 수율 합계 100.0%');
  eq('P3 reasons keys', keysOf(v3.reasons).join(','), 'deficit,margin-below,loss-over');
  eq('P3 reason0 level bad', v3.reasons[0].level, 'bad');
  ok('P3 reason0 text', v3.reasons[0].text.indexOf('총 사입 원가 3,537,500원 > 예상 매출 3,217,150원 — 320,350원 적자') >= 0);
  ok('P3 reason1 text', v3.reasons[1].text.indexOf('실마진율 -10.0% — 목표 30.0%보다 40.0%p 낮음') >= 0);
  ok('P3 reason2 text', v3.reasons[2].text.indexOf('비식용 로스율 30.0% — 목표 25.0% 초과 (5.0%p)') >= 0);
  eq('P3 지육 원가', m3.carcassCost, 3237500);
  eq('P3 총 사입 원가', m3.totalCost, 3537500);
  eq('P3 예상 총 매출', m3.totalRevenue, 3217150);
  eq('P3 실수익', m3.profit, -320350);
  near('P3 실마진율', m3.marginRate, -320350 / 3217150, 1e-12);
  near('P3 가중평균 판매가', m3.weightedAvgPrice, 3217150 / 129.5, 1e-9);
  near('P3 판매 정육', m3.totalSaleWeight, 129.5, 1e-9);
  near('P3 로스 중량', m3.totalLossWeight, 55.5, 1e-9);
  near('P3 로스율', m3.lossRate, 0.3, 1e-12);
  near('P3 로스 원가', m3.lossCost, 1061250, 1e-6);
  near('P3 kg당 손익분기', m3.costPerSaleKg, 3537500 / 129.5, 1e-9);
  near('P3 kg당 목표 단가', m3.targetPricePerKg, (3537500 / 129.5) / 0.7, 1e-9);
  near('P3 목표 도달 매출', m3.targetRevenue, 3537500 / 0.7, 1e-6);
  near('P3 목표 대비 매출', m3.revenueGapToTarget, 3217150 - 3537500 / 0.7, 1e-6);
  eq('P3 미달 부위 수', m3.belowTargetCount, 7);
  eq('P3 topPart', m3.topPart && m3.topPart.name, '등심');
  ok('P3 flags yieldSumOk', R3.flags.yieldSumOk === true);
  ok('P3 flags lossOver', R3.flags.lossOver === true);
  ok('P3 flags marginBelow', R3.flags.marginBelow === true);
  ok('P3 flags deficit', R3.flags.deficit === true);

  var p3exp = [
    ['등심', 14.8, 55000, 814000, true], ['채끝', 7.4, 48000, 355200, true], ['안심', 4.625, 40000, 185000, true],
    ['목심', 11.1, 28000, 310800, false], ['앞다리', 18.5, 15000, 277500, false], ['우둔', 14.8, 16000, 236800, false],
    ['설도', 11.1, 15000, 166500, false], ['양지', 18.5, 14000, 259000, false], ['사태', 11.1, 14000, 155400, false],
    ['갈비', 17.575, 26000, 456950, false]
  ];
  p3exp.forEach(function (e, i) {
    var p = R3.parts[i];
    eq('P3 part' + i + ' 이름', p.name, e[0]);
    near('P3 part' + i + ' 중량', p.weightKg, e[1], 1e-9);
    eq('P3 part' + i + ' 단가', p.pricePerKg, e[2]);
    eq('P3 part' + i + ' 매출', p.revenue, e[3]);
    eq('P3 part' + i + ' 목표 충족', p.meetsTarget, e[4]);
  });
  near('P3 로스0 중량', R3.parts[10].weightKg, 37, 1e-9);
  near('P3 로스1 중량', R3.parts[11].weightKg, 18.5, 1e-9);
  near('P3 로스0 원가', R3.parts[10].lossCost, 3537500 * 0.2, 1e-6);
  near('P3 로스1 원가', R3.parts[11].lossCost, 3537500 * 0.1, 1e-6);
  near('P3 sale 배분원가 합', R3.parts.filter(function (p) { return p.kind === 'sale'; }).reduce(function (a, p) { return a + p.costAllocated; }, 0), 3537500, 1e-4);

  eq('P3 findings 8건', R3.findings.length, 8);
  eq('P3 findings levels', R3.findings.map(function (f) { return f.level; }).join(','), 'bad,warn,ok,warn,warn,info,info,info');
  ok('P3 f0 적자', !!findText(R3.findings, '실마진율 -10.0% — 적자 320,350원'));
  ok('P3 f0 금액', findText(R3.findings, '실마진율 -10.0% — 적자').amountText === '-320,350원');
  ok('P3 f1 로스', !!findText(R3.findings, '비식용 로스율 30.0% — 목표 25.0% 초과 (5.0%p)'));
  ok('P3 f3 가중평균', !!findText(R3.findings, '가중평균 판매가 24,843원/kg — kg당 목표 단가 39,024원/kg보다 14,181원 낮음'));
  ok('P3 f4 미달', !!findText(R3.findings, '목표 단가 미달 부위 7개 — 목심, 앞다리, 우둔 외 4개'));
  ok('P3 f5 기여', !!findText(R3.findings, '매출 기여 1위 등심 — 814,000원 (25.3%)'));
  ok('P3 f6 로스원가', !!findText(R3.findings, '로스에 묻히는 원가 1,061,250원 — 총 사입 원가의 30.0%'));
  ok('P3 f7 목표매출', !!findText(R3.findings, '목표 마진 30.0% 도달 매출 5,053,571원 — 현재 매출 3,217,150원 (-1,836,421원)'));

  var s3 = M.summaryText(R3);
  ok('P3 요약 원가', s3.indexOf('총 사입 원가: 3,537,500원 (지육 3,237,500원 + 부대비용 300,000원)') >= 0);
  ok('P3 요약 실수익', s3.indexOf('실수익: -320,350원 · 실마진율 -10.0% (목표 30.0%)') >= 0);
  ok('P3 요약 판정', s3.indexOf('[판정] 적자 위험 — 실수익 -320,350원 · 실마진율 -10.0%') >= 0);
  var c3 = M.csvText(R3);
  eq('P3 CSV 25행', c3.split('\n').length, 25);
  ok('P3 CSV 지육 행', c3.indexOf('지육,한우 반마리 (1++~1등급),100,185,17500,3237500,"kg당 사입가 17,500원"') >= 0);
  ok('P3 CSV 실수익 음수', c3.indexOf('결과,실수익,,,,-320350,실마진율 -10.0% · 목표 30.0%') >= 0);
  ok('P3 CSV 로스율 초과', c3.indexOf('결과,비식용 로스율,,,,30.0,% · 목표 25.0% 초과') >= 0);
  ok('P3 CSV 판정', c3.indexOf('판정,종합,,,,,"적자 위험 — 실수익 -320,350원 · 실마진율 -10.0%') >= 0);
  ok('P3 CSV 로스 행', c3.indexOf('로스,뼈·비계·근막,20,37,0,0,"비식용 · 로스 원가 707,500원"') >= 0);

  /* ── 5. 정규화·불변성 ── */
  var N = M.normalize({ species: 'nope', carcassKg: '-5', pricePerKg: 'abc', extraCost: null, targetMarginPct: '', targetLossPct: undefined, parts: [{ name: '  삼겹  ', kind: 'sale', yieldPct: '10', pricePerKg: '1000' }, { name: '', kind: 'loss', yieldPct: 5, pricePerKg: 999 }] });
  eq('normalize species fallback', N.species, 'pork');
  eq('normalize carcass negative 0', N.carcassKg, 0);
  eq('normalize price abc 0', N.pricePerKg, 0);
  eq('normalize extra null 0', N.extraCost, 0);
  eq('normalize targetMargin default', N.targetMarginPct, 28);
  eq('normalize targetLoss default', N.targetLossPct, 20);
  eq('normalize name trim', N.parts[0].name, '삼겹');
  eq('normalize empty name', N.parts[1].name, '부위 2');
  eq('normalize loss price 0', N.parts[1].pricePerKg, 0);
  eq('normalize yield string', N.parts[0].yieldPct, 10);
  eq('normalize kind default', M.normalize({ parts: [{ name: 'x', yieldPct: 100 }] }).parts[0].kind, 'sale');
  eq('normalize parts 없음→빈배열', M.normalize({}).parts.length, 0);
  eq('normalize targetMargin 상한 95', M.normalize({ targetMarginPct: 120 }).targetMarginPct, 95);
  eq('normalize targetLoss 상한 100', M.normalize({ targetLossPct: 150 }).targetLossPct, 100);
  eq('normalize targetMargin 음수 0', M.normalize({ targetMarginPct: -3 }).targetMarginPct, 0);

  var rawMut = simpleInput();
  var before = JSON.stringify(rawMut);
  M.compute(rawMut);
  eq('compute 입력 불변', JSON.stringify(rawMut), before);
  var p1copy = JSON.stringify(P1);
  M.compute(P1);
  eq('presetInput 불변', JSON.stringify(P1), p1copy);
  var R1b = M.compute(P1);
  eq('두 번 계산 동일 수익', R1b.metrics.profit, R1.metrics.profit);
  eq('두 번 계산 동일 판정', R1b.verdict.title, R1.verdict.title);

  M.PRESETS.forEach(function (p) {
    var r = M.compute(M.presetInput(p.id));
    var m = r.metrics;
    var wsum = r.parts.reduce(function (a, x) { return a + x.weightKg; }, 0);
    near('불변식 ' + p.id + ' 중량 합', wsum, m.carcassKg * m.yieldSum / 100, 1e-6);
    near('불변식 ' + p.id + ' 판매 배분 합', r.parts.filter(function (x) { return x.kind === 'sale'; }).reduce(function (a, x) { return a + x.costAllocated; }, 0), m.totalCost, 1e-4);
    near('불변식 ' + p.id + ' 매출 합', r.parts.reduce(function (a, x) { return a + x.revenue; }, 0), m.totalRevenue, 1e-6);
    near('불변식 ' + p.id + ' 로스원가 합', r.parts.filter(function (x) { return x.kind === 'loss'; }).reduce(function (a, x) { return a + x.lossCost; }, 0), m.lossCost, 1e-4);
    near('불변식 ' + p.id + ' 실수익', m.totalRevenue - m.totalCost, m.profit, 1e-9);
    ok('불변식 ' + p.id + ' findings 6건 이상', r.findings.length >= 6, r.findings.length);
    ok('불변식 ' + p.id + ' 요약 300자 이상', M.summaryText(r).length > 300, M.summaryText(r).length);
    ok('불변식 ' + p.id + ' CSV 헤더', M.csvText(r).split('\n')[0] === '구분,항목,수율(%),중량(kg),단가(원),금액(원),비고');
    ok('불변식 ' + p.id + ' 판매 부위 손익분기 동일', r.parts.filter(function (x) { return x.kind === 'sale'; }).every(function (x) { return Math.abs(x.breakEvenPrice - m.costPerSaleKg) < 1e-6; }));
    ok('불변식 ' + p.id + ' 목표단가 공식', r.parts.filter(function (x) { return x.kind === 'sale'; }).every(function (x) { return Math.abs(x.targetPrice - x.breakEvenPrice / (1 - m.targetMarginRate)) < 1e-6; }));
  });
  eq('프리셋 3종 판정 서로 다름', M.PRESETS.map(function (p) { return M.compute(M.presetInput(p.id)).verdict.label; }).join(','), '적정,주의,적자 위험');
  ok('프리셋 note 모두 있음', M.PRESETS.every(function (p) { return typeof p.note === 'string' && p.note.length > 10; }));
  eq('presetById unknown null', M.presetById('nope'), null);
  eq('presetInput unknown null', M.presetInput('nope'), null);

  /* ── 6. 경계값 ── */
  var R0 = M.compute(simpleInput({ carcassKg: 0 }));
  eq('경계 carcass 0 level', R0.verdict.level, 'none');
  eq('경계 carcass 0 label', R0.verdict.label, '입력 대기');
  ok('경계 carcass 0 title', R0.verdict.title.indexOf('지육 중량') >= 0, R0.verdict.title);
  ok('경계 carcass 0 finding', R0.findings.length >= 1 && R0.findings[0].level === 'warn');
  ok('경계 carcass 0 flags', R0.flags.carcassValid === false);

  var R0b = M.compute(simpleInput({ pricePerKg: 0, extraCost: 0 }));
  eq('경계 cost 0 level', R0b.verdict.level, 'none');
  ok('경계 cost 0 title', R0b.verdict.title.indexOf('kg당 사입가') >= 0, R0b.verdict.title);
  ok('경계 cost 0 flags', R0b.flags.costValid === false);

  var R0c = M.compute(simpleInput({ pricePerKg: 0, extraCost: 10000, parts: [{ name: '판매A', kind: 'sale', yieldPct: 100, pricePerKg: 0 }] }));
  eq('경계 매출 0 level', R0c.verdict.level, 'bad');
  eq('경계 매출 0 실마진율', R0c.metrics.marginRate, -1);
  eq('경계 매출 0 실수익', R0c.metrics.profit, -10000);
  ok('경계 매출 0 flags deficit', R0c.flags.deficit === true);

  var Rbase = M.compute(simpleInput());
  eq('경계 기본 적정', Rbase.verdict.label, '적정');
  eq('경계 기본 총 원가', Rbase.metrics.totalCost, 100000);
  eq('경계 기본 매출', Rbase.metrics.totalRevenue, 125000);
  eq('경계 기본 실수익', Rbase.metrics.profit, 25000);
  near('경계 기본 실마진율', Rbase.metrics.marginRate, 0.2, 1e-12);
  near('경계 기본 손익분기', Rbase.metrics.costPerSaleKg, 1000, 1e-9);
  near('경계 기본 목표 단가', Rbase.metrics.targetPricePerKg, 1250, 1e-9);
  eq('경계 기본 part0 목표 충족', Rbase.parts[0].meetsTarget, true);
  eq('경계 기본 미달 수', Rbase.metrics.belowTargetCount, 0);

  var Rexact = M.compute(simpleInput({ targetMarginPct: 20, parts: [{ name: '판매A', kind: 'sale', yieldPct: 100, pricePerKg: 1250 }] }));
  eq('경계 목표=실마진율 적정', Rexact.verdict.label, '적정');
  near('경계 목표=실마진율 목표단가=단가', Rexact.metrics.targetPricePerKg, 1250, 1e-9);
  eq('경계 목표=단가 meetsTarget', Rexact.parts[0].meetsTarget, true);
  var Rover = M.compute(simpleInput({ targetMarginPct: 20.1, parts: [{ name: '판매A', kind: 'sale', yieldPct: 100, pricePerKg: 1250 }] }));
  eq('경계 목표 20.1 warn', Rover.verdict.label, '주의');
  var Rbelow = M.compute(simpleInput({ targetMarginPct: 20, parts: [{ name: '판매A', kind: 'sale', yieldPct: 100, pricePerKg: 1249.99 }] }));
  eq('경계 단가 1249.99 미달', Rbelow.parts[0].meetsTarget, false);
  eq('경계 단가 1249.99 warn', Rbelow.verdict.label, '주의');

  var lossParts = [{ name: '판매A', kind: 'sale', yieldPct: 80, pricePerKg: 1562.5 }, { name: '로스A', kind: 'loss', yieldPct: 20, pricePerKg: 0 }];
  var RlossEq = M.compute(simpleInput({ targetLossPct: 20, parts: lossParts }));
  ok('경계 로스 목표 동일 통과', RlossEq.flags.lossOver === false && RlossEq.verdict.label === '적정', RlossEq.verdict.title);
  var RlossOver = M.compute(simpleInput({ targetLossPct: 19.9, parts: lossParts }));
  ok('경계 로스 목표 19.9 초과', RlossOver.flags.lossOver === true && RlossOver.verdict.label === '주의');
  eq('경계 로스 초과 title', RlossOver.verdict.title, '로스율 20.0% · 목표 19.9% 초과');

  function yieldVariant(saleY, lossY) {
    return withParts([{ name: '판매A', kind: 'sale', yieldPct: saleY, pricePerKg: 1600 }, { name: '로스A', kind: 'loss', yieldPct: lossY, pricePerKg: 0 }]);
  }
  var Ry10004 = M.compute(yieldVariant(80.04, 20));
  ok('경계 수율 100.04 정상', Ry10004.flags.yieldSumOk === true && Ry10004.flags.yieldOver === false);
  var Ry10005 = M.compute(yieldVariant(80.05, 20));
  ok('경계 수율 100.05 정상(허용오차)', Ry10005.flags.yieldSumOk === true, 'sum=' + Ry10005.metrics.yieldSum);
  var Ry10006 = M.compute(yieldVariant(80.06, 20));
  ok('경계 수율 100.06 과대', Ry10006.flags.yieldOver === true && Ry10006.verdict.label === '주의');
  ok('경계 수율 100.06 title', Ry10006.verdict.title === '수율 합계 100.1% · 100% 초과(과대)', Ry10006.verdict.title);
  var Ry9996 = M.compute(yieldVariant(79.96, 20));
  ok('경계 수율 99.96 정상', Ry9996.flags.yieldSumOk === true && Ry9996.flags.yieldUnder === false);
  var Ry9994 = M.compute(yieldVariant(79.94, 20));
  ok('경계 수율 99.94 부족', Ry9994.flags.yieldUnder === true && Ry9994.verdict.label === '주의');
  ok('경계 수율 99.94 title', Ry9994.verdict.title === '수율 합계 99.9% · 100% 미만(부족)', Ry9994.verdict.title);

  var RnegYield = M.compute(withParts([{ name: '판매A', kind: 'sale', yieldPct: -5, pricePerKg: 1250 }, { name: '로스A', kind: 'loss', yieldPct: 100, pricePerKg: 0 }]));
  ok('경계 음수 수율 보정', RnegYield.input.parts[0].yieldPct === 0 && !!findKey(RnegYield.warnings, 'yield-negative-0'));
  ok('경계 음수 수율 경고문', findKey(RnegYield.warnings, 'yield-negative-0').text.indexOf('"판매A" 수율이 음수라 0%로 보정했습니다') >= 0);
  ok('경계 음수 수율 finding', !!findText(RnegYield.findings, '수율이 음수라 0%로 보정했습니다'));

  var RnegPrice = M.compute(withParts([{ name: '판매A', kind: 'sale', yieldPct: 100, pricePerKg: -100 }]));
  ok('경계 음수 판매가 보정', RnegPrice.input.parts[0].pricePerKg === 0 && !!findKey(RnegPrice.warnings, 'part-price-negative-0'));
  ok('경계 음수 판매가 매출 0', RnegPrice.metrics.totalRevenue === 0 && RnegPrice.verdict.label === '적자 위험');

  var RnegInputs = M.compute(simpleInput({ carcassKg: -10, pricePerKg: -1, extraCost: -100 }));
  ok('경계 음수 지육 경고', !!findKey(RnegInputs.warnings, 'carcass-negative'));
  ok('경계 음수 사입가 경고', !!findKey(RnegInputs.warnings, 'price-negative'));
  ok('경계 음수 부대비용 경고', !!findKey(RnegInputs.warnings, 'extra-negative'));
  eq('경계 음수 모두 보정', RnegInputs.input.carcassKg + RnegInputs.input.pricePerKg + RnegInputs.input.extraCost, 0);
  eq('경계 음수 level none', RnegInputs.verdict.level, 'none');

  var RmarginClamp = M.compute(simpleInput({ targetMarginPct: 120 }));
  ok('경계 목표마진 120 보정', RmarginClamp.input.targetMarginPct === 95 && !!findKey(RmarginClamp.warnings, 'margin-clamp'));
  ok('경계 목표마진 120 경고문', findKey(RmarginClamp.warnings, 'margin-clamp').text.indexOf('95%로 보정했습니다') >= 0);
  var RmarginNeg = M.compute(simpleInput({ targetMarginPct: -1 }));
  ok('경계 목표마진 음수 보정', RmarginNeg.input.targetMarginPct === 0 && !!findKey(RmarginNeg.warnings, 'margin-under'));
  var RlossClamp = M.compute(simpleInput({ targetLossPct: 150 }));
  ok('경계 목표로스 150 보정', RlossClamp.input.targetLossPct === 100 && !!findKey(RlossClamp.warnings, 'loss-clamp'));
  var RlossNeg = M.compute(simpleInput({ targetLossPct: -2 }));
  ok('경계 목표로스 음수 보정', RlossNeg.input.targetLossPct === 0 && !!findKey(RlossNeg.warnings, 'loss-under'));

  var Rmargin0 = M.compute(simpleInput({ targetMarginPct: 0 }));
  ok('경계 목표마진 0 목표단가=손익분기', Math.abs(Rmargin0.metrics.targetPricePerKg - Rmargin0.metrics.costPerSaleKg) < 1e-9);
  ok('경계 목표마진 0 적정', Rmargin0.verdict.label === '적정');

  var Rprofit0 = M.compute(simpleInput({ targetMarginPct: 0, parts: [{ name: '판매A', kind: 'sale', yieldPct: 100, pricePerKg: 1000 }] }));
  eq('경계 실수익 0', Rprofit0.metrics.profit, 0);
  ok('경계 실수익 0 deficit 아님', Rprofit0.flags.deficit === false);
  eq('경계 실수익 0 목표0 적정', Rprofit0.verdict.label, '적정');

  var RallZero = M.compute(withParts([{ name: '로스A', kind: 'loss', yieldPct: 100, pricePerKg: 0 }]));
  ok('경계 판매 0 로스만', RallZero.flags.hasSaleRows === false && RallZero.metrics.totalRevenue === 0 && RallZero.verdict.label === '적자 위험');
  ok('경계 판매 0 finding', !!findText(RallZero.findings, '판매 부위가 없습니다'));
  ok('경계 판매 0 title', RallZero.verdict.title.indexOf('실수익 -100,000원') >= 0, RallZero.verdict.title);

  var RzeroPrice = M.compute(withParts([{ name: '판매A', kind: 'sale', yieldPct: 80, pricePerKg: 0 }, { name: '로스A', kind: 'loss', yieldPct: 20, pricePerKg: 0 }]));
  ok('경계 판매가 0원 부위 flag', RzeroPrice.flags.zeroPriceCount === 1);
  ok('경계 판매가 0원 finding', !!findText(RzeroPrice.findings, '판매가 0원 부위 1개 — 판매A'));
  ok('경계 판매가 0원 reason', !!findKey(RzeroPrice.verdict.reasons, 'zero-price'));

  var RnoParts = M.compute(simpleInput({ parts: [] }));
  ok('경계 부위 0행 경고', !!findKey(RnoParts.warnings, 'no-parts'));
  ok('경계 부위 0행 finding', !!findText(RnoParts.findings, '부위 행이 없습니다 — 판매 부위를 추가하세요'));

  var Rnan = M.compute(simpleInput({ carcassKg: 'abc', pricePerKg: '1,000', extraCost: '5,000' }));
  ok('경계 문자열 숫자 해석', Rnan.input.carcassKg === 0 && Rnan.input.pricePerKg === 1000 && Rnan.input.extraCost === 5000);

  /* ── 7. 수율 불일치·경고 ── */
  var P1over = M.presetInput('pork-ok');
  P1over.parts[8].yieldPct = 20; /* 뼈 15→20 → 합계 105 */
  var R1over = M.compute(P1over);
  near('수율과대 합계', R1over.metrics.yieldSum, 105, 1e-9);
  ok('수율과대 flag', R1over.flags.yieldOver === true && R1over.flags.yieldSumOk === false);
  ok('수율과대 verdict 주의', R1over.verdict.label === '주의');
  ok('수율과대 reason', !!findKey(R1over.verdict.reasons, 'yield-over'));
  ok('수율과대 reason text', findKey(R1over.verdict.reasons, 'yield-over').text.indexOf('수율 합계 105.0% — 100%보다 5.0%p 과대 입력') >= 0);
  ok('수율과대 finding', !!findText(R1over.findings, '수율 합계 105.0% — 100%보다 5.0%p 과대'));
  ok('수율과대 finding detail', !!findText(R1over.findings, '지육보다 많은 중량(92.4kg)이 계산됩니다'));
  eq('수율과대 title', R1over.verdict.title, '로스율 25.0% · 목표 20.0% 초과');
  ok('수율과대 로스도 초과', R1over.flags.lossOver === true);
  ok('수율과대 마진은 목표 달성', R1over.flags.marginBelow === false);

  var P1under = M.presetInput('pork-ok');
  P1under.parts = P1under.parts.filter(function (p) { return p.name !== '드립·폐기 로스'; }); /* 합계 95 */
  var R1under = M.compute(P1under);
  near('수율부족 합계', R1under.metrics.yieldSum, 95, 1e-9);
  ok('수율부족 flag', R1under.flags.yieldUnder === true);
  ok('수율부족 verdict 주의', R1under.verdict.label === '주의');
  ok('수율부족 reason', !!findKey(R1under.verdict.reasons, 'yield-under'));
  ok('수율부족 reason text', findKey(R1under.verdict.reasons, 'yield-under').text.indexOf('수율 합계 95.0% — 100%보다 5.0%p 부족 입력') >= 0);
  ok('수율부족 finding', !!findText(R1under.findings, '수율 합계 95.0% — 100%보다 5.0%p 부족'));
  ok('수율부족 finding detail', !!findText(R1under.findings, '빠진 5.0%p(4.4kg)는 누락·정형 잔여로 남습니다'));
  ok('수율부족 title', R1under.verdict.title.indexOf('수율 합계 95.0% · 100% 미만(부족)') >= 0, R1under.verdict.title);

  var P1saleOver = M.presetInput('pork-ok');
  P1saleOver.parts[0].yieldPct = 12; /* 삼겹 11→12 → 합계 101, 로스 20 그대로 */
  var R1saleOver = M.compute(P1saleOver);
  ok('판매수율 과대 flag', R1saleOver.flags.yieldOver === true && R1saleOver.flags.lossOver === false && R1saleOver.flags.marginBelow === false);
  eq('판매수율 과대 verdict 주의', R1saleOver.verdict.label, '주의');
  eq('판매수율 과대 title', R1saleOver.verdict.title, '수율 합계 101.0% · 100% 초과(과대)');
  ok('판매수율 과대 reason', !!findKey(R1saleOver.verdict.reasons, 'yield-over'));

  var P1lossTarget = M.presetInput('pork-ok');
  P1lossTarget.targetLossPct = 15; /* 로스 20 > 목표 15, 마진은 그대로 30.7 */
  var R1lossTarget = M.compute(P1lossTarget);
  ok('로스 목표초과만 flag', R1lossTarget.flags.lossOver === true && R1lossTarget.flags.marginBelow === false && R1lossTarget.flags.yieldSumOk === true);
  eq('로스 목표초과만 title', R1lossTarget.verdict.title, '로스율 20.0% · 목표 15.0% 초과');
  eq('로스 목표초과만 verdict 주의', R1lossTarget.verdict.label, '주의');

  /* ── 8. 축종 템플릿 ── */
  var tplExp = { 'pork': '적정', 'hanwoo': '적정', 'hanwoo-half': '적자 위험', 'import-pork': '적정', 'partial': '적정' };
  M.SPECIES.forEach(function (s) {
    var t = M.speciesTemplate(s.id);
    eq('템플릿 ' + s.id + ' species', t.species, s.id);
    eq('템플릿 ' + s.id + ' preset null', t.preset, null);
    ok('템플릿 ' + s.id + ' 부위 2개 이상', t.parts.length >= 2, t.parts.length);
    near('템플릿 ' + s.id + ' 수율 합계 100', M.compute(t).metrics.yieldSum, 100, 1e-9);
    var r = M.compute(t);
    eq('템플릿 ' + s.id + ' 판정', r.verdict.label, tplExp[s.id]);
    ok('템플릿 ' + s.id + ' 판매 부위 있음', r.flags.hasSaleRows === true);
    ok('템플릿 ' + s.id + ' 로스 부위 있음', r.parts.some(function (p) { return p.kind === 'loss'; }));
  });
  near('템플릿 hanwoo 실마진율', M.compute(M.speciesTemplate('hanwoo')).metrics.marginRate, 2163200 / 9118200, 1e-12);
  near('템플릿 hanwoo 총 원가', M.compute(M.speciesTemplate('hanwoo')).metrics.totalCost, 6955000, 1e-9);
  eq('템플릿 hanwoo 지육 390', M.speciesTemplate('hanwoo').carcassKg, 390);
  eq('템플릿 hanwoo 목표마진 22', M.speciesTemplate('hanwoo').targetMarginPct, 22);
  near('템플릿 import-pork 실마진율', M.compute(M.speciesTemplate('import-pork')).metrics.marginRate, 0.22517058377558757, 1e-12);
  near('템플릿 partial 실마진율', M.compute(M.speciesTemplate('partial')).metrics.marginRate, 0.2546583850931677, 1e-12);
  eq('템플릿 unknown → pork', M.speciesTemplate('unknown').species, 'pork');
  eq('템플릿 pork = 프리셋1 종류', M.speciesTemplate('pork').carcassKg, M.presetInput('pork-ok').carcassKg);
  eq('템플릿 hanwoo-half = 프리셋3 종류', M.speciesTemplate('hanwoo-half').species, M.presetInput('hanwoo-half-bad').species);

  /* ── 9. 난수 불변식 (결정적 LCG) ── */
  var seed = 20261224;
  function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
  for (var tt = 0; tt < 8; tt++) {
    var kg = 20 + Math.floor(rnd() * 400);
    var ppk = 3000 + Math.floor(rnd() * 15000);
    var extra = Math.floor(rnd() * 300000);
    var targetM = Math.floor(rnd() * 45);
    var targetL = Math.floor(rnd() * 40);
    var rows = [];
    var remaining = 100;
    var nSale = 2 + Math.floor(rnd() * 5);
    for (var i = 0; i < nSale; i++) {
      var y = i === nSale - 1 ? remaining - Math.floor(rnd() * 10) : Math.max(1, Math.floor(rnd() * (remaining / (nSale - i))));
      if (y > remaining) y = remaining;
      remaining -= y;
      rows.push({ name: '부위' + i, kind: 'sale', yieldPct: y, pricePerKg: 5000 + Math.floor(rnd() * 50000) });
    }
    if (remaining > 0) rows.push({ name: '로스', kind: 'loss', yieldPct: remaining, pricePerKg: 0 });
    var rr = M.compute(simpleInput({ carcassKg: kg, pricePerKg: ppk, extraCost: extra, targetMarginPct: targetM, targetLossPct: targetL, parts: rows }));
    near('난수' + tt + ' 수율 합 100', rr.metrics.yieldSum, 100, 1e-9);
    near('난수' + tt + ' 중량 합', rr.parts.reduce(function (a, x) { return a + x.weightKg; }, 0), kg, 1e-6);
    near('난수' + tt + ' 원가', rr.metrics.totalCost, Math.round(kg * ppk) + extra, 1e-9);
    near('난수' + tt + ' 실수익 정의', rr.metrics.totalRevenue - rr.metrics.totalCost, rr.metrics.profit, 1e-9);
    ok('난수' + tt + ' verdict 존재', ['ok', 'warn', 'bad'].indexOf(rr.verdict.level) >= 0, rr.verdict.level);
    ok('난수' + tt + ' reasons 있음', rr.verdict.reasons.length >= 1);
    ok('난수' + tt + ' findings 6건 이상', rr.findings.length >= 6);
    ok('난수' + tt + ' CSV 줄 수', M.csvText(rr).split('\n').length === 1 + 2 + rows.length + 2 + 6 + 1 + 1);
    ok('난수' + tt + ' 요약 비어있지 않음', M.summaryText(rr).length > 250);
  }

})();
