/* BakeryCost Calc 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__bccTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var M = window.BCC;
  var T = window.__bccTests = [];
  var TODAY = '2026-12-25';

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
  function chan(res, id) {
    for (var i = 0; i < res.channels.length; i++) if (res.channels[i].id === id) return res.channels[i];
    return null;
  }
  function baseInput(extra) {
    var d = {
      preset: null, today: TODAY, recipeName: '테스트빵',
      scaleMode: 'flour', targetFlourG: 1000, targetPieces: 10, doughPerPieceG: 100,
      mixLossPct: 0, bakeLossPct: 0, defectPct: 0,
      storePrice: 1000, storeCardFeePct: 0,
      deliveryPrice: 1000, deliveryCommissionPct: 0, deliveryPaymentFeePct: 0,
      deliveryBurdenPerOrder: 0, avgPiecesPerOrder: 1,
      wholesalePrice: 1000, wholesaleDeliveryPerPiece: 0,
      packagingPerPiece: 0, laborCostBatch: 0,
      targetMarginPct: 30, targetFoodCostPct: 35, targetDefectPct: 5,
      activeChannel: 'store',
      ingredients: [
        { name: '밀가루', kind: 'flour', bakersPct: 100, pricePerKg: 1000 },
        { name: '물', kind: 'water', bakersPct: 60, pricePerKg: 0 }
      ]
    };
    if (extra) Object.keys(extra).forEach(function (k) { d[k] = extra[k]; });
    return d;
  }
  function withIng(ings, extra) { return baseInput(Object.assign({ ingredients: ings }, extra || {})); }

  /* ── 1. 유틸·상수 ── */
  eq('VERSION', M.VERSION, '1.0.0');
  eq('FLOUR_TOL', M.FLOUR_TOL, 0.05);
  eq('DEFAULT_TARGET_MARGIN', M.DEFAULT_TARGET_MARGIN, 30);
  eq('DEFAULT_TARGET_FOOD_COST', M.DEFAULT_TARGET_FOOD_COST, 35);
  eq('DEFAULT_TARGET_DEFECT', M.DEFAULT_TARGET_DEFECT, 5);
  eq('MAX_TARGET_MARGIN', M.MAX_TARGET_MARGIN, 95);
  eq('MAX_SLOTS', M.MAX_SLOTS, 8);
  eq('MAX_ING_ROWS', M.MAX_ING_ROWS, 40);
  eq('프리셋 3종', M.PRESETS.length, 3);
  eq('SCALE_MODES 2종', M.SCALE_MODES.length, 2);
  eq('ING_KINDS 3종', M.ING_KINDS.length, 3);
  eq('CHANNELS 3종', M.CHANNELS.length, 3);
  eq('ING_KIND_MAP flour', M.ING_KIND_MAP.flour, '밀가루');
  eq('ING_KIND_MAP water', M.ING_KIND_MAP.water, '물·수분');
  eq('ING_KIND_MAP other', M.ING_KIND_MAP.other, '기타');
  eq('channelById store', M.channelById('store').label, '매장 직판');
  eq('channelById delivery', M.channelById('delivery').label, '배달앱');
  eq('channelById wholesale', M.channelById('wholesale').label, '카페 도매납품');
  eq('channelById unknown null', M.channelById('nope'), null);
  eq('channelLabel delivery', M.channelLabel('delivery'), '배달앱');
  eq('presetById unknown null', M.presetById('nope'), null);
  eq('preset id 1', M.PRESETS[0].id, 'saltbread-ok');
  eq('preset id 2', M.PRESETS[1].id, 'croissant-warn');
  eq('preset id 3', M.PRESETS[2].id, 'financier-bad');
  eq('preset label 1', M.PRESETS[0].label, '소금빵 (적정)');
  eq('preset label 2', M.PRESETS[1].label, '크루아상 (주의)');
  eq('preset label 3', M.PRESETS[2].label, '휘낭시에 도매납품 (적자 위험)');
  eq('presetInput unknown null', M.presetInput('nope'), null);
  eq('SCALE_MODE_MAP flour', M.SCALE_MODE_MAP.flour.short, '밀가루 기준');
  eq('SCALE_MODE_MAP piece', M.SCALE_MODE_MAP.piece.short, '개수 기준');

  eq('num 문자열', M.num('1234'), 1234);
  eq('num 콤마', M.num('1,234'), 1234);
  eq('num 공백·문자', M.num(' 12a3 '), 123);
  eq('num 빈값', M.num(''), 0);
  eq('num null', M.num(null), 0);
  eq('num NaN', M.num(NaN), 0);
  eq('num Infinity', M.num(Infinity), 0);
  eq('num 소수', M.num('12.5'), 12.5);
  eq('max0 음수', M.max0(-5), 0);
  eq('max0 문자열', M.max0('7'), 7);
  eq('clamp 하한', M.clamp(-1, 0, 10), 0);
  eq('clamp 상한', M.clamp(99, 0, 10), 10);
  eq('round 반올림', M.round(2.5), 3);
  eq('round 음수 반올림', M.round(-2.5), -3);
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
  eq('csvCell 일반', M.csvCell('강력분'), '강력분');
  eq('csvCell 콤마', M.csvCell('7,100원'), '"7,100원"');
  eq('csvCell 따옴표', M.csvCell('a"b'), '"a""b"');
  eq('csvCell 줄바꿈', M.csvCell('a\nb'), '"a\nb"');
  eq('csvCell null', M.csvCell(null), '');

  /* ── 2. 프리셋 1 — 소금빵 (적정) ── */
  var P1 = M.presetInput('saltbread-ok');
  var R1 = M.compute(P1);
  var m1 = R1.metrics, v1 = R1.verdict;
  eq('P1 preset', P1.preset, 'saltbread-ok');
  eq('P1 recipeName', P1.recipeName, '소금빵');
  eq('P1 scaleMode', P1.scaleMode, 'flour');
  eq('P1 targetFlourG', P1.targetFlourG, 3000);
  eq('P1 doughPerPieceG', P1.doughPerPieceG, 55);
  eq('P1 mixLossPct', P1.mixLossPct, 2);
  eq('P1 bakeLossPct', P1.bakeLossPct, 12);
  eq('P1 defectPct', P1.defectPct, 3);
  eq('P1 storePrice', P1.storePrice, 2100);
  eq('P1 storeCardFeePct', P1.storeCardFeePct, 1.5);
  eq('P1 activeChannel', P1.activeChannel, 'store');
  eq('P1 targetMarginPct', P1.targetMarginPct, 30);
  eq('P1 targetFoodCostPct', P1.targetFoodCostPct, 35);
  eq('P1 targetDefectPct', P1.targetDefectPct, 5);
  eq('P1 재료 7종', P1.ingredients.length, 7);
  eq('P1 밀가루 행 1개', P1.ingredients.filter(function (r) { return r.kind === 'flour'; }).length, 1);
  eq('P1 수분 행 1개', P1.ingredients.filter(function (r) { return r.kind === 'water'; }).length, 1);
  eq('P1 warnings 0', R1.warnings.length, 0);
  eq('P1 verdict level', v1.level, 'ok');
  eq('P1 verdict label', v1.label, '적정');
  eq('P1 verdict title', v1.title, '마진율 66.0% · 목표 30.0% 이상 달성');
  eq('P1 verdict sub', v1.sub, '개당 순마진 +1,386원 · 원가율 32.5% · 배치 순이익 +134,473원 · 매장 직판');
  eq('P1 reasons 4건', v1.reasons.length, 4);
  ok('P1 reasons margin-ok', !!findKey(v1.reasons, 'margin-ok'));
  ok('P1 reasons food-ok', !!findKey(v1.reasons, 'food-ok'));
  ok('P1 reasons defect-ok', !!findKey(v1.reasons, 'defect-ok'));
  ok('P1 reasons flour-ok', !!findKey(v1.reasons, 'flour-ok'));
  eq('P1 reason margin-ok 문구', findKey(v1.reasons, 'margin-ok').text, '마진율 66.0% — 목표 30.0% 이상 달성 (+36.0%p)');
  eq('P1 reason food-ok 문구', findKey(v1.reasons, 'food-ok').text, '재료 원가율 4.2% — 목표 35.0% 이내');
  eq('P1 reason defect-ok 문구', findKey(v1.reasons, 'defect-ok').text, '불량·폐기율 4.0% — 목표 5.0% 이내');
  eq('P1 reason flour-ok 문구', findKey(v1.reasons, 'flour-ok').text, '밀가루 배합비 합계 100.0% — 정상');
  eq('P1 flourInputG', m1.flourInputG, 3000);
  eq('P1 totalFlourG', m1.totalFlourG, 3000);
  near('P1 flourSumPct', m1.flourSumPct, 100, 1e-9);
  near('P1 waterSumPct', m1.waterSumPct, 68, 1e-9);
  near('P1 totalBakersPct', m1.totalBakersPct, 189.2, 1e-9);
  near('P1 hydrationPct', m1.hydrationPct, 68, 1e-9);
  near('P1 totalDoughG', m1.totalDoughG, 5676, 1e-9);
  near('P1 usableDoughG', m1.usableDoughG, 5562.48, 1e-9);
  eq('P1 pieces', m1.pieces, 101);
  eq('P1 sellablePieces', m1.sellablePieces, 97);
  eq('P1 wastePieces', m1.wastePieces, 4);
  near('P1 actualWasteRate', m1.actualWasteRate, 4 / 101, 1e-12);
  near('P1 bakedPieceWeightG', m1.bakedPieceWeightG, 48.4, 1e-9);
  near('P1 totalBakedWeightG', m1.totalBakedWeightG, 4888.4, 1e-9);
  near('P1 sellableWeightG', m1.sellableWeightG, 4694.8, 1e-9);
  near('P1 wasteWeightG', m1.wasteWeightG, 193.6, 1e-9);
  near('P1 bakeLossWeightG', m1.bakeLossWeightG, 674.08, 1e-9);
  eq('P1 ingredientCost', m1.ingredientCost, 8472);
  near('P1 totalGrams', m1.totalGrams, 5676, 1e-9);
  near('P1 materialCostPerPiece', m1.materialCostPerPiece, 8472 / 97, 1e-12);
  eq('P1 packagingCostTotal', m1.packagingCostTotal, 9700);
  near('P1 packagingPerPiece', m1.packagingPerPiece, 100, 1e-9);
  near('P1 laborPerPiece', m1.laborPerPiece, 48000 / 97, 1e-12);
  near('P1 baseCostPerPiece', m1.baseCostPerPiece, 66172 / 97, 1e-12);
  eq('P1 totalCostBatch', m1.totalCostBatch, 66172);
  eq('P1 wasteCost', m1.wasteCost, 336);
  eq('P1 mixLossCost', m1.mixLossCost, 169);
  near('P1 price', m1.price, 2100, 1e-9);
  near('P1 feePerPiece', m1.feePerPiece, 31.5, 1e-9);
  near('P1 netProfitPerPiece', m1.netProfitPerPiece, 2100 - 66172 / 97 - 31.5, 1e-9);
  near('P1 netMarginRate', m1.netMarginRate, 0.6601497299950909, 1e-12);
  near('P1 costRate', m1.costRate, 0.3248502700049092, 1e-12);
  near('P1 foodCostRate', m1.foodCostRate, 0.04159057437407953, 1e-12);
  eq('P1 batchProfit', m1.batchProfit, 134473);
  eq('P1 breakEvenPieces', m1.breakEvenPieces, 32);
  near('P1 breakEvenRaw', m1.breakEvenRaw, 66172 / (2100 - 31.5), 1e-9);
  near('P1 breakEvenShare', m1.breakEvenShare, 32 / 97, 1e-12);
  ok('P1 feasible true', m1.feasible === true);
  eq('P1 activeChannel', m1.activeChannel, 'store');
  eq('P1 activeChannelLabel', m1.activeChannelLabel, '매장 직판');
  ok('P1 flags flourSumOk', R1.flags.flourSumOk === true);
  ok('P1 flags marginBelow false', R1.flags.marginBelow === false);
  ok('P1 flags foodCostOver false', R1.flags.foodCostOver === false);
  ok('P1 flags defectOver false', R1.flags.defectOver === false);
  ok('P1 flags deficit false', R1.flags.deficit === false);
  ok('P1 flags zeroCostCount 0', R1.flags.zeroCostCount === 0);
  eq('P1 topIng', m1.topIng && m1.topIng.name, '무염 버터');
  eq('P1 secondIng', m1.secondIng && m1.secondIng.name, '강력분');
  near('P1 topIng share', m1.topIng.costShare, 4320 / 8472, 1e-12);
  eq('P1 bestChannel', m1.bestChannel.id, 'store');

  var p1exp = [
    ['강력분', 'flour', 100, 3000, 1100, 3300],
    ['물', 'water', 68, 2040, 0, 0],
    ['소금', 'other', 2, 60, 1000, 60],
    ['설탕', 'other', 4, 120, 1200, 144],
    ['인스턴트 이스트', 'other', 1.2, 36, 8000, 288],
    ['무염 버터', 'other', 12, 360, 12000, 4320],
    ['탈지분유', 'other', 2, 60, 6000, 360]
  ];
  p1exp.forEach(function (e, i) {
    var r = R1.ingredients[i];
    ok('P1 재료 ' + (i + 1) + ' ' + e[0], r.name === e[0] && r.kind === e[1] && Math.abs(r.bakersPct - e[2]) < 1e-9 && Math.abs(r.grams - e[3]) < 1e-9 && r.pricePerKg === e[4] && r.cost === e[5],
      JSON.stringify(r));
  });
  eq('P1 재료 강력분 비중', R1.ingredients[0].costShare.toFixed(4), '0.3895');
  eq('P1 재료 버터 비중', R1.ingredients[5].costShare.toFixed(4), '0.5099');

  /* P1 채널 3종 */
  var ch1s = chan(R1, 'store'), ch1d = chan(R1, 'delivery'), ch1w = chan(R1, 'wholesale');
  near('P1 매장 수수료', ch1s.feePerPiece, 31.5, 1e-9);
  near('P1 매장 순마진', ch1s.netProfitPerPiece, 2100 - 66172 / 97 - 31.5, 1e-9);
  eq('P1 매장 배치 순이익', ch1s.batchProfit, 134473);
  eq('P1 매장 손익분기', ch1s.breakEvenPieces, 32);
  eq('P1 매장 status', ch1s.status, 'ok');
  near('P1 배달 판매가', ch1d.price, 2500, 1e-9);
  near('P1 배달 중개', ch1d.feeParts.commission, 245, 1e-9);
  near('P1 배달 결제', ch1d.feeParts.payment, 75, 1e-9);
  near('P1 배달 배달부담', ch1d.feeParts.delivery, 1250, 1e-9);
  near('P1 배달 수수료 합', ch1d.feePerPiece, 1570, 1e-9);
  near('P1 배달 순마진', ch1d.netProfitPerPiece, 2500 - 66172 / 97 - 1570, 1e-9);
  near('P1 배달 마진율', ch1d.netMarginRate, (2500 - 66172 / 97 - 1570) / 2500, 1e-12);
  eq('P1 배달 배치 순이익', ch1d.batchProfit, 24038);
  eq('P1 배달 손익분기', ch1d.breakEvenPieces, 72);
  eq('P1 배달 status', ch1d.status, 'warn');
  near('P1 도매 수수료', ch1w.feePerPiece, 30, 1e-9);
  near('P1 도매 순마진', ch1w.netProfitPerPiece, 1100 - 66172 / 97 - 30, 1e-9);
  eq('P1 도매 배치 순이익', ch1w.batchProfit, 37618);
  eq('P1 도매 손익분기', ch1w.breakEvenPieces, 62);
  eq('P1 도매 status', ch1w.status, 'ok');
  eq('P1 active === store', R1.active.id, 'store');

  /* P1 진단·요약·CSV */
  eq('P1 findings 10건', R1.findings.length, 10);
  ok('P1 finding 마진율', !!findText(R1.findings, '마진율 66.0% — 목표 30.0% 이상 달성 (+36.0%p)'));
  ok('P1 finding 수분율', !!findText(R1.findings, '수분율 68.0% · 전체 베이커스 189.2% — 밀가루 3,000.0g 기준'));
  ok('P1 finding 반죽', !!findText(R1.findings, '반죽 5,676.0g → 로스 2.0% 후 5,562.5g → 55.0g × 101개'));
  ok('P1 finding 배치 원가', !!findText(R1.findings, '배치 원가 66,172원 — 재료 8,472 + 포장 9,700 + 인건비·전력 48,000'));
  ok('P1 finding 카드 수수료', !!findText(R1.findings, '매장 직판 카드 수수료 32원/개 — 판매가의 1.5%'));
  ok('P1 finding 최고 채널', !!findText(R1.findings, '최고 채널 매장 직판 — 개당 +1,386원 · 배치 +134,473원'));
  ok('P1 finding 최고 채널 detail', !!findText(R1.findings, '배달앱−매장 차이 -1,138원/개'));
  ok('P1 finding 손익분기', !!findText(R1.findings, '손익분기 판매 32개 — 판매 가능 97개 중 33.0%만 팔면 본전'));
  ok('P1 finding 재료비 1위', !!findText(R1.findings, '재료비 1위 무염 버터 — 4,320원 (51.0%)'));
  ok('P1 finding 불량·폐기', !!findText(R1.findings, '불량·폐기율 4.0% — 목표 5.0% 이내'));
  ok('P1 finding 배치 detail', !!findText(R1.findings, '개당 원가 682원(재료 87 + 포장 100 + 인건 495)'));
  ok('P1 finding 반죽 로스 손실', !!findText(R1.findings, '반죽 로스 손실 재료비 169원'));

  var s1 = M.summaryText(R1);
  ok('P1 요약 헤더', s1.indexOf('[베이커리 베이커스 퍼센트·실원가 요약 — BakeryCost Calc]') === 0, s1.slice(0, 60));
  ok('P1 요약 레시피', s1.indexOf('레시피: 소금빵 · 스케일: 밀가루 중량 기준 (g) · 수분율 68.0% · 전체 베이커스 189.2%') >= 0);
  ok('P1 요약 배치 원가', s1.indexOf('배치 원가: 66,172원 (재료 8,472 + 포장 9,700 + 인건비·전력 48,000) · 개당 원가 682원') >= 0);
  ok('P1 요약 선택 채널', s1.indexOf('선택 채널: 매장 직판 · 판매가 2,100원 · 수수료 32원 · 개당 순마진 +1,386원 (66.0%) · 원가율 32.5% · 배치 순이익 +134,473원') >= 0);
  ok('P1 요약 재료 행', s1.indexOf('- 무염 버터 [기타]: 12.00% · 360.0g · 12,000원/kg · 4,320원 (51.0%)') >= 0);
  ok('P1 요약 채널 ★선택', s1.indexOf('매장 직판: 판매가 2,100원 · 수수료 32원 · 순마진 +1,386원 (66.0%) · 원가율 32.5% · 배치 +134,473원 · 손익분기 32개 ★선택') >= 0);
  ok('P1 요약 판정', s1.indexOf('[판정] 적정 — 마진율 66.0% · 목표 30.0% 이상 달성') >= 0);
  ok('P1 요약 참고', s1.indexOf('※ 참고용 시뮬레이션') >= 0);

  var c1 = M.csvText(R1);
  var c1lines = c1.split('\n');
  eq('P1 CSV 헤더', c1lines[0], '구분,항목,베이커스(%),중량(g),단가(원/kg),금액(원),비고');
  eq('P1 CSV 21행', c1lines.length, 21);
  ok('P1 CSV 레시피 행', c1.indexOf('레시피,소금빵,,,,,스케일 밀가루 중량 기준 (g) · 수분율 68.0% · 전체 베이커스 189.2%') >= 0);
  ok('P1 CSV 강력분 행', c1.indexOf('재료,강력분 (밀가루),100,3000,1100,3300,재료비 비중 39.0%') >= 0);
  ok('P1 CSV 버터 행', c1.indexOf('재료,무염 버터 (기타),12,360,12000,4320,재료비 비중 51.0%') >= 0);
  ok('P1 CSV 합계 행', c1.indexOf('합계,재료비,189.2,5676,,8472,개당 재료비 87원') >= 0);
  ok('P1 CSV 포장 행', c1.indexOf('포장,포장비,,,,9700,개당 100원 × 판매 가능 97개') >= 0);
  ok('P1 CSV 인건비 행', c1.indexOf('인건비,인건비·오븐 전력비,,,,48000,배치 기준 · 개당 495원') >= 0);
  ok('P1 CSV 배치 원가', c1.indexOf('원가,배치 원가 합계,,,,66172,재료 + 포장 + 인건비') >= 0);
  ok('P1 CSV 개당 원가', c1.indexOf('원가,개당 원가,,,,682,재료 87 + 포장 100 + 인건 495') >= 0);
  ok('P1 CSV 수율 스케일', c1.indexOf('수율,스케일,,5676,,,"밀가루 3,000.0g · 로스 2.0% → 5,562.5g · 개당 반죽 55.0g"') >= 0);
  ok('P1 CSV 분할', c1.indexOf('수율,분할·판매 가능,,,,97,분할 101개 · 폐기 4개(4.0%) · 굽기 감량 12.0% → 완성 48.4g/개') >= 0);
  ok('P1 CSV 매장 채널', c1.indexOf('채널,매장 직판 ★선택,,,,1386,"판매가 2,100원 · 수수료 32원 · 마진율 66.0% · 원가율 32.5% · 배치 순이익 +134,473원 · 손익분기 32개 · 적정"') >= 0);
  ok('P1 CSV 배달 채널', c1.indexOf('채널,배달앱,,,,248,"판매가 2,500원 · 수수료 1,570원 · 마진율 9.9% · 원가율 27.3% · 배치 순이익 +24,038원 · 손익분기 72개 · 주의"') >= 0);
  ok('P1 CSV 도매 채널', c1.indexOf('채널,카페 도매납품,,,,388,"판매가 1,100원 · 수수료 30원 · 마진율 35.3% · 원가율 62.0% · 배치 순이익 +37,618원 · 손익분기 62개 · 적정"') >= 0);
  ok('P1 CSV 판정', c1.indexOf('판정,종합,,,,,"적정 — 마진율 66.0% · 목표 30.0% 이상 달성 · 개당 순마진 +1,386원 · 원가율 32.5% · 배치 순이익 +134,473원 · 매장 직판"') >= 0);
  ok('P1 title 끝에 점 없음', !/\.$/.test(v1.title));
  ok('P1 sub 끝에 점 없음', !/\.$/.test(v1.sub));

  /* ── 3. 프리셋 2 — 크루아상 (주의) ── */
  var P2 = M.presetInput('croissant-warn');
  var R2 = M.compute(P2);
  var m2 = R2.metrics, v2 = R2.verdict;
  eq('P2 recipeName', P2.recipeName, '크루아상');
  eq('P2 scaleMode', P2.scaleMode, 'piece');
  eq('P2 targetPieces', P2.targetPieces, 60);
  eq('P2 doughPerPieceG', P2.doughPerPieceG, 65);
  eq('P2 mixLossPct', P2.mixLossPct, 2);
  eq('P2 bakeLossPct', P2.bakeLossPct, 15);
  eq('P2 defectPct', P2.defectPct, 3);
  eq('P2 activeChannel', P2.activeChannel, 'delivery');
  eq('P2 재료 8종', P2.ingredients.length, 8);
  eq('P2 warnings 0', R2.warnings.length, 0);
  near('P2 flourInputG', m2.flourInputG, 60 * 65 / 0.98 / 2.21, 1e-9);
  near('P2 totalFlourG', m2.totalFlourG, 1800.7202881152461, 1e-6);
  near('P2 totalBakersPct', m2.totalBakersPct, 221, 1e-9);
  near('P2 hydrationPct', m2.hydrationPct, 50, 1e-9);
  near('P2 totalDoughG', m2.totalDoughG, 3979.591836734694, 1e-6);
  near('P2 usableDoughG', m2.usableDoughG, 3900, 1e-6);
  eq('P2 pieces', m2.pieces, 60);
  eq('P2 sellablePieces', m2.sellablePieces, 58);
  eq('P2 wastePieces', m2.wastePieces, 2);
  near('P2 actualWasteRate', m2.actualWasteRate, 2 / 60, 1e-12);
  near('P2 bakedPieceWeightG', m2.bakedPieceWeightG, 55.25, 1e-9);
  near('P2 totalBakedWeightG', m2.totalBakedWeightG, 3315, 1e-9);
  near('P2 sellableWeightG', m2.sellableWeightG, 3204.5, 1e-9);
  near('P2 wasteWeightG', m2.wasteWeightG, 110.5, 1e-9);
  near('P2 bakeLossWeightG', m2.bakeLossWeightG, 585, 1e-9);
  eq('P2 ingredientCost', m2.ingredientCost, 18072);
  near('P2 materialCostPerPiece', m2.materialCostPerPiece, 18072 / 58, 1e-12);
  eq('P2 packagingCostTotal', m2.packagingCostTotal, 6960);
  near('P2 laborPerPiece', m2.laborPerPiece, 36000 / 58, 1e-12);
  near('P2 baseCostPerPiece', m2.baseCostPerPiece, 61032 / 58, 1e-12);
  eq('P2 totalCostBatch', m2.totalCostBatch, 61032);
  eq('P2 wasteCost', m2.wasteCost, 602);
  eq('P2 mixLossCost', m2.mixLossCost, 361);
  near('P2 price', m2.price, 3300, 1e-9);
  near('P2 feePerPiece', m2.feePerPiece, 1672.4, 1e-9);
  near('P2 netProfitPerPiece', m2.netProfitPerPiece, 3300 - 61032 / 58 - 1672.4, 1e-9);
  near('P2 netMarginRate', m2.netMarginRate, 0.1743406478578892, 1e-12);
  near('P2 costRate', m2.costRate, 0.318871473354232, 1e-12);
  near('P2 foodCostRate', m2.foodCostRate, 0.09442006269592478, 1e-12);
  eq('P2 batchProfit', m2.batchProfit, 33369);
  eq('P2 breakEvenPieces', m2.breakEvenPieces, 38);
  near('P2 breakEvenShare', m2.breakEvenShare, 38 / 58, 1e-12);
  ok('P2 feasible true', m2.feasible === true);
  eq('P2 verdict level', v2.level, 'warn');
  eq('P2 verdict label', v2.label, '주의');
  eq('P2 verdict title', v2.title, '마진율 17.4% · 목표 30.0% 미달');
  eq('P2 verdict sub', v2.sub, '개당 순마진 +575원 · 원가율 31.9% · 배치 순이익 +33,369원 · 배달앱 · 목표 마진 도달 판매가 3,892원');
  eq('P2 reasons 1건', v2.reasons.length, 1);
  eq('P2 reason margin-below', v2.reasons[0].text, '마진율 17.4% — 목표 30.0%보다 12.6%p 낮음');
  ok('P2 flags marginBelow true', R2.flags.marginBelow === true);
  ok('P2 flags deficit false', R2.flags.deficit === false);
  ok('P2 flags foodCostOver false', R2.flags.foodCostOver === false);
  ok('P2 flags defectOver false', R2.flags.defectOver === false);
  eq('P2 topIng', m2.topIng && m2.topIng.name, '버터(시트)');
  near('P2 topIng share', m2.topIng.costShare, 11345 / 18072, 1e-12);
  eq('P2 secondIng', m2.secondIng && m2.secondIng.name, '버터(반죽)');
  eq('P2 bestChannel', m2.bestChannel.id, 'store');

  var p2exp = [
    ['강력분', 1800.7202881152461, 2341], ['물', 900.3601440576231, 0], ['우유', 216.08643457382954, 605],
    ['설탕', 180.0720288115246, 216], ['소금', 36.014405762304925, 36], ['인스턴트 이스트', 36.014405762304925, 288],
    ['버터(반죽)', 180.0720288115246, 3241], ['버터(시트)', 630.2521008403361, 11345]
  ];
  p2exp.forEach(function (e, i) {
    var r = R2.ingredients[i];
    ok('P2 재료 ' + (i + 1) + ' ' + e[0], r.name === e[0] && Math.abs(r.grams - e[1]) < 1e-6 && r.cost === e[2], JSON.stringify(r));
  });

  var ch2s = chan(R2, 'store'), ch2d = chan(R2, 'delivery'), ch2w = chan(R2, 'wholesale');
  near('P2 매장 수수료', ch2s.feePerPiece, 43.5, 1e-9);
  near('P2 매장 마진율', ch2s.netMarginRate, 0.6221462544589774, 1e-12);
  eq('P2 매장 배치 순이익', ch2s.batchProfit, 104645);
  eq('P2 매장 손익분기', ch2s.breakEvenPieces, 22);
  eq('P2 매장 status', ch2s.status, 'ok');
  near('P2 배달 수수료', ch2d.feePerPiece, 1672.4, 1e-9);
  near('P2 배달 중개', ch2d.feeParts.commission, 323.4, 1e-9);
  near('P2 배달 결제', ch2d.feeParts.payment, 99, 1e-9);
  near('P2 배달 배달부담', ch2d.feeParts.delivery, 1250, 1e-9);
  near('P2 배달 feeRate', ch2d.feeRate, 1672.4 / 3300, 1e-12);
  eq('P2 배달 status', ch2d.status, 'warn');
  near('P2 도매 순마진', ch2w.netProfitPerPiece, 1400 - 61032 / 58 - 30, 1e-9);
  near('P2 도매 마진율', ch2w.netMarginRate, 0.22694581280788173, 1e-12);
  eq('P2 도매 배치 순이익', ch2w.batchProfit, 18428);
  eq('P2 도매 손익분기', ch2w.breakEvenPieces, 45);
  eq('P2 도매 status', ch2w.status, 'warn');
  eq('P2 active === delivery', R2.active.id, 'delivery');

  eq('P2 findings 10건', R2.findings.length, 10);
  ok('P2 finding 마진율', !!findText(R2.findings, '마진율 17.4% — 목표 30.0%보다 12.6%p 낮음 (배달앱)'));
  ok('P2 finding 배달 수수료', !!findText(R2.findings, '배달앱 수수료 1,672원/개 — 판매가의 50.7%'));
  ok('P2 finding 배달 detail', !!findText(R2.findings, '중개이용료 323원 + 결제수수료 99원 + 배달비 부담 1,250원(2,500원 ÷ 2.0개)'));
  ok('P2 finding 최고 채널', !!findText(R2.findings, '최고 채널 매장 직판 — 개당 +1,804원 · 배치 +104,645원'));
  ok('P2 finding 손익분기', !!findText(R2.findings, '손익분기 판매 38개 — 판매 가능 58개 중 65.5%만 팔면 본전'));
  ok('P2 finding 재료비 1위', !!findText(R2.findings, '재료비 1위 버터(시트) — 11,345원 (62.8%)'));
  ok('P2 finding 반죽', !!findText(R2.findings, '반죽 3,979.6g → 로스 2.0% 후 3,900.0g → 65.0g × 60개'));
  ok('P2 finding 수분율', !!findText(R2.findings, '수분율 50.0% · 전체 베이커스 221.0% — 밀가루 1,800.7g 기준'));
  ok('P2 finding 배치 원가', !!findText(R2.findings, '배치 원가 61,032원 — 재료 18,072 + 포장 6,960 + 인건비·전력 36,000'));

  var s2 = M.summaryText(R2);
  ok('P2 요약 배달앱 선택', s2.indexOf('선택 채널: 배달앱 · 판매가 3,300원 · 수수료 1,672원 · 개당 순마진 +575원 (17.4%) · 원가율 31.9% · 배치 순이익 +33,369원') >= 0);
  ok('P2 요약 판정', s2.indexOf('[판정] 주의 — 마진율 17.4% · 목표 30.0% 미달') >= 0);
  ok('P2 요약 배달 ★선택', s2.indexOf('배달앱: 판매가 3,300원 · 수수료 1,672원 · 순마진 +575원 (17.4%) · 원가율 31.9% · 배치 +33,369원 · 손익분기 38개 ★선택') >= 0);
  var c2 = M.csvText(R2);
  ok('P2 CSV 배달 ★선택', c2.indexOf('채널,배달앱 ★선택,,,,575,"판매가 3,300원 · 수수료 1,672원 · 마진율 17.4% · 원가율 31.9% · 배치 순이익 +33,369원 · 손익분기 38개 · 주의"') >= 0);
  ok('P2 CSV 판정', c2.indexOf('판정,종합,,,,,"주의 — 마진율 17.4% · 목표 30.0% 미달 · 개당 순마진 +575원 · 원가율 31.9% · 배치 순이익 +33,369원 · 배달앱 · 목표 마진 도달 판매가 3,892원"') >= 0);
  eq('P2 CSV 행 수', c2.split('\n').length, 22);
  ok('P2 title 끝에 점 없음', !/\.$/.test(v2.title));

  /* ── 4. 프리셋 3 — 휘낭시에 도매납품 (적자 위험) ── */
  var P3 = M.presetInput('financier-bad');
  var R3 = M.compute(P3);
  var m3 = R3.metrics, v3 = R3.verdict;
  eq('P3 recipeName', P3.recipeName, '휘낭시에');
  eq('P3 scaleMode', P3.scaleMode, 'flour');
  eq('P3 targetFlourG', P3.targetFlourG, 1000);
  eq('P3 doughPerPieceG', P3.doughPerPieceG, 50);
  eq('P3 mixLossPct', P3.mixLossPct, 3);
  eq('P3 bakeLossPct', P3.bakeLossPct, 10);
  eq('P3 defectPct', P3.defectPct, 8);
  eq('P3 activeChannel', P3.activeChannel, 'wholesale');
  eq('P3 재료 7종', P3.ingredients.length, 7);
  eq('P3 warnings 0', R3.warnings.length, 0);
  eq('P3 totalFlourG', m3.totalFlourG, 1000);
  near('P3 totalBakersPct', m3.totalBakersPct, 486, 1e-9);
  near('P3 hydrationPct', m3.hydrationPct, 80, 1e-9);
  near('P3 totalDoughG', m3.totalDoughG, 4860, 1e-9);
  near('P3 usableDoughG', m3.usableDoughG, 4714.2, 1e-9);
  eq('P3 pieces', m3.pieces, 94);
  eq('P3 sellablePieces', m3.sellablePieces, 86);
  eq('P3 wastePieces', m3.wastePieces, 8);
  near('P3 actualWasteRate', m3.actualWasteRate, 8 / 94, 1e-12);
  near('P3 bakedPieceWeightG', m3.bakedPieceWeightG, 45, 1e-9);
  near('P3 totalBakedWeightG', m3.totalBakedWeightG, 4230, 1e-9);
  near('P3 sellableWeightG', m3.sellableWeightG, 3870, 1e-9);
  near('P3 wasteWeightG', m3.wasteWeightG, 360, 1e-9);
  near('P3 bakeLossWeightG', m3.bakeLossWeightG, 484.2, 1e-9);
  eq('P3 ingredientCost', m3.ingredientCost, 36840);
  near('P3 materialCostPerPiece', m3.materialCostPerPiece, 36840 / 86, 1e-12);
  eq('P3 packagingCostTotal', m3.packagingCostTotal, 7740);
  near('P3 laborPerPiece', m3.laborPerPiece, 30000 / 86, 1e-12);
  near('P3 baseCostPerPiece', m3.baseCostPerPiece, 74580 / 86, 1e-12);
  eq('P3 totalCostBatch', m3.totalCostBatch, 74580);
  eq('P3 wasteCost', m3.wasteCost, 3135);
  eq('P3 mixLossCost', m3.mixLossCost, 1105);
  near('P3 price', m3.price, 850, 1e-9);
  near('P3 feePerPiece', m3.feePerPiece, 30, 1e-9);
  near('P3 netProfitPerPiece', m3.netProfitPerPiece, 850 - 74580 / 86 - 30, 1e-9);
  near('P3 netMarginRate', m3.netMarginRate, -0.055540355677154526, 1e-12);
  near('P3 costRate', m3.costRate, 1.0202462380300956, 1e-12);
  near('P3 foodCostRate', m3.foodCostRate, 0.5039671682626539, 1e-12);
  eq('P3 batchProfit', m3.batchProfit, -4060);
  eq('P3 breakEvenPieces', m3.breakEvenPieces, 91);
  near('P3 breakEvenRaw', m3.breakEvenRaw, 74580 / 820, 1e-9);
  near('P3 breakEvenShare', m3.breakEvenShare, 91 / 86, 1e-12);
  ok('P3 feasible false', m3.feasible === false);
  eq('P3 verdict level', v3.level, 'bad');
  eq('P3 verdict label', v3.label, '적자 위험');
  eq('P3 verdict title', v3.title, '개당 순마진 -47원 · 마진율 -5.6%');
  eq('P3 verdict sub', v3.sub, '판매가 850원 < 개당 원가 867원 + 수수료 30원 · 폐기 8개(8.5%) · 판매 가능 86개');
  eq('P3 reasons 3건', v3.reasons.length, 3);
  eq('P3 reason deficit', v3.reasons[0].text, '개당 순마진 -47원 — 판매가 850원 < 개당 원가 867원 + 수수료 30원');
  eq('P3 reason foodcost', v3.reasons[1].text, '재료 원가율 50.4% — 목표 35.0% 초과 (15.4%p)');
  eq('P3 reason defect', v3.reasons[2].text, '불량·폐기율 8.5% — 목표 5.0% 초과 (3.5%p)');
  ok('P3 flags deficit true', R3.flags.deficit === true);
  ok('P3 flags foodCostOver true', R3.flags.foodCostOver === true);
  ok('P3 flags defectOver true', R3.flags.defectOver === true);
  ok('P3 flags feasible false', R3.flags.feasible === false);
  eq('P3 topIng', m3.topIng && m3.topIng.name, '무염 버터');
  near('P3 topIng share', m3.topIng.costShare, 18000 / 36840, 1e-12);
  eq('P3 secondIng', m3.secondIng && m3.secondIng.name, '아몬드가루');
  eq('P3 bestChannel', m3.bestChannel.id, 'store');

  var p3exp = [
    ['박력분', 1000, 1200], ['아몬드가루', 1000, 12000], ['무염 버터', 1000, 18000],
    ['흰자', 800, 3200], ['설탕', 900, 1080], ['꿀', 150, 1350], ['소금', 10, 10]
  ];
  p3exp.forEach(function (e, i) {
    var r = R3.ingredients[i];
    ok('P3 재료 ' + (i + 1) + ' ' + e[0], r.name === e[0] && Math.abs(r.grams - e[1]) < 1e-9 && r.cost === e[2], JSON.stringify(r));
  });

  var ch3s = chan(R3, 'store'), ch3d = chan(R3, 'delivery'), ch3w = chan(R3, 'wholesale');
  near('P3 매장 순마진', ch3s.netProfitPerPiece, 2200 - 74580 / 86 - 33, 1e-9);
  near('P3 매장 마진율', ch3s.netMarginRate, 0.5908139534883721, 1e-12);
  eq('P3 매장 배치 순이익', ch3s.batchProfit, 111782);
  eq('P3 매장 손익분기', ch3s.breakEvenPieces, 35);
  eq('P3 매장 status', ch3s.status, 'ok');
  near('P3 배달 수수료', ch3d.feePerPiece, 2600 * 0.128 + 1250, 1e-9);
  near('P3 배달 순마진', ch3d.netProfitPerPiece, 2600 - 74580 / 86 - (2600 * 0.128 + 1250), 1e-9);
  near('P3 배달 마진율', ch3d.netMarginRate, 0.057688729874776336, 1e-12);
  eq('P3 배달 배치 순이익', ch3d.batchProfit, 12899);
  eq('P3 배달 손익분기', ch3d.breakEvenPieces, 74);
  eq('P3 배달 status', ch3d.status, 'warn');
  near('P3 도매 마진율', ch3w.netMarginRate, -0.055540355677154526, 1e-12);
  eq('P3 도매 배치 순이익', ch3w.batchProfit, -4060);
  eq('P3 도매 손익분기', ch3w.breakEvenPieces, 91);
  ok('P3 도매 feasible false', ch3w.feasible === false);
  eq('P3 도매 status', ch3w.status, 'bad');
  eq('P3 active === wholesale', R3.active.id, 'wholesale');

  eq('P3 findings 10건', R3.findings.length, 10);
  ok('P3 finding 적자', !!findText(R3.findings, '개당 순마진 -47원 · 마진율 -5.6% — 카페 도매납품 적자'));
  ok('P3 finding 적자 detail', !!findText(R3.findings, '판매가 850원 − 개당 원가 867원 − 수수료 30원 · 목표 30.0% 대비 35.6%p 낮음 · 배치 -4,060원'));
  ok('P3 finding 재료 원가율', !!findText(R3.findings, '재료 원가율 50.4% — 목표 35.0% 초과 (15.4%p)'));
  ok('P3 finding 재료 detail', !!findText(R3.findings, '개당 재료비 428원 ÷ 판매가 850원 · 재료비를 10% 낮추면 개당 43원 절감'));
  ok('P3 finding 폐기율', !!findText(R3.findings, '불량·폐기율 8.5% — 목표 5.0% 초과 (3.5%p)'));
  ok('P3 finding 폐기 detail', !!findText(R3.findings, '폐기 8개 · 손실 재료비 3,135원 · 폐기율을 목표 5.0%까지 낮추면 약 1,293원 절감'));
  ok('P3 finding 손익분기 미달', !!findText(R3.findings, '손익분기 91개 — 판매 가능 86개로는 5개 부족'));
  ok('P3 finding 도매 수수료', !!findText(R3.findings, '카페 도매납품 수수료 30원/개 — 판매가의 3.5%'));
  ok('P3 finding 도매 detail', !!findText(R3.findings, '납품가 850원은 매장 판매가 2,200원의 38.6%'));
  ok('P3 finding 최고 채널', !!findText(R3.findings, '최고 채널 매장 직판 — 개당 +1,300원 · 배치 +111,782원'));
  ok('P3 finding 배치 원가', !!findText(R3.findings, '배치 원가 74,580원 — 재료 36,840 + 포장 7,740 + 인건비·전력 30,000'));
  ok('P3 finding 재료비 1위', !!findText(R3.findings, '재료비 1위 무염 버터 — 18,000원 (48.9%)'));

  var s3 = M.summaryText(R3);
  ok('P3 요약 판정', s3.indexOf('[판정] 적자 위험 — 개당 순마진 -47원 · 마진율 -5.6%') >= 0);
  ok('P3 요약 사유', s3.indexOf('사유: 개당 순마진 -47원 — 판매가 850원 < 개당 원가 867원 + 수수료 30원') >= 0);
  var c3 = M.csvText(R3);
  ok('P3 CSV 도매 ★선택', c3.indexOf('채널,카페 도매납품 ★선택,,,,-47,"판매가 850원 · 수수료 30원 · 마진율 -5.6% · 원가율 102.0% · 배치 순이익 -4,060원 · 손익분기 91개 · 적자"') >= 0);
  ok('P3 CSV 판정', c3.indexOf('판정,종합,,,,,적자 위험 — 개당 순마진 -47원 · 마진율 -5.6%') >= 0);
  ok('P3 title 끝에 점 없음', !/\.$/.test(v3.title));

  /* ── 5. 스케일링 수학 ── */
  var SA = M.compute(baseInput());
  near('S1 기본 총 반죽', SA.metrics.totalDoughG, 1600, 1e-9);
  eq('S1 기본 분할', SA.metrics.pieces, 16);
  eq('S1 기본 판매 가능', SA.metrics.sellablePieces, 16);
  eq('S1 기본 폐기 0', SA.metrics.wastePieces, 0);
  near('S1 기본 원가', SA.metrics.ingredientCost, 1000, 1e-9);
  near('S1 기본 개당 원가', SA.metrics.baseCostPerPiece, 62.5, 1e-9);
  near('S1 기본 수분율', SA.metrics.hydrationPct, 60, 1e-9);

  var SB = M.compute(baseInput({ scaleMode: 'piece', targetPieces: 100, doughPerPieceG: 60, mixLossPct: 0 }));
  near('S2 개수 기준 밀가루', SB.metrics.flourInputG, 3750, 1e-9);
  near('S2 개수 기준 총 반죽', SB.metrics.totalDoughG, 6000, 1e-9);
  eq('S2 개수 기준 분할', SB.metrics.pieces, 100);
  eq('S2 개수 기준 판매 가능', SB.metrics.sellablePieces, 100);
  near('S2 개수 기준 완성 중량', SB.metrics.bakedPieceWeightG, 60, 1e-9);
  near('S2 개수 기준 재료비', SB.metrics.ingredientCost, 3750, 1e-9);
  near('S2 개수 기준 개당 원가', SB.metrics.baseCostPerPiece, 37.5, 1e-9);

  var SC = M.compute(baseInput({ scaleMode: 'piece', targetPieces: 100, doughPerPieceG: 60, mixLossPct: 2 }));
  near('S3 개수 기준 로스 보정 밀가루', SC.metrics.flourInputG, 6000 / 0.98 / 1.6, 1e-9);
  near('S3 개수 기준 로스 보정 총 반죽', SC.metrics.totalDoughG, 6000 / 0.98, 1e-9);
  near('S3 개수 기준 사용 가능 반죽', SC.metrics.usableDoughG, 6000, 1e-9);
  eq('S3 개수 기준 분할', SC.metrics.pieces, 100);

  var SD = M.compute(baseInput({ scaleMode: 'piece', targetPieces: 10, doughPerPieceG: 60, mixLossPct: 5, bakeLossPct: 10, defectPct: 10 }));
  near('S4 개수 기준 밀가루', SD.metrics.flourInputG, 600 / 0.95 / 1.6, 1e-9);
  near('S4 사용 가능 반죽', SD.metrics.usableDoughG, 600, 1e-9);
  eq('S4 분할', SD.metrics.pieces, 10);
  eq('S4 판매 가능 9', SD.metrics.sellablePieces, 9);
  eq('S4 폐기 1', SD.metrics.wastePieces, 1);
  near('S4 완성 중량', SD.metrics.bakedPieceWeightG, 54, 1e-9);
  near('S4 판매 중량', SD.metrics.sellableWeightG, 486, 1e-9);
  near('S4 폐기 중량', SD.metrics.wasteWeightG, 54, 1e-9);
  near('S4 폐기율', SD.metrics.actualWasteRate, 0.1, 1e-12);

  var SE = M.compute(withIng([
    { name: '강력분', kind: 'flour', bakersPct: 70, pricePerKg: 1000 },
    { name: '통밀가루', kind: 'flour', bakersPct: 30, pricePerKg: 2000 },
    { name: '물', kind: 'water', bakersPct: 50, pricePerKg: 0 }
  ]));
  near('S5 밀가루 2종 합계', SE.metrics.flourSumPct, 100, 1e-9);
  near('S5 밀가루 총량', SE.metrics.totalFlourG, 1000, 1e-9);
  near('S5 총 반죽', SE.metrics.totalDoughG, 1500, 1e-9);
  near('S5 수분율', SE.metrics.hydrationPct, 50, 1e-9);
  near('S5 강력분 g', SE.ingredients[0].grams, 700, 1e-9);
  near('S5 통밀가루 g', SE.ingredients[1].grams, 300, 1e-9);
  near('S5 물 g', SE.ingredients[2].grams, 500, 1e-9);
  eq('S5 재료비', SE.metrics.ingredientCost, 700 + 600);
  ok('S5 정상 배지', SE.flags.flourSumOk === true);
  eq('S5 판정', SE.verdict.level, 'ok');

  var SF = M.compute(withIng([
    { name: '밀가루', kind: 'flour', bakersPct: 90, pricePerKg: 1000 },
    { name: '물', kind: 'water', bakersPct: 60, pricePerKg: 0 }
  ]));
  near('S6 밀가루 합계 90', SF.metrics.flourSumPct, 90, 1e-9);
  near('S6 실제 밀가루', SF.metrics.totalFlourG, 900, 1e-9);
  near('S6 밀가루 g', SF.ingredients[0].grams, 900, 1e-9);
  near('S6 총 반죽', SF.metrics.totalDoughG, 1500, 1e-9);
  near('S6 수분율', SF.metrics.hydrationPct, 60 / 90 * 100, 1e-9);
  ok('S6 flags flourSumUnder', SF.flags.flourSumUnder === true);
  ok('S6 flags flourSumOk false', SF.flags.flourSumOk === false);
  eq('S6 verdict warn', SF.verdict.level, 'warn');
  eq('S6 verdict title', SF.verdict.title, '밀가루 배합비 합계 90.0% · 100% 기준과 다름');
  ok('S6 reason under', !!findKey(SF.verdict.reasons, 'flour-under'));
  eq('S6 reason text', findKey(SF.verdict.reasons, 'flour-under').text, '밀가루 배합비 합계 90.0% — 100%보다 10.0%p 부족');

  var SG = M.compute(withIng([
    { name: '밀가루', kind: 'flour', bakersPct: 110, pricePerKg: 1000 },
    { name: '물', kind: 'water', bakersPct: 60, pricePerKg: 0 }
  ]));
  near('S7 밀가루 합계 110', SG.metrics.flourSumPct, 110, 1e-9);
  near('S7 실제 밀가루', SG.metrics.totalFlourG, 1100, 1e-9);
  near('S7 총 반죽', SG.metrics.totalDoughG, 1700, 1e-9);
  ok('S7 flags flourSumOver', SG.flags.flourSumOver === true);
  eq('S7 verdict warn', SG.verdict.level, 'warn');
  eq('S7 verdict title', SG.verdict.title, '밀가루 배합비 합계 110.0% · 100% 기준과 다름');
  ok('S7 reason over', !!findKey(SG.verdict.reasons, 'flour-over'));
  eq('S7 reason text', findKey(SG.verdict.reasons, 'flour-over').text, '밀가루 배합비 합계 110.0% — 100%보다 10.0%p 과대');

  var SH = M.compute(withIng([
    { name: '통밀가루', kind: 'flour', bakersPct: 60, pricePerKg: 1500 },
    { name: '물', kind: 'water', bakersPct: 70, pricePerKg: 0 }
  ]));
  ok('S8 밀가루 60% 부족', SH.flags.flourSumUnder === true);
  near('S8 수분율 70/60', SH.metrics.hydrationPct, 70 / 60 * 100, 1e-9);

  /* ── 6. 로스·감량 수학 ── */
  var LA = M.compute(baseInput({ mixLossPct: 10 }));
  near('L1 총 반죽', LA.metrics.totalDoughG, 1600, 1e-9);
  near('L1 사용 가능 반죽', LA.metrics.usableDoughG, 1440, 1e-9);
  eq('L1 분할 14개', LA.metrics.pieces, 14);
  eq('L1 판매 가능 14개', LA.metrics.sellablePieces, 14);
  eq('L1 폐기 0', LA.metrics.wastePieces, 0);
  eq('L1 반죽 로스 재료비', LA.metrics.mixLossCost, 100);

  var LB = M.compute(baseInput({ bakeLossPct: 20, doughPerPieceG: 100 }));
  eq('L2 분할 16', LB.metrics.pieces, 16);
  near('L2 완성 중량 80', LB.metrics.bakedPieceWeightG, 80, 1e-9);
  near('L2 총 완성 중량', LB.metrics.totalBakedWeightG, 1280, 1e-9);
  near('L2 굽기 감량 중량', LB.metrics.bakeLossWeightG, 320, 1e-9);
  near('L2 판매 중량', LB.metrics.sellableWeightG, 1280, 1e-9);

  var LC = M.compute(baseInput({ defectPct: 10 }));
  eq('L3 분할 16', LC.metrics.pieces, 16);
  eq('L3 판매 가능 14', LC.metrics.sellablePieces, 14);
  eq('L3 폐기 2', LC.metrics.wastePieces, 2);
  near('L3 폐기율', LC.metrics.actualWasteRate, 0.125, 1e-12);
  near('L3 폐기 중량', LC.metrics.wasteWeightG, 200, 1e-9);
  near('L3 폐기 재료비', LC.metrics.wasteCost, 125, 1e-9);
  near('L3 개당 재료비', LC.metrics.materialCostPerPiece, 1000 / 14, 1e-12);

  var LD = M.compute(baseInput({ mixLossPct: 100 }));
  eq('L4 로스 100 → 99 보정', LD.input.mixLossPct, 99);
  ok('L4 로스 보정 경고', LD.warnings.some(function (w) { return w.key === 'mixloss-clamp'; }));

  var LE = M.compute(baseInput({ bakeLossPct: 99 }));
  eq('L5 굽기 감량 99 → 95 보정', LE.input.bakeLossPct, 95);
  ok('L5 굽기 감량 경고', LE.warnings.some(function (w) { return w.key === 'bakeloss-clamp'; }));
  near('L5 완성 중량 5g', LE.metrics.bakedPieceWeightG, 5, 1e-9);

  var LF = M.compute(baseInput({ defectPct: 150 }));
  eq('L6 폐기율 150 → 100 보정', LF.input.defectPct, 100);
  ok('L6 폐기율 경고', LF.warnings.some(function (w) { return w.key === 'defect-clamp'; }));
  eq('L6 판매 가능 0', LF.metrics.sellablePieces, 0);
  eq('L6 판정 none', LF.verdict.level, 'none');
  eq('L6 제목', LF.verdict.title, '판매 가능한 빵이 0개입니다');

  var LG = M.compute(baseInput({ mixLossPct: -5, bakeLossPct: -2, defectPct: -1 }));
  eq('L7 음수 로스 0 보정', LG.input.mixLossPct, 0);
  eq('L7 음수 감량 0 보정', LG.input.bakeLossPct, 0);
  eq('L7 음수 폐기 0 보정', LG.input.defectPct, 0);
  ok('L7 로스 음수 경고', LG.warnings.some(function (w) { return w.key === 'mixloss-under'; }));
  ok('L7 감량 음수 경고', LG.warnings.some(function (w) { return w.key === 'bakeloss-under'; }));
  ok('L7 폐기 음수 경고', LG.warnings.some(function (w) { return w.key === 'defect-under'; }));

  /* ── 7. 원가 수학 ── */
  var CA = M.compute(withIng([
    { name: '밀가루', kind: 'flour', bakersPct: 100, pricePerKg: 1000 },
    { name: '물', kind: 'water', bakersPct: 60, pricePerKg: 0 },
    { name: '소금', kind: 'other', bakersPct: 1, pricePerKg: 2000 }
  ], { doughPerPieceG: 50, packagingPerPiece: 100, laborCostBatch: 4000 }));
  near('C1 총 베이커스', CA.metrics.totalBakersPct, 161, 1e-9);
  near('C1 총 반죽', CA.metrics.totalDoughG, 1610, 1e-9);
  eq('C1 분할 32', CA.metrics.pieces, 32);
  eq('C1 판매 가능 32', CA.metrics.sellablePieces, 32);
  eq('C1 재료 3종 g', CA.ingredients[2].grams, 10);
  eq('C1 재료비', CA.metrics.ingredientCost, 1020);
  eq('C1 포장비 합계', CA.metrics.packagingCostTotal, 3200);
  eq('C1 배치 원가', CA.metrics.totalCostBatch, 8220);
  near('C1 개당 원가', CA.metrics.baseCostPerPiece, 8220 / 32, 1e-12);
  near('C1 개당 재료비', CA.metrics.materialCostPerPiece, 1020 / 32, 1e-12);
  near('C1 개당 포장비', CA.metrics.packagingPerPiece, 100, 1e-9);
  near('C1 개당 인건비', CA.metrics.laborPerPiece, 125, 1e-9);
  near('C1 순마진', CA.metrics.netProfitPerPiece, 1000 - 8220 / 32, 1e-9);
  near('C1 마진율', CA.metrics.netMarginRate, (1000 - 8220 / 32) / 1000, 1e-12);
  eq('C1 배치 순이익', CA.metrics.batchProfit, 23780);
  eq('C1 손익분기', CA.metrics.breakEvenPieces, 9);
  near('C1 손익분기 share', CA.metrics.breakEvenShare, 9 / 32, 1e-12);
  ok('C1 feasible', CA.metrics.feasible === true);
  ok('C1 finding 배치', !!findText(CA.findings, '배치 원가 8,220원 — 재료 1,020 + 포장 3,200 + 인건비·전력 4,000'));
  ok('C1 finding 개당 detail', !!findText(CA.findings, '개당 원가 257원(재료 32 + 포장 100 + 인건 125)'));

  var CB = M.compute(withIng([
    { name: '밀가루', kind: 'flour', bakersPct: 100, pricePerKg: 0 },
    { name: '물', kind: 'water', bakersPct: 60, pricePerKg: 0 }
  ]));
  eq('C2 재료비 0', CB.metrics.ingredientCost, 0);
  eq('C2 zeroCostCount 1 (밀가루 단가 0, 물 제외)', CB.flags.zeroCostCount, 1);
  eq('C2 판정 (원가 0·판매가 있으면 마진 100%)', CB.verdict.level, 'ok');
  near('C2 원가율 0', CB.metrics.costRate, 0, 1e-12);

  var CC = M.compute(withIng([
    { name: '밀가루', kind: 'flour', bakersPct: 100, pricePerKg: 0 },
    { name: '버터', kind: 'other', bakersPct: 10, pricePerKg: 0 },
    { name: '물', kind: 'water', bakersPct: 60, pricePerKg: 0 }
  ]));
  eq('C3 zeroCostCount 2', CC.flags.zeroCostCount, 2);

  /* ── 8. 채널 수수료·마진 수학 ── */
  var HA = M.compute(baseInput({ storeCardFeePct: 1.5 }));
  near('H1 매장 수수료', HA.metrics.feePerPiece, 15, 1e-9);
  near('H1 매장 순마진', HA.metrics.netProfitPerPiece, 1000 - 62.5 - 15, 1e-9);
  near('H1 매장 마진율', HA.metrics.netMarginRate, 922.5 / 1000, 1e-12);
  eq('H1 매장 배치 순이익', HA.metrics.batchProfit, 14760);
  eq('H1 매장 손익분기', HA.metrics.breakEvenPieces, 2);
  eq('H1 매장 status', chan(HA, 'store').status, 'ok');

  var HB = M.compute(baseInput({ activeChannel: 'delivery', deliveryPrice: 1000, deliveryCommissionPct: 10, deliveryPaymentFeePct: 5, deliveryBurdenPerOrder: 2000, avgPiecesPerOrder: 4 }));
  near('H2 배달 중개 100', HB.metrics.feeParts.commission, 100, 1e-9);
  near('H2 배달 결제 50', HB.metrics.feeParts.payment, 50, 1e-9);
  near('H2 배달 배달비 500', HB.metrics.feeParts.delivery, 500, 1e-9);
  near('H2 배달 수수료 650', HB.metrics.feePerPiece, 650, 1e-9);
  near('H2 배달 순마진 287.5', HB.metrics.netProfitPerPiece, 287.5, 1e-9);
  near('H2 배달 마진율', HB.metrics.netMarginRate, 0.2875, 1e-12);
  eq('H2 배달 배치 순이익', HB.metrics.batchProfit, 4600);
  eq('H2 배달 손익분기 3개', HB.metrics.breakEvenPieces, 3);
  eq('H2 배달 status warn', chan(HB, 'delivery').status, 'warn');
  eq('H2 active delivery', HB.metrics.activeChannel, 'delivery');
  eq('H2 verdict warn', HB.verdict.level, 'warn');
  eq('H2 verdict title', HB.verdict.title, '마진율 28.7% · 목표 30.0% 미달');
  ok('H2 reason margin-below', !!findKey(HB.verdict.reasons, 'margin-below'));
  near('H2 매장은 그대로', chan(HB, 'store').netProfitPerPiece, 937.5, 1e-9);
  near('H2 도매는 그대로', chan(HB, 'wholesale').netProfitPerPiece, 937.5, 1e-9);

  var HC = M.compute(baseInput({ activeChannel: 'wholesale', wholesalePrice: 800, wholesaleDeliveryPerPiece: 50 }));
  near('H3 도매 수수료 50', HC.metrics.feePerPiece, 50, 1e-9);
  near('H3 도매 순마진 687.5', HC.metrics.netProfitPerPiece, 687.5, 1e-9);
  near('H3 도매 마진율', HC.metrics.netMarginRate, 0.859375, 1e-12);
  near('H3 도매 원가율', HC.metrics.costRate, 62.5 / 800, 1e-12);
  near('H3 도매 재료 원가율', HC.metrics.foodCostRate, 62.5 / 800, 1e-12);
  eq('H3 도매 손익분기 2개', HC.metrics.breakEvenPieces, 2);
  eq('H3 도매 제목', HC.verdict.title, '마진율 85.9% · 목표 30.0% 이상 달성');
  eq('H3 active wholesale', HC.metrics.activeChannel, 'wholesale');

  var HD = M.compute(baseInput({ activeChannel: 'delivery', deliveryPrice: 1000, deliveryCommissionPct: 10, deliveryBurdenPerOrder: 2000, avgPiecesPerOrder: 0 }));
  near('H4 평균 개수 0 → 배달비 부담 0', HD.metrics.feeParts.delivery, 0, 1e-9);
  near('H4 배달 수수료 100', HD.metrics.feePerPiece, 100, 1e-9);
  ok('H4 평균 개수 경고', HD.warnings.some(function (w) { return w.key === 'avg-zero'; }));

  var HE = M.compute(baseInput({ activeChannel: 'delivery', deliveryPrice: 300, deliveryCommissionPct: 10, deliveryPaymentFeePct: 5, deliveryBurdenPerOrder: 2000, avgPiecesPerOrder: 4 }));
  near('H5 판매가 < 수수료 순마진', HE.metrics.netProfitPerPiece, 300 - 62.5 - 545, 1e-9);
  near('H5 수수료 545', HE.metrics.feePerPiece, 545, 1e-9);
  ok('H5 breakEvenPieces null', HE.metrics.breakEvenPieces === null);
  ok('H5 feasible false', HE.metrics.feasible === false);
  eq('H5 verdict bad', HE.verdict.level, 'bad');
  eq('H5 verdict title', HE.verdict.title, '개당 순마진 -307원 · 마진율 -102.5%');
  ok('H5 finding 손익분기 불가', !!findText(HE.findings, '손익분기 판매 불가'));

  var HF = M.compute(baseInput({ avgPiecesPerOrder: 3, deliveryBurdenPerOrder: 3000 }));
  near('H6 주문 3개 배달비 1000', chan(HF, 'delivery').feeParts.delivery, 1000, 1e-9);

  var HG = M.compute(baseInput({ activeChannel: 'nope' }));
  eq('H7 알 수 없는 채널 → store', HG.metrics.activeChannel, 'store');

  /* ── 9. 판정 로직 ── */
  var VA = M.compute(baseInput());
  eq('V1 적정', VA.verdict.level, 'ok');
  eq('V1 제목', VA.verdict.title, '마진율 93.8% · 목표 30.0% 이상 달성');
  eq('V1 부제', VA.verdict.sub, '개당 순마진 +938원 · 원가율 6.3% · 배치 순이익 +15,000원 · 매장 직판');
  eq('V1 reasons 4', VA.verdict.reasons.length, 4);
  eq('V1 reason margin-ok', findKey(VA.verdict.reasons, 'margin-ok').text, '마진율 93.8% — 목표 30.0% 이상 달성 (+63.7%p)');
  eq('V1 reason food-ok', findKey(VA.verdict.reasons, 'food-ok').text, '재료 원가율 6.3% — 목표 35.0% 이내');
  eq('V1 reason defect-ok', findKey(VA.verdict.reasons, 'defect-ok').text, '불량·폐기율 0.0% — 목표 5.0% 이내');
  eq('V1 reason flour-ok', findKey(VA.verdict.reasons, 'flour-ok').text, '밀가루 배합비 합계 100.0% — 정상');

  var VB = M.compute(baseInput({ targetMarginPct: 95 }));
  eq('V2 목표 마진 미달 warn', VB.verdict.level, 'warn');
  eq('V2 제목', VB.verdict.title, '마진율 93.8% · 목표 95.0% 미달');
  ok('V2 reason margin-below', !!findKey(VB.verdict.reasons, 'margin-below'));
  eq('V2 reason text', findKey(VB.verdict.reasons, 'margin-below').text, '마진율 93.8% — 목표 95.0%보다 1.2%p 낮음');

  var VC = M.compute(baseInput({ targetFoodCostPct: 3 }));
  eq('V3 재료 원가율 초과 warn', VC.verdict.level, 'warn');
  eq('V3 제목', VC.verdict.title, '재료 원가율 6.3% · 목표 3.0% 초과');
  ok('V3 reason foodcost', !!findKey(VC.verdict.reasons, 'foodcost-over'));
  eq('V3 reason text', findKey(VC.verdict.reasons, 'foodcost-over').text, '재료 원가율 6.3% — 목표 3.0% 초과 (3.3%p)');

  var VD = M.compute(baseInput({ defectPct: 3, targetDefectPct: 2 }));
  eq('V4 폐기율 초과 warn', VD.verdict.level, 'warn');
  eq('V4 제목', VD.verdict.title, '불량·폐기율 6.3% · 목표 2.0% 초과');
  ok('V4 reason defect', !!findKey(VD.verdict.reasons, 'defect-over'));
  eq('V4 reason text', findKey(VD.verdict.reasons, 'defect-over').text, '불량·폐기율 6.3% — 목표 2.0% 초과 (4.3%p)');

  var VE = M.compute(withIng([
    { name: '밀가루', kind: 'flour', bakersPct: 100, pricePerKg: 1200 },
    { name: '물', kind: 'water', bakersPct: 60, pricePerKg: 0 }
  ], { storePrice: 60 }));
  eq('V5 적자 위험', VE.verdict.level, 'bad');
  eq('V5 제목', VE.verdict.title, '개당 순마진 -15원 · 마진율 -25.0%');
  eq('V5 부제', VE.verdict.sub, '판매가 60원 < 개당 원가 75원 + 수수료 0원 · 판매 가능 16개');
  eq('V5 reason deficit', VE.verdict.reasons[0].text, '개당 순마진 -15원 — 판매가 60원 < 개당 원가 75원 + 수수료 0원');
  ok('V5 flags deficit', VE.flags.deficit === true);

  var VF = M.compute(baseInput({ storePrice: 0 }));
  eq('V6 판매가 0 → none', VF.verdict.level, 'none');
  eq('V6 제목', VF.verdict.title, '「매장 직판」 판매가를 입력하세요');
  ok('V6 active none', VF.verdict.reasons.length === 0);

  var VG = M.compute(baseInput({ activeChannel: 'wholesale', wholesalePrice: 0 }));
  eq('V7 도매가 0 → none', VG.verdict.level, 'none');
  eq('V7 제목', VG.verdict.title, '「카페 도매납품」 판매가를 입력하세요');

  var VH = M.compute(withIng([
    { name: '밀가루', kind: 'flour', bakersPct: 100, pricePerKg: 1000 },
    { name: '물', kind: 'water', bakersPct: 60, pricePerKg: 0 }
  ], { targetFlourG: 0 }));
  eq('V8 밀가루 0 → none', VH.verdict.level, 'none');
  eq('V8 제목', VH.verdict.title, '밀가루 중량을 입력하세요');
  eq('V8 label', VH.verdict.label, '입력 대기');

  var VI = M.compute(baseInput({ scaleMode: 'piece', targetPieces: 0 }));
  eq('V9 개수 0 → none', VI.verdict.level, 'none');
  eq('V9 제목', VI.verdict.title, '목표 개수를 입력하세요');

  var VJ = M.compute(baseInput({ scaleMode: 'piece', targetPieces: 10, doughPerPieceG: 0 }));
  eq('V10 반죽 0 → none', VJ.verdict.level, 'none');
  eq('V10 제목', VJ.verdict.title, '개당 반죽 중량을 입력하세요');

  var VK = M.compute(withIng([
    { name: '물', kind: 'water', bakersPct: 60, pricePerKg: 0 }
  ]));
  eq('V11 밀가루 행 없음 → none', VK.verdict.level, 'none');
  eq('V11 제목', VK.verdict.title, '밀가루(기준) 행을 추가하세요');

  var VL = M.compute(withIng([]));
  eq('V12 재료 없음 → none', VL.verdict.level, 'none');
  eq('V12 제목', VL.verdict.title, '재료를 추가하세요');

  var VM = M.compute(withIng([
    { name: '밀가루', kind: 'flour', bakersPct: 100, pricePerKg: 1000 },
    { name: '물', kind: 'water', bakersPct: 60, pricePerKg: 0 }
  ], { doughPerPieceG: 0 }));
  eq('V13 반죽 0 flour mode → 분할 0', VM.metrics.pieces, 0);
  eq('V13 제목', VM.verdict.level, 'none');
  eq('V13 판정', VM.verdict.title, '분할 개수가 0개입니다');

  /* ── 10. normalize·보정·경계값 ── */
  var N1 = M.normalize({ ingredients: [{ bakersPct: 100, pricePerKg: 1000 }] });
  eq('N1 이름 없는 재료 → 재료 1', N1.ingredients[0].name, '재료 1');
  eq('N1 알 수 없는 kind → other', N1.ingredients[0].kind, 'other');
  eq('N1 기본 targetMarginPct', N1.targetMarginPct, 30);
  eq('N1 기본 targetFoodCostPct', N1.targetFoodCostPct, 35);
  eq('N1 기본 targetDefectPct', N1.targetDefectPct, 5);
  eq('N1 기본 activeChannel', N1.activeChannel, 'store');
  eq('N1 기본 scaleMode', N1.scaleMode, 'flour');
  eq('N1 기본 today 형식', /^\d{4}-\d{2}-\d{2}$/.test(N1.today), true);
  eq('N1 mixLoss 기본 0', N1.mixLossPct, 0);

  var N2 = M.normalize({ targetMarginPct: '', targetFoodCostPct: '', targetDefectPct: '' });
  eq('N2 빈 목표값 → 기본 마진', N2.targetMarginPct, 30);
  eq('N2 빈 목표값 → 기본 재료원가', N2.targetFoodCostPct, 35);
  eq('N2 빈 목표값 → 기본 폐기율', N2.targetDefectPct, 5);

  var ings45 = [];
  for (var ii = 0; ii < 45; ii++) ings45.push({ name: '재료' + (ii + 1), kind: 'other', bakersPct: 1, pricePerKg: 100 });
  var N3 = M.normalize({ ingredients: ings45 });
  eq('N3 최대 40행 절단', N3.ingredients.length, 40);

  var N4 = M.normalize({ ingredients: [{ name: '밀가루', kind: 'flour', bakersPct: -5, pricePerKg: -100 }] });
  eq('N4 음수 베이커스 0', N4.ingredients[0].bakersPct, 0);
  eq('N4 음수 단가 0', N4.ingredients[0].pricePerKg, 0);

  var O1 = M.compute(baseInput({ targetMarginPct: 120 }));
  eq('O1 목표 마진 120 → 95', O1.input.targetMarginPct, 95);
  ok('O1 목표 마진 경고', O1.warnings.some(function (w) { return w.key === 'margin-clamp'; }));

  var O2 = M.compute(baseInput({ targetFoodCostPct: 150, targetDefectPct: -3 }));
  eq('O2 재료원가 150 → 100', O2.input.targetFoodCostPct, 100);
  eq('O2 폐기율 -3 → 0', O2.input.targetDefectPct, 0);
  ok('O2 재료원가 경고', O2.warnings.some(function (w) { return w.key === 'foodcost-clamp'; }));
  ok('O2 폐기율 경고', O2.warnings.some(function (w) { return w.key === 'targetdefect-under'; }));

  var O3 = M.compute(baseInput({ targetFlourG: -100 }));
  eq('O3 음수 밀가루 0', O3.input.targetFlourG, 0);
  ok('O3 음수 밀가루 경고', O3.warnings.some(function (w) { return w.key === 'flour-negative'; }));
  eq('O3 none', O3.verdict.level, 'none');

  var O4 = M.compute(withIng([
    { name: '밀가루', kind: 'flour', bakersPct: -10, pricePerKg: -500 },
    { name: '물', kind: 'water', bakersPct: 60, pricePerKg: 0 }
  ]));
  ok('O4 재료 음수 경고 2건', O4.warnings.some(function (w) { return w.key === 'pct-negative-0'; }) && O4.warnings.some(function (w) { return w.key === 'price-negative-0'; }));

  var O5 = M.compute(baseInput({ storePrice: -100, packagingPerPiece: -50, laborCostBatch: -1000, deliveryBurdenPerOrder: -500 }));
  ok('O5 판매가 음수 경고', O5.warnings.some(function (w) { return w.key === 'storePrice-negative' && w.text.indexOf('매장 판매가') >= 0; }));
  ok('O5 포장비 음수 경고', O5.warnings.some(function (w) { return w.key === 'packagingPerPiece-negative' && w.text.indexOf('포장비') >= 0; }));
  ok('O5 인건비 음수 경고', O5.warnings.some(function (w) { return w.key === 'laborCostBatch-negative' && w.text.indexOf('인건비') >= 0; }));
  ok('O5 배달비 음수 경고', O5.warnings.some(function (w) { return w.key === 'deliveryBurdenPerOrder-negative'; }));

  var O6 = M.compute(baseInput({ storeCardFeePct: 120, deliveryCommissionPct: 150, deliveryPaymentFeePct: 130 }));
  eq('O6 카드 수수료 120 → 100', O6.input.storeCardFeePct, 100);
  eq('O6 중개 150 → 100', O6.input.deliveryCommissionPct, 100);
  eq('O6 결제 130 → 100', O6.input.deliveryPaymentFeePct, 100);
  ok('O6 카드 경고', O6.warnings.some(function (w) { return w.key === 'cardfee-clamp'; }));
  ok('O6 중개 경고', O6.warnings.some(function (w) { return w.key === 'comm-clamp'; }));
  ok('O6 결제 경고', O6.warnings.some(function (w) { return w.key === 'payfee-clamp'; }));

  var O7 = M.compute(baseInput({ recipeName: '  소금빵  ' }));
  eq('O7 레시피 이름 trim', O7.input.recipeName, '소금빵');
  var O8 = M.compute(baseInput({ recipeName: null }));
  eq('O8 레시피 이름 null → 빈값', O8.input.recipeName, '');
  ok('O8 요약 기본 이름', M.summaryText(O8).indexOf('레시피: 이름 없는 레시피') >= 0);

  var O9 = M.compute(baseInput({ targetPieces: 10, scaleMode: 'flour' }));
  eq('O9 flour 모드에서는 targetPieces 미사용', O9.metrics.pieces, 16);

  var OA = M.compute(baseInput({ scaleMode: 'piece', targetPieces: 10, doughPerPieceG: 100 }));
  near('O10 piece 모드 밀가루', OA.metrics.flourInputG, 625, 1e-9);
  near('O10 piece 모드 밀가루 총량', OA.metrics.totalFlourG, 625, 1e-9);
  eq('O10 piece 모드 분할 10', OA.metrics.pieces, 10);
  eq('O10 piece 모드 판매 가능 10', OA.metrics.sellablePieces, 10);

  /* 채널 비교 finding */
  var OB = M.compute(baseInput({ activeChannel: 'store', deliveryPrice: 1200, deliveryCommissionPct: 20 }));
  ok('O11 채널 비교 finding', !!findText(OB.findings, '최고 채널 매장 직판 — 개당 +938원 · 배치 +15,000원'));
  ok('O11 채널 비교 detail', !!findText(OB.findings, '매장 직판 +938원(93.8%) · 배달앱 +898원(74.8%) · 카페 도매납품 +938원(93.8%)'));
  ok('O11 배달앱−매장 차이', !!findText(OB.findings, '배달앱−매장 차이 -40원/개'));

  /* 최고 채널이 도매인 경우 */
  var OC = M.compute(baseInput({ activeChannel: 'store', storePrice: 50, storeCardFeePct: 1.5, deliveryPrice: 50, wholesalePrice: 950, wholesaleDeliveryPerPiece: 0 }));
  eq('O12 최고 채널 wholesale', OC.metrics.bestChannel.id, 'wholesale');
  eq('O12 매장 적자', OC.verdict.level, 'bad');

  /* 배합비 ok → warn 우선순위: 마진 미달이 먼저 */
  var OD = M.compute(baseInput({ targetMarginPct: 95, targetFoodCostPct: 1, defectPct: 3, targetDefectPct: 1 }));
  eq('O13 warn 우선순위 마진', OD.verdict.title, '마진율 93.3% · 목표 95.0% 미달');

  /* 적자일 때는 마진 미달 사유를 따로 넣지 않음 */
  var OE = M.compute(withIng([
    { name: '밀가루', kind: 'flour', bakersPct: 100, pricePerKg: 1200 },
    { name: '물', kind: 'water', bakersPct: 60, pricePerKg: 0 }
  ], { storePrice: 60, targetFoodCostPct: 100 }));
  ok('O14 적자 reasons에 margin-below 없음', !findKey(OE.verdict.reasons, 'margin-below'));

  /* 손익분기 ceil 경계: 정확히 나누어떨어지는 경우 */
  var OF = M.compute(withIng([
    { name: '밀가루', kind: 'flour', bakersPct: 100, pricePerKg: 1000 },
    { name: '물', kind: 'water', bakersPct: 60, pricePerKg: 0 }
  ], { doughPerPieceG: 100, storePrice: 1000 }));
  eq('O15 손익분기 정확히 1개', OF.metrics.breakEvenPieces, 1);

  /* 물 행 없음 */
  var OG = M.compute(withIng([
    { name: '밀가루', kind: 'flour', bakersPct: 100, pricePerKg: 1000 },
    { name: '버터', kind: 'other', bakersPct: 50, pricePerKg: 10000 }
  ]));
  near('O16 물 없음 수분율 0', OG.metrics.hydrationPct, 0, 1e-9);
  ok('O16 waterEmpty flag', OG.flags.waterEmpty === true);
  ok('O16 finding 물 없음', !!findText(OG.findings, '(수분 재료 행 없음)'));
})();
