/* WoodCut Calc 단위 테스트 — QuickJS 또는 브라우저에서 실행
   window.__wccTests 에 결과 배열을 남긴다 (run_tests.py가 읽는다) */
(function () {
  'use strict';
  var M = window.WCC;
  var T = window.__wccTests = [];
  var TODAY = '2026-12-23';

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
  function findText(findings, sub) {
    for (var i = 0; i < findings.length; i++) if (String(findings[i].text).indexOf(sub) >= 0) return findings[i];
    return null;
  }
  function baseSheet(extra) {
    var s = {
      presetId: '1220x2440', customW: 1220, customH: 2440, kerfMm: 3.2, trimMm: 10,
      unitPrice: 32000, cutFeeMode: 'perCut', cutFee: 1000, edgeBandPricePerM: 1500, quote: 0
    };
    if (extra) Object.keys(extra).forEach(function (k) { s[k] = extra[k]; });
    return s;
  }
  function makeInput(parts, sheetExtra) {
    return { preset: null, today: TODAY, sheet: baseSheet(sheetExtra), parts: parts };
  }
  function onePart(w, h, rot, extra) {
    var p = { name: '부재A', wMm: w, hMm: h, qty: 1, rotatable: rot !== false };
    if (extra) Object.keys(extra).forEach(function (k) { p[k] = extra[k]; });
    return p;
  }

  /* 배치 불변식 검사 */
  function checkInvariants(tag, res) {
    var c = res.cut;
    if (c.sheetCount === 0) return;
    var ux = c.trimMm, uy = c.trimMm, uw = c.usableW, uh = c.usableH;
    c.sheets.forEach(function (s) {
      var area = 0;
      s.placements.forEach(function (p, i) {
        ok(tag + ' s' + s.no + ' ' + i + ' 사용영역 안', p.x >= ux - 1e-6 && p.y >= uy - 1e-6 && p.x + p.w <= ux + uw + 1e-4 && p.y + p.h <= uy + uh + 1e-4, 'x=' + p.x + ' y=' + p.y + ' w=' + p.w + ' h=' + p.h);
        if (!p.rotatable) ok(tag + ' s' + s.no + ' ' + i + ' 결고정 방향', p.rotated === false && p.w === p.origW && p.h === p.origH, p.name);
        if (p.rotated) ok(tag + ' s' + s.no + ' ' + i + ' 회전 치수 교환', Math.abs(p.w - p.origH) < 1e-9 && Math.abs(p.h - p.origW) < 1e-9, p.w + 'x' + p.h);
        else ok(tag + ' s' + s.no + ' ' + i + ' 정방향 치수', Math.abs(p.w - p.origW) < 1e-9 && Math.abs(p.h - p.origH) < 1e-9, p.w + 'x' + p.h);
        for (var j = i + 1; j < s.placements.length; j++) {
          var q = s.placements[j];
          var ox = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x);
          var oy = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y);
          ok(tag + ' s' + s.no + ' 겹침 없음 ' + i + '/' + j, !(ox > 1e-6 && oy > 1e-6), ox + ',' + oy);
        }
        area += p.w * p.h;
      });
      var offArea = 0;
      s.offcuts.forEach(function (o) {
        offArea += o.w * o.h;
        s.placements.forEach(function (p, pi) {
          var ox = Math.min(p.x + p.w, o.x + o.w) - Math.max(p.x, o.x);
          var oy = Math.min(p.y + p.h, o.y + o.h) - Math.max(p.y, o.y);
          if (ox > 1e-6 && oy > 1e-6) ok(tag + ' s' + s.no + ' 자투리/부재 겹침 ' + pi, false, o.w + 'x' + o.h);
        });
      });
      ok(tag + ' s' + s.no + ' 면적 항등식(사용+kerf+자투리=사용영역)', Math.abs(area + s.kerfArea + offArea - uw * uh) < 0.5, (area + s.kerfArea + offArea) + ' vs ' + (uw * uh));
      near(tag + ' s' + s.no + ' usedArea 합', s.usedArea, area, 1e-6);
      near(tag + ' s' + s.no + ' offcutArea 합', s.offcutArea, offArea, 1e-6);
      ok(tag + ' s' + s.no + ' 재사용 자투리 정의', s.offcuts.every(function (o) { return o.reusable === (o.w >= M.OFFCUT_MIN_MM - 1e-6 && o.h >= M.OFFCUT_MIN_MM - 1e-6); }));
    });
    near(tag + ' 전체 면적 항등식(사용+kerf+자투리=사용영역 합)', c.usedArea + c.kerfArea + c.offcutArea, c.totalUsableArea, 1.5);
    near(tag + ' 전체 면적 항등식(+트리밍=총 시트)', c.usedArea + c.kerfArea + c.offcutArea + c.trimArea, c.totalSheetArea, 1.5);
    near(tag + ' 시트 수', c.sheets.length, c.sheetCount, 0);
    near(tag + ' 로스율 정의', c.wasteRate, (c.totalSheetArea - c.usedArea) / c.totalSheetArea, 1e-9);
    near(tag + ' kerf 손실 합', c.kerfArea, c.sheets.reduce(function (a, s) { return a + s.kerfArea; }, 0), 1e-6);
    near(tag + ' 재사용 자투리 합', c.reusableOffcutArea, c.sheets.reduce(function (a, s) { return a + s.reusableOffcutArea; }, 0), 1e-6);
    eq(tag + ' 재사용 자투리 개수 합', c.reusableOffcutCount, c.sheets.reduce(function (a, s) { return a + s.reusableOffcutCount; }, 0));
    eq(tag + ' 절단 횟수 합', c.cutCount, c.sheets.reduce(function (a, s) { return a + s.cutCount; }, 0));
    eq(tag + ' 후보 8개', c.candidates.length, 8);
    eq(tag + ' 채택 1개', c.candidates.filter(function (x) { return x.chosen; }).length, 1);
    ok(tag + ' 채택은 최소 시트', c.candidates.every(function (x) { return x.sheetCount >= c.chosen.sheetCount; }));
    var sameSheets = c.candidates.filter(function (x) { return x.sheetCount === c.chosen.sheetCount; });
    ok(tag + ' 채택은 동시트 중 자투리 최대',
      sameSheets.every(function (x) { return x.reusableOffcutArea <= c.chosen.reusableOffcutArea + 1e-3; }),
      c.chosen.id + ' ' + c.chosen.reusableOffcutArea);
    var placed = 0;
    c.sheets.forEach(function (s) { placed += s.placements.length; });
    eq(tag + ' 배치된 부재 수 = piecesCount', placed, c.piecesCount);
  }

  /* ── 1. 유틸 ── */
  eq('VERSION 1.0.0', M.VERSION, '1.0.0');
  eq('num 숫자 문자열', M.num('1,234,000'), 1234000);
  eq('num mm 단위 제거', M.num('1,220mm'), 1220);
  eq('num 소수', M.num('3.2'), 3.2);
  eq('num 숫자', M.num(-5), -5);
  eq('num null 0', M.num(null), 0);
  eq('num 빈 문자열 0', M.num(''), 0);
  eq('num 공백 0', M.num('   '), 0);
  eq('num 문자 0', M.num('abc'), 0);
  eq('num NaN 0', M.num(NaN), 0);
  eq('num Infinity 0', M.num(Infinity), 0);
  eq('max0 음수 0', M.max0(-3), 0);
  eq('clamp 상한', M.clamp(20, 0, 15), 15);
  eq('clamp 하한', M.clamp(-2, 0, 15), 0);
  eq('round 반올림', M.round(1234.6), 1235);
  eq('round2', M.round2(0.1555), 0.16);
  eq('round3', M.round3(32.4804), 32.48);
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
  eq('pct 0.1554', M.pct(0.1554), '15.5%');
  eq('pct 0 소수 0자리', M.pct(0, 0), '0%');
  eq('pct null', M.pct(null), '—');
  eq('csvCell 쉼표', M.csvCell('a,b'), '"a,b"');
  eq('csvCell 따옴표', M.csvCell('a"b'), '"a""b"');
  eq('csvCell 일반', M.csvCell('abc'), 'abc');

  /* ── 2. 상수·프리셋 ── */
  eq('SHEET_PRESETS 4개', M.SHEET_PRESETS.length, 4);
  eq('시트 1220x2440', M.SHEET_PRESETS[0].id, '1220x2440');
  eq('시트 1220x2440 가로', M.SHEET_PRESETS[0].widthMm, 1220);
  eq('시트 1220x2440 세로', M.SHEET_PRESETS[0].heightMm, 2440);
  eq('시트 1220x2440 참고단가', M.SHEET_PRESETS[0].refPrice, 32000);
  eq('시트 1220x1830', M.SHEET_PRESETS[1].widthMm + 'x' + M.SHEET_PRESETS[1].heightMm, '1220x1830');
  eq('시트 910x1820', M.SHEET_PRESETS[2].widthMm + 'x' + M.SHEET_PRESETS[2].heightMm, '910x1820');
  eq('시트 custom id', M.SHEET_PRESETS[3].id, 'custom');
  eq('SHEET_MAP 1220x1830', M.SHEET_MAP['1220x1830'].heightMm, 1830);
  eq('CUT_FEE_MODES 2개', M.CUT_FEE_MODES.length, 2);
  eq('가공비 perCut 라벨', M.CUT_FEE_MODES[0].id, 'perCut');
  eq('가공비 perSheet 라벨', M.CUT_FEE_MODES[1].id, 'perSheet');
  eq('기본 kerf 3.2', M.DEFAULT_KERF_MM, 3.2);
  eq('기본 trim 10', M.DEFAULT_TRIM_MM, 10);
  eq('기본 시트 단가 32000', M.DEFAULT_UNIT_PRICE, 32000);
  eq('기본 가공비 1000', M.DEFAULT_CUT_FEE, 1000);
  eq('기본 엣지밴딩 1500', M.DEFAULT_EDGE_PRICE, 1500);
  eq('재사용 자투리 최소 100', M.OFFCUT_MIN_MM, 100);
  eq('로스율 주의 0.25', M.WASTE_WARN_RATE, 0.25);
  eq('로스율 강조 0.35', M.WASTE_HIGH_RATE, 0.35);
  eq('견적 적정 하한 -0.05', M.QUOTE_OK_LOW, -0.05);
  eq('견적 적정 상한 0.08', M.QUOTE_OK_HIGH, 0.08);
  eq('견적 과다 0.15', M.QUOTE_WARN_HIGH, 0.15);
  eq('HEURISTICS 3종', M.HEURISTICS.length, 3);
  ok('휴리스틱 BSSF·BAF·BLSF', has(M.HEURISTICS.map(function (h) { return h.id; }), 'BSSF') && has(M.HEURISTICS.map(function (h) { return h.id; }), 'BAF') && has(M.HEURISTICS.map(function (h) { return h.id; }), 'BLSF'));
  eq('SPLITS 2종', M.SPLITS.length, 2);
  eq('CANDIDATES 8개', M.CANDIDATES.length, 8);
  eq('후보 BSSF-A', M.CANDIDATES[0].id, 'BSSF-A');
  eq('후보 BSSF-B', M.CANDIDATES[1].id, 'BSSF-B');
  eq('후보 BAF-A', M.CANDIDATES[2].id, 'BAF-A');
  ok('후보에 BSSF·BAF·BLSF 모두', ['BSSF', 'BAF', 'BLSF'].every(function (h) { return M.CANDIDATES.some(function (c) { return c.heuristic === h; }); }));
  ok('후보에 분할 2종 모두', ['fullH', 'fullW'].every(function (s) { return M.CANDIDATES.some(function (c) { return c.split === s; }); }));
  eq('PRESETS 3종', M.PRESETS.length, 3);
  eq('프리셋 1 id', M.PRESETS[0].id, 'shelf-ok');
  eq('프리셋 2 id', M.PRESETS[1].id, 'waste-warn');
  eq('프리셋 3 id', M.PRESETS[2].id, 'overquote');
  ok('presetById shelf-ok', !!M.presetById('shelf-ok'));
  eq('presetById 없음 null', M.presetById('nope'), null);
  var pi1 = M.presetInput('shelf-ok');
  var pi2 = M.presetInput('shelf-ok');
  pi1.parts[0].qty = 99;
  eq('presetInput 깊은 복사', M.presetInput('shelf-ok').parts[0].qty, 2);
  eq('presetInput sheet presetId', pi2.sheet.presetId, '1220x2440');
  eq('presetInput 없음 null', M.presetInput('nope'), null);

  /* ── 3. normalizeSheet ── */
  var ns = M.normalizeSheet({ presetId: '1220x2440' });
  eq('normalizeSheet kerf 기본', ns.kerfMm, 3.2);
  eq('normalizeSheet trim 기본', ns.trimMm, 10);
  eq('normalizeSheet 단가 기본', ns.unitPrice, 32000);
  eq('normalizeSheet 가공비 기본', ns.cutFee, 1000);
  eq('normalizeSheet 가공비 기준 기본', ns.cutFeeMode, 'perCut');
  eq('normalizeSheet 엣지 기본', ns.edgeBandPricePerM, 1500);
  eq('normalizeSheet 견적 기본', ns.quote, 0);
  eq('normalizeSheet 1220x2440 가로', ns.widthMm, 1220);
  eq('normalizeSheet 1220x2440 세로', ns.heightMm, 2440);
  eq('normalizeSheet 보정 없음', ns.adjust.length, 0);
  var ns2 = M.normalizeSheet({ presetId: '1220x1830', kerfMm: 5, trimMm: 0, unitPrice: 24000, cutFeeMode: 'perSheet', cutFee: 4000, edgeBandPricePerM: 0, quote: 50000 });
  eq('normalizeSheet 1220x1830 가로', ns2.widthMm, 1220);
  eq('normalizeSheet 1220x1830 세로', ns2.heightMm, 1830);
  eq('normalizeSheet kerf 5', ns2.kerfMm, 5);
  eq('normalizeSheet trim 0', ns2.trimMm, 0);
  eq('normalizeSheet perSheet', ns2.cutFeeMode, 'perSheet');
  eq('normalizeSheet 견적 50000', ns2.quote, 50000);
  var ns3 = M.normalizeSheet({ presetId: 'custom', customW: 1000, customH: 2000, trimMm: 10 });
  eq('normalizeSheet custom 가로', ns3.widthMm, 1000);
  eq('normalizeSheet custom 세로', ns3.heightMm, 2000);
  var ns4 = M.normalizeSheet({ presetId: 'weird' });
  eq('normalizeSheet 알 수 없는 프리셋 → 1220x2440', ns4.presetId, '1220x2440');
  eq('normalizeSheet cutFeeMode 이상값 → perCut', M.normalizeSheet({ cutFeeMode: 'zzz' }).cutFeeMode, 'perCut');
  var ns5 = M.normalizeSheet({ presetId: '1220x2440', kerfMm: -2, trimMm: -5, unitPrice: -1, cutFee: -1, edgeBandPricePerM: -1, quote: -1 });
  eq('음수 kerf 0 보정', ns5.kerfMm, 0);
  eq('음수 trim 0 보정', ns5.trimMm, 0);
  eq('음수 단가 0 보정', ns5.unitPrice, 0);
  eq('음수 가공비 0 보정', ns5.cutFee, 0);
  eq('음수 엣지 0 보정', ns5.edgeBandPricePerM, 0);
  eq('음수 견적 0 보정', ns5.quote, 0);
  ok('음수 보정 6건 기록', ['kerf-adjust', 'trim-adjust', 'price-adjust', 'cutfee-adjust', 'edge-adjust', 'quote-adjust'].every(function (k) { return has(keysOf(ns5.adjust), k); }), keysOf(ns5.adjust).join(','));
  eq('normalizeSheet null 안전', M.normalizeSheet(null).presetId, '1220x2440');

  /* ── 4. resolveSheet ── */
  var rs = M.resolveSheet(M.normalizeSheet({ presetId: '1220x2440' }));
  ok('resolveSheet 유효', rs.valid);
  eq('resolveSheet 사용 가로 1200', rs.usableW, 1200);
  eq('resolveSheet 사용 세로 2420', rs.usableH, 2420);
  eq('resolveSheet 사용좌표 x 10', rs.usableX, 10);
  eq('resolveSheet 사용좌표 y 10', rs.usableY, 10);
  eq('resolveSheet 시트 면적 2,976,800', rs.sheetArea, 2976800);
  eq('resolveSheet 사용 면적 2,904,000', rs.usableArea, 2904000);
  eq('resolveSheet 트리밍 면적 72,800', rs.trimArea, 72800);
  var rs0 = M.resolveSheet(M.normalizeSheet({ presetId: '1220x2440', trimMm: 0 }));
  eq('trim 0 사용 가로', rs0.usableW, 1220);
  eq('trim 0 사용 세로', rs0.usableH, 2440);
  eq('trim 0 트리밍 면적 0', rs0.trimArea, 0);
  var rs1830 = M.resolveSheet(M.normalizeSheet({ presetId: '1220x1830' }));
  eq('1220x1830 사용 가로', rs1830.usableW, 1200);
  eq('1220x1830 사용 세로', rs1830.usableH, 1810);
  eq('1220x1830 시트 면적', rs1830.sheetArea, 2232600);
  var rs910 = M.resolveSheet(M.normalizeSheet({ presetId: '910x1820' }));
  eq('910x1820 사용 가로', rs910.usableW, 890);
  eq('910x1820 사용 세로', rs910.usableH, 1800);
  var rsC = M.resolveSheet(M.normalizeSheet({ presetId: 'custom', customW: 1000, customH: 2000, trimMm: 0 }));
  eq('custom trim0 사용 가로', rsC.usableW, 1000);
  eq('custom trim0 사용 세로', rsC.usableH, 2000);
  eq('custom 라벨', rsC.label, '직접 입력 1,000×2,000');
  var rsBad = M.resolveSheet(M.normalizeSheet({ presetId: 'custom', customW: 0, customH: 0 }));
  ok('custom 0 → 사용영역 무효', !rsBad.valid);
  var rsBad2 = M.resolveSheet(M.normalizeSheet({ presetId: 'custom', customW: 15, customH: 15, trimMm: 10 }));
  ok('trim 과다 → 사용영역 무효', !rsBad2.valid);

  /* ── 5. normalize (부재) ── */
  var np = M.normalize({ sheet: {}, parts: [{ name: ' 선반 ', wMm: 500, hMm: 1800, qty: 2 }, { name: '', wMm: '', hMm: '', qty: '' }, { name: '고정', wMm: '400', hMm: '300', qty: '1', rotatable: false }] });
  eq('normalize 빈 행 제외', np.parts.length, 2);
  eq('normalize 이름 trim', np.parts[0].name, '선반');
  eq('normalize rotatable 기본 true', np.parts[0].rotatable, true);
  eq('normalize rotatable false 유지', np.parts[1].rotatable, false);
  eq('normalize 문자열 숫자 변환 w', np.parts[1].wMm, 400);
  eq('normalize 문자열 숫자 변환 h', np.parts[1].hMm, 300);
  eq('normalize 문자열 숫자 변환 qty', np.parts[1].qtyRaw, 1);
  eq('normalize parts 없음 → 빈 배열', M.normalize({}).parts.length, 0);
  eq('normalize 기본 today 존재', M.normalize({ today: '2026-12-23' }).today, '2026-12-23');

  /* ── 6. 단일 부재 — 정확한 kerf·자투리 (후보별 직접 팩) ── */
  var sinfo = M.resolveSheet(M.normalizeSheet({ presetId: '1220x2440' }));
  var urect = { x: 10, y: 10, w: sinfo.usableW, h: sinfo.usableH };
  var inst1 = [{ partIndex: 0, name: 'A', w: 500, h: 400, rotatable: true, inst: 1 }];
  var candA = M.CANDIDATES[0]; /* BSSF fullH */
  var candB = M.CANDIDATES[1]; /* BSSF fullW */
  var pkA = M.packCandidate(inst1, urect, 3.2, candA);
  var pkB = M.packCandidate(inst1, urect, 3.2, candB);
  eq('팩 A 시트 1장', pkA.bins.length, 1);
  eq('팩 A 배치 1개', pkA.bins[0].placements.length, 1);
  eq('팩 A 배치 위치 x 10', pkA.bins[0].placements[0].x, 10);
  eq('팩 A 배치 위치 y 10', pkA.bins[0].placements[0].y, 10);
  eq('팩 A 회전 없음', pkA.bins[0].placements[0].rotated, false);
  near('팩 A kerf = 2420×3.2 + 500×3.2', pkA.bins[0].kerfArea, 7744 + 1600, 1e-6);
  eq('팩 A 절단 2회', pkA.bins[0].cutCount, 2);
  eq('팩 A 자유 사각형 2개', pkA.bins[0].offcuts.length, 2);
  near('팩 A 오른쪽 자투리 x', pkA.bins[0].offcuts[0].x, 513.2, 1e-6);
  near('팩 A 오른쪽 자투리 폭', pkA.bins[0].offcuts[0].w, 696.8, 1e-6);
  near('팩 A 오른쪽 자투리 높이', pkA.bins[0].offcuts[0].h, 2420, 1e-6);
  near('팩 A 아래 자투리 폭', pkA.bins[0].offcuts[1].w, 500, 1e-6);
  near('팩 A 아래 자투리 높이', pkA.bins[0].offcuts[1].h, 2016.8, 1e-6);
  near('팩 A 자투리 합 = 사용영역 − 부재 − kerf', pkA.bins[0].offcutArea, 2904000 - 200000 - 9344, 0.01);
  near('팩 B kerf = 400×3.2 + 1200×3.2', pkB.bins[0].kerfArea, 1280 + 3840, 1e-6);
  eq('팩 B 자유 사각형 2개', pkB.bins[0].offcuts.length, 2);
  near('팩 B 아래 자투리 폭', pkB.bins[0].offcuts[0].w, 1200, 1e-6);
  near('팩 B 아래 자투리 높이', pkB.bins[0].offcuts[0].h, 2016.8, 1e-6);
  near('팩 B 오른쪽 자투리 폭', pkB.bins[0].offcuts[1].w, 696.8, 1e-6);
  near('팩 B 오른쪽 자투리 높이', pkB.bins[0].offcuts[1].h, 400, 1e-6);
  near('팩 B 자투리 합', pkB.bins[0].offcutArea, 2904000 - 200000 - 5120, 0.01);
  ok('팩 B 자투리가 팩 A보다 큼', pkB.bins[0].offcutArea > pkA.bins[0].offcutArea);
  var pk0 = M.packCandidate(inst1, urect, 0, candA);
  eq('kerf 0 → kerfArea 0', pk0.bins[0].kerfArea, 0);
  near('kerf 0 → 오른쪽 자투리 x 510', pk0.bins[0].offcuts[0].x, 510, 1e-6);
  near('kerf 0 → 자투리 합', pk0.bins[0].offcutArea, 2904000 - 200000, 0.01);

  /* 꽉 찬 부재 — 절단 0, kerf 0, 자투리 0 */
  var Rfill = M.compute(makeInput([onePart(1200, 2420, false, { name: '꽉참' })]));
  eq('꽉찬 부재 시트 1장', Rfill.cut.sheetCount, 1);
  eq('꽉찬 부재 kerf 0', Rfill.cut.kerfArea, 0);
  eq('꽉찬 부재 자투리 0', Rfill.cut.offcutArea, 0);
  eq('꽉찬 부재 절단 0회', Rfill.cut.cutCount, 0);
  near('꽉찬 부재 로스율 = 트리밍만', Rfill.cut.wasteRate, 72800 / 2976800, 1e-9);
  eq('꽉찬 부재 사용영역 로스율 0', Rfill.cut.usableWasteRate, 0);
  eq('꽉찬 부재 재사용 자투리 0', Rfill.cut.reusableOffcutCount, 0);
  checkInvariants('꽉찬', Rfill);

  /* 1200×2400 — 아래 16.8mm 띠는 재사용 불가 */
  var R2400 = M.compute(makeInput([onePart(1200, 2400, false, { name: 'B' })]));
  eq('1200x2400 시트 1장', R2400.cut.sheetCount, 1);
  near('1200x2400 kerf 3,840', R2400.cut.kerfArea, 3840, 1e-6);
  near('1200x2400 자투리 20,160', R2400.cut.offcutArea, 20160, 1e-6);
  eq('1200x2400 절단 1회', R2400.cut.cutCount, 1);
  eq('1200x2400 재사용 자투리 0 (높이 16.8mm)', R2400.cut.reusableOffcutCount, 0);
  near('1200x2400 자투리 높이 16.8', R2400.cut.sheets[0].offcuts[0].h, 16.8, 1e-6);
  checkInvariants('1200x2400', R2400);

  /* ── 7. 휴리스틱 비교·채택 (프리셋 1) ── */
  var P1 = M.compute(M.presetInput('shelf-ok'));
  eq('P1 판정 적정', P1.verdict.label, '적정');
  eq('P1 판정 레벨 ok', P1.verdict.level, 'ok');
  eq('P1 시트 2장', P1.cut.sheetCount, 2);
  eq('P1 채택 BSSF-A', P1.cut.chosen.id, 'BSSF-A');
  eq('P1 채택 라벨', P1.cut.chosen.label, 'BSSF · 세로분할');
  eq('P1 후보 BSSF-B는 3장', P1.cut.candidates[1].sheetCount, 3);
  ok('P1 후보 중 3장 있음 (휴리스틱 차이)', P1.cut.candidates.some(function (x) { return x.sheetCount === 3; }));
  ok('P1 채택은 2장 후보 중 자투리 최대', P1.cut.candidates.filter(function (x) { return x.sheetCount === 2; }).every(function (x) { return x.reusableOffcutArea <= P1.cut.chosen.reusableOffcutArea + 1e-3; }));
  eq('P1 부재 4종', P1.cut.partsCount, 4);
  eq('P1 부재 12개', P1.cut.piecesCount, 12);
  near('P1 사용 면적 5,028,000', P1.cut.usedArea, 5028000, 1);
  near('P1 절단날 손실 0.055m²', P1.cut.kerfArea / 1e6, 0.055, 0.002);
  near('P1 자투리 0.725m²', P1.cut.offcutArea / 1e6, 0.725, 0.003);
  near('P1 트리밍 0.146m²', P1.cut.trimArea / 1e6, 0.146, 0.001);
  near('P1 로스율 15.5%', P1.cut.wasteRate, 0.1555, 0.0005);
  eq('P1 절단 18회', P1.cut.cutCount, 18);
  eq('P1 재사용 자투리 4개', P1.cut.reusableOffcutCount, 4);
  near('P1 최대 자투리 193.6×2420', P1.cut.largestOffcut.w, 193.6, 0.01);
  near('P1 최대 자투리 높이 2420', P1.cut.largestOffcut.h, 2420, 0.01);
  eq('P1 최대 자투리 시트 1', P1.cut.largestOffcut.sheetNo, 1);
  eq('P1 엣지밴딩 길이 32.48m', P1.cut.edgeBandM, 32.48);
  eq('P1 엣지밴딩 4면 합 검산', P1.cut.edgeBandM, (2 * (500 + 1800) * 2 + 2 * (1160 + 450) * 4 + 2 * (500 + 600) * 2 + 2 * (450 + 300) * 4) / 1000);
  eq('P1 자재비 64,000', P1.cost.materialCost, 64000);
  eq('P1 가공비 18,000', P1.cost.cuttingCost, 18000);
  eq('P1 엣지밴딩 48,720', P1.cost.edgeBandCost, 48720);
  eq('P1 예상 원가 130,720', P1.cost.expected, 130720);
  eq('P1 견적 138,000', P1.quote.amount, 138000);
  eq('P1 차이 7,280', P1.quote.diff, 7280);
  near('P1 차이율 5.57%', P1.quote.diffPct, 0.05569, 0.0001);
  eq('P1 적정 하한 124,184', P1.quote.range.low, 124184);
  eq('P1 적정 상한 141,178', P1.quote.range.high, 141178);
  eq('P1 과다 기준 150,328', P1.quote.range.warnHigh, 150328);
  eq('P1 판정 제목', P1.verdict.title, '업체 견적 138,000원 — 예상 원가 대비 +7,280원 (5.6%)');
  ok('P1 판정 부제', P1.verdict.sub.indexOf('시트 2장') >= 0 && P1.verdict.sub.indexOf('로스율 15.5%') >= 0 && P1.verdict.sub.indexOf('재사용 자투리 4개') >= 0, P1.verdict.sub);
  /* 결 방향 고정 */
  var sidePanels = [];
  P1.cut.sheets.forEach(function (s) { s.placements.forEach(function (p) { if (p.name === '옆판') sidePanels.push(p); }); });
  eq('P1 옆판 2개 배치', sidePanels.length, 2);
  ok('P1 옆판은 회전 없이 500×1800', sidePanels.every(function (p) { return p.rotated === false && p.w === 500 && p.h === 1800 && p.rotatable === false; }));
  ok('P1 결 고정 부재 1종', P1.cut.flags.grainLocked === true && P1.cut.grainLockedParts.length === 1 && P1.cut.grainLockedParts[0].name === '옆판');
  eq('P1 freeRot 시트 2장 (증가 없음)', P1.cut.freeRotSheets, 2);
  eq('P1 freeRotBetter false', P1.cut.flags.freeRotBetter, false);
  checkInvariants('P1', P1);
  /* P1 시트별 */
  eq('P1 시트 1 배치 4개', P1.cut.sheets[0].placements.length, 4);
  eq('P1 시트 2 배치 8개', P1.cut.sheets[1].placements.length, 8);
  eq('P1 시트 2 문판 회전 2개', P1.cut.sheets[1].placements.filter(function (p) { return p.name === '문판' && p.rotated; }).length, 2);
  ok('P1 시트 1 사용률 80.6%', Math.abs(P1.cut.sheets[0].usedPct * 100 - 80.6) < 0.1, P1.cut.sheets[0].usedPct);
  ok('P1 시트 2 사용률 88.3%', Math.abs(P1.cut.sheets[1].usedPct * 100 - 88.3) < 0.1, P1.cut.sheets[1].usedPct);
  /* P1 findings */
  ok('P1 진단 로스율 양호', !!findText(P1.findings, '재단 로스율 15.5% — 양호 (권장 25% 이하)'));
  ok('P1 진단 자투리', !!findText(P1.findings, '재사용 가능 자투리 4개 — 최대 194×2,420mm'));
  ok('P1 진단 kerf', !!findText(P1.findings, '절단날 손실 0.06m² (0.9%) — kerf 3.2mm · 절단 18회'));
  ok('P1 진단 알고리즘', !!findText(P1.findings, '배치 알고리즘 BSSF · 세로분할 채택 — 후보 8개 중 시트 2장'));
  ok('P1 진단 결고정', !!findText(P1.findings, '결 방향 고정 부재 1종 — 회전 없이 배치했습니다'));
  ok('P1 진단 견적', !!findText(P1.findings, '업체 견적 138,000원 — 예상 원가 대비 +7,280원 (5.6%)'));
  eq('P1 진단 6건', P1.findings.length, 6);

  /* ── 8. 프리셋 2 — 로스율 주의 ── */
  var P2 = M.compute(M.presetInput('waste-warn'));
  eq('P2 판정 주의', P2.verdict.label, '주의');
  eq('P2 판정 레벨 warn', P2.verdict.level, 'warn');
  eq('P2 판정 출처 cut', P2.verdict.source, 'cut');
  eq('P2 판정 제목', P2.verdict.title, '재단 로스율 38.5% — 로스율 높음 (35% 초과)');
  ok('P2 판정 부제', P2.verdict.sub.indexOf('권장 25% 초과') >= 0 && P2.verdict.sub.indexOf('견적은 적정') >= 0, P2.verdict.sub);
  eq('P2 시트 2장', P2.cut.sheetCount, 2);
  eq('P2 견적 수준 ok', P2.quote.level, 'ok');
  near('P2 로스율 38.52%', P2.cut.wasteRate, 0.3852, 0.0005);
  eq('P2 wasteWarn', P2.cut.flags.wasteWarn, true);
  eq('P2 wasteHigh', P2.cut.flags.wasteHigh, true);
  near('P2 사용 3.66m²', P2.cut.usedArea / 1e6, 3.66, 0.002);
  near('P2 kerf 0.03m²', P2.cut.kerfArea / 1e6, 0.03, 0.002);
  near('P2 자투리 2.118m²', P2.cut.offcutArea / 1e6, 2.118, 0.003);
  eq('P2 절단 8회', P2.cut.cutCount, 8);
  eq('P2 재사용 자투리 4개', P2.cut.reusableOffcutCount, 4);
  near('P2 최대 자투리 496.8×2100', P2.cut.largestOffcut.w, 496.8, 0.01);
  near('P2 최대 자투리 높이 2100', P2.cut.largestOffcut.h, 2100, 0.01);
  eq('P2 엣지밴딩 16.4m', P2.cut.edgeBandM, 16.4);
  eq('P2 자재비 64,000', P2.cost.materialCost, 64000);
  eq('P2 가공비 8,000', P2.cost.cuttingCost, 8000);
  eq('P2 엣지밴딩 24,600', P2.cost.edgeBandCost, 24600);
  eq('P2 예상 원가 96,600', P2.cost.expected, 96600);
  eq('P2 견적 102,000', P2.quote.amount, 102000);
  eq('P2 차이 5,400', P2.quote.diff, 5400);
  eq('P2 적정 하한 91,770', P2.quote.range.low, 91770);
  eq('P2 적정 상한 104,328', P2.quote.range.high, 104328);
  eq('P2 과다 기준 111,090', P2.quote.range.warnHigh, 111090);
  eq('P2 채택 BSSF-B', P2.cut.chosen.id, 'BSSF-B');
  ok('P2 진단 로스율 경고', !!findText(P2.findings, '재단 로스율 38.5% — 로스율 높음 (35% 초과)'));
  ok('P2 진단 견적 적정', !!findText(P2.findings, '업체 견적 102,000원 — 예상 원가 대비 +5,400원 (5.6%)'));
  eq('P2 로스율 경고 finding level warn', findText(P2.findings, '재단 로스율 38.5%').level, 'warn');
  checkInvariants('P2', P2);
  /* 대형 상판은 결 고정으로 700×2100 그대로 */
  var big = [];
  P2.cut.sheets.forEach(function (s) { s.placements.forEach(function (p) { if (p.name === '대형 상판') big.push(p); }); });
  eq('P2 대형 상판 2개', big.length, 2);
  ok('P2 대형 상판 회전 없음', big.every(function (p) { return p.rotated === false && p.w === 700 && p.h === 2100; }));
  eq('P2 대형 상판 시트별 1개', P2.cut.sheets[0].placements.filter(function (p) { return p.name === '대형 상판'; }).length + P2.cut.sheets[1].placements.filter(function (p) { return p.name === '대형 상판'; }).length, 2);

  /* ── 9. 프리셋 3 — 과다청구 의심 ── */
  var P3 = M.compute(M.presetInput('overquote'));
  eq('P3 판정 과다청구 의심', P3.verdict.label, '과다청구 의심');
  eq('P3 판정 레벨 bad', P3.verdict.level, 'bad');
  eq('P3 판정 출처 quote', P3.verdict.source, 'quote');
  eq('P3 견적 수준 bad', P3.quote.level, 'bad');
  eq('P3 시트 1장', P3.cut.sheetCount, 1);
  near('P3 로스율 32.14%', P3.cut.wasteRate, 0.3214, 0.0005);
  near('P3 사용 2.02m²', P3.cut.usedArea / 1e6, 2.02, 0.002);
  near('P3 kerf 0.027m²', P3.cut.kerfArea / 1e6, 0.027, 0.002);
  eq('P3 절단 12회', P3.cut.cutCount, 12);
  eq('P3 엣지밴딩 14.96m', P3.cut.edgeBandM, 14.96);
  eq('P3 채택 BSSF-A', P3.cut.chosen.id, 'BSSF-A');
  eq('P3 자재비 32,000', P3.cost.materialCost, 32000);
  eq('P3 가공비 12,000', P3.cost.cuttingCost, 12000);
  eq('P3 엣지밴딩 22,440', P3.cost.edgeBandCost, 22440);
  eq('P3 예상 원가 66,440', P3.cost.expected, 66440);
  eq('P3 견적 84,000', P3.quote.amount, 84000);
  eq('P3 차이 17,560', P3.quote.diff, 17560);
  near('P3 차이율 26.43%', P3.quote.diffPct, 0.2643, 0.0001);
  eq('P3 적정 하한 63,118', P3.quote.range.low, 63118);
  eq('P3 적정 상한 71,755', P3.quote.range.high, 71755);
  eq('P3 과다 기준 76,406', P3.quote.range.warnHigh, 76406);
  eq('P3 판정 제목', P3.verdict.title, '업체 견적이 예상 원가보다 17,560원 (26.4%) 높습니다');
  ok('P3 판정 부제', P3.verdict.sub.indexOf('과다청구 의심 기준') >= 0 && P3.verdict.sub.indexOf('76,406원') >= 0, P3.verdict.sub);
  ok('P3 진단 과다', !!findText(P3.findings, '업체 견적 84,000원 — 예상 원가 대비 +17,560원 (26.4%)'));
  eq('P3 견적 finding level bad', findText(P3.findings, '업체 견적 84,000원').level, 'bad');
  ok('P3 로스율도 경고', !!findText(P3.findings, '재단 로스율 32.1% — 로스율 높음'));
  checkInvariants('P3', P3);
  /* P3 서랍 전판은 회전(180×600) 배치 */
  var drawer = P3.cut.sheets[0].placements.filter(function (p) { return p.name === '서랍 전판'; });
  eq('P3 서랍 전판 4개', drawer.length, 4);
  ok('P3 서랍 전판 모두 회전', drawer.every(function (p) { return p.rotated === true && p.w === 180 && p.h === 600; }));
  /* P3 책상 측판 결 고정 */
  var sideP3 = P3.cut.sheets[0].placements.filter(function (p) { return p.name === '책상 측판'; });
  ok('P3 책상 측판 결고정 680×550', sideP3.every(function (p) { return p.rotated === false && p.w === 680 && p.h === 550; }));

  /* ── 10. 결 방향 고정 엄격 검증 ── */
  var Rgrain = M.compute(makeInput([onePart(1800, 400, false, { name: '결고정' })]));
  eq('결고정 1800×400 회전 불가 → 시트 0', Rgrain.cut.sheetCount, 0);
  eq('결고정 재단 불가 판정', Rgrain.verdict.label, '재단 불가');
  eq('결고정 impossible reason', Rgrain.cut.impossible[0].reason, 'grain');
  ok('결고정 진단 메시지', !!findText(Rgrain.findings, '재단 불가 (결 방향 고정) — "결고정" 1,800×400mm × 1개'));
  eq('결고정 진단 level bad', Rgrain.findings[0].level, 'bad');
  var Rrot = M.compute(makeInput([onePart(1800, 400, true, { name: '회전허용' })]));
  eq('회전 허용 1800×400 → 시트 1', Rrot.cut.sheetCount, 1);
  eq('회전 허용 배치 치수 400×1800', Rrot.cut.sheets[0].placements[0].w + 'x' + Rrot.cut.sheets[0].placements[0].h, '400x1800');
  eq('회전 허용 rotated true', Rrot.cut.sheets[0].placements[0].rotated, true);
  checkInvariants('회전허용', Rrot);
  /* 결 고정이 시트를 늘리는 사례: 700×1000 ×6 */
  var Rlock6 = M.compute(makeInput([onePart(700, 1000, false, { name: '고정판', qty: 6 })]));
  eq('700×1000×6 결고정 시트 3장', Rlock6.cut.sheetCount, 3);
  eq('700×1000×6 회전 허용 시 2장', Rlock6.cut.freeRotSheets, 2);
  eq('결고정으로 시트 증가 flag', Rlock6.cut.flags.freeRotBetter, true);
  ok('결고정 시트 증가 경고', !!findText(Rlock6.findings, '결 방향 고정으로 시트 1장 더 필요합니다'));
  ok('결고정 경고 level warn', findText(Rlock6.findings, '결 방향 고정으로 시트 1장 더 필요합니다').level === 'warn');
  ok('결고정 경고 부제 회전 허용 안내', findText(Rlock6.findings, '결 방향 고정으로 시트 1장 더 필요합니다').detail.indexOf('회전을 허용하면 시트 2장') >= 0);
  checkInvariants('lock6', Rlock6);
  var Rlock6rot = M.compute(makeInput([onePart(700, 1000, true, { name: '자유판', qty: 6 })]));
  eq('700×1000×6 회전 허용 시트 2장', Rlock6rot.cut.sheetCount, 2);
  checkInvariants('lock6rot', Rlock6rot);

  /* ── 11. 재단 불가·입력 오류 ── */
  var Rov = M.compute(makeInput([onePart(1300, 2500, true, { name: '거대' }), onePart(500, 400, true, { name: '정상' })]));
  eq('초과 부재 판정 재단 불가', Rov.verdict.label, '재단 불가');
  eq('초과 부재 제목', Rov.verdict.title, '사용영역을 넘는 부재가 1건 있습니다');
  eq('초과 부재는 제외하고 정상 부재 계산', Rov.cut.sheetCount, 1);
  eq('초과 부재 reason oversize', Rov.cut.impossible[0].reason, 'oversize');
  eq('초과 부재 piecesCount 1', Rov.cut.piecesCount, 1);
  ok('초과 부재 진단', !!findText(Rov.findings, '재단 불가 — "거대" 1,300×2,500mm × 1개'));
  ok('초과 부재 detail 사용영역', findText(Rov.findings, '재단 불가 — "거대"').detail.indexOf('사용영역 1,200.0×2,420.0mm') >= 0);
  checkInvariants('oversize', Rov);
  /* 모든 부재 초과 → 시트 0, 재단 불가 */
  var RovAll = M.compute(makeInput([onePart(1300, 2500, true)]));
  eq('전부 초과 시트 0', RovAll.cut.sheetCount, 0);
  eq('전부 초과 판정 재단 불가', RovAll.verdict.label, '재단 불가');
  eq('전부 초과 예상 원가 0', RovAll.cost.expected, 0);
  eq('전부 초과 견적 물량 없음', RovAll.quote.label, '물량 없음');
  /* 치수 0·음수·수량 0 제외 */
  var Rbad = M.compute(makeInput([
    { name: '정상', wMm: 500, hMm: 400, qty: 1, rotatable: true },
    { name: '', wMm: 0, hMm: 100, qty: 1, rotatable: true },
    { name: '음수', wMm: -10, hMm: 100, qty: 1, rotatable: true },
    { name: '수량0', wMm: 500, hMm: 400, qty: 0, rotatable: true }
  ]));
  eq('오류 행 3건 제외', Rbad.cut.invalidParts.length, 3);
  eq('오류 제외 후 정상 1개 계산', Rbad.cut.piecesCount, 1);
  eq('오류 제외 후 시트 1장', Rbad.cut.sheetCount, 1);
  eq('이름 없는 부재 기본명', Rbad.cut.invalidParts[0].name, '부재 2');
  ok('가로·세로 0 이하 경고', !!findText(Rbad.findings, '"부재 2" — 가로·세로가 0 이하라 계산에서 제외했습니다'));
  ok('음수 치수 경고', !!findText(Rbad.findings, '"음수" — 가로·세로가 0 이하라 계산에서 제외했습니다'));
  ok('수량 0 경고', !!findText(Rbad.findings, '"수량0" — 수량이 0 이하라 계산에서 제외했습니다'));
  eq('모든 오류 finding warn', Rbad.findings.filter(function (f) { return f.key === 'part-invalid'; }).every(function (f) { return f.level === 'warn'; }), true);
  /* 수량 소수 → 정수 처리 경고 */
  var Rqty = M.compute(makeInput([
    { name: '반올림', wMm: 500, hMm: 400, qty: 1.5, rotatable: true },
    { name: '반개', wMm: 100, hMm: 100, qty: 0.5, rotatable: true }
  ]));
  eq('수량 1.5 → 1개 내림', Rqty.cut.parts[0].qty, 1);
  eq('수량 0.5 → 1개 올림', Rqty.cut.parts[1].qty, 1);
  ok('수량 내림 경고', !!findText(Rqty.findings, '"반올림" 수량 1.50를 1개로 내림했습니다'));
  ok('수량 올림 경고', !!findText(Rqty.findings, '"반개" 수량 0.50를 1개로 올림했습니다'));
  eq('수량 처리 후 배치 2개', Rqty.cut.piecesCount, 2);
  /* 빈 목록 */
  var Rempty = M.compute(makeInput([]));
  eq('빈 목록 판정 입력 대기', Rempty.verdict.label, '입력 대기');
  eq('빈 목록 시트 0', Rempty.cut.sheetCount, 0);
  eq('빈 목록 예상 원가 0', Rempty.cost.expected, 0);
  ok('빈 목록 진단', !!findText(Rempty.findings, '재단할 부재가 없습니다'));
  eq('빈 목록 기본 시트 라벨', Rempty.cut.sheetLabel, '1220×2440 (4×8)');
  var Rblank = M.compute({ sheet: baseSheet(), parts: [{ name: '', wMm: '', hMm: '', qty: '' }] });
  eq('빈 행만 있으면 빈 목록', Rblank.cut.piecesCount, 0);
  eq('빈 행만 있으면 입력 대기', Rblank.verdict.label, '입력 대기');
  /* 인스턴스 상한 */
  var Rlim = M.compute(makeInput([onePart(100, 100, true, { name: '많음', qty: 500 })]));
  eq('인스턴스 상한 400', Rlim.cut.piecesCount, 400);
  eq('상한 flag', Rlim.cut.flags.limitHit, true);
  ok('상한 경고', !!findText(Rlim.findings, '부재 인스턴스가 500개라 앞 400개만 배치했습니다'));

  /* ── 12. 시트 프리셋·custom·트리밍 ── */
  var R1830 = M.compute(makeInput([onePart(1000, 1500, false, { name: '큰판' })], { presetId: '1220x1830', unitPrice: 24000, cutFeeMode: 'perSheet', cutFee: 3000 }));
  eq('1220x1830 사용영역 가로', R1830.cut.usableW, 1200);
  eq('1220x1830 사용영역 세로', R1830.cut.usableH, 1810);
  eq('1220x1830 시트 1장', R1830.cut.sheetCount, 1);
  eq('1220x1830 자재비 24,000', R1830.cost.materialCost, 24000);
  eq('1220x1830 장당 가공비 3,000', R1830.cost.cuttingCost, 3000);
  eq('1220x1830 견적 미입력 라벨', R1830.quote.label, '견적 미입력');
  eq('1220x1830 로스율 경고 → 주의', R1830.verdict.label, '주의');
  eq('1220x1830 판정 출처 cut', R1830.verdict.source, 'cut');
  checkInvariants('1220x1830', R1830);
  var R910 = M.compute(makeInput([onePart(900, 1800, false, { name: '길판' })], { presetId: '910x1820' }));
  eq('910x1820 사용영역 890×1800', R910.cut.usableW + 'x' + R910.cut.usableH, '890x1800');
  eq('910x1820 900×1800 → 재단 불가', R910.verdict.label, '재단 불가');
  eq('910x1820 900×1800 reason oversize', R910.cut.impossible[0].reason, 'oversize');
  var Rcustom = M.compute(makeInput([onePart(900, 1900, false, { name: '맞춤' })], { presetId: 'custom', customW: 1000, customH: 2000, trimMm: 10 }));
  eq('custom 1000×2000 사용영역 980×1980', Rcustom.cut.usableW + 'x' + Rcustom.cut.usableH, '980x1980');
  eq('custom 시트 1장', Rcustom.cut.sheetCount, 1);
  eq('custom 라벨', Rcustom.cut.sheetLabel, '직접 입력 1,000×2,000');
  eq('custom 시트 1장 통과', Rcustom.cut.sheets[0].placements[0].name, '맞춤');
  checkInvariants('custom', Rcustom);
  var Rtrim10 = M.compute(makeInput([onePart(1200, 2420, false)], { presetId: '1220x2440' }));
  eq('trim 10 부재 1200×2420 → 꽉 참', Rtrim10.cut.sheetCount, 1);
  var Rtrim0 = M.compute(makeInput([onePart(1220, 2440, false)], { presetId: '1220x2440', trimMm: 0 }));
  eq('trim 0 부재 1220×2440 → 꽉 참', Rtrim0.cut.sheetCount, 1);
  eq('trim 0 부재 1220×2440 kerf 0', Rtrim0.cut.kerfArea, 0);
  eq('trim 0 사용영역 1220×2440', Rtrim0.cut.usableW + 'x' + Rtrim0.cut.usableH, '1220x2440');
  var RsheetBad = M.compute(makeInput([onePart(100, 100, true)], { presetId: 'custom', customW: 0, customH: 0 }));
  eq('custom 0 → 판정 입력 대기', RsheetBad.verdict.label, '입력 대기');
  eq('custom 0 → 제목 사용영역', RsheetBad.verdict.title, '시트 사용영역이 0 이하입니다');
  ok('custom 0 → sheet-invalid 경고', !!findText(RsheetBad.findings, '시트 사용영역이 0 이하입니다'));
  eq('custom 0 → 시트 0', RsheetBad.cut.sheetCount, 0);
  var RtrimToo = M.compute(makeInput([onePart(100, 100, true)], { presetId: 'custom', customW: 15, customH: 15, trimMm: 10 }));
  eq('트리밍 과다 → 사용영역 무효', RtrimToo.cut.sheetValid, false);
  eq('트리밍 과다 → 시트 0', RtrimToo.cut.sheetCount, 0);

  /* ── 13. 비용 모드·0원·음수 보정 ── */
  var Pinp = M.presetInput('shelf-ok');
  Pinp.sheet.cutFeeMode = 'perSheet';
  var Pps = M.compute(Pinp);
  eq('perSheet 가공비 = 시트 2장 × 1000', Pps.cost.cuttingCost, 2000);
  eq('perSheet 예상 원가 114,720', Pps.cost.expected, 114720);
  var Pinp0 = M.presetInput('shelf-ok'); Pinp0.sheet.edgeBandPricePerM = 0;
  var Pe0 = M.compute(Pinp0);
  eq('엣지밴딩 0원 → 비용 0', Pe0.cost.edgeBandCost, 0);
  eq('엣지밴딩 0원 예상 원가 82,000', Pe0.cost.expected, 82000);
  var Pinp1 = M.presetInput('shelf-ok'); Pinp1.sheet.cutFee = 0;
  var Pc0 = M.compute(Pinp1);
  eq('가공비 0원 → 비용 0', Pc0.cost.cuttingCost, 0);
  eq('가공비 0원 예상 원가 112,720', Pc0.cost.expected, 112720);
  var Pinp2 = M.presetInput('shelf-ok'); Pinp2.sheet.unitPrice = 40000;
  var Pu = M.compute(Pinp2);
  eq('시트 단가 40,000 → 자재비 80,000', Pu.cost.materialCost, 80000);
  eq('시트 단가 40,000 → 예상 원가 146,720', Pu.cost.expected, 146720);
  var Pinp3 = M.presetInput('shelf-ok'); Pinp3.sheet.quote = 0;
  var Pq0 = M.compute(Pinp3);
  eq('견적 미입력 label', Pq0.quote.label, '견적 미입력');
  eq('견적 미입력 level none', Pq0.quote.level, 'none');
  eq('견적 미입력 entered false', Pq0.quote.entered, false);
  eq('견적 미입력 종합 판정', Pq0.verdict.label, '견적 미입력');
  ok('견적 미입력 부제 예상 원가', Pq0.verdict.title.indexOf('시트 2장') >= 0 && Pq0.verdict.title.indexOf('로스율 15.5%') >= 0, Pq0.verdict.title);
  eq('견적 미입력 findings quote info', findText(Pq0.findings, '업체 견적 미입력 — 예상 원가 130,720원').level, 'info');
  var Rneg = M.compute(makeInput([onePart(100, 100, true)], { kerfMm: -2, trimMm: -5, unitPrice: -1, cutFee: -1, edgeBandPricePerM: -1, quote: -1 }));
  ok('음수 보정 6건 finding', ['절단날 손실(kerf)이 음수', '트리밍(가장자리 여유)이 음수', '시트 단가가 음수', '가공비가 음수', '엣지밴딩 단가가 음수', '업체 견적 금액이 음수'].every(function (t) { return !!findText(Rneg.findings, t); }));
  eq('음수 kerf 보정 후 kerf 0', Rneg.cut.kerfMm, 0);
  eq('음수 trim 보정 후 usable 1220×2440', Rneg.cut.usableW + 'x' + Rneg.cut.usableH, '1220x2440');
  eq('음수 단가 보정 후 예상 원가 0? (자재0+가공0+엣지0)', Rneg.cost.expected, 0);
  var RnegKerf = M.compute(makeInput([onePart(500, 400, true)], { kerfMm: -3 }));
  ok('음수 kerf → 0으로 계산', findW(RnegKerf.cut.warnings, 'kerf-adjust') !== null && RnegKerf.cut.kerfMm === 0);

  /* ── 14. 견적 판정 경계 ── */
  var bLow = WCCjudge(100000, 95000), bLow1 = WCCjudge(100000, 94999);
  function WCCjudge(e, q) { return M.judgeQuote(e, q); }
  eq('하한 경계 95,000 적정', bLow.level, 'ok');
  eq('하한 -1원 94,999 주의', bLow1.level, 'warn');
  ok('하한 -1원 제목 낮습니다', bLow1.title.indexOf('낮습니다') >= 0, bLow1.title);
  eq('상한 경계 108,000 적정', WCCjudge(100000, 108000).level, 'ok');
  eq('상한 +1원 108,001 주의', WCCjudge(100000, 108001).level, 'warn');
  eq('주의 구간 115,000 주의', WCCjudge(100000, 115000).level, 'warn');
  eq('과다 경계 +1원 115,001 과다청구 의심', WCCjudge(100000, 115001).level, 'bad');
  eq('과다 경계 라벨', WCCjudge(100000, 115001).label, '과다청구 의심');
  eq('범위 low', WCCjudge(100000, 100000).range.low, 95000);
  eq('범위 high', WCCjudge(100000, 100000).range.high, 108000);
  eq('범위 warnHigh', WCCjudge(100000, 100000).range.warnHigh, 115000);
  eq('차이 0 적정', WCCjudge(100000, 100000).diff, 0);
  eq('견적 0 미입력', WCCjudge(100000, 0).entered, false);
  eq('견적 음수 미입력', WCCjudge(100000, -5).entered, false);
  eq('예상 원가 0 물량 없음', WCCjudge(0, 50000).label, '물량 없음');
  eq('예상 원가 0 entered false', WCCjudge(0, 50000).entered, false);
  eq('예상 원가 0 level none', WCCjudge(0, 50000).level, 'none');
  /* P1 견적 경계 실제 반영 */
  var PinpB = M.presetInput('shelf-ok'); PinpB.sheet.quote = 124184;
  eq('P1 견적 = 하한 → 적정', M.compute(PinpB).verdict.label, '적정');
  var PinpB2 = M.presetInput('shelf-ok'); PinpB2.sheet.quote = 141178;
  eq('P1 견적 = 상한 → 적정', M.compute(PinpB2).verdict.label, '적정');
  var PinpB3 = M.presetInput('shelf-ok'); PinpB3.sheet.quote = 141179;
  eq('P1 견적 = 상한+1 → 주의', M.compute(PinpB3).verdict.label, '주의');
  var PinpB4 = M.presetInput('shelf-ok'); PinpB4.sheet.quote = 150328;
  eq('P1 견적 = 과다 기준 → 주의', M.compute(PinpB4).quote.level, 'warn');
  var PinpB5 = M.presetInput('shelf-ok'); PinpB5.sheet.quote = 150329;
  eq('P1 견적 = 과다 기준+1 → 과다청구 의심', M.compute(PinpB5).verdict.label, '과다청구 의심');
  var PinpB6 = M.presetInput('shelf-ok'); PinpB6.sheet.quote = 120000;
  eq('P1 견적 120,000 (-8.2%) → 과소 주의', M.compute(PinpB6).verdict.label, '주의');

  /* ── 15. 종합 판정 우선순위 ── */
  var inpBad = M.presetInput('overquote');
  inpBad.parts.push({ name: '거대', wMm: 1300, hMm: 2500, qty: 1, rotatable: true });
  var RbadPrio = M.compute(inpBad);
  eq('과다청구 의심이 재단 불가보다 우선', RbadPrio.verdict.label, '과다청구 의심');
  var inpOkImp = M.presetInput('shelf-ok');
  inpOkImp.parts.push({ name: '거대', wMm: 1300, hMm: 2500, qty: 1, rotatable: true });
  var RimpPrio = M.compute(inpOkImp);
  eq('재단 불가가 적정보다 우선', RimpPrio.verdict.label, '재단 불가');
  var inpWarnQuote = M.presetInput('waste-warn'); inpWarnQuote.sheet.quote = 108000;
  var RwarnPrio = M.compute(inpWarnQuote);
  eq('견적 주의가 로스율 주의보다 우선', RwarnPrio.verdict.source, 'quote');
  eq('견적 주의 판정', RwarnPrio.verdict.label, '주의');
  var inpOkQuoteWaste = M.presetInput('waste-warn');
  eq('견적 적정 + 로스율 경고 → 주의', M.compute(inpOkQuoteWaste).verdict.source, 'cut');
  var inpShelfWaste = M.presetInput('shelf-ok'); inpShelfWaste.sheet.trimMm = 10;
  eq('P1 견적 적정·로스율 양호 → 적정 source both', M.compute(inpShelfWaste).verdict.source, 'both');

  /* ── 16. 자투리·offcut 집계 ── */
  var Roff = M.compute(makeInput([onePart(500, 400, true, { name: 'A' })]));
  eq('단일 부재 시트 1장', Roff.cut.sheetCount, 1);
  eq('단일 부재 채택 (자투리 큰 BSSF-B)', Roff.cut.chosen.id, 'BSSF-B');
  near('단일 부재 kerf 5120', Roff.cut.kerfArea, 5120, 1e-6);
  eq('단일 부재 자투리 2개 모두 재사용', Roff.cut.reusableOffcutCount, 2);
  near('단일 부재 최대 자투리 1200×2016.8', Roff.cut.largestOffcut.w, 1200, 1e-6);
  near('단일 부재 최대 자투리 높이', Roff.cut.largestOffcut.h, 2016.8, 1e-6);
  near('단일 부재 로스율', Roff.cut.wasteRate, (2976800 - 200000) / 2976800, 1e-9);
  eq('단일 부재 엣지밴딩 (500+400)*2', Roff.cut.edgeBandM, 1.8);
  eq('단일 부재 엣지밴딩 비용 2,700', Roff.cost.edgeBandCost, 2700);
  var RoffSmall = M.compute(makeInput([onePart(1150, 2350, false, { name: '큰판' })]));
  eq('큰판 시트 1장', RoffSmall.cut.sheetCount, 1);
  eq('큰판 재사용 자투리 0', RoffSmall.cut.reusableOffcutCount, 0);
  ok('큰판 자투리 없음 진단', !!findText(RoffSmall.findings, '재사용 가능 자투리 없음'));
  checkInvariants('offSmall', RoffSmall);

  /* ── 17. 요약 텍스트 ── */
  var sum1 = M.summaryText(P1);
  ok('요약 헤더', sum1.indexOf('[합판 재단·견적 요약 — WoodCut Calc] 2026-12-23') === 0, sum1.slice(0, 60));
  ok('요약 시트 조건', sum1.indexOf('1220×2440 (4×8)') >= 0 && sum1.indexOf('사용영역 1,200×2,420mm') >= 0 && sum1.indexOf('kerf 3.2mm') >= 0);
  ok('요약 필요 시트·로스율', sum1.indexOf('필요 시트 2장') >= 0 && sum1.indexOf('재단 로스율 15.5%') >= 0);
  ok('요약 재사용 자투리', sum1.indexOf('재사용 자투리 4개') >= 0 && sum1.indexOf('194×2,420mm') >= 0);
  ok('요약 알고리즘', sum1.indexOf('배치: BSSF · 세로분할 채택') >= 0 && sum1.indexOf('BSSF-B 3장') >= 0);
  ok('요약 시트별', sum1.indexOf('1번[옆판 500×1,800') >= 0 && sum1.indexOf('문판 300×450↻') >= 0);
  ok('요약 비용', sum1.indexOf('합판 2장 × 32,000원 = 64,000원') >= 0 && sum1.indexOf('가공비 절단 18회 × 1,000원 = 18,000원') >= 0 && sum1.indexOf('엣지밴딩 32.48m × 1,500원/m = 48,720원') >= 0 && sum1.indexOf('예상 원가 합계 130,720원') >= 0);
  ok('요약 견적·판정', sum1.indexOf('업체 견적 138,000원 → 차이 +7,280원 (5.6%) · 판정 적정') >= 0 && sum1.indexOf('종합 판정: 적정 — 업체 견적 138,000원') >= 0);
  ok('요약 참고용', sum1.indexOf('참고용 시뮬레이션') >= 0);
  var sum3 = M.summaryText(P3);
  ok('요약 P3 과다청구', sum3.indexOf('과다청구 의심') >= 0 && sum3.indexOf('66,440원') >= 0 && sum3.indexOf('84,000원') >= 0 && sum3.indexOf('+17,560원 (26.4%)') >= 0);
  var sumE = M.summaryText(Rempty);
  ok('요약 빈 결과', sumE.indexOf('재단 계산 없음') >= 0 && sumE.indexOf('종합 판정: 입력 대기') >= 0);

  /* ── 18. CSV ── */
  var csv1 = M.csvText(P1);
  var lines1 = csv1.split('\n');
  eq('CSV 헤더', lines1[0], '구분,항목,수량,단위,단가(원),금액(원),비고');
  ok('CSV 시트 행', csv1.indexOf('합판,시트 1220×2440 (4×8),2,장,32000,64000,"사용영역 1,200×2,420mm · kerf 3.2mm · 트리밍 10.0mm"') >= 0);
  ok('CSV 부재 4행', lines1.filter(function (l) { return l.indexOf('합판,부재 ') === 0; }).length === 4, lines1.filter(function (l) { return l.indexOf('합판,부재 ') === 0; }).length);
  ok('CSV 결고정 부재 표기', csv1.indexOf('"500×1,800mm × 2개 = 1.800m² · 회전 불가(결 고정)"') >= 0);
  ok('CSV 총 재단 면적', csv1.indexOf('합판,총 재단 면적,1,m²,,5.03,부재 4종 12개') >= 0);
  ok('CSV 필요 시트', csv1.indexOf('합판,필요 시트 (1220×2440 (4×8)),2,장,32000,64000,BSSF · 세로분할 채택 · 총 시트 면적 5.95m² · 로스율 15.5%') >= 0);
  ok('CSV 시트 1 배치', csv1.indexOf('합판,시트 1번 배치,4,개,,2.4,') >= 0 && csv1.indexOf('절단 6회 · 사용률 80.6%') >= 0);
  ok('CSV 시트 2 배치', csv1.indexOf('합판,시트 2번 배치,8,개,,2.63,') >= 0 && csv1.indexOf('문판 300×450↻') >= 0 && csv1.indexOf('절단 12회 · 사용률 88.3%') >= 0);
  ok('CSV 재사용 자투리', csv1.indexOf('합판,재사용 자투리,4,개,,0.62,"최대 194×2,420mm (0.47m²) · 100×100mm 이상"') >= 0);
  ok('CSV 로스율', csv1.indexOf('합판,재단 로스율,1,%,,15.5,자투리 0.72 + 절단날 손실 0.06 + 트리밍 0.15m²') >= 0);
  ok('CSV kerf', csv1.indexOf('합판,절단날 손실(kerf),1,m²,,0.06,kerf 3.2mm · 절단 18회 · 0.9%') >= 0);
  ok('CSV 자재비', csv1.indexOf('비용,합판 자재비,2,장,32000,64000,"32,000원/장"') >= 0);
  ok('CSV 가공비', csv1.indexOf('비용,가공비,18,회,1000,18000,절단 1회당') >= 0);
  ok('CSV 엣지밴딩', csv1.indexOf('비용,엣지밴딩,32.48,m,1500,48720,"부재 4면 둘레 합 × 1,500원/m"') >= 0);
  ok('CSV 총 예상 원가', csv1.indexOf('합계,총 예상 원가,1,식,,130720,자재비 + 가공비 + 엣지밴딩') >= 0);
  ok('CSV 업체 견적', csv1.indexOf('판정,업체 견적,1,식,,138000,"적정 — 업체 견적 138,000원 — 예상 원가 대비 +7,280원 (5.6%)"') >= 0);
  ok('CSV 차이', csv1.indexOf('판정,예상 원가 대비 차이,1,식,,7280,"+7,280원 · 5.6%"') >= 0);
  ok('CSV 종합', csv1.indexOf('판정,종합,1,식,,,"적정 — 업체 견적 138,000원 — 예상 원가 대비 +7,280원 (5.6%) · 적정 범위 안 · 시트 2장 · 로스율 15.5% · 재사용 자투리 4개"') >= 0);
  eq('CSV 줄 수 20', lines1.length, 20);
  var csv3 = M.csvText(P3);
  ok('CSV P3 과다청구', csv3.indexOf('과다청구 의심 — ') >= 0 && csv3.indexOf('+17,560원 · 26.4%') >= 0);
  ok('CSV P3 시트 1장', csv3.indexOf('합판,필요 시트 (1220×2440 (4×8)),1,장,32000,32000,BSSF · 세로분할 채택') >= 0);
  ok('CSV P3 회전 표기', csv3.indexOf('서랍 전판 180×600↻') >= 0);
  var csvEmpty = M.csvText(Rempty);
  ok('CSV 빈 결과', csvEmpty.indexOf('판정,종합,1,식,,,입력 대기 — ') >= 0);
  var csvEsc = M.csvText(M.compute(makeInput([{ name: '선반,상부', wMm: 500, hMm: 400, qty: 1, rotatable: true }], { quote: 0 })));
  ok('CSV 이름 쉼표 이스케이프', csvEsc.indexOf('"부재 선반,상부"') >= 0, csvEsc);
  var csvImp = M.csvText(Rov);
  ok('CSV 재단 불가 행', csvImp.indexOf('합판,재단 불가 거대,1,개,,,"1,300×2,500mm — 사용영역 초과 — 시트 연장 또는 부재 분할"') >= 0, csvImp);
  var csvGrain = M.csvText(Rgrain);
  ok('CSV 결고정 재단 불가 행', csvGrain.indexOf('결 방향 고정으로 회전 불가') >= 0);

  /* ── 19. 일관성 — 모든 프리셋 ── */
  M.PRESETS.forEach(function (p) {
    var res = M.compute(M.presetInput(p.id));
    var c = res.cut;
    ok('일관성 ' + p.id + ' 시트 있음', c.sheetCount >= 1);
    ok('일관성 ' + p.id + ' 부재 배치', c.piecesCount === c.parts.reduce(function (a, x) { return a + x.qty; }, 0));
    ok('일관성 ' + p.id + ' 엣지밴딩 = 둘레 합', Math.abs(c.edgeBandM - c.sheets.reduce(function (a, s) { return a + s.placements.reduce(function (b, pl) { return b + 2 * (pl.origW + pl.origH); }, 0); }, 0) / 1000) < 1e-6);
    ok('일관성 ' + p.id + ' 예상 원가 합', res.cost.expected === res.cost.materialCost + res.cost.cuttingCost + res.cost.edgeBandCost);
    ok('일관성 ' + p.id + ' 로스율 0~1', c.wasteRate >= 0 && c.wasteRate < 1);
    ok('일관성 ' + p.id + ' 사용영역 로스율 = 1 − 사용/사용영역', Math.abs(c.usableWasteRate - (c.totalUsableArea - c.usedArea) / c.totalUsableArea) < 1e-9);
    ok('일관성 ' + p.id + ' findings 5건 이상', res.findings.length >= 5, res.findings.length);
    ok('일관성 ' + p.id + ' 요약 비어 있지 않음', M.summaryText(res).length > 200);
    ok('일관성 ' + p.id + ' CSV 헤더', M.csvText(res).split('\n')[0] === lines1[0]);
    checkInvariants('프리셋 ' + p.id, res);
  });
  ok('프리셋 3종 판정 서로 다름', (function () {
    var labels = M.PRESETS.map(function (p) { return M.compute(M.presetInput(p.id)).verdict.label; });
    return labels[0] === '적정' && labels[1] === '주의' && labels[2] === '과다청구 의심';
  })(), M.PRESETS.map(function (p) { return p.id + '=' + M.compute(M.presetInput(p.id)).verdict.label; }).join(', '));

  /* ── 20. 난수 배치 불변식 (결정적 LCG) ── */
  var seed = 20261223;
  function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
  for (var t = 0; t < 6; t++) {
    var parts = [];
    var n = 1 + Math.floor(rnd() * 5);
    for (var i = 0; i < n; i++) {
      parts.push({ name: 'R' + i, wMm: 100 + Math.floor(rnd() * 900), hMm: 100 + Math.floor(rnd() * 1500), qty: 1 + Math.floor(rnd() * 3), rotatable: rnd() > 0.4 });
    }
    var sh = baseSheet({ presetId: ['1220x2440', '1220x1830', '910x1820'][t % 3], kerfMm: [0, 2, 3.2][t % 3], trimMm: [0, 10][t % 2] });
    var Rr = M.compute(makeInput(parts, sh));
    if (Rr.cut.sheetCount > 0) checkInvariants('난수' + t, Rr);
    ok('난수' + t + ' 계산 완료', !!Rr.verdict && Rr.cost.expected >= 0);
  }

})();
