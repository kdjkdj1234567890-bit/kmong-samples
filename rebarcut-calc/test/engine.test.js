/* RebarCut Calc 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__rccTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var M = window.RCC;
  var T = window.__rccTests = [];
  var TODAY = '2026-12-22';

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
  function has(arr, v) { return arr.indexOf(v) >= 0; }
  function keysOf(warnings) { return warnings.map(function (w) { return w.key; }); }
  function levelsOf(warnings) { return warnings.map(function (w) { return w.level + ':' + w.key; }); }
  function findW(warnings, key) {
    for (var i = 0; i < warnings.length; i++) if (warnings[i].key === key) return warnings[i];
    return null;
  }
  function rebar(members, extra) {
    var r = { barSize: 'D13', stockMode: '8m', stockCustomMm: 0, kerfMm: 3, pricePerTon: 1050000, members: members };
    if (extra) Object.keys(extra).forEach(function (k) { r[k] = extra[k]; });
    return M.computeRebar(r);
  }
  function conc(extra) {
    var c = {
      sections: [{ name: 'S', w: 6, l: 4, h: 0.15, count: 1 }],
      mixId: '25-24-150', unitPrice: 116000, allowancePct: 3, truckCapacity: 6,
      pumpCost: 450000, night: false, weekend: false, quote: 0
    };
    if (extra) Object.keys(extra).forEach(function (k) { c[k] = extra[k]; });
    return M.computeConcrete(c);
  }
  function baseInput(extra) {
    var x = {
      preset: null, today: TODAY,
      rebar: { barSize: 'D13', stockMode: '8m', stockCustomMm: 0, kerfMm: 3, pricePerTon: 1050000,
        members: [{ name: '주근', lengthMm: 3950, qty: 8 }, { name: '보조근', lengthMm: 2600, qty: 12 }] },
      concrete: { sections: [{ name: '바닥', w: 6, l: 4, h: 0.15, count: 1 }],
        mixId: '25-24-150', unitPrice: 116000, allowancePct: 3, truckCapacity: 6, pumpCost: 450000,
        night: false, weekend: false, quote: 880128 }
    };
    if (extra) {
      Object.keys(extra).forEach(function (k) {
        if (k === 'rebar' || k === 'concrete') {
          Object.keys(extra[k]).forEach(function (kk) { x[k][kk] = extra[k][kk]; });
        } else x[k] = extra[k];
      });
    }
    return x;
  }

  /* ── 1. 유틸 ── */
  eq('VERSION 1.0.0', M.VERSION, '1.0.0');
  eq('num 숫자 문자열', M.num('1,234,000'), 1234000);
  eq('num mm 단위 제거', M.num('3,950mm'), 3950);
  eq('num 퍼센트 제거', M.num('15%'), 15);
  eq('num 숫자', M.num(-5), -5);
  eq('num null 0', M.num(null), 0);
  eq('num 빈 문자열 0', M.num(''), 0);
  eq('num 공백 0', M.num('   '), 0);
  eq('num 문자 0', M.num('abc'), 0);
  eq('max0 음수 0', M.max0(-3), 0);
  eq('clamp 상한', M.clamp(20, 0, 15), 15);
  eq('clamp 하한', M.clamp(-2, 0, 15), 0);
  eq('fmt 1000', M.fmt(1000), '1,000');
  eq('fmt 0', M.fmt(0), '0');
  eq('fmt 음수', M.fmt(-1234567), '-1,234,567');
  eq('fmt 소수 반올림', M.fmt(1234.6), '1,235');
  eq('fmtDec 5.4 3자리', M.fmtDec(5.4, 3), '5.400');
  eq('fmtDec 1234.5 1자리', M.fmtDec(1234.5, 1), '1,234.5');
  eq('fmtDec 0 3자리', M.fmtDec(0, 3), '0.000');
  eq('fmtDec NaN', M.fmtDec(NaN, 1), '—');
  eq('signed 양수', M.signed(5000), '+5,000');
  eq('signed 음수', M.signed(-5000), '-5,000');
  eq('signed 0', M.signed(0), '0');
  eq('pct 기본', M.pct(0.1234), '12.3%');
  eq('pct 0자리', M.pct(0.35, 0), '35%');
  eq('pct null', M.pct(null), '—');
  eq('round 1.5', M.round(1.5), 2);
  eq('round -1.5', M.round(-1.5), -2);
  eq('round1 12.34', M.round1(12.34), 12.3);
  eq('round2 12.575', M.round2(12.575), 12.58);
  eq('round3 4.13648', M.round3(4.13648), 4.136);
  eq('round3 4.1365', M.round3(4.1365), 4.137);
  ok('todayISO 형식', /^\d{4}-\d{2}-\d{2}$/.test(M.todayISO()), M.todayISO());
  eq('csvCell 일반', M.csvCell('주근'), '주근');
  eq('csvCell 쉼표 감쌈', M.csvCell('주근,상부'), '"주근,상부"');
  eq('csvCell 따옴표 이중', M.csvCell('a"b'), '"a""b"');
  eq('csvCell 개행 감쌈', M.csvCell('a\nb'), '"a\nb"');

  /* ── 2. 상수 ── */
  eq('철근 규격 6종', M.BAR_SIZES.length, 6);
  eq('D10 단위중량 0.560', M.BAR_MAP.D10.weight, 0.560);
  eq('D13 단위중량 0.995', M.BAR_MAP.D13.weight, 0.995);
  eq('D16 단위중량 1.560', M.BAR_MAP.D16.weight, 1.560);
  eq('D19 단위중량 2.250', M.BAR_MAP.D19.weight, 2.250);
  eq('D22 단위중량 3.040', M.BAR_MAP.D22.weight, 3.040);
  eq('D25 단위중량 3.980', M.BAR_MAP.D25.weight, 3.980);
  eq('정척 옵션 4종', M.STOCK_OPTIONS.length, 4);
  eq('비교 정척 3종', M.STOCK_COMPARE_MM.join(','), '8000,10000,12000');
  eq('기본 kerf 3', M.DEFAULT_KERF_MM, 3);
  eq('기본 단가 1,050,000', M.DEFAULT_PRICE_PER_TON, 1050000);
  eq('로스 경고 8%', M.LOSS_WARN_RATE, 0.08);
  eq('로스 강조 15%', M.LOSS_HIGH_RATE, 0.15);
  eq('배합 6종', M.MIXES.length, 6);
  eq('25-24-150 참고단가 116,000', M.MIX_MAP['25-24-150'].price, 116000);
  eq('25-18-150 참고단가 112,000', M.MIX_MAP['25-18-150'].price, 112000);
  eq('24-15-150 참고단가 108,000', M.MIX_MAP['24-15-150'].price, 108000);
  eq('30-24-150 참고단가 124,000', M.MIX_MAP['30-24-150'].price, 124000);
  eq('40-24-150 참고단가 142,000', M.MIX_MAP['40-24-150'].price, 142000);
  eq('custom 참고단가 0', M.MIX_MAP.custom.price, 0);
  eq('기본 할증 3%', M.DEFAULT_ALLOWANCE_PCT, 3);
  eq('할증 범위 0~15', M.ALLOWANCE_MIN_PCT + '~' + M.ALLOWANCE_MAX_PCT, '0~15');
  eq('기본 믹서트럭 6m³', M.DEFAULT_TRUCK_CAPACITY, 6);
  eq('기본 펌프카 450,000', M.DEFAULT_PUMP_COST, 450000);
  eq('야간 할증 10%', M.TIME_SURCHARGE.night, 0.10);
  eq('주말 할증 15%', M.TIME_SURCHARGE.weekend, 0.15);
  eq('견적 적정 하한 −5%', M.QUOTE_OK_LOW, -0.05);
  eq('견적 적정 상한 +8%', M.QUOTE_OK_HIGH, 0.08);
  eq('과다청구 기준 +15%', M.QUOTE_WARN_HIGH, 0.15);
  eq('stockLabelFor 8000', M.stockLabelFor(8000), '8m');
  eq('stockLabelFor 10000', M.stockLabelFor(10000), '10m');
  eq('stockLabelFor 12000', M.stockLabelFor(12000), '12m');
  eq('stockLabelFor 9000', M.stockLabelFor(9000), '9,000mm');
  var rs1 = M.resolveStock({ stockMode: '12m', stockCustomMm: 0 });
  ok('resolveStock 12m', rs1.mm === 12000 && rs1.label === '12m' && rs1.standard === true && !rs1.invalid);
  var rs2 = M.resolveStock({ stockMode: 'custom', stockCustomMm: 9000 });
  ok('resolveStock custom 9000', rs2.mm === 9000 && rs2.label === '9,000mm' && rs2.standard === false && !rs2.invalid);
  var rs3 = M.resolveStock({ stockMode: 'custom', stockCustomMm: 0 });
  ok('resolveStock custom 0 무효', rs3.invalid === true && rs3.mm === 0);

  /* ── 3. 프리셋 ── */
  eq('프리셋 3종', M.PRESETS.length, 3);
  eq('프리셋 id 순서', M.PRESETS.map(function (p) { return p.id; }).join(','), 'slab-ok,loss-warn,overquote');
  ok('프리셋 라벨 적정', M.PRESETS[0].label.indexOf('적정') >= 0);
  ok('프리셋 라벨 주의', M.PRESETS[1].label.indexOf('주의') >= 0);
  ok('프리셋 라벨 과다청구', M.PRESETS[2].label.indexOf('과다청구') >= 0);
  ok('프리셋마다 note 존재', M.PRESETS.every(function (p) { return p.note && p.note.length > 20; }));
  ok('프리셋마다 부재 존재', M.PRESETS.every(function (p) { return p.rebar.members.length >= 2; }));
  ok('프리셋마다 타설부위 존재', M.PRESETS.every(function (p) { return p.concrete.sections.length >= 2; }));
  eq('presetById 없음 null', M.presetById('nope'), null);
  eq('presetInput 없음 null', M.presetInput('nope'), null);
  var pi = M.presetInput('slab-ok');
  eq('presetInput preset id', pi.preset, 'slab-ok');
  pi.rebar.members[0].lengthMm = 1;
  eq('presetInput 복사본 — 원본 불변', M.presetById('slab-ok').rebar.members[0].lengthMm, 3950);
  ok('프리셋 1 부재 4종', M.presetById('slab-ok').rebar.members.length === 4);
  ok('프리셋 2 부재 2종', M.presetById('loss-warn').rebar.members.length === 2);
  ok('프리셋 3 부재 3종', M.presetById('overquote').rebar.members.length === 3);

  /* ── 4. 정규화 ── */
  var n = M.normalize({});
  eq('normalize 기본 규격 D13', n.rebar.barSize, 'D13');
  eq('normalize 기본 정척 8m', n.rebar.stockMode, '8m');
  eq('normalize 기본 kerf 3', n.rebar.kerfMm, 3);
  eq('normalize 기본 단가', n.rebar.pricePerTon, 1050000);
  eq('normalize 기본 배합', n.concrete.mixId, '25-24-150');
  eq('normalize 기본 레미콘 단가', n.concrete.unitPrice, 116000);
  eq('normalize 기본 할증 3', n.concrete.allowancePct, 3);
  eq('normalize 기본 트럭 6', n.concrete.truckCapacity, 6);
  eq('normalize 기본 펌프 450000', n.concrete.pumpCost, 450000);
  eq('normalize 기본 견적 0', n.concrete.quote, 0);
  eq('normalize night false', n.concrete.night, false);
  eq('normalize today 기본 채움', /^\d{4}-\d{2}-\d{2}$/.test(M.normalize({}).today), true);
  var n2 = M.normalize({
    today: TODAY,
    rebar: { barSize: 'D99', stockMode: '15m', kerfMm: '5', pricePerTon: '1,100,000',
      members: [{ name: '  주근 ', lengthMm: '3,950', qty: '8' }, { name: '', lengthMm: 0, qty: 0 }] },
    concrete: { mixId: 'nope', unitPrice: '120000', allowancePct: '4.5', truckCapacity: '7', pumpCost: '500000',
      sections: [{ name: '', w: '6', l: '4', h: '0.15', count: '2' }, { name: '', w: 0, l: 0, h: 0, count: 0 }] }
  });
  eq('normalize 잘못된 규격 → D13', n2.rebar.barSize, 'D13');
  eq('normalize 잘못된 정척 → 8m', n2.rebar.stockMode, '8m');
  eq('normalize kerf 문자열', n2.rebar.kerfMm, 5);
  eq('normalize 단가 콤마 문자열', n2.rebar.pricePerTon, 1100000);
  eq('normalize 부재명 trim', n2.rebar.members[0].name, '주근');
  eq('normalize 부재 길이 문자열', n2.rebar.members[0].lengthMm, 3950);
  eq('normalize 부재 수량 문자열', n2.rebar.members[0].qty, 8);
  eq('normalize 빈 부재 blank', n2.rebar.members[1].blank, true);
  eq('normalize 잘못된 배합 → 25-24-150', n2.concrete.mixId, '25-24-150');
  eq('normalize 레미콘 단가 문자열', n2.concrete.unitPrice, 120000);
  eq('normalize 할증 문자열', n2.concrete.allowancePct, 4.5);
  eq('normalize 트럭 문자열', n2.concrete.truckCapacity, 7);
  eq('normalize 펌프 문자열', n2.concrete.pumpCost, 500000);
  eq('normalize 부위명 기본값', n2.concrete.sections[0].name, '부위 1');
  eq('normalize 부위 개수 문자열', n2.concrete.sections[0].count, 2);
  eq('normalize 빈 부위 blank', n2.concrete.sections[1].blank, true);
  var nc = M.normalize({ concrete: { mixId: 'custom' } });
  eq('normalize custom 배합 단가 기본 0', nc.concrete.unitPrice, 0);
  eq('normalize custom mixId 유지', nc.concrete.mixId, 'custom');

  /* ── 5. 철근 절단 — kerf 경계 ── */
  var a = rebar([{ name: 'A', lengthMm: 1000, qty: 5 }]);
  eq('1000×5 8m → 1본', a.barCount, 1);
  eq('1000×5 총 부재 5,000', a.totalPieceMm, 5000);
  eq('1000×5 총 투입 8,000', a.totalInputMm, 8000);
  eq('1000×5 kerf 15', a.kerfTotalMm, 15);
  eq('1000×5 자투리 2,985', a.leftoverTotalMm, 2985);
  eq('1000×5 손실 3,000', a.lossMm, 3000);
  near('1000×5 로스율 37.5%', a.lossRate, 0.375);
  eq('1000×5 1번 정척 조각 5개', a.bars[0].items.length, 5);
  eq('1000×5 1번 정척 자투리 2,985', a.bars[0].leftoverMm, 2985);
  near('1000×5 1번 정척 사용율', a.bars[0].usedPct, 5000 / 8000);
  ok('1000×5 로스 경고', a.flags.lossWarn === true && a.flags.lossHigh === true);

  var b = rebar([{ name: 'A', lengthMm: 2666, qty: 3 }]);   /* 3×2669=8007 > 8000 */
  eq('2666×3 kerf3 → 2본', b.barCount, 2);
  eq('2666×3 FFD 2본', b.ffdBars, 2);
  eq('2666×3 BFD 2본', b.bfdBars, 2);
  eq('2666×3 총 투입 16,000', b.totalInputMm, 16000);
  eq('2666×3 총 부재 7,998', b.totalPieceMm, 7998);
  eq('2666×3 손실 8,002', b.lossMm, 8002);
  eq('2666×3 kerf 9', b.kerfTotalMm, 9);
  eq('2666×3 자투리 7,993', b.leftoverTotalMm, 7993);
  eq('2666×3 1번 정척 2개', b.bars[0].items.length, 2);
  eq('2666×3 1번 정척 자투리 2,662', b.bars[0].leftoverMm, 2662);
  eq('2666×3 2번 정척 1개', b.bars[1].items.length, 1);
  eq('2666×3 2번 정척 자투리 5,331', b.bars[1].leftoverMm, 5331);

  var c = rebar([{ name: 'A', lengthMm: 2663, qty: 3 }]);   /* 3×2666=7998 ≤ 8000 */
  eq('2663×3 kerf3 → 1본', c.barCount, 1);
  eq('2663×3 자투리 2mm', c.leftoverTotalMm, 2);
  eq('2663×3 손실 11mm', c.lossMm, 11);
  near('2663×3 로스율', c.lossRate, 11 / 8000, 1e-9);
  ok('2663×3 로스 경고 없음', c.flags.lossWarn === false && c.flags.lossHigh === false);

  var d = rebar([{ name: 'A', lengthMm: 2664, qty: 3 }]);   /* 3×2667=8001 > 8000 */
  eq('2664×3 kerf3 → 2본', d.barCount, 2);

  var e = rebar([{ name: 'A', lengthMm: 3997, qty: 2 }]);   /* 2×4000=8000 정확히 */
  eq('3997×2 → 1본 (딱 맞음)', e.barCount, 1);
  eq('3997×2 자투리 0', e.leftoverTotalMm, 0);
  eq('3997×2 kerf 6', e.kerfTotalMm, 6);
  var f = rebar([{ name: 'A', lengthMm: 3998, qty: 2 }]);   /* 2×4001=8002 */
  eq('3998×2 → 2본 (kerf로 초과)', f.barCount, 2);
  var g = rebar([{ name: 'A', lengthMm: 4000, qty: 2 }]);
  eq('4000×2 kerf3 → 2본', g.barCount, 2);
  var h = rebar([{ name: 'A', lengthMm: 4000, qty: 2 }], { kerfMm: 0 });
  eq('4000×2 kerf0 → 1본', h.barCount, 1);
  eq('kerf0 손실 0', h.lossMm, 0);
  eq('kerf0 로스율 0', h.lossRate, 0);

  var p7997 = rebar([{ name: 'A', lengthMm: 7997, qty: 1 }]);
  eq('7997×1 → 1본', p7997.barCount, 1);
  eq('7997×1 자투리 0', p7997.leftoverTotalMm, 0);
  var p7998 = rebar([{ name: 'A', lengthMm: 7998, qty: 1 }]);
  eq('7998×1 kerf3 → 절단 불가', p7998.barCount, 0);
  eq('7998×1 flags.hasImpossible', p7998.flags.hasImpossible, true);
  eq('7998×1 impossible 1건', p7998.impossible.length, 1);
  eq('7998×1 impossible reason kerf', p7998.impossible[0].reason, 'kerf');
  ok('7998×1 cut 경고 bad', findW(p7998.warnings, 'cut').level === 'bad');

  /* ── 6. 철근 로스 경계 ── */
  var iLoss = rebar([{ name: 'A', lengthMm: 7360, qty: 1 }]);  /* loss 640/8000 = 0.08 정확히 */
  near('로스율 정확히 8%', iLoss.lossRate, 0.08, 1e-9);
  eq('로스율 8% 경고 아님', iLoss.flags.lossWarn, false);
  var jLoss = rebar([{ name: 'A', lengthMm: 7359, qty: 1 }]);
  near('로스율 8.0125%', jLoss.lossRate, 0.080125, 1e-9);
  eq('로스율 8% 초과 경고', jLoss.flags.lossWarn, true);
  eq('로스율 8.0125% 강조 아님', jLoss.flags.lossHigh, false);
  var kLoss = rebar([{ name: 'A', lengthMm: 6800, qty: 1 }]);  /* loss 1200/8000 = 0.15 */
  near('로스율 정확히 15%', kLoss.lossRate, 0.15, 1e-9);
  eq('로스율 15% 강조 아님', kLoss.flags.lossHigh, false);
  var lLoss = rebar([{ name: 'A', lengthMm: 6799, qty: 1 }]);
  near('로스율 15.0125%', lLoss.lossRate, 0.150125, 1e-9);
  eq('로스율 15% 초과 강조', lLoss.flags.lossHigh, true);
  ok('로스율 경고 문구 존재', findW(jLoss.warnings, 'loss').text.indexOf('로스율 높음') >= 0, findW(jLoss.warnings, 'loss').text);

  /* ── 7. 프리셋 1 · 철근 절단 ── */
  var P1 = M.compute(M.presetInput('slab-ok'));
  var R1 = P1.rebar;
  eq('P1 규격 D13', R1.barLabel, 'D13');
  eq('P1 단위중량 0.995', R1.unitWeight, 0.995);
  eq('P1 정척 8m', R1.stockLabel, '8m');
  eq('P1 정척 길이 8000', R1.stockLengthMm, 8000);
  eq('P1 부재 4종', R1.members.length, 4);
  eq('P1 조각 34개', R1.piecesCount, 34);
  eq('P1 총 요구 길이 117,800', R1.totalPieceMm, 117800);
  eq('P1 필요 정척 15본', R1.barCount, 15);
  eq('P1 FFD 15본', R1.ffdBars, 15);
  eq('P1 BFD 15본', R1.bfdBars, 15);
  eq('P1 채택 FFD', R1.method, 'FFD');
  eq('P1 총 투입 120,000', R1.totalInputMm, 120000);
  eq('P1 손실 2,200', R1.lossMm, 2200);
  eq('P1 kerf 합 102', R1.kerfTotalMm, 102);
  eq('P1 자투리 합 2,098', R1.leftoverTotalMm, 2098);
  near('P1 로스율 1.83%', R1.lossRate, 2200 / 120000, 1e-9);
  eq('P1 총 투입 중량 119.4kg', R1.inputWeightKg, 119.4);
  eq('P1 총 투입 톤 0.119', R1.inputWeightTon, 0.119);
  eq('P1 철근 자재비 125,370', R1.materialCost, 125370);
  eq('P1 정척 1번 2개', R1.bars[0].items.length, 2);
  eq('P1 정척 1번 길이 3950', R1.bars[0].items[0].lengthMm, 3950);
  eq('P1 정척 1번 자투리 94', R1.bars[0].leftoverMm, 94);
  eq('P1 정척 1번 kerf 6', R1.bars[0].kerfMm, 6);
  near('P1 정척 1번 사용율', R1.bars[0].usedPct, 7900 / 8000, 1e-9);
  eq('P1 정척 9번 3900 2개', R1.bars[8].items.length === 2 && R1.bars[8].items[0].lengthMm === 3900, true);
  eq('P1 정척 9번 자투리 194', R1.bars[8].leftoverMm, 194);
  eq('P1 정척 12번 2600 3개', R1.bars[11].items.length === 3 && R1.bars[11].items[2].lengthMm === 2600, true);
  eq('P1 정척 12번 자투리 191', R1.bars[11].leftoverMm, 191);
  near('P1 정척 12번 사용율', R1.bars[11].usedPct, 7800 / 8000, 1e-9);
  eq('P1 정척 15번 2600 3개', R1.bars[14].items.length === 3 && R1.bars[14].items[0].lengthMm === 2600, true);
  eq('P1 정척 15번 자투리 191', R1.bars[14].leftoverMm, 191);
  var sumPiece = 0, sumKerf = 0, sumLeft = 0;
  R1.bars.forEach(function (b1) { sumPiece += b1.pieceMm; sumKerf += b1.kerfMm; sumLeft += b1.leftoverMm; });
  eq('P1 정척별 조각 합 = 총 부재', sumPiece, R1.totalPieceMm);
  eq('P1 정척별 kerf 합', sumKerf, R1.kerfTotalMm);
  eq('P1 정척별 자투리 합', sumLeft, R1.leftoverTotalMm);
  eq('P1 손실 = 자투리 + kerf', R1.lossMm, R1.leftoverTotalMm + R1.kerfTotalMm);
  eq('P1 각 정척 합 = 8000', R1.bars.every(function (b1) { return Math.abs(b1.pieceMm + b1.kerfMm + b1.leftoverMm - 8000) < 0.01; }), true);
  eq('P1 로스 경고 없음', R1.flags.lossWarn, false);
  eq('P1 현재 정척 최저가', R1.flags.currentIsCheapest, true);
  eq('P1 정척 변경 불필요', R1.rec.changeStock, false);
  eq('P1 warnings loss ok', findW(R1.warnings, 'loss').level, 'ok');
  eq('P1 warnings stock info', findW(R1.warnings, 'stock').level, 'info');

  /* 프리셋 1 · 정척 비교 */
  eq('P1 비교 3종', R1.comparison.length, 3);
  eq('P1 8m 비교 본수', R1.comparison[0].barCount, 15);
  eq('P1 8m 자재비', R1.comparison[0].materialCost, 125370);
  eq('P1 8m 추천', R1.comparison[0].isCheapest, true);
  eq('P1 8m 현재', R1.comparison[0].isCurrent, true);
  eq('P1 10m 비교 본수', R1.comparison[1].barCount, 15);
  eq('P1 10m 투입 150,000', R1.comparison[1].totalInputMm, 150000);
  near('P1 10m 로스율', R1.comparison[1].lossRate, 32200 / 150000, 1e-9);
  eq('P1 10m 중량 149.25', R1.comparison[1].inputWeightKg, 149.25);
  eq('P1 10m 자재비 156,713', R1.comparison[1].materialCost, 156713);
  eq('P1 10m 추천 아님', R1.comparison[1].isCheapest, false);
  eq('P1 12m 비교 본수', R1.comparison[2].barCount, 11);
  eq('P1 12m 투입 132,000', R1.comparison[2].totalInputMm, 132000);
  near('P1 12m 로스율', R1.comparison[2].lossRate, 14200 / 132000, 1e-9);
  eq('P1 12m 중량 131.34', R1.comparison[2].inputWeightKg, 131.34);
  eq('P1 12m 자재비 137,907', R1.comparison[2].materialCost, 137907);
  eq('P1 최저 정척 8m', R1.cheapest.label, '8m');

  /* ── 8. 프리셋 2 · 로스 경고·정척 추천 ── */
  var P2 = M.compute(M.presetInput('loss-warn'));
  var R2 = P2.rebar;
  eq('P2 정척 12본', R2.barCount, 12);
  eq('P2 총 부재 70,800', R2.totalPieceMm, 70800);
  eq('P2 총 투입 96,000', R2.totalInputMm, 96000);
  eq('P2 손실 25,200', R2.lossMm, 25200);
  eq('P2 kerf 48', R2.kerfTotalMm, 48);
  eq('P2 자투리 25,152', R2.leftoverTotalMm, 25152);
  near('P2 로스율 26.25%', R2.lossRate, 0.2625, 1e-9);
  eq('P2 중량 95.52kg', R2.inputWeightKg, 95.52);
  eq('P2 자재비 100,296', R2.materialCost, 100296);
  eq('P2 1번 정척 5950 1개', R2.bars[0].items.length === 1 && R2.bars[0].items[0].lengthMm === 5950, true);
  eq('P2 1번 정척 자투리 2047', R2.bars[0].leftoverMm, 2047);
  near('P2 1번 정척 사용율', R2.bars[0].usedPct, 5950 / 8000, 1e-9);
  eq('P2 9번 정척 2900 2개', R2.bars[8].items.length === 2 && R2.bars[8].items[0].lengthMm === 2900, true);
  eq('P2 9번 정척 자투리 2194', R2.bars[8].leftoverMm, 2194);
  eq('P2 로스 경고', R2.flags.lossWarn, true);
  eq('P2 로스 강조', R2.flags.lossHigh, true);
  eq('P2 정척 추천', R2.rec.changeStock, true);
  eq('P2 추천 12m', R2.rec.recommendedLabel, '12m');
  eq('P2 추천 길이 12000', R2.rec.recommendedMm, 12000);
  eq('P2 절감액 25,074', R2.rec.savingsWon, 25074);
  eq('P2 절감 길이 24,000', R2.rec.savingsMm, 24000);
  near('P2 절감률 25%', R2.rec.savingsPct, 0.25, 1e-9);
  eq('P2 8m 비교 12본', R2.comparison[0].barCount, 12);
  eq('P2 10m 비교 8본', R2.comparison[1].barCount, 8);
  eq('P2 10m 자재비 83,580', R2.comparison[1].materialCost, 83580);
  near('P2 10m 로스율', R2.comparison[1].lossRate, 9200 / 80000, 1e-9);
  eq('P2 12m 비교 6본', R2.comparison[2].barCount, 6);
  eq('P2 12m 투입 72,000', R2.comparison[2].totalInputMm, 72000);
  eq('P2 12m 중량 71.64', R2.comparison[2].inputWeightKg, 71.64);
  eq('P2 12m 자재비 75,222', R2.comparison[2].materialCost, 75222);
  near('P2 12m 로스율', R2.comparison[2].lossRate, 1200 / 72000, 1e-9);
  eq('P2 12m 추천', R2.comparison[2].isCheapest, true);
  eq('P2 최저 정척 12m', R2.cheapest.label, '12m');
  eq('P2 현재 정척 최저가 아님', R2.flags.currentIsCheapest, false);
  eq('P2 정척 추천 경고', R2.flags.stockRecWarn, true);
  eq('P2 loss 경고', findW(R2.warnings, 'loss').level, 'warn');
  eq('P2 stock 경고', findW(R2.warnings, 'stock').level, 'warn');
  ok('P2 loss 문구 15% 초과', findW(R2.warnings, 'loss').text.indexOf('15% 초과') >= 0, findW(R2.warnings, 'loss').text);

  /* ── 9. 프리셋 3 · 절단 ── */
  var P3 = M.compute(M.presetInput('overquote'));
  var R3 = P3.rebar;
  eq('P3 규격 D16', R3.barLabel, 'D16');
  eq('P3 단위중량 1.560', R3.unitWeight, 1.560);
  eq('P3 정척 10m', R3.stockLabel, '10m');
  eq('P3 정척 10본', R3.barCount, 10);
  eq('P3 총 부재 94,400', R3.totalPieceMm, 94400);
  eq('P3 총 투입 100,000', R3.totalInputMm, 100000);
  eq('P3 손실 5,600', R3.lossMm, 5600);
  eq('P3 kerf 96', R3.kerfTotalMm, 96);
  eq('P3 자투리 5,504', R3.leftoverTotalMm, 5504);
  near('P3 로스율 5.6%', R3.lossRate, 0.056, 1e-9);
  eq('P3 중량 156kg', R3.inputWeightKg, 156);
  eq('P3 자재비 163,800', R3.materialCost, 163800);
  eq('P3 로스 경고 없음', R3.flags.lossWarn, false);
  eq('P3 8m 비교 13본', R3.comparison[0].barCount, 13);
  eq('P3 8m 자재비 170,352', R3.comparison[0].materialCost, 170352);
  near('P3 8m 로스율', R3.comparison[0].lossRate, 9600 / 104000, 1e-9);
  eq('P3 10m 비교 10본', R3.comparison[1].barCount, 10);
  eq('P3 10m 자재비 163,800', R3.comparison[1].materialCost, 163800);
  eq('P3 12m 비교 9본', R3.comparison[2].barCount, 9);
  eq('P3 12m 자재비 176,904', R3.comparison[2].materialCost, 176904);
  eq('P3 10m 추천', R3.comparison[1].isCheapest, true);
  eq('P3 정척 변경 불필요', R3.rec.changeStock, false);

  /* ── 10. 정척 비교·추천 추가 ── */
  var m10 = rebar([{ name: 'A', lengthMm: 5900, qty: 4 }], { stockMode: '10m' });
  eq('10m 5900×4 → 4본', m10.barCount, 4);
  eq('10m 5900×4 총 투입 40,000', m10.totalInputMm, 40000);
  near('10m 5900×4 로스율 41%', m10.lossRate, 0.41, 1e-9);
  eq('10m 5900×4 → 12m 2본 추천', m10.rec.changeStock === true && m10.rec.recommendedLabel === '12m', true);
  eq('10m 5900×4 절감 16,716', m10.rec.savingsWon, 16716);
  near('10m 5900×4 절감률 40%', m10.rec.savingsPct, 0.4, 1e-9);
  eq('10m 5900×4 12m 비교 2본', m10.comparison[2].barCount, 2);
  eq('10m 5900×4 12m 자재비 25,074', m10.comparison[2].materialCost, 25074);
  near('10m 5900×4 12m 로스율', m10.comparison[2].lossRate, 400 / 24000, 1e-9);

  var nCustom = rebar([{ name: 'A', lengthMm: 4400, qty: 4 }], { stockMode: 'custom', stockCustomMm: 9000 });
  eq('custom 9000 → 2본', nCustom.barCount, 2);
  eq('custom 9000 라벨', nCustom.stockLabel, '9,000mm');
  eq('custom 9000 비표준', nCustom.stockStandard, false);
  eq('custom 9000 총 투입 18,000', nCustom.totalInputMm, 18000);
  eq('custom 9000 자투리 388', nCustom.leftoverTotalMm, 388);
  near('custom 9000 로스율', nCustom.lossRate, 400 / 18000, 1e-9);
  eq('custom 9000 비교 4종', nCustom.comparison.length, 4);
  eq('custom 9000 비교 마지막 9,000mm', nCustom.comparison[3].label, '9,000mm');
  eq('custom 9000 추천 9,000mm', nCustom.cheapest.label, '9,000mm');
  eq('custom 9000 현재 최저가', nCustom.flags.currentIsCheapest, true);
  var sameCustom = rebar([{ name: 'A', lengthMm: 3500, qty: 2 }], { stockMode: 'custom', stockCustomMm: 8000 });
  eq('custom 8000 = 표준 8000 → 비교 3종만', sameCustom.comparison.length, 3);
  eq('custom 8000 현재 표시', sameCustom.comparison[0].isCurrent, true);

  /* 정척 추천하되 로스 경고는 아닌 경우 (추천 경고) */
  var rw = M.compute(baseInput({
    rebar: { members: [
      { name: 'm0', lengthMm: 3000, qty: 1 }, { name: 'm1', lengthMm: 1700, qty: 1 },
      { name: 'm2', lengthMm: 2100, qty: 5 }, { name: 'm3', lengthMm: 1400, qty: 1 },
      { name: 'm4', lengthMm: 2600, qty: 5 }
    ] },
    concrete: { quote: 880128 }
  }));
  near('정척 추천 케이스 로스율 7.5%', rw.rebar.lossRate, 0.075, 1e-9);
  eq('정척 추천 케이스 로스 경고 없음', rw.rebar.flags.lossWarn, false);
  eq('정척 추천 케이스 추천 10m', rw.rebar.rec.recommendedLabel, '10m');
  eq('정척 추천 케이스 추천 경고', rw.rebar.flags.stockRecWarn, true);
  eq('정척 추천 케이스 종합 주의', rw.verdict.level, 'warn');
  ok('정척 추천 케이스 종합 제목', rw.verdict.title.indexOf('정척 10m 권장') >= 0, rw.verdict.title);

  /* ── 11. 잘못된 입력·예외 ── */
  var negP = rebar([{ name: 'A', lengthMm: 3950, qty: 2 }], { pricePerTon: -100 });
  eq('음수 단가 flags.negPrice', negP.flags.negPrice, true);
  eq('음수 단가 자재비 0', negP.materialCost, 0);
  eq('음수 단가 비교도 0', negP.comparison.every(function (x) { return x.materialCost === 0; }), true);
  eq('음수 단가 경고 key price', findW(negP.warnings, 'price').level, 'warn');
  eq('음수 단가여도 최저 정척 8m', negP.cheapest.label, '8m');
  eq('음수 단가 바 수 정상', negP.barCount, 1);

  var negK = rebar([{ name: 'A', lengthMm: 4000, qty: 2 }], { kerfMm: -2 });
  eq('음수 kerf → 0 보정', negK.kerfMm, 0);
  eq('음수 kerf flags.negKerf', negK.flags.negKerf, true);
  eq('음수 kerf 경고', findW(negK.warnings, 'kerf').level, 'warn');
  eq('음수 kerf 4000×2 → 1본', negK.barCount, 1);

  var bigK = rebar([{ name: 'A', lengthMm: 5000, qty: 2 }], { kerfMm: 80 });
  eq('과대 kerf → 50 보정', bigK.kerfMm, 50);
  eq('과대 kerf flags.kerfClamped', bigK.flags.kerfClamped, true);
  eq('과대 kerf 경고', findW(bigK.warnings, 'kerf').level, 'warn');

  var impLong = rebar([{ name: '긴 부재', lengthMm: 8500, qty: 2 }]);
  eq('8500mm 8m 정척 → 절단 불가', impLong.barCount, 0);
  eq('8500mm impossible reason length', impLong.impossible[0].reason, 'length');
  eq('8500mm flags.empty', impLong.flags.empty, true);
  eq('8500mm flags.hasImpossible', impLong.flags.hasImpossible, true);
  eq('8500mm impossibleCount 1', impLong.flags.impossibleCount, 1);
  ok('8500mm 경고 문구', findW(impLong.warnings, 'cut').text.indexOf('절단 불가') >= 0, findW(impLong.warnings, 'cut').text);

  var impMix = rebar([{ name: '긴 부재', lengthMm: 8500, qty: 1 }, { name: '짧은 부재', lengthMm: 2000, qty: 2 }]);
  eq('절단 불가 + 정상 → 정상만 계산', impMix.barCount, 1);
  eq('절단 불가 + 정상 → pieces 2', impMix.piecesCount, 2);
  eq('절단 불가 + 정상 → impossible 1', impMix.flags.impossibleCount, 1);
  eq('절단 불가 + 정상 → hasImpossible', impMix.flags.hasImpossible, true);

  var invM = rebar([{ name: 'A', lengthMm: 0, qty: 5 }, { name: 'B', lengthMm: 2000, qty: -1 }]);
  eq('0 이하 부재 → bars 0', invM.barCount, 0);
  eq('0 이하 부재 경고 2건', invM.warnings.filter(function (w) { return w.key === 'invalid-member'; }).length, 2);
  eq('0 이하 부재 flags.empty', invM.flags.empty, true);

  var negB = rebar([{ name: 'A', lengthMm: -100, qty: 2 }, { name: 'B', lengthMm: 1000, qty: 2 }]);
  eq('음수 길이 부재 제외 후 정상 계산', negB.barCount, 1);
  eq('음수 길이 부재 pieces 2', negB.piecesCount, 2);
  eq('음수 길이 부재 경고', findW(negB.warnings, 'invalid-member') !== null, true);

  var blankM = rebar([{ name: '', lengthMm: 0, qty: 0 }, { name: '', lengthMm: 2000, qty: 2 }]);
  eq('빈 부재 행 무시', blankM.barCount, 1);
  eq('빈 부재 행 경고 없음', blankM.warnings.every(function (w) { return w.key !== 'invalid-member'; }), true);
  eq('빈 부재 행 결과 members 1', blankM.members.length, 1);

  var emptyR = rebar([]);
  eq('부재 없음 → bars 0', emptyR.barCount, 0);
  eq('부재 없음 flags.empty', emptyR.flags.empty, true);
  eq('부재 없음 경고 empty', findW(emptyR.warnings, 'empty').level, 'warn');
  eq('부재 없음 비교 없음', emptyR.comparison.length, 0);
  eq('부재 없음 cheapest null', emptyR.cheapest, null);
  eq('부재 없음 rec.changeStock false', emptyR.rec.changeStock, false);
  eq('부재 없음 로스율 0', emptyR.lossRate, 0);

  var badStock = rebar([{ name: 'A', lengthMm: 1000, qty: 1 }], { stockMode: 'custom', stockCustomMm: 0 });
  eq('custom 0 → bars 0', badStock.barCount, 0);
  eq('custom 0 경고 stock', findW(badStock.warnings, 'stock').level, 'warn');
  eq('custom 0 flags.empty', badStock.flags.empty, true);

  /* cutPack·chooseCut 직접 검증 */
  var pieces = [{ parentIdx: 0, name: 'A', lengthMm: 3500 }, { parentIdx: 0, name: 'A', lengthMm: 3500 },
    { parentIdx: 0, name: 'A', lengthMm: 3500 }, { parentIdx: 0, name: 'A', lengthMm: 3500 },
    { parentIdx: 1, name: 'B', lengthMm: 2000 }, { parentIdx: 1, name: 'B', lengthMm: 2000 }, { parentIdx: 1, name: 'B', lengthMm: 2000 }];
  var ffdBins = M.cutPack(pieces, 8000, 3, 'ffd');
  eq('cutPack FFD 3본', ffdBins.length, 3);
  eq('cutPack FFD 조각 5개', ffdBins[0].items.length + ffdBins[1].items.length + ffdBins[2].items.length, 7);
  eq('cutPack FFD 모든 정척 용량 이내', ffdBins.every(function (b1) { return b1.pieceMm + b1.kerfMm + b1.leftoverMm <= 8000.01; }), true);
  eq('cutPack FFD 1번 정척 자투리 994', ffdBins[0].leftoverMm, 994);
  eq('cutPack FFD 3번 정척 자투리 1991', ffdBins[2].leftoverMm, 1991);
  var bfdBins = M.cutPack(pieces, 8000, 3, 'bfd');
  eq('cutPack BFD 3본', bfdBins.length, 3);
  eq('cutPack BFD 모든 정척 용량 이내', bfdBins.every(function (b1) { return b1.pieceMm + b1.kerfMm + b1.leftoverMm <= 8000.01; }), true);
  var ch = M.chooseCut(pieces, 8000, 3);
  eq('chooseCut ffdBars', ch.ffdBars, 3);
  eq('chooseCut bfdBars', ch.bfdBars, 3);
  eq('chooseCut method는 최소 본수', ch.bins.length, Math.min(ch.ffdBars, ch.bfdBars));
  eq('chooseCut 동률이면 FFD', ch.method, 'FFD');
  eq('cutPack pieceMm 반올림', M.cutPack([{ parentIdx: 0, name: 'A', lengthMm: 3333.33 }], 8000, 2, 'ffd')[0].pieceMm, 3333.33);

  /* ── 12. 레미콘 물량·할증·트럭 ── */
  eq('배합 6종 라벨', M.MIXES.map(function (x) { return x.id; }).join(','), '25-24-150,25-18-150,24-15-150,30-24-150,40-24-150,custom');
  var c1 = conc({});
  eq('c1 순 체적 3.6', c1.netVolume, 3.6);
  eq('c1 발주 3.708', c1.orderVolume, 3.708);
  eq('c1 할증률 3', c1.allowancePct, 3);
  eq('c1 트럭 1대', c1.truckCount, 1);
  eq('c1 마지막 차량 3.708', c1.lastTruckLoad, 3.708);
  eq('c1 자재비 430,128', c1.materialCost, 430128);
  eq('c1 펌프카 450,000', c1.pumpCost, 450000);
  eq('c1 시간 할증 0', c1.timeSurcharge, 0);
  eq('c1 예상 원가 880,128', c1.expected, 880128);
  eq('c1 견적 미입력 level none', c1.quote.level, 'none');
  eq('c1 견적 미입력 label', c1.quote.label, '견적 미입력');
  eq('c1 적정 하한 836,122', c1.quote.range.low, 836122);
  eq('c1 적정 상한 950,538', c1.quote.range.high, 950538);
  eq('c1 과다 기준 1,012,147', c1.quote.range.warnHigh, 1012147);
  eq('c1 truckRounded true', c1.flags.truckRounded, true);
  eq('c1 경고 truck info + quote info', levelsOf(c1.warnings).join(','), 'info:truck,info:quote');

  var cMulti = conc({ allowancePct: 0, sections: [
    { name: '바닥', w: 10, l: 10, h: 0.1, count: 2 },
    { name: '보', w: 0.5, l: 10, h: 0.4, count: 2 }
  ] });
  eq('다부위 순 체적 20 + 4 = 24', cMulti.netVolume, 24);
  eq('다부위 할증 0 → 발주 24', cMulti.orderVolume, 24);
  eq('다부위 트럭 4대', cMulti.truckCount, 4);
  eq('다부위 마지막 6', cMulti.lastTruckLoad, 6);
  eq('다부위 truckRounded false', cMulti.flags.truckRounded, false);
  eq('다부위 자재비 2,784,000', cMulti.materialCost, 2784000);
  eq('다부위 예상 3,234,000', cMulti.expected, 3234000);
  eq('다부위 부위 2개', cMulti.sections.length, 2);
  near('다부위 부위 체적', cMulti.sections[0].volumeR, 20, 1e-9);

  var c13 = conc({ sections: [{ name: 'S', w: 1, l: 1, h: 13, count: 1 }], allowancePct: 0 });
  eq('13m³ → 트럭 3대', c13.truckCount, 3);
  eq('13m³ 마지막 차량 1', c13.lastTruckLoad, 1);
  eq('13m³ truckRounded true', c13.flags.truckRounded, true);
  eq('13m³ 자재비 1,508,000', c13.materialCost, 1508000);
  eq('13m³ 예상 1,958,000', c13.expected, 1958000);

  var cCap = conc({ truckCapacity: 0, allowancePct: 0, sections: [{ name: 'S', w: 6, l: 4, h: 0.5, count: 1 }] });
  eq('트럭 용량 0 → 6 대체', cCap.truckCapacity, 6);
  eq('트럭 용량 0 경고', findW(cCap.warnings, 'truck').level, 'warn');
  eq('트럭 용량 0 12m³ → 2대', cCap.truckCount, 2);
  eq('트럭 용량 0 마지막 6', cCap.lastTruckLoad, 6);
  eq('트럭 용량 0 자재비 1,392,000', cCap.materialCost, 1392000);
  eq('트럭 용량 0 예상 1,842,000', cCap.expected, 1842000);

  /* 할증률 경계·클램프 */
  var cA0 = conc({ allowancePct: 0 });
  eq('할증 0 → 발주 3.6', cA0.orderVolume, 3.6);
  eq('할증 0 자재비 417,600', cA0.materialCost, 417600);
  var cA5 = conc({ allowancePct: 5 });
  eq('할증 5 정상', cA5.allowancePct, 5);
  eq('할증 5 경고 없음', cA5.flags.allowanceHigh, false);
  eq('할증 5 warnings allowance 없음', findW(cA5.warnings, 'allowance'), null);
  eq('할증 5 발주 3.78', cA5.orderVolume, 3.78);
  var cA51 = conc({ allowancePct: 5.01 });
  eq('할증 5.01 경고', cA51.flags.allowanceHigh, true);
  eq('할증 5.01 allowance 경고', findW(cA51.warnings, 'allowance').level, 'warn');
  var cNegA = conc({ allowancePct: -5 });
  eq('할증 -5 → 0 보정', cNegA.allowancePct, 0);
  eq('할증 -5 flags.allowanceClamped', cNegA.flags.allowanceClamped, true);
  eq('할증 -5 발주 3.6', cNegA.orderVolume, 3.6);
  eq('할증 -5 예상 867,600', cNegA.expected, 867600);
  var cBigA = conc({ allowancePct: 20 });
  eq('할증 20 → 15 보정', cBigA.allowancePct, 15);
  eq('할증 20 flags.allowanceClamped', cBigA.flags.allowanceClamped, true);
  eq('할증 20 flags.allowanceHigh', cBigA.flags.allowanceHigh, true);
  eq('할증 20 allowance 경고 2건', cBigA.warnings.filter(function (w) { return w.key === 'allowance'; }).length, 2);
  eq('할증 20 발주 4.14', cBigA.orderVolume, 4.14);
  var cA15 = conc({ allowancePct: 15 });
  eq('할증 15 경계 정상', cA15.flags.allowanceClamped, false);
  eq('할증 15 flags.allowanceHigh', cA15.flags.allowanceHigh, true);
  eq('할증 15 allowance 경고 1건', cA15.warnings.filter(function (w) { return w.key === 'allowance'; }).length, 1);

  /* ── 13. 레미콘 원가·시간 할증·단가 ── */
  var cNight = conc({ night: true });
  eq('야간 할증 43,013', cNight.timeSurcharge, 43013);
  eq('야간 timeRate 0.1', cNight.timeRate, 0.10);
  eq('야간 예상 923,141', cNight.expected, 923141);
  var cWeek = conc({ weekend: true });
  eq('주말 할증 64,519', cWeek.timeSurcharge, 64519);
  eq('주말 timeRate 0.15', cWeek.timeRate, 0.15);
  eq('주말 예상 944,647', cWeek.expected, 944647);
  var cBoth = conc({ night: true, weekend: true });
  eq('야간+주말 timeRate 0.25', cBoth.timeRate, 0.25);
  eq('야간+주말 할증 107,532', cBoth.timeSurcharge, 107532);
  eq('야간+주말 예상 987,660', cBoth.expected, 987660);
  ok('야간+주말 시간 경고', findW(cBoth.warnings, 'time') !== null && findW(cBoth.warnings, 'time').text.indexOf('+25%') >= 0, findW(cBoth.warnings, 'time').text);

  var cH1 = conc({ unitPrice: 127600 });   /* 116,000 × 1.10 = 127,600 정확히 */
  eq('단가 +10% 경계 경고 아님', cH1.flags.unitHigh, false);
  var cH2 = conc({ unitPrice: 127601 });
  eq('단가 +10% 초과 경고', cH2.flags.unitHigh, true);
  eq('단가 +10% 초과 unit 경고', findW(cH2.warnings, 'unit').level, 'warn');
  ok('단가 경고 문구 19%대', findW(cH2.warnings, 'unit').text.indexOf('참고단가 116,000원') >= 0, findW(cH2.warnings, 'unit').text);
  var cL1 = conc({ unitPrice: 104399 });   /* 116,000 × 0.90 = 104,400 정확히 */
  eq('단가 −10% 미만 info', cL1.flags.unitLow, true);
  eq('단가 −10% 미만 unit info', findW(cL1.warnings, 'unit').level, 'info');
  var cL2 = conc({ unitPrice: 104400 });
  eq('단가 −10% 경계 info 아님', cL2.flags.unitLow, false);
  var cCustomMix = conc({ mixId: 'custom', unitPrice: 120000 });
  eq('custom 배합 라벨', cCustomMix.mixLabel, '직접 입력');
  eq('custom 배합 refPrice 0', cCustomMix.refPrice, 0);
  eq('custom 배합 단가 경고 없음', findW(cCustomMix.warnings, 'unit'), null);
  eq('custom 배합 자재비 444,960', cCustomMix.materialCost, 444960);
  eq('custom 배합 예상 894,960', cCustomMix.expected, 894960);

  var cPumpNeg = conc({ pumpCost: -100 });
  eq('음수 펌프카 → 0', cPumpNeg.pumpCost, 0);
  eq('음수 펌프카 flags.negPump', cPumpNeg.flags.negPump, true);
  eq('음수 펌프카 경고 1건', cPumpNeg.warnings.filter(function (w) { return w.key === 'pump'; }).length, 1);
  eq('음수 펌프카 예상 430,128', cPumpNeg.expected, 430128);
  var cPump0 = conc({ pumpCost: 0 });
  eq('펌프카 0 info 경고', findW(cPump0.warnings, 'pump').level, 'info');
  eq('펌프카 0 예상 430,128', cPump0.expected, 430128);

  var cSecBad = conc({ sections: [{ name: 'X', w: 0, l: 4, h: 0.15, count: 1 }, { name: 'Y', w: 2, l: 2, h: 0.1, count: 2 }] });
  eq('부위 0 제외 후 체적 0.8', cSecBad.netVolume, 0.8);
  eq('부위 0 제외 후 발주 0.824', cSecBad.orderVolume, 0.824);
  eq('부위 0 제외 후 자재비 95,584', cSecBad.materialCost, 95584);
  eq('부위 0 제외 후 예상 545,584', cSecBad.expected, 545584);
  eq('부위 0 flags.hasInvalidSection', cSecBad.flags.hasInvalidSection, true);
  eq('부위 0 section 경고', findW(cSecBad.warnings, 'section').level, 'warn');
  eq('부위 0 sections 2개 유지', cSecBad.sections.length, 2);
  eq('부위 0 valid false', cSecBad.sections[0].valid, false);

  var cEmpty = conc({ sections: [] });
  eq('부위 없음 net 0', cEmpty.netVolume, 0);
  eq('부위 없음 발주 0', cEmpty.orderVolume, 0);
  eq('부위 없음 트럭 0', cEmpty.truckCount, 0);
  eq('부위 없음 예상 0', cEmpty.expected, 0);
  eq('부위 없음 flags.empty', cEmpty.flags.empty, true);
  eq('부위 없음 section 경고', findW(cEmpty.warnings, 'section').level, 'warn');

  var cBlank = conc({ sections: [{ name: '', w: 0, l: 0, h: 0, count: 0 }] });
  eq('빈 부위 행 → 순 체적 0', cBlank.netVolume, 0);
  eq('빈 부위 행 결과 sections 0', cBlank.sections.length, 0);
  eq('빈 부위 행 flags.empty', cBlank.flags.empty, true);

  var cMany = conc({ allowancePct: 0, unitPrice: 100000, pumpCost: 0, night: true,
    sections: [{ name: 'S', w: 5, l: 4, h: 0.5, count: 1 }] });
  eq('cMany 순 체적 10', cMany.netVolume, 10);
  eq('cMany 자재비 1,000,000', cMany.materialCost, 1000000);
  eq('cMany 야간 할증 100,000', cMany.timeSurcharge, 100000);
  eq('cMany 펌프카 0 예상 1,100,000', cMany.expected, 1100000);
  eq('cMany 트럭 2대', cMany.truckCount, 2);
  eq('cMany 마지막 4', cMany.lastTruckLoad, 4);
  ok('cMany 시간 경고', findW(cMany.warnings, 'time') !== null);
  ok('cMany 단가 낮음 info', findW(cMany.warnings, 'unit').level === 'info');

  /* ── 14. 견적 판정 경계 (judgeQuote 직접) ── */
  var E = 1000000;
  var j0 = M.judgeQuote(E, 0);
  eq('판정 미입력 level none', j0.level, 'none');
  eq('판정 미입력 entered false', j0.entered, false);
  eq('판정 미입력 라벨', j0.label, '견적 미입력');
  eq('판정 미입력 하한', j0.range.low, 950000);
  eq('판정 미입력 상한', j0.range.high, 1080000);
  eq('판정 미입력 과다기준', j0.range.warnHigh, 1150000);
  var jNeg = M.judgeQuote(E, -50);
  eq('음수 견적 → 미입력 처리', jNeg.level, 'none');
  var jOkLo = M.judgeQuote(E, 950000);
  eq('−5% 정확히 → 적정', jOkLo.level, 'ok');
  eq('−5% 정확히 라벨', jOkLo.label, '적정');
  eq('−5% 정확히 차이 -50,000', jOkLo.diff, -50000);
  var jWarnLo = M.judgeQuote(E, 949999);
  eq('−5% 미만 → 주의', jWarnLo.level, 'warn');
  ok('과소 견적 문구', jWarnLo.title.indexOf('낮습니다') >= 0 && jWarnLo.sub.indexOf('과소 견적') >= 0, jWarnLo.title + ' / ' + jWarnLo.sub);
  var jOk = M.judgeQuote(E, 1000000);
  eq('0% → 적정', jOk.level, 'ok');
  eq('0% diff 0', jOk.diff, 0);
  eq('0% diffPct 0', jOk.diffPct, 0);
  var jOkHi = M.judgeQuote(E, 1080000);
  eq('+8% 정확히 → 적정', jOkHi.level, 'ok');
  eq('+8% diff 80,000', jOkHi.diff, 80000);
  var jWarnHi = M.judgeQuote(E, 1080001);
  eq('+8% 초과 → 주의', jWarnHi.level, 'warn');
  eq('+8% 초과 라벨', jWarnHi.label, '주의');
  ok('주의 문구', jWarnHi.title.indexOf('추가금 협의 필요') >= 0, jWarnHi.title);
  var jWarnTop = M.judgeQuote(E, 1150000);
  eq('+15% 정확히 → 주의', jWarnTop.level, 'warn');
  eq('+15% 경계 라벨', jWarnTop.label, '주의');
  var jBad = M.judgeQuote(E, 1150001);
  eq('+15% 초과 → 과다청구 의심', jBad.level, 'bad');
  eq('과다 라벨', jBad.label, '과다청구 의심');
  eq('과다 diff 150,001', jBad.diff, 150001);
  ok('과다 문구 기준', jBad.sub.indexOf('과다청구 의심 기준') >= 0, jBad.sub);
  var jMid = M.judgeQuote(E, 1100000);
  eq('+10% → 주의', jMid.level, 'warn');
  var jBig = M.judgeQuote(E, 1300000);
  eq('+30% → 과다청구 의심', jBig.level, 'bad');
  near('+30% diffPct 0.3', jBig.diffPct, 0.3, 1e-9);

  /* ── 15. 프리셋 레미콘·종합 판정 ── */
  var C1 = P1.concrete;
  eq('P1 순 체적 5.4', C1.netVolume, 5.4);
  eq('P1 발주 5.562', C1.orderVolume, 5.562);
  eq('P1 트럭 1대', C1.truckCount, 1);
  eq('P1 자재비 645,192', C1.materialCost, 645192);
  eq('P1 예상 1,095,192', C1.expected, 1095192);
  eq('P1 견적 1,120,000', C1.quote.amount, 1120000);
  eq('P1 차이 +24,808', C1.quote.diff, 24808);
  near('P1 차이율 2.265%', C1.quote.diffPct, 24808 / 1095192, 1e-9);
  eq('P1 견적 판정 적정', C1.quote.level, 'ok');
  eq('P1 하한 1,040,432', C1.quote.range.low, 1040432);
  eq('P1 상한 1,182,807', C1.quote.range.high, 1182807);
  eq('P1 과다기준 1,259,471', C1.quote.range.warnHigh, 1259471);
  eq('P1 종합 level ok', P1.verdict.level, 'ok');
  eq('P1 종합 label 적정', P1.verdict.label, '적정');
  eq('P1 종합 source both', P1.verdict.source, 'both');
  ok('P1 종합 제목 견적·차이', P1.verdict.title.indexOf('1,120,000원') >= 0 && P1.verdict.title.indexOf('+24,808원') >= 0, P1.verdict.title);
  ok('P1 종합 부제 로스율', P1.verdict.sub.indexOf('1.8%') >= 0 && P1.verdict.sub.indexOf('15본') >= 0, P1.verdict.sub);

  var C2 = P2.concrete;
  eq('P2 순 체적 4.016', C2.netVolume, 4.016);
  eq('P2 발주 4.136', C2.orderVolume, 4.136);
  eq('P2 트럭 1대', C2.truckCount, 1);
  eq('P2 자재비 479,832', C2.materialCost, 479832);
  eq('P2 예상 929,832', C2.expected, 929832);
  eq('P2 견적 차이 +20,168', C2.quote.diff, 20168);
  near('P2 견적 차이율 2.169%', C2.quote.diffPct, 20168 / 929832, 1e-9);
  eq('P2 견적 판정 적정', C2.quote.level, 'ok');
  eq('P2 종합 level warn', P2.verdict.level, 'warn');
  eq('P2 종합 label 주의', P2.verdict.label, '주의');
  eq('P2 종합 source rebar', P2.verdict.source, 'rebar');
  ok('P2 종합 제목 로스율 26.3%', P2.verdict.title.indexOf('26.3%') >= 0 && P2.verdict.title.indexOf('로스율 높음') >= 0, P2.verdict.title);
  ok('P2 종합 부제 12m 절감', P2.verdict.sub.indexOf('12m') >= 0 && P2.verdict.sub.indexOf('25.0%') >= 0 && P2.verdict.sub.indexOf('25,074원') >= 0, P2.verdict.sub);

  var C3 = P3.concrete;
  eq('P3 순 체적 11.2', C3.netVolume, 11.2);
  eq('P3 발주 12.88', C3.orderVolume, 12.88);
  eq('P3 트럭 3대', C3.truckCount, 3);
  eq('P3 마지막 차량 0.88', C3.lastTruckLoad, 0.88);
  eq('P3 자재비 1,777,440', C3.materialCost, 1777440);
  eq('P3 시간 할증 444,360', C3.timeSurcharge, 444360);
  eq('P3 펌프카 650,000', C3.pumpCost, 650000);
  eq('P3 예상 2,871,800', C3.expected, 2871800);
  eq('P3 견적 3,400,000', C3.quote.amount, 3400000);
  eq('P3 차이 +528,200', C3.quote.diff, 528200);
  near('P3 차이율 18.39%', C3.quote.diffPct, 528200 / 2871800, 1e-9);
  eq('P3 견적 판정 bad', C3.quote.level, 'bad');
  eq('P3 견적 라벨 과다청구 의심', C3.quote.label, '과다청구 의심');
  eq('P3 과다 기준 3,302,570', C3.quote.range.warnHigh, 3302570);
  eq('P3 flags.allowanceHigh', C3.flags.allowanceHigh, true);
  eq('P3 flags.unitHigh', C3.flags.unitHigh, true);
  eq('P3 flags.night', C3.flags.night, true);
  eq('P3 flags.weekend', C3.flags.weekend, true);
  ok('P3 allowance 경고', findW(C3.warnings, 'allowance') !== null);
  ok('P3 unit 경고 +19%', findW(C3.warnings, 'unit') !== null && findW(C3.warnings, 'unit').text.indexOf('19.0%') >= 0, findW(C3.warnings, 'unit').text);
  ok('P3 time 경고 +25%', findW(C3.warnings, 'time') !== null && findW(C3.warnings, 'time').text.indexOf('+25%') >= 0, findW(C3.warnings, 'time').text);
  eq('P3 종합 level bad', P3.verdict.level, 'bad');
  eq('P3 종합 label 과다청구 의심', P3.verdict.label, '과다청구 의심');
  eq('P3 종합 source concrete', P3.verdict.source, 'concrete');
  ok('P3 종합 제목 528,200원', P3.verdict.title.indexOf('528,200원') >= 0 && P3.verdict.title.indexOf('18.4%') >= 0, P3.verdict.title);

  /* ── 16. 종합 판정 분기·진단 목록 ── */
  var noQuote = M.compute(baseInput({ concrete: { quote: 0 } }));
  eq('견적 미입력 종합 level none', noQuote.verdict.level, 'none');
  eq('견적 미입력 종합 label', noQuote.verdict.label, '견적 미입력');
  ok('견적 미입력 제목 본수·체적', noQuote.verdict.title.indexOf('철근') >= 0 && noQuote.verdict.title.indexOf('m³') >= 0, noQuote.verdict.title);

  var onlyLoss = M.compute(baseInput({
    rebar: { members: [{ name: 'A', lengthMm: 5950, qty: 8 }, { name: 'B', lengthMm: 2900, qty: 8 }], stockMode: '8m' },
    concrete: { quote: 0 }
  }));
  eq('견적 미입력 + 로스 경고 → 주의', onlyLoss.verdict.level, 'warn');
  eq('견적 미입력 + 로스 경고 source', onlyLoss.verdict.source, 'rebar');

  var impV = M.compute(baseInput({
    rebar: { members: [{ name: '긴 부재', lengthMm: 9000, qty: 1 }] },
    concrete: { quote: 0 }
  }));
  eq('절단 불가 종합 level bad', impV.verdict.level, 'bad');
  eq('절단 불가 종합 label', impV.verdict.label, '절단 불가');
  ok('절단 불가 종합 제목', impV.verdict.title.indexOf('정척보다 긴 부재') >= 0, impV.verdict.title);

  var impBad = M.compute(baseInput({
    rebar: { members: [{ name: '긴 부재', lengthMm: 9000, qty: 1 }] },
    concrete: { quote: 1300000 }
  }));
  eq('과다청구가 절단 불가보다 우선', impBad.verdict.label, '과다청구 의심');
  eq('과다청구 우선 level', impBad.verdict.level, 'bad');

  var allEmpty = M.compute({ rebar: { members: [] }, concrete: { sections: [], quote: 0 } });
  eq('전부 비어 있음 종합 label', allEmpty.verdict.label, '입력 대기');
  eq('전부 비어 있음 level none', allEmpty.verdict.level, 'none');

  var jZero = M.judgeQuote(0, 500000);
  eq('예상 원가 0 → 판정 보류 level none', jZero.level, 'none');
  eq('예상 원가 0 → 물량 없음 라벨', jZero.label, '물량 없음');
  eq('예상 원가 0 → entered false', jZero.entered, false);
  eq('예상 원가 0 → 범위 0', jZero.range.low === 0 && jZero.range.high === 0 && jZero.range.warnHigh === 0, true);
  eq('cEmpty 견적 라벨 물량 없음', cEmpty.quote.label, '물량 없음');
  ok('cEmpty 안내 문구', findW(cEmpty.warnings, 'quote').text.indexOf('견적을 판정하지 않습니다') >= 0, findW(cEmpty.warnings, 'quote').text);

  var noMembers = M.compute(baseInput({ rebar: { members: [] } }));
  eq('부재 없음 + 견적 적정 → 입력 대기', noMembers.verdict.level, 'none');
  eq('부재 없음 + 견적 적정 label', noMembers.verdict.label, '입력 대기');
  ok('부재 없음 제목', noMembers.verdict.title.indexOf('철근 부재를 입력하세요') >= 0 && noMembers.verdict.title.indexOf('적정') >= 0, noMembers.verdict.title);

  var noSections = M.compute(baseInput({ concrete: { sections: [], quote: 1120000 } }));
  eq('부위 없음 + 견적 입력 → 입력 대기', noSections.verdict.level, 'none');
  eq('부위 없음 + 견적 입력 label', noSections.verdict.label, '입력 대기');
  ok('부위 없음 제목', noSections.verdict.title.indexOf('레미콘 타설 부위를 입력하세요') >= 0 && noSections.verdict.title.indexOf('철근') >= 0, noSections.verdict.title);

  var noSections2 = M.compute(baseInput({ concrete: { sections: [], quote: 0 } }));
  eq('부위 없음 + 견적 미입력 → 입력 대기', noSections2.verdict.label, '입력 대기');
  ok('부위 없음 + 미입력 제목', noSections2.verdict.title.indexOf('레미콘 타설 부위를 입력하세요') >= 0, noSections2.verdict.title);

  var f1keys = P1.findings.map(function (f) { return f.level + ':' + f.key; });
  ok('P1 findings loss ok', has(f1keys, 'ok:loss'), f1keys.join(','));
  ok('P1 findings stock info', has(f1keys, 'info:stock'), f1keys.join(','));
  ok('P1 findings quote ok', has(f1keys, 'ok:quote'), f1keys.join(','));
  ok('P1 findings truck info', has(f1keys, 'info:truck'), f1keys.join(','));
  ok('P1 findings 중복 key 없음', f1keys.filter(function (x) { return x.indexOf('loss') >= 0; }).length === 1);

  var f2keys = P2.findings.map(function (f) { return f.level + ':' + f.key; });
  ok('P2 findings warn loss', has(f2keys, 'warn:loss'), f2keys.join(','));
  ok('P2 findings warn stock', has(f2keys, 'warn:stock'), f2keys.join(','));
  ok('P2 findings quote ok', has(f2keys, 'ok:quote'), f2keys.join(','));

  var f3keys = P3.findings.map(function (f) { return f.level + ':' + f.key; });
  eq('P3 findings 7건', P3.findings.length, 7);
  ok('P3 findings bad quote', has(f3keys, 'bad:quote'), f3keys.join(','));
  ok('P3 findings warn allowance', has(f3keys, 'warn:allowance'), f3keys.join(','));
  ok('P3 findings warn unit', has(f3keys, 'warn:unit'), f3keys.join(','));
  ok('P3 findings info time', has(f3keys, 'info:time'), f3keys.join(','));
  ok('P3 findings info truck', has(f3keys, 'info:truck'), f3keys.join(','));
  var qF3 = P3.findings.filter(function (f) { return f.key === 'quote'; })[0];
  ok('P3 quote finding amountText', qF3.amountText === '+528,200원', qF3.amountText);

  /* ── 17. 요약 텍스트 ── */
  var s1 = M.summaryText(P1);
  ok('요약 헤더', s1.indexOf('[철근·레미콘 견적 요약 — RebarCut Calc] 2026-12-22') === 0, s1.slice(0, 60));
  ok('요약 철근 규격', s1.indexOf('D13 · 0.995 kg/m · 정척 8m 8,000mm · 절단날 손실 3.0mm') >= 0, s1);
  ok('요약 부재 수', s1.indexOf('부재 4종 34개 · 총 요구 길이 117,800mm') >= 0, s1);
  ok('요약 정척 본수·FFD·BFD', s1.indexOf('필요 정척 15본 (FFD 15 · BFD 15 → FFD) · 총 투입 120,000mm') >= 0, s1);
  ok('요약 로스율', s1.indexOf('절단 로스율 1.8% (자투리 2,098mm + 절단날 손실 102mm)') >= 0, s1);
  ok('요약 중량·자재비', s1.indexOf('총 투입 중량 119.40kg (0.119t) · 자재비 125,370원 (1,050,000원/ton)') >= 0, s1);
  ok('요약 정척 비교·추천', s1.indexOf('8m 15본 125,370원') >= 0 && s1.indexOf('★추천') >= 0, s1);
  ok('요약 배치', s1.indexOf('1번[') >= 0 && s1.indexOf('자투리 94]') >= 0, s1);
  ok('요약 레미콘 헤더', s1.indexOf('■ 레미콘 (25-24-150 · 116,000원/m³ · 할증 3.0% · 믹서트럭 6.0m³)') >= 0, s1);
  ok('요약 순 체적→발주', s1.indexOf('순 체적 5.400m³ → 할증 반영 발주 5.562m³') >= 0, s1);
  ok('요약 믹서트럭', s1.indexOf('믹서트럭 1대 (마지막 차량 5.562m³)') >= 0, s1);
  ok('요약 원가', s1.indexOf('자재비 645,192원 + 펌프카 450,000원 + 야간·주말 할증 0원 = 예상 원가 1,095,192원') >= 0, s1);
  ok('요약 견적·판정', s1.indexOf('업체 견적 1,120,000원 → 차이 +24,808원 (2.3%) · 판정 적정') >= 0, s1);
  ok('요약 종합 판정', s1.indexOf('■ 종합 판정: 적정 — ') >= 0, s1);
  ok('요약 참고용 고지', s1.indexOf('참고용 시뮬레이션') >= 0, s1);

  var s2 = M.summaryText(P2);
  ok('요약2 권장 12m', s2.indexOf('권장: 정척 12m로 변경 — 25,074원 (25.0%) 절감') >= 0, s2);
  ok('요약2 종합 주의', s2.indexOf('■ 종합 판정: 주의 — ') >= 0 && s2.indexOf('26.3%') >= 0, s2);
  ok('요약2 12m 추천 표시', s2.indexOf('12m 6본 75,222원(로스 1.7%) ★추천') >= 0, s2);

  var s3 = M.summaryText(P3);
  ok('요약3 과다청구', s3.indexOf('과다청구 의심') >= 0 && s3.indexOf('2,871,800원') >= 0 && s3.indexOf('3,400,000원') >= 0, s3);
  ok('요약3 차이', s3.indexOf('+528,200원 (18.4%)') >= 0, s3);
  ok('요약3 배치 9본', s3.indexOf('필요 정척 10본') >= 0, s3);

  var sEmpty = M.summaryText(M.compute({}));
  ok('빈 결과 요약 크래시 없음', sEmpty.indexOf('절단 계산 없음') >= 0 && sEmpty.indexOf('입력 대기') >= 0, sEmpty);

  /* ── 18. CSV ── */
  var csv1 = M.csvText(P1);
  var l1 = csv1.split('\n');
  eq('CSV 헤더', l1[0], '구분,항목,수량,단위,단가(원),금액(원),비고');
  eq('CSV P1 부재 행 4개', csv1.split('\n').filter(function (l) { return l.indexOf('철근,부재 ') === 0; }).length, 4);
  ok('CSV P1 규격 행', csv1.indexOf('철근,규격 D13,1,식,,,"단위중량 0.995 kg/m · 정척 8m 8,000mm · 절단날 손실 3.0mm · 단가 1,050,000원/ton"') >= 0, l1[1]);
  ok('CSV P1 부재 행 내용', csv1.indexOf('철근,부재 기초 상부근,8,개,3950,,"3,950mm × 8개 = 31,600mm"') >= 0);
  ok('CSV P1 총 요구 길이', csv1.indexOf('철근,총 요구 길이,1,mm,,117800,117.8m') >= 0);
  ok('CSV P1 필요 정척', csv1.indexOf('철근,필요 정척 (8m),15,본,8000,,"FFD 15본 · BFD 15본 → FFD · 총 투입 120,000mm · 로스율 1.8%"') >= 0);
  eq('CSV P1 정척 배치 행 15개', csv1.split('\n').filter(function (l) { return l.indexOf('번 배치') >= 0; }).length, 15);
  ok('CSV P1 1번 배치', csv1.indexOf('철근,정척 1번 배치,2,개,,94,"기초 상부근 3,950mm + 기초 상부근 3,950mm · 자투리 94mm · 절단날 손실 6mm"') >= 0, l1.filter(function (l) { return l.indexOf('정척 1번') >= 0; })[0]);
  ok('CSV P1 총 투입 중량', csv1.indexOf('철근,총 투입 중량,1,식,1050000,125370,"119.40 kg (0.119 t) · 1,050,000원/ton"') >= 0);
  eq('CSV P1 정척 비교 행 3개', csv1.split('\n').filter(function (l) { return l.indexOf('정척 비교 ') >= 0; }).length, 3);
  ok('CSV P1 8m 비교 추천', csv1.indexOf('철근,정척 비교 8m,15,본,8000,125370,"총 120,000mm · 로스율 1.8% · 119.40kg · 추천 · 현재"') >= 0);
  ok('CSV P1 레미콘 배합', csv1.indexOf('레미콘,배합 25-24-150,1,식,116000,') >= 0);
  ok('CSV P1 부위 행', csv1.indexOf('레미콘,부위 바닥 슬래브,1,개,,3.6,6.00 × 4.00 × 0.15m × 1개 = 3.600m³') >= 0);
  ok('CSV P1 순 체적', csv1.indexOf('레미콘,순 체적,1,m³,,5.4,') >= 0);
  ok('CSV P1 발주 체적', csv1.indexOf('레미콘,할증 반영 발주 체적,1,m³,,5.562,할증률 3.0%') >= 0);
  ok('CSV P1 믹서트럭', csv1.indexOf('레미콘,믹서트럭,1,대,6,,용량 6.0m³ · 마지막 차량 5.562m³') >= 0);
  ok('CSV P1 자재비', csv1.indexOf('레미콘,레미콘 자재비,1,식,116000,645192,"5.562m³ × 116,000원"') >= 0);
  ok('CSV P1 펌프카', csv1.indexOf('레미콘,펌프카,1,회,,450000,') >= 0);
  ok('CSV P1 시간 할증 없음', csv1.indexOf('레미콘,야간·주말 할증,1,식,,0,적용 없음') >= 0);
  ok('CSV P1 총 예상 원가', csv1.indexOf('합계,총 예상 원가,1,식,,1095192,') >= 0);
  ok('CSV P1 업체 견적', csv1.indexOf('판정,업체 견적,1,식,,1120000,"적정 — 업체 견적 1,120,000원 — 예상 원가 대비 +24,808원 (2.3%)"') >= 0);
  ok('CSV P1 차이', csv1.indexOf('판정,예상 원가 대비 차이,1,식,,24808,"+24,808원 · 2.3%"') >= 0, csv1.split('\n').slice(-3).join('\n'));
  ok('CSV P1 종합', csv1.indexOf('판정,종합,1,식,,,"적정 — 업체 견적 1,120,000원 — 예상 원가 대비 +24,808원 (2.3%) · 적정 범위 안 · 철근 로스율 1.8% · 정척 15본"') >= 0);

  var csv2 = M.csvText(P2);
  ok('CSV P2 추천 12m', csv2.indexOf('철근,정척 비교 12m,6,본,12000,75222,"총 72,000mm · 로스율 1.7% · 71.64kg · 추천"') >= 0, csv2.split('\n').filter(function (l) { return l.indexOf('정척 비교 12m') >= 0; })[0]);
  ok('CSV P2 주의 판정', csv2.indexOf('주의 — ') >= 0);
  ok('CSV P2 종합 chunk', csv2.indexOf('판정,종합,1,식,,,"주의 — 철근 절단 로스율 26.3% — 로스율 높음 · 정척 12m로 바꾸면 25.0% 절감 (25,074원) · 레미콘 견적은 적정"') >= 0);

  var csv3 = M.csvText(P3);
  ok('CSV P3 시간 할증', csv3.indexOf('야간 +10% · 주말 +15%') >= 0, csv3.split('\n').filter(function (l) { return l.indexOf('야간·주말') >= 0; })[0]);
  ok('CSV P3 과다청구', csv3.indexOf('과다청구 의심 — ') >= 0);
  ok('CSV P3 차이', csv3.indexOf('+528,200원 · 18.4%') >= 0);
  ok('CSV P3 미입력 없음', csv3.indexOf('견적 미입력') < 0);

  var csvEmpty = M.csvText(M.compute({}));
  ok('CSV 빈 결과 헤더·미입력', csvEmpty.split('\n')[0] === l1[0] && csvEmpty.indexOf('판정,종합,1,식,,,입력 대기 — ') >= 0, csvEmpty.split('\n').slice(-1)[0]);

  var csvComma = M.csvText(M.compute(baseInput({
    rebar: { members: [{ name: '주근,상부', lengthMm: 1000, qty: 1 }] },
    concrete: { sections: [{ name: '슬래브 "A"', w: 1, l: 1, h: 0.1, count: 1 }], quote: 0 }
  })));
  ok('CSV 이름 쉼표·따옴표 이스케이프', csvComma.indexOf('"부재 주근,상부"') >= 0 && csvComma.indexOf('"부위 슬래브 ""A"""') >= 0, csvComma);

  /* ── 19. 일관성 (모든 프리셋) ── */
  M.PRESETS.forEach(function (p) {
    var res = M.compute(M.presetInput(p.id));
    var r = res.rebar, c = res.concrete;
    ok('일관성 ' + p.id + ' 정척별 합 = 총 투입', r.bars.every(function (b) {
      return Math.abs((b.pieceMm + b.kerfMm + b.leftoverMm) - r.stockLengthMm) < 0.01;
    }), 'bars=' + r.bars.length);
    ok('일관성 ' + p.id + ' 손실 = 자투리+kerf', r.lossMm === M.round2(r.leftoverTotalMm + r.kerfTotalMm));
    ok('일관성 ' + p.id + ' 비교 현재 일치', r.comparison.some(function (x) { return x.isCurrent && x.barCount === r.barCount && x.materialCost === r.materialCost; }));
    ok('일관성 ' + p.id + ' 최저 1개', r.comparison.filter(function (x) { return x.isCheapest; }).length === 1);
    ok('일관성 ' + p.id + ' 예상 원가 합', Math.abs(c.expected - M.round(c.materialCost + c.pumpCost + c.timeSurcharge)) <= 2, c.expected + ' vs ' + (c.materialCost + c.pumpCost + c.timeSurcharge));
    ok('일관성 ' + p.id + ' 발주 ≥ 순 체적', c.orderVolume >= c.netVolume);
    ok('일관성 ' + p.id + ' 트럭 용량 커버', c.truckCount * c.truckCapacity >= c.orderVolumeRaw - 1e-9);
    ok('일관성 ' + p.id + ' findings 존재', res.findings.length >= 4);
  });

})();
